import { Router } from "express";
import crypto from "crypto";
import { prisma } from "../lib/prisma.js";
import { deployService } from "../services/deploy.service.js";

const router = Router();

router.post("/:projectId", async (req, res) => {
  const project = await prisma.project.findUnique({
    where: { id: req.params.projectId },
  });

  if (!project) {
    res.status(404).json({ error: "Project not found" });
    return;
  }

  if (!project.autoDeploy) {
    res.status(403).json({ error: "Auto deploy is disabled for this project" });
    return;
  }

  const signature = req.headers["x-hub-signature-256"] as string | undefined;
  const secret = project.webhookSecret;

  if (secret && signature) {
    const payload = JSON.stringify(req.body);
    const expected = `sha256=${crypto.createHmac("sha256", secret).update(payload).digest("hex")}`;
    const sigBuf = Buffer.from(signature);
    const expBuf = Buffer.from(expected);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      res.status(401).json({ error: "Invalid webhook signature" });
      return;
    }
  }

  const ref = req.body?.ref as string | undefined;
  const branch = ref?.replace("refs/heads/", "");
  if (branch && branch !== project.branch) {
    res.status(200).json({ message: "Branch ignored", branch });
    return;
  }

  const deploymentId = await deployService.deploy(project.id, "webhook");
  res.status(202).json({ deploymentId, message: "Deployment triggered" });
});

export default router;
