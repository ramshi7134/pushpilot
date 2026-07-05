import type { Project, Server } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { config } from "../config/index.js";
import { execStreamOnServer } from "./ssh.service.js";
import { ensurePm2Process } from "./pm2.service.js";
import { generateNginxConfig, healthCheck } from "./nginx.service.js";
import { allocatePort } from "./port.service.js";
import { logStreamManager } from "./log-stream.service.js";

type LogFn = (message: string) => void;

export class DeployService {
  async deploy(projectId: string, triggeredBy = "manual"): Promise<string> {
    const project = await prisma.project.findUniqueOrThrow({
      where: { id: projectId },
      include: { server: true },
    });

    const deployment = await prisma.deployment.create({
      data: {
        projectId,
        status: "running",
        triggeredBy,
      },
    });

    this.runDeployment(project, project.server, deployment.id).catch(async (err) => {
      await this.failDeployment(deployment.id, String(err));
    });

    return deployment.id;
  }

  async rollback(projectId: string, releaseId?: string): Promise<string> {
    const project = await prisma.project.findUniqueOrThrow({
      where: { id: projectId },
      include: { server: true, releases: { orderBy: { createdAt: "desc" }, take: 10 } },
    });

    const targetRelease = releaseId
      ? project.releases.find((r) => r.id === releaseId)
      : project.releases.find((r) => !r.isActive);

    if (!targetRelease) {
      throw new Error("No release available for rollback");
    }

    const deployment = await prisma.deployment.create({
      data: {
        projectId,
        status: "running",
        triggeredBy: "rollback",
        releaseId: targetRelease.id,
      },
    });

    this.runRollback(project, project.server, targetRelease.id, deployment.id).catch(async (err) => {
      await this.failDeployment(deployment.id, String(err));
    });

    return deployment.id;
  }

  private async runDeployment(
    project: Project,
    server: Server,
    deploymentId: string
  ): Promise<void> {
    const log = this.createLogger(deploymentId);
    const startTime = Date.now();
    let logs = "";

    const appendLog = (msg: string) => {
      logs += msg;
      log(msg);
    };

    try {
      await prisma.project.update({
        where: { id: project.id },
        data: { status: "deploying" },
      });

      const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
      const basePath = server.deployPath || config.defaultDeployPath;
      const projectPath = `${basePath}/${project.slug}`;
      const releasePath = `${projectPath}/releases/${timestamp}`;
      const currentPath = `${projectPath}/current`;

      appendLog(`[deploy] Starting deployment for ${project.name}\n`);
      appendLog(`[deploy] Release path: ${releasePath}\n`);

      await this.exec(server, `mkdir -p ${this.sh(releasePath)}`, appendLog);

      appendLog(`[git] Cloning ${project.gitUrl} (branch: ${project.branch})\n`);
      const cloneResult = await this.exec(
        server,
        `git clone --depth 1 --branch ${this.sh(project.branch)} ${this.sh(project.gitUrl)} ${this.sh(releasePath)}`,
        appendLog
      );
      if (cloneResult.code !== 0) {
        throw new Error(`Git clone failed: ${cloneResult.stderr}`);
      }

      const commitResult = await this.exec(
        server,
        `cd ${this.sh(releasePath)} && git rev-parse HEAD && git log -1 --pretty=%s`,
        appendLog
      );
      const [commitHash, ...commitMsgParts] = commitResult.stdout.trim().split("\n");
      const commitMsg = commitMsgParts.join("\n");

      appendLog(`[install] Running: ${project.installCommand}\n`);
      const installResult = await this.exec(
        server,
        `cd ${this.sh(releasePath)} && ${project.installCommand}`,
        appendLog
      );
      if (installResult.code !== 0) {
        throw new Error(`Install failed with exit code ${installResult.code}`);
      }

      appendLog(`[build] Running: ${project.buildCommand}\n`);
      const buildResult = await this.exec(
        server,
        `cd ${this.sh(releasePath)} && ${project.buildCommand}`,
        appendLog
      );
      if (buildResult.code !== 0) {
        throw new Error(`Build failed with exit code ${buildResult.code}`);
      }

      appendLog(`[deploy] Build succeeded, switching release\n`);

      await this.exec(
        server,
        `ln -sfn ${this.sh(releasePath)} ${this.sh(currentPath)}`,
        appendLog
      );

      const port = project.port ?? (await allocatePort(server, project.id));
      const envVars = JSON.parse(project.envVars || "{}") as Record<string, string>;

      appendLog(`[pm2] Starting/reloading process on port ${port}\n`);
      const pm2Result = await ensurePm2Process(
        server,
        project.slug,
        port,
        project.startCommand,
        currentPath,
        envVars
      );
      appendLog(`[pm2] ${pm2Result.output}\n`);
      if (!pm2Result.success) {
        throw new Error("PM2 process failed to start");
      }

      if (project.domain) {
        appendLog(`[nginx] Configuring domain ${project.domain}\n`);
        const nginxOutput = await generateNginxConfig(server, project.domain, port, project.slug);
        appendLog(`[nginx] ${nginxOutput}\n`);
      }

      appendLog(`[health] Running health check\n`);
      const health = await healthCheck(server, project.domain ?? "", port);
      if (!health.ok) {
        if (project.autoRollback) {
          appendLog(`[health] Failed (${health.statusCode}), rolling back\n`);
          await this.performRollback(project, server, appendLog);
          throw new Error(health.error ?? "Health check failed, rolled back");
        }
        appendLog(`[health] Warning: ${health.error}\n`);
      } else {
        appendLog(`[health] OK (${health.statusCode})\n`);
      }

      const release = await prisma.release.create({
        data: {
          projectId: project.id,
          path: releasePath,
          commitHash,
          isActive: true,
        },
      });

      await prisma.release.updateMany({
        where: { projectId: project.id, id: { not: release.id } },
        data: { isActive: false },
      });

      await this.cleanupOldReleases(project, server, appendLog);

      const duration = Math.round((Date.now() - startTime) / 1000);

      await prisma.deployment.update({
        where: { id: deploymentId },
        data: {
          status: "success",
          commitHash,
          commitMsg,
          logs,
          duration,
          releaseId: release.id,
          finishedAt: new Date(),
        },
      });

      await prisma.project.update({
        where: { id: project.id },
        data: {
          status: "running",
          port,
          currentReleaseId: release.id,
        },
      });

      appendLog(`[deploy] Deployment completed in ${duration}s\n`);
      logStreamManager.close(deploymentId);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      appendLog(`[error] ${message}\n`);
      await this.failDeployment(deploymentId, message, logs);
      await prisma.project.update({
        where: { id: project.id },
        data: { status: "failed" },
      });
      logStreamManager.close(deploymentId);
    }
  }

