import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { slugify, generateWebhookSecret } from "../lib/crypto.js";
import { authMiddleware } from "../middleware/auth.js";
import { deployService } from "../services/deploy.service.js";
import { stopPm2Process, getPm2Logs } from "../services/pm2.service.js";
import { removeNginxConfig } from "../services/nginx.service.js";
import { allocatePort } from "../services/port.service.js";

const router = Router();
router.use(authMiddleware);

const projectSchema = z.object({
  name: z.string().min(1),
  gitUrl: z.string().url(),
  branch: z.string().default("main"),
  domain: z.string().optional(),
  buildCommand: z.string().default("npm run build"),
  installCommand: z.string().default("npm install"),
  startCommand: z.string().default("npm start"),
  autoDeploy: z.boolean().default(false),
  autoRollback: z.boolean().default(true),
  envVars: z.record(z.string()).default({}),
  serverId: z.string(),
});

router.get("/", async (_req, res) => {
  const projects = await prisma.project.findMany({
    orderBy: { updatedAt: "desc" },
    include: {
      server: { select: { id: true, name: true, ipAddress: true } },
      deployments: { orderBy: { startedAt: "desc" }, take: 1 },
      _count: { select: { deployments: true, releases: true } },
    },
  });
  res.json(projects);
});

router.get("/:id", async (req, res) => {
  const project = await prisma.project.findUnique({
    where: { id: req.params.id },
    include: {
      server: { select: { id: true, name: true, ipAddress: true, deployPath: true } },
      releases: { orderBy: { createdAt: "desc" }, take: 10 },
      deployments: { orderBy: { startedAt: "desc" }, take: 20 },
    },
  });
  if (!project) {
    res.status(404).json({ error: "Project not found" });
    return;
  }
  res.json(project);
});

router.post("/", async (req, res) => {
  const parsed = projectSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const server = await prisma.server.findUnique({ where: { id: parsed.data.serverId } });
  if (!server) {
    res.status(400).json({ error: "Server not found" });
    return;
  }

  let slug = slugify(parsed.data.name);
  const existing = await prisma.project.findUnique({ where: { slug } });
  if (existing) {
    slug = `${slug}-${Date.now()}`;
  }

  const port = await allocatePort(server);

  const project = await prisma.project.create({
    data: {
      name: parsed.data.name,
      slug,
      gitUrl: parsed.data.gitUrl,
      branch: parsed.data.branch,
      domain: parsed.data.domain,
      buildCommand: parsed.data.buildCommand,
      installCommand: parsed.data.installCommand,
      startCommand: parsed.data.startCommand,
      autoDeploy: parsed.data.autoDeploy,
      autoRollback: parsed.data.autoRollback,
      envVars: JSON.stringify(parsed.data.envVars),
      webhookSecret: generateWebhookSecret(),
      port,
      serverId: parsed.data.serverId,
    },
    include: {
      server: { select: { id: true, name: true, ipAddress: true } },
    },
  });

  res.status(201).json(project);
});

router.put("/:id", async (req, res) => {
  const parsed = projectSchema.partial().omit({ serverId: true }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const updateData: Record<string, unknown> = { ...parsed.data };
  if (parsed.data.envVars) {
    updateData.envVars = JSON.stringify(parsed.data.envVars);
  }

  const project = await prisma.project.update({
    where: { id: req.params.id },
    data: updateData,
    include: {
      server: { select: { id: true, name: true, ipAddress: true } },
    },
  });

  res.json(project);
});

router.delete("/:id", async (req, res) => {
  const project = await prisma.project.findUniqueOrThrow({
    where: { id: req.params.id },
    include: { server: true },
  });

  await stopPm2Process(project.server, project.slug);
  if (project.domain) {
    await removeNginxConfig(project.server, project.slug);
  }

  await prisma.project.delete({ where: { id: req.params.id } });
  res.status(204).send();
});

router.post("/:id/deploy", async (req, res) => {
  const deploymentId = await deployService.deploy(req.params.id, "manual");
  res.status(202).json({ deploymentId });
});

router.post("/:id/rollback", async (req, res) => {
  const { releaseId } = req.body ?? {};
  const deploymentId = await deployService.rollback(req.params.id, releaseId);
  res.status(202).json({ deploymentId });
});

router.get("/:id/logs", async (req, res) => {
  const project = await prisma.project.findUniqueOrThrow({
    where: { id: req.params.id },
    include: { server: true },
  });

  const logs = await getPm2Logs(project.server, project.slug);
  res.json({ logs });
});

export default router;
