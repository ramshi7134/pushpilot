"use client";

import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { api, type Server } from "@/lib/api";
import { AuthGuard } from "@/components/auth-guard";
import { DashboardShell } from "@/components/dashboard-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default function ServersPage() {
  const [servers, setServers] = useState<Server[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState({
    name: "",
    ipAddress: "127.0.0.1",
    sshPort: 22,
    sshUser: "root",
    sshPrivateKey: "",
    deployPath: "/var/www/projects",
    isDefault: true,
  });

  function load() {
    api.getServers().then(setServers);
  }

  useEffect(() => {
    load();
  }, []);

  async function testConnection() {
    setTesting(true);
    setError("");
    try {
      const result = await api.testServer(form);
      if (!result.success) setError(result.message);
      else setError("");
      alert(result.success ? "Connection successful!" : `Failed: ${result.message}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Test failed");
    } finally {
      setTesting(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      await api.createServer(form);
      setShowForm(false);
      setForm({ ...form, name: "", sshPrivateKey: "" });
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create server");
    } finally {
      setLoading(false);
    }
  }

  async function handleDelete(id: string) {
    if (!confirm("Delete this server?")) return;
    try {
      await api.deleteServer(id);
      load();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Delete failed");
    }
  }

  return (
    <AuthGuard>
      <DashboardShell>
        <div className="mb-8 flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold">Servers</h1>
            <p className="text-muted-foreground">Manage VPS connections for deployments</p>
          </div>
          <Button onClick={() => setShowForm(!showForm)}>
            <Plus className="h-4 w-4" />
            Add Server
          </Button>
        </div>

        {showForm && (
          <Card className="mb-8">
            <CardHeader>
              <CardTitle>Add Server</CardTitle>
              <CardDescription>Use 127.0.0.1 for local deployments on this VPS</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSubmit} className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <Label>Name</Label>
                  <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
                </div>
                <div className="space-y-2">
                  <Label>IP Address</Label>
                  <Input
                    value={form.ipAddress}
                    onChange={(e) => setForm({ ...form, ipAddress: e.target.value })}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label>SSH Port</Label>
                  <Input
                    type="number"
                    value={form.sshPort}
                    onChange={(e) => setForm({ ...form, sshPort: parseInt(e.target.value) })}
                  />
                </div>
                <div className="space-y-2">
                  <Label>SSH User</Label>
                  <Input value={form.sshUser} onChange={(e) => setForm({ ...form, sshUser: e.target.value })} />
                </div>
                <div className="space-y-2 md:col-span-2">
                  <Label>Deploy Path</Label>
                  <Input
                    value={form.deployPath}
                    onChange={(e) => setForm({ ...form, deployPath: e.target.value })}
                  />
                </div>
                <div className="space-y-2 md:col-span-2">
                  <Label>SSH Private Key</Label>
                  <Textarea
                    rows={6}
                    placeholder="-----BEGIN OPENSSH PRIVATE KEY-----"
                    value={form.sshPrivateKey}
                    onChange={(e) => setForm({ ...form, sshPrivateKey: e.target.value })}
                    required
                  />
                </div>
                {error && <p className="text-sm text-destructive md:col-span-2">{error}</p>}
                <div className="flex gap-2 md:col-span-2">
                  <Button type="button" variant="outline" onClick={testConnection} disabled={testing}>
                    {testing ? "Testing..." : "Test Connection"}
                  </Button>
                  <Button type="submit" disabled={loading}>
                    {loading ? "Saving..." : "Save Server"}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        )}

        <div className="space-y-4">
          {servers.map((server) => (
            <Card key={server.id}>
              <CardContent className="flex items-center justify-between py-4">
                <div>
                  <p className="font-medium">
                    {server.name}
                    {server.isDefault && (
                      <span className="ml-2 text-xs text-primary">(default)</span>
                    )}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {server.sshUser}@{server.ipAddress}:{server.sshPort} → {server.deployPath}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {server._count?.projects ?? 0} projects
                  </p>
                </div>
                <Button variant="ghost" size="icon" onClick={() => handleDelete(server.id)}>
                  <Trash2 className="h-4 w-4 text-destructive" />
                </Button>
              </CardContent>
            </Card>
          ))}
          {servers.length === 0 && (
            <Card>
              <CardContent className="py-8 text-center text-muted-foreground">
                No servers configured. Add your VPS to start deploying.
              </CardContent>
            </Card>
          )}
        </div>
      </DashboardShell>
    </AuthGuard>
  );
}
