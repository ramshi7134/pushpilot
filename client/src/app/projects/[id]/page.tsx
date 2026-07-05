"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Play, RotateCcw, Trash2 } from "lucide-react";
import { api, type ProjectDetail } from "@/lib/api";
import { formatDate, formatDuration } from "@/lib/utils";
import { AuthGuard } from "@/components/auth-guard";
import { DashboardShell } from "@/components/dashboard-shell";
import { LogViewer } from "@/components/log-viewer";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

export default function ProjectDetailPage() {
  const params = useParams();
  const id = params.id as string;
  const [project, setProject] = useState<ProjectDetail | null>(null);
  const [activeDeploymentId, setActiveDeploymentId] = useState<string>();
  const [pm2Logs, setPm2Logs] = useState("");
  const [envText, setEnvText] = useState("");
  const [savingEnv, setSavingEnv] = useState(false);
  const [deploying, setDeploying] = useState(false);

  const load = useCallback(() => {
    api.getProject(id).then((p) => {
      setProject(p);
      const env = JSON.parse(p.envVars || "{}") as Record<string, string>;
      setEnvText(
        Object.entries(env)
          .map(([k, v]) => `${k}=${v}`)
          .join("\n")
      );
    });
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleDeploy() {
    setDeploying(true);
    try {
      const { deploymentId } = await api.deployProject(id);
      setActiveDeploymentId(deploymentId);
      setTimeout(load, 3000);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Deploy failed");
    } finally {
      setDeploying(false);
    }
  }

  async function handleRollback(releaseId?: string) {
    if (!confirm("Rollback to previous release?")) return;
    try {
      const { deploymentId } = await api.rollbackProject(id, releaseId);
      setActiveDeploymentId(deploymentId);
      setTimeout(load, 2000);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Rollback failed");
    }
  }

  async function handleDelete() {
    if (!confirm("Delete this project and stop its PM2 process?")) return;
    try {
      await api.deleteProject(id);
      window.location.href = "/projects";
    } catch (err) {
      alert(err instanceof Error ? err.message : "Delete failed");
    }
  }

  async function loadPm2Logs() {
    try {
      const { logs } = await api.getProjectLogs(id);
      setPm2Logs(logs);
    } catch (err) {
      setPm2Logs(err instanceof Error ? err.message : "Failed to load logs");
    }
  }

  async function saveEnvVars() {
    setSavingEnv(true);
    try {
      const envVars: Record<string, string> = {};
      envText.split("\n").forEach((line) => {
        const trimmed = line.trim();
        if (!trimmed) return;
        const idx = trimmed.indexOf("=");
        if (idx > 0) envVars[trimmed.slice(0, idx).trim()] = trimmed.slice(idx + 1).trim();
      });
      await api.updateProject(id, { envVars });
      load();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSavingEnv(false);
    }
  }

  if (!project) {
    return (
      <AuthGuard>
        <DashboardShell>
          <p className="text-muted-foreground">Loading...</p>
        </DashboardShell>
      </AuthGuard>
    );
  }

  const webhookUrl = `${API_URL}/api/webhooks/${project.id}`;

  return (
    <AuthGuard>
      <DashboardShell>
        <div className="mb-6">
          <Button variant="ghost" asChild className="mb-4 -ml-2">
            <Link href="/projects">
              <ArrowLeft className="h-4 w-4" />
              Back to Projects
            </Link>
          </Button>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-3">
                <h1 className="text-3xl font-bold">{project.name}</h1>
                <StatusBadge status={project.status} />
              </div>
              <p className="text-muted-foreground">{project.gitUrl}</p>
              <p className="text-sm text-muted-foreground">
                Port {project.port} · {project.server.name} · Branch {project.branch}
              </p>
            </div>
            <div className="flex gap-2">
              <Button onClick={handleDeploy} disabled={deploying || project.status === "deploying"}>
                <Play className="h-4 w-4" />
                {deploying ? "Deploying..." : "Deploy"}
              </Button>
              <Button variant="outline" onClick={() => handleRollback()}>
                <RotateCcw className="h-4 w-4" />
                Rollback
              </Button>
              <Button variant="destructive" size="icon" onClick={handleDelete}>
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Deployment Logs</CardTitle>
            </CardHeader>
            <CardContent>
              <LogViewer deploymentId={activeDeploymentId} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-lg">PM2 Logs</CardTitle>
              <Button variant="outline" size="sm" onClick={loadPm2Logs}>
                Refresh
              </Button>
            </CardHeader>
            <CardContent>
              <LogViewer staticLogs={pm2Logs} />
            </CardContent>
          </Card>
        </div>

        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Environment Variables</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <Textarea rows={6} value={envText} onChange={(e) => setEnvText(e.target.value)} />
              <Button onClick={saveEnvVars} disabled={savingEnv}>
                {savingEnv ? "Saving..." : "Save & redeploy on next deploy"}
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Webhook</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div>
                <Label>Webhook URL</Label>
                <code className="mt-1 block break-all rounded bg-muted p-2 text-xs">{webhookUrl}</code>
              </div>
              <div>
                <Label>Secret</Label>
                <code className="mt-1 block break-all rounded bg-muted p-2 text-xs">
                  {project.webhookSecret}
                </code>
              </div>
              <p className="text-muted-foreground">
                Add this URL to GitHub webhooks. Auto deploy: {project.autoDeploy ? "enabled" : "disabled"}.
              </p>
            </CardContent>
          </Card>
        </div>

        <Card className="mt-6">
          <CardHeader>
            <CardTitle className="text-lg">Deployment History</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {project.deployments.map((d) => (
                <div
                  key={d.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm"
                >
                  <div>
                    <StatusBadge status={d.status} />
                    <span className="ml-2">{d.triggeredBy}</span>
                    {d.commitHash && (
                      <span className="ml-2 font-mono text-xs text-muted-foreground">
                        {d.commitHash.slice(0, 7)}
                      </span>
                    )}
                  </div>
                  <div className="text-muted-foreground">
                    {formatDate(d.startedAt)} · {formatDuration(d.duration)}
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setActiveDeploymentId(undefined);
                      setTimeout(() => setActiveDeploymentId(d.id), 0);
                    }}
                  >
                    View logs
                  </Button>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card className="mt-6">
          <CardHeader>
            <CardTitle className="text-lg">Releases</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {project.releases.map((r) => (
                <div key={r.id} className="flex items-center justify-between rounded-md border p-3 text-sm">
                  <div>
                    {r.isActive && <StatusBadge status="running" />}
                    {!r.isActive && <StatusBadge status="idle" />}
                    <span className="ml-2 font-mono text-xs">{r.commitHash?.slice(0, 7) ?? "unknown"}</span>
                    <span className="ml-2 text-muted-foreground">{formatDate(r.createdAt)}</span>
                  </div>
                  {!r.isActive && (
                    <Button variant="outline" size="sm" onClick={() => handleRollback(r.id)}>
                      Rollback
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </DashboardShell>
    </AuthGuard>
  );
}
