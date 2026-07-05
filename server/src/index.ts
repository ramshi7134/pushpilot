import { createServer } from "http";
import { createApp, setupWebSocket } from "./app.js";
import { config } from "./config/index.js";
import { prisma } from "./lib/prisma.js";

const app = createApp();
const server = createServer(app);

setupWebSocket(server);

async function main() {
  await prisma.$connect();
  server.listen(config.port, config.host, () => {
    console.log(`PushPilot API running on http://${config.host}:${config.port}`);
  });
}

main().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
