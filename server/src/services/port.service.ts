import { prisma } from "../lib/prisma.js";
import { config } from "../config/index.js";
import type { Server } from "@prisma/client";
import { execOnServer } from "./ssh.service.js";

export async function allocatePort(server: Server, excludeProjectId?: string): Promise<number> {
  const projects = await prisma.project.findMany({
    where: {
      serverId: server.id,
      port: { not: null },
      ...(excludeProjectId ? { id: { not: excludeProjectId } } : {}),
    },
    select: { port: true },
  });

  const usedPorts = new Set(projects.map((p) => p.port).filter(Boolean) as number[]);

  const remoteResult = await execOnServer(
    server,
    "ss -tlnH | awk '{print $4}' | grep -oE '[0-9]+$' | sort -n | uniq"
  );
  remoteResult.stdout
    .split("\n")
    .map((p) => parseInt(p.trim(), 10))
    .filter((p) => !isNaN(p))
    .forEach((p) => usedPorts.add(p));

  let port = config.basePort;
  while (usedPorts.has(port)) {
    port++;
  }
  return port;
}

export async function releasePort(_serverId: string, _port: number): Promise<void> {
  // Port is freed when project is deleted; no remote cleanup needed
}
