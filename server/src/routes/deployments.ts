import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { authMiddleware } from "../middleware/auth.js";

const router = Router();
router.use(authMiddleware);

router.get("/", async (req, res) => {
  const projectId = req.query.projectId as string | undefined;
  const deployments = await prisma.deployment.findMany({
    where: projectId ? { projectId } : undefined,
    orderBy: { startedAt: "desc" },
    take: 50,
    include: {
      project: { select: { id: true, name: true, slug: true } },
      release: { select: { id: true, path: true, commitHash: true } },
    },
  });
  res.json(deployments);
});

router.get("/:id", async (req, res) => {
  const deployment = await prisma.deployment.findUnique({
    where: { id: req.params.id },
    include: {
      project: { select: { id: true, name: true, slug: true } },
      release: true,
    },
  });
  if (!deployment) {
    res.status(404).json({ error: "Deployment not found" });
    return;
  }
  res.json(deployment);
});

export default router;
