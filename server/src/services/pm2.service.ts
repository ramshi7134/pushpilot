import type { Server } from "@prisma/client";
import { execOnServer } from "./ssh.service.js";
import { config } from "../config/index.js";

export async function ensurePm2Process(
  server: Server,
  projectSlug: string,
  port: number,
  startCommand: string,
  releasePath: string,
  envVars: Record<string, string>
): Promise<{ success: boolean; output: string }> {
  const processName = `pushpilot-${projectSlug}`;
  const envString = Object.entries({ ...envVars, PORT: String(port), NODE_ENV: "production" })
    .map(([k, v]) => `${k}=${shellEscape(v)}`)
    .join(" ");

  const checkResult = await execOnServer(server, `pm2 describe ${processName} 2>/dev/null || echo "NOT_FOUND"`);
  const exists = !checkResult.stdout.includes("NOT_FOUND") && checkResult.code === 0;

  if (exists) {
    const reloadCmd = [
      `cd ${shellEscape(releasePath)}`,
      `export ${envString}`,
      `pm2 reload ${processName} --update-env || pm2 restart ${processName} --update-env`,
    ].join(" && ");

    const result = await execOnServer(server, reloadCmd);
    return { success: result.code === 0, output: result.stdout + result.stderr };
  }

  const pm2Start = buildPm2StartCommand(processName, startCommand);
  const startCmd = [
    `cd ${shellEscape(releasePath)}`,
    `export ${envString}`,
    pm2Start,
    "pm2 save",
  ].join(" && ");

  const result = await execOnServer(server, startCmd);
  return { success: result.code === 0, output: result.stdout + result.stderr };
}

export async function stopPm2Process(
  server: Server,
  projectSlug: string
): Promise<void> {
  const processName = `pushpilot-${projectSlug}`;
  await execOnServer(server, `pm2 stop ${processName} 2>/dev/null; pm2 delete ${processName} 2>/dev/null; pm2 save`);
}

export async function getPm2Logs(
  server: Server,
  projectSlug: string,
  lines = 100
): Promise<string> {
  const processName = `pushpilot-${projectSlug}`;
  const result = await execOnServer(server, `pm2 logs ${processName} --nostream --lines ${lines} 2>&1`);
  return result.stdout + result.stderr;
}

export async function getPm2Status(server: Server, projectSlug: string): Promise<string> {
  const processName = `pushpilot-${projectSlug}`;
  const result = await execOnServer(server, `pm2 jlist | jq '.[] | select(.name=="${processName}")' 2>/dev/null || pm2 describe ${processName}`);
  return result.stdout;
}

function shellEscape(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

function buildPm2StartCommand(processName: string, startCommand: string): string {
  const trimmed = startCommand.trim();
  if (trimmed.startsWith("npm ")) {
    const args = trimmed.slice(4).trim();
    return `pm2 start npm --name ${processName} -- ${args}`;
  }
  if (trimmed.startsWith("npx ")) {
    const args = trimmed.slice(4).trim();
    return `pm2 start npx --name ${processName} -- ${args}`;
  }
  if (trimmed.startsWith("yarn ")) {
    const args = trimmed.slice(5).trim();
    return `pm2 start yarn --name ${processName} -- ${args}`;
  }
  return `pm2 start ${trimmed} --name ${processName}`;
}

export async function setupPm2Startup(server: Server): Promise<void> {
  await execOnServer(server, "pm2 startup systemd -u root --hp /root 2>/dev/null || true");
  await execOnServer(server, "pm2 save 2>/dev/null || true");
}

export { shellEscape };
