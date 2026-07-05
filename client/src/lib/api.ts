const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem("pushpilot_token");
}

export function setToken(token: string) {
  localStorage.setItem("pushpilot_token", token);
}

export function clearToken() {
  localStorage.removeItem("pushpilot_token");
  localStorage.removeItem("pushpilot_user");
}

export function getWsUrl(deploymentId: string): string {
  const wsBase = API_URL.replace(/^http/, "ws");
  const token = getToken();
  return `${wsBase}/ws/logs?deploymentId=${deploymentId}&token=${token}`;
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string>),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${API_URL}${path}`, { ...options, headers });

  if (res.status === 401) {
    clearToken();
    if (typeof window !== "undefined") window.location.href = "/login";
    throw new Error("Unauthorized");
  }

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error ?? "Request failed");
  }

  if (res.status === 204) return undefined as T;
  return res.json();
}

export const api = {
  login: (email: string, password: string) =>
    request<{ token: string; user: User }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),

  getServers: () => request<Server[]>("/api/servers"),
  createServer: (data: CreateServerInput) =>
    request<Server>("/api/servers", { method: "POST", body: JSON.stringify(data) }),
  testServer: (data: CreateServerInput) =>
    request<{ success: boolean; message: string }>("/api/servers/test", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  deleteServer: (id: string) => request<void>(`/api/servers/${id}`, { method: "DELETE" }),

  getProjects: () => request<Project[]>("/api/projects"),
  getProject: (id: string) => request<ProjectDetail>(`/api/projects/${id}`),
  createProject: (data: CreateProjectInput) =>
    request<Project>("/api/projects", { method: "POST", body: JSON.stringify(data) }),
  updateProject: (id: string, data: Partial<CreateProjectInput>) =>
    request<Project>(`/api/projects/${id}`, { method: "PUT", body: JSON.stringify(data) }),
  deleteProject: (id: string) => request<void>(`/api/projects/${id}`, { method: "DELETE" }),
  deployProject: (id: string) =>
    request<{ deploymentId: string }>(`/api/projects/${id}/deploy`, { method: "POST" }),
  rollbackProject: (id: string, releaseId?: string) =>
    request<{ deploymentId: string }>(`/api/projects/${id}/rollback`, {
      method: "POST",
      body: JSON.stringify({ releaseId }),
    }),
  getProjectLogs: (id: string) => request<{ logs: string }>(`/api/projects/${id}/logs`),

  getDeployments: (projectId?: string) =>
    request<Deployment[]>(`/api/deployments${projectId ? `?projectId=${projectId}` : ""}`),
  getDeployment: (id: string) => request<Deployment>(`/api/deployments/${id}`),
};

export interface User {
  id: string;
  email: string;
  name?: string;
}

export interface Server {
  id: string;
  name: string;
  ipAddress: string;
  sshPort: number;
  sshUser: string;
  deployPath: string;
  isDefault: boolean;
  lastConnectedAt?: string;
  createdAt: string;
  _count?: { projects: number };
}

export interface CreateServerInput {
  name: string;
  ipAddress: string;
  sshPort?: number;
  sshUser?: string;
  sshPrivateKey: string;
  deployPath?: string;
  isDefault?: boolean;
}

export interface Project {
  id: string;
  name: string;
  slug: string;
  gitUrl: string;
  branch: string;
  domain?: string;
  buildCommand: string;
  installCommand: string;
  startCommand: string;
  port?: number;
  status: string;
  autoDeploy: boolean;
  autoRollback: boolean;
  webhookSecret?: string;
  envVars: string;
  server: { id: string; name: string; ipAddress: string };
  deployments?: Deployment[];
  _count?: { deployments: number; releases: number };
  createdAt: string;
  updatedAt: string;
}

export interface ProjectDetail extends Project {
  releases: Release[];
  deployments: Deployment[];
  server: { id: string; name: string; ipAddress: string; deployPath: string };
}

export interface CreateProjectInput {
  name: string;
  gitUrl: string;
  branch?: string;
  domain?: string;
  buildCommand?: string;
  installCommand?: string;
  startCommand?: string;
  autoDeploy?: boolean;
  autoRollback?: boolean;
  envVars?: Record<string, string>;
  serverId: string;
}

export interface Deployment {
  id: string;
  projectId: string;
  status: string;
  commitHash?: string;
  commitMsg?: string;
  logs?: string;
  duration?: number;
  triggeredBy: string;
  startedAt: string;
  finishedAt?: string;
  project?: { id: string; name: string; slug: string };
  release?: { id: string; path: string; commitHash?: string };
}

export interface Release {
  id: string;
  path: string;
  commitHash?: string;
  isActive: boolean;
  createdAt: string;
}
