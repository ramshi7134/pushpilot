import type { Server } from "@prisma/client";
import { execOnServer } from "./ssh.service.js";
import { config } from "../config/index.js";
import { shellEscape } from "./pm2.service.js";

export async function generateNginxConfig(
  server: Server,
  domain: string,
  port: number,
  projectSlug: string
): Promise<string> {
  const configName = `pushpilot-${projectSlug}`;
  const configPath = `${config.nginxSitesPath}/${configName}`;
  const enabledPath = `${config.nginxSitesEnabled}/${configName}`;

  const nginxConfig = `server {
    listen 80;
    server_name ${domain};

    client_max_body_size 50M;

    location / {
        proxy_pass http://127.0.0.1:${port};
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
        proxy_read_timeout 86400;
    }
}
`;

  const writeCmd = [
    `mkdir -p ${shellEscape(config.nginxSitesPath)}`,
    `mkdir -p ${shellEscape(config.nginxSitesEnabled)}`,
    `cat > ${shellEscape(configPath)} << 'NGINX_EOF'\n${nginxConfig}NGINX_EOF`,
    `ln -sf ${shellEscape(configPath)} ${shellEscape(enabledPath)}`,
    "nginx -t",
    "systemctl reload nginx || nginx -s reload",
  ].join(" && ");

  const result = await execOnServer(server, writeCmd);
  return result.stdout + result.stderr;
}

export async function removeNginxConfig(server: Server, projectSlug: string): Promise<void> {
  const configName = `pushpilot-${projectSlug}`;
  const configPath = `${config.nginxSitesPath}/${configName}`;
  const enabledPath = `${config.nginxSitesEnabled}/${configName}`;

  await execOnServer(
    server,
    `rm -f ${shellEscape(enabledPath)} ${shellEscape(configPath)} && (nginx -t && systemctl reload nginx || nginx -s reload) 2>/dev/null || true`
  );
}

export async function healthCheck(
  server: Server,
  domain: string,
  port: number
): Promise<{ ok: boolean; statusCode?: number; error?: string }> {
  const target = domain ? `http://${domain}` : `http://127.0.0.1:${port}`;
  const result = await execOnServer(
    server,
    `curl -s -o /dev/null -w '%{http_code}' --max-time 10 ${shellEscape(target)} || echo "000"`
  );

  const statusCode = parseInt(result.stdout.trim(), 10);
  if (statusCode >= 200 && statusCode < 400) {
    return { ok: true, statusCode };
  }
  return { ok: false, statusCode, error: `Health check failed with status ${statusCode}` };
}
