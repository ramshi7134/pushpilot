import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { encrypt } from "../lib/crypto.js";
import { authMiddleware } from "../middleware/auth.js";
import { testSshConnection } from "../services/ssh.service.js";

const router = Router();
router.use(authMiddleware);

const serverSchema = z.object({
  name: z.string().min(1),
  ipAddress: z.string().min(1),
  sshPort: z.number().int().default(22),
  sshUser: z.string().default("root"),
  sshPrivateKey: z.string().min(1),
  deployPath: z.string().default("/var/www/projects"),
  isDefault: z.boolean().default(false),
});

router.get("/", async (_req, res) => {
  const servers = await prisma.server.findMany({
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      name: true,
      ipAddress: true,
      sshPort: true,
      sshUser: true,
      deployPath: true,
      isDefault: true,
      lastConnectedAt: true,
      createdAt: true,
      _count: { select: { projects: true } },
    },
  });
  res.json(servers);
});

router.get("/:id", async (req, res) => {
  const server = await prisma.server.findUnique({
    where: { id: req.params.id },
    select: {
      id: true,
      name: true,
      ipAddress: true,
      sshPort: true,
      sshUser: true,
      deployPath: true,
      isDefault: true,
      lastConnectedAt: true,
      createdAt: true,
    },
  });
  if (!server) {
    res.status(404).json({ error: "Server not found" });
    return;
  }
  res.json(server);
});

router.post("/", async (req, res) => {
  const parsed = serverSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const testResult = await testSshConnection({
    ipAddress: parsed.data.ipAddress,
    sshPort: parsed.data.sshPort,
    sshUser: parsed.data.sshUser,
    sshPrivateKey: parsed.data.sshPrivateKey,
  });

  if (!testResult.success) {
    res.status(400).json({ error: `SSH connection failed: ${testResult.message}` });
    return;
  }

  if (parsed.data.isDefault) {
    await prisma.server.updateMany({ data: { isDefault: false } });
  }

  const server = await prisma.server.create({
    data: {
      ...parsed.data,
      sshPrivateKey: encrypt(parsed.data.sshPrivateKey),
      lastConnectedAt: new Date(),
    },
    select: {
      id: true,
      name: true,
      ipAddress: true,
      sshPort: true,
      sshUser: true,
      deployPath: true,
      isDefault: true,
      lastConnectedAt: true,
      createdAt: true,
    },
  });

  res.status(201).json(server);
});

router.post("/test", async (req, res) => {
  const parsed = serverSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const result = await testSshConnection({
    ipAddress: parsed.data.ipAddress,
    sshPort: parsed.data.sshPort,
    sshUser: parsed.data.sshUser,
    sshPrivateKey: parsed.data.sshPrivateKey,
  });

  res.json(result);
});

router.put("/:id", async (req, res) => {
  const parsed = serverSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const existing = await prisma.server.findUnique({ where: { id: req.params.id } });
  if (!existing) {
    res.status(404).json({ error: "Server not found" });
    return;
  }

  const updateData: Record<string, unknown> = { ...parsed.data };
  if (parsed.data.sshPrivateKey) {
    updateData.sshPrivateKey = encrypt(parsed.data.sshPrivateKey);
  }

  if (parsed.data.isDefault) {
    await prisma.server.updateMany({ data: { isDefault: false } });
  }

  const server = await prisma.server.update({
    where: { id: req.params.id },
    data: updateData,
    select: {
      id: true,
      name: true,
      ipAddress: true,
      sshPort: true,
      sshUser: true,
      deployPath: true,
      isDefault: true,
      lastConnectedAt: true,
      createdAt: true,
    },
  });

  res.json(server);
});

router.delete("/:id", async (req, res) => {
  const projects = await prisma.project.count({ where: { serverId: req.params.id } });
  if (projects > 0) {
    res.status(400).json({ error: "Cannot delete server with active projects" });
    return;
  }

  await prisma.server.delete({ where: { id: req.params.id } });
  res.status(204).send();
});

export default router;
