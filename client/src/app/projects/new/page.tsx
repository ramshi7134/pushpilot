"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { api, type Server } from "@/lib/api";
import { AuthGuard } from "@/components/auth-guard";
import { DashboardShell } from "@/components/dashboard-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default function NewProjectPage() {
  const router = useRouter();
  const [servers, setServers] = useState<Server[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState({
    name: "",
    gitUrl: "",
    branch: "main",
    domain: "",
    buildCommand: "npm run build",
    installCommand: "npm install",
    startCommand: "npm start",
    serverId: "",
    autoDeploy: false,
    autoRollback: true,
    envVarsText: "",
  });

  useEffect(() => {
    api.getServers().then((s) => {
      setServers(s);
      const defaultServer = s.find((x) => x.isDefault) ?? s[0];
      if (defaultServer) setForm((f) => ({ ...f, serverId: defaultServer.id }));
    });
  }, []);

  function parseEnvVars(text: string): Record<string, string> {
    const vars: Record<string, string> = {};
    text.split("\n").forEach((line) => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) return;
      const idx = trimmed.indexOf("=");
      if (idx > 0) vars[trimmed.slice(0, idx).trim()] = trimmed.slice(idx + 1).trim();
    });
    return vars;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const project = await api.createProject({
        name: form.name,
        gitUrl: form.gitUrl,
        branch: form.branch,
        domain: form.domain || undefined,
        buildCommand: form.buildCommand,
        installCommand: form.installCommand,
        startCommand: form.startCommand,
        serverId: form.serverId,
        autoDeploy: form.autoDeploy,
        autoRollback: form.autoRollback,
        envVars: parseEnvVars(form.envVarsText),
      });
      router.push(`/projects/${project.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create project");
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthGuard>
      <DashboardShell>
        <div className="mb-8">
          <h1 className="text-3xl font-bold">New Project</h1>
          <p className="text-muted-foreground">Configure a Git repository for deployment</p>
        </div>

        {servers.length === 0 ? (
          <Card>
            <CardContent className="py-8 text-center">
              <p className="mb-4 text-muted-foreground">Add a server before creating a project.</p>
              <Button asChild>
                <Link href="/servers">Add Server</Link>
              </Button>
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardHeader>
              <CardTitle>Project Configuration</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSubmit} className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2 md:col-span-2">
                  <Label>Project Name</Label>
                  <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
                </div>
                <div className="space-y-2 md:col-span-2">
                  <Label>Git Repository URL</Label>
                  <Input
                    value={form.gitUrl}
                    onChange={(e) => setForm({ ...form, gitUrl: e.target.value })}
                    placeholder="https://github.com/user/repo.git"
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label>Branch</Label>
                  <Input value={form.branch} onChange={(e) => setForm({ ...form, branch: e.target.value })} />
                </div>
                <div className="space-y-2">
                  <Label>Domain (optional)</Label>
                  <Input
                    value={form.domain}
                    onChange={(e) => setForm({ ...form, domain: e.target.value })}
                    placeholder="app.example.com"
                  />
                </div>
                <div className="space-y-2">
                  <Label>Install Command</Label>
                  <Input
                    value={form.installCommand}
                    onChange={(e) => setForm({ ...form, installCommand: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label>Build Command</Label>
                  <Input
                    value={form.buildCommand}
                    onChange={(e) => setForm({ ...form, buildCommand: e.target.value })}
                  />
                </div>
                <div className="space-y-2 md:col-span-2">
                  <Label>Start Command</Label>
                  <Input
                    value={form.startCommand}
                    onChange={(e) => setForm({ ...form, startCommand: e.target.value })}
                  />
                </div>
                <div className="space-y-2 md:col-span-2">
                  <Label>Server</Label>
                  <select
                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    value={form.serverId}
                    onChange={(e) => setForm({ ...form, serverId: e.target.value })}
                    required
                  >
                    {servers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.ipAddress})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-2 md:col-span-2">
                  <Label>Environment Variables (KEY=value, one per line)</Label>
                  <Textarea
                    rows={4}
                    value={form.envVarsText}
                    onChange={(e) => setForm({ ...form, envVarsText: e.target.value })}
                    placeholder="NODE_ENV=production&#10;API_URL=https://api.example.com"
                  />
                </div>
                <div className="flex items-center gap-4 md:col-span-2">
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={form.autoDeploy}
                      onChange={(e) => setForm({ ...form, autoDeploy: e.target.checked })}
                    />
                    Auto deploy on webhook
                  </label>
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={form.autoRollback}
                      onChange={(e) => setForm({ ...form, autoRollback: e.target.checked })}
                    />
                    Auto rollback on health check failure
                  </label>
                </div>
                {error && <p className="text-sm text-destructive md:col-span-2">{error}</p>}
                <div className="flex gap-2 md:col-span-2">
                  <Button type="submit" disabled={loading}>
                    {loading ? "Creating..." : "Create Project"}
                  </Button>
                  <Button type="button" variant="outline" asChild>
                    <Link href="/projects">Cancel</Link>
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        )}
      </DashboardShell>
    </AuthGuard>
  );
}
