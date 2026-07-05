import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, "../.env") });

export const config = {
  port: parseInt(process.env.PORT ?? "4000", 10),
  host: process.env.HOST ?? "0.0.0.0",
  jwtSecret: process.env.JWT_SECRET ?? "dev-secret-change-me",
  encryptionKey: process.env.ENCRYPTION_KEY ?? "dev-encryption-key-32-chars!!",
  defaultDeployPath: process.env.DEFAULT_DEPLOY_PATH ?? "/var/www/projects",
  nginxSitesPath: process.env.NGINX_SITES_PATH ?? "/etc/nginx/sites-available",
  nginxSitesEnabled: process.env.NGINX_SITES_ENABLED ?? "/etc/nginx/sites-enabled",
  pm2EcosystemPath: process.env.PM2_ECOSYSTEM_PATH ?? "/var/www/.pushpilot",
  corsOrigin: process.env.CORS_ORIGIN ?? "http://localhost:3000",
  basePort: 3001,
  maxReleases: 10,
};
