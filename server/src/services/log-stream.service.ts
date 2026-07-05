import type { WebSocket } from "ws";

class LogStreamManager {
  private subscribers = new Map<string, Set<WebSocket>>();

  subscribe(deploymentId: string, ws: WebSocket) {
    if (!this.subscribers.has(deploymentId)) {
      this.subscribers.set(deploymentId, new Set());
    }
    this.subscribers.get(deploymentId)!.add(ws);

    ws.on("close", () => {
      this.subscribers.get(deploymentId)?.delete(ws);
    });
  }

  broadcast(deploymentId: string, message: string) {
    const subs = this.subscribers.get(deploymentId);
    if (!subs) return;

    for (const ws of subs) {
      if (ws.readyState === ws.OPEN) {
        ws.send(JSON.stringify({ type: "log", data: message }));
      }
    }
  }

  close(deploymentId: string) {
    const subs = this.subscribers.get(deploymentId);
    if (!subs) return;

    for (const ws of subs) {
      if (ws.readyState === ws.OPEN) {
        ws.send(JSON.stringify({ type: "done" }));
      }
    }
    this.subscribers.delete(deploymentId);
  }
}

export const logStreamManager = new LogStreamManager();
