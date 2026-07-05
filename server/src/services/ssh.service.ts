import type { Server } from "@prisma/client";
import { NodeSSH } from "node-ssh";
import { exec } from "child_process";
import { promisify } from "util";
import { decrypt } from "../lib/crypto.js";

const execAsync = promisify(exec);

export interface ExecResult {
  stdout: string;
  stderr: string;
  code: number;
}

export interface ExecOptions {
  cwd?: string;
  env?: Record<string, string>;
  onStdout?: (chunk: string) => void;
  onStderr?: (chunk: string) => void;
}

function isLocalServer(server: Server): boolean {
  return ["127.0.0.1", "localhost", "::1"].includes(server.ipAddress);
}

export async function testSshConnection(
  server: Pick<Server, "ipAddress" | "sshPort" | "sshUser" | "sshPrivateKey">
): Promise<{ success: boolean; message: string }> {
  if (isLocalServer(server as Server)) {
    try {
      await execAsync("echo ok");
      return { success: true, message: "Local connection successful" };
    } catch (err) {
      return { success: false, message: String(err) };
    }
  }

  const ssh = new NodeSSH();
  try {
    const privateKey = decrypt(server.sshPrivateKey);
    await ssh.connect({
      host: server.ipAddress,
      port: server.sshPort,
      username: server.sshUser,
      privateKey,
    });
    const result = await ssh.execCommand("echo ok");
    ssh.dispose();
    if (result.code === 0) {
      return { success: true, message: "SSH connection successful" };
    }
    return { success: false, message: result.stderr || "Connection failed" };
  } catch (err) {
    ssh.dispose();
    return { success: false, message: err instanceof Error ? err.message : String(err) };
  }
}

export async function execOnServer(
  server: Server,
  command: string,
  options: ExecOptions = {}
): Promise<ExecResult> {
  if (isLocalServer(server)) {
    return execLocal(command, options);
  }
  return execRemote(server, command, options);
}

async function execLocal(command: string, options: ExecOptions): Promise<ExecResult> {
  const { spawn } = await import("child_process");
  return new Promise((resolve) => {
    const child = spawn("bash", ["-lc", command], {
      cwd: options.cwd,
      env: { ...process.env, ...options.env },
    });

    let stdout = "";
    let stderr = "";

    child.stdout.on("data", (data: Buffer) => {
      const chunk = data.toString();
      stdout += chunk;
      options.onStdout?.(chunk);
    });

    child.stderr.on("data", (data: Buffer) => {
      const chunk = data.toString();
      stderr += chunk;
      options.onStderr?.(chunk);
    });

    child.on("close", (code) => {
      resolve({ stdout, stderr, code: code ?? 1 });
    });
  });
}

async function execRemote(
  server: Server,
  command: string,
  options: ExecOptions
): Promise<ExecResult> {
  const ssh = new NodeSSH();
  const privateKey = decrypt(server.sshPrivateKey);

  await ssh.connect({
    host: server.ipAddress,
    port: server.sshPort,
    username: server.sshUser,
    privateKey,
  });

  let stdout = "";
  let stderr = "";

  const result = await ssh.execCommand(command, {
    cwd: options.cwd,
    execOptions: { env: { ...process.env, ...options.env } },
    onStdout: (chunk) => {
      const text = chunk.toString();
      stdout += text;
      options.onStdout?.(text);
    },
    onStderr: (chunk) => {
      const text = chunk.toString();
      stderr += text;
      options.onStderr?.(text);
    },
  });

  ssh.dispose();
  return { stdout, stderr, code: result.code ?? 1 };
}

export async function execStreamOnServer(
  server: Server,
  command: string,
  options: ExecOptions
): Promise<ExecResult> {
  return execOnServer(server, command, options);
}