  private async runRollback(
    project: Project,
    server: Server,
    releaseId: string,
    deploymentId: string
  ): Promise<void> {
    const log = this.createLogger(deploymentId);
    let logs = "";
    const appendLog = (msg: string) => {
      logs += msg;
      log(msg);
    };

    try {
      const release = await prisma.release.findUniqueOrThrow({ where: { id: releaseId } });
      appendLog(`[rollback] Switching to release ${release.path}\n`);

      await this.performRollback(project, server, appendLog, release.path);

      await prisma.release.updateMany({
        where: { projectId: project.id },
        data: { isActive: false },
      });
      await prisma.release.update({
        where: { id: releaseId },
        data: { isActive: true },
      });

      const duration = Math.round(
        (Date.now() - (await prisma.deployment.findUnique({ where: { id: deploymentId } }))!.startedAt.getTime()) / 1000
      );

      await prisma.deployment.update({
        where: { id: deploymentId },
        data: {
          status: "success",
          logs,
          duration,
          releaseId,
          finishedAt: new Date(),
        },
      });

      await prisma.project.update({
        where: { id: project.id },
        data: { status: "running", currentReleaseId: releaseId },
      });

      appendLog(`[rollback] Rollback completed\n`);
      logStreamManager.close(deploymentId);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      appendLog(`[error] ${message}\n`);
      await this.failDeployment(deploymentId, message, logs);
      logStreamManager.close(deploymentId);
    }
  }

  private async performRollback(
    project: Project,
    server: Server,
    appendLog: LogFn,
    releasePath?: string
  ): Promise<void> {
    const basePath = server.deployPath || config.defaultDeployPath;
    const currentPath = `${basePath}/${project.slug}/current`;

    if (releasePath) {
      await this.exec(server, `ln -sfn ${this.sh(releasePath)} ${this.sh(currentPath)}`, appendLog);
    } else {
      const prevRelease = await prisma.release.findFirst({
        where: { projectId: project.id, isActive: false },
        orderBy: { createdAt: "desc" },
      });
      if (!prevRelease) throw new Error("No previous release found");
      await this.exec(
        server,
        `ln -sfn ${this.sh(prevRelease.path)} ${this.sh(currentPath)}`,
        appendLog
      );
    }

    const port = project.port ?? config.basePort;
    const envVars = JSON.parse(project.envVars || "{}") as Record<string, string>;
    await ensurePm2Process(server, project.slug, port, project.startCommand, currentPath, envVars);
  }

  private async cleanupOldReleases(
    project: Project,
    server: Server,
    appendLog: LogFn
  ): Promise<void> {
    const releases = await prisma.release.findMany({
      where: { projectId: project.id },
      orderBy: { createdAt: "desc" },
    });

    const toDelete = releases.slice(config.maxReleases);
    for (const release of toDelete) {
      appendLog(`[cleanup] Removing old release ${release.path}\n`);
      await this.exec(server, `rm -rf ${this.sh(release.path)}`, appendLog);
      await prisma.release.delete({ where: { id: release.id } });
    }
  }

  private async failDeployment(
    deploymentId: string,
    error: string,
    logs = ""
  ): Promise<void> {
    await prisma.deployment.update({
      where: { id: deploymentId },
      data: {
        status: "failed",
        logs: logs + `\n[error] ${error}\n`,
        finishedAt: new Date(),
      },
    });
  }

  private createLogger(deploymentId: string): LogFn {
    return (message: string) => {
      logStreamManager.broadcast(deploymentId, message);
    };
  }

  private async exec(
    server: Server,
    command: string,
    onLog?: LogFn
  ) {
    return execStreamOnServer(server, command, {
      onStdout: onLog,
      onStderr: onLog,
    });
  }

  private sh(value: string): string {
    return `'${value.replace(/'/g, `'\\''`)}'`;
  }
}

export const deployService = new DeployService();
