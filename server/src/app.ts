import express from "express";
import cors from "cors";
import jwt from "jsonwebtoken";
import { createServer } from "http";
import { WebSocketServer } from "ws";
import { config } from "./config/index.js";
import { logStreamManager } from "./services/log-stream.service.js";
import authRoutes from "./routes/auth.js";
import serverRoutes from "./routes/servers.js";
import projectRoutes from "./routes/projects.js";
import deploymentRoutes from "./routes/deployments.js";
import webhookRoutes from "./routes/webhooks.js";

export function createApp() {
  const app = express();

  app.use(cors({ origin: config.corsOrigin, credentials: true }));
  app.use(express.json({ limit: "10mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok", version: "1.0.0" });
  });

  app.use("/api/auth", authRoutes);
  app.use("/api/servers", serverRoutes);
  app.use("/api/projects", projectRoutes);
  app.use("/api/deployments", deploymentRoutes);
  app.use("/api/webhooks", webhookRoutes);

  return app;
}

export function setupWebSocket(server: ReturnType<typeof createServer>) {
  const wss = new WebSocketServer({ server, path: "/ws/logs" });

  wss.on("connection", (ws, req) => {
    const url = new URL(req.url ?? "", `http://${req.headers.host}`);
    const deploymentId = url.searchParams.get("deploymentId");
    const token = url.searchParams.get("token");

    if (!deploymentId || !token) {
      ws.close(4001, "Missing deploymentId or token");
      return;
    }

    try {
      jwt.verify(token, config.jwtSecret);
    } catch {
      ws.close(4003, "Invalid token");
      return;
    }

    logStreamManager.subscribe(deploymentId, ws);
    ws.send(JSON.stringify({ type: "connected", deploymentId }));
  });
}
