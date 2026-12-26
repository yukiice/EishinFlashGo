import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

function loadEnvIfPresent() {
  const envPath = path.resolve(process.cwd(), '.env');
  const rootEnvPath = path.resolve(process.cwd(), '../../.env');
  for (const candidate of [envPath, rootEnvPath]) {
    if (fs.existsSync(candidate)) {
      try {
        process.loadEnvFile(candidate);
        break;
      } catch {
        // Ignore malformed .env
      }
    }
  }
}

loadEnvIfPresent();

function resolveHomePath(raw: string): string {
  if (raw.startsWith('~/')) {
    return path.join(os.homedir(), raw.slice(2));
  }
  return path.resolve(raw);
}

export interface ServerConfig {
  host: string;
  accessPassword: string;
  port: number;
  dataDir: string;
  dbPath: string;
  imageCacheDir: string;
  dandanAppId: string;
  dandanAppKey: string;
  snifferTimeoutMs: number;
  playwrightExecutablePath: string;
}

export function getServerConfig(): ServerConfig {
  const rawDataDir = process.env.KAZUMI_DATA_DIR || '~/.kazumi-web';
  const dataDir = resolveHomePath(rawDataDir);
  return {
    host: process.env.HOST || '127.0.0.1',
    accessPassword: process.env.KAZUMI_ACCESS_PASSWORD || '',
    port: Number.parseInt(process.env.PORT || '3100', 10) || 3100,
    dataDir,
    dbPath: path.join(dataDir, 'data.db'),
    imageCacheDir: path.join(dataDir, 'image-cache'),
    dandanAppId: process.env.DANDANAPI_APPID || '',
    dandanAppKey: process.env.DANDANAPI_KEY || '',
    snifferTimeoutMs: Number.parseInt(process.env.SNIFFER_TIMEOUT_MS || '15000', 10) || 15000,
    playwrightExecutablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH || '',
  };
}
