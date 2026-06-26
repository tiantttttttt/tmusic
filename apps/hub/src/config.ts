import { config as loadEnv } from 'dotenv';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';

const hubRoot = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(hubRoot, '../..');

loadEnv({ path: join(projectRoot, '.env') });

/** 从环境变量读取 Hub 配置；首次启动自动生成 LOCAL_TOKEN */
export interface AppConfig {
  host: string;
  port: number;
  localToken: string;
  dataDir: string;
  dbPath: string;
  musicApiBase: string;
  defaultPlaylistIds: string[];
  llm: {
    mode: 'api' | 'cli';
    provider: string;
    model: string;
    apiKey: string;
    baseUrl: string;
  };
  isProduction: boolean;
}

function ensureLocalToken(projectRoot: string): string {
  let token = process.env.LOCAL_TOKEN?.trim();
  if (token) return token;

  token = randomUUID();
  const envPath = join(projectRoot, '.env');
  const line = `LOCAL_TOKEN=${token}\n`;

  if (existsSync(envPath)) {
    const content = readFileSync(envPath, 'utf-8');
    if (!content.includes('LOCAL_TOKEN=')) {
      writeFileSync(envPath, content + line);
    } else {
      writeFileSync(envPath, content.replace(/LOCAL_TOKEN=.*/m, `LOCAL_TOKEN=${token}`));
    }
  } else {
    writeFileSync(envPath, line);
  }

  console.warn('[config] 已生成 LOCAL_TOKEN 并写入 .env，请在 PWA Settings 中配置');
  return token;
}

export function loadConfig(): AppConfig {
  const dataDir = resolve(projectRoot, process.env.DATA_DIR ?? './data');
  return {
    host: process.env.HOST ?? '127.0.0.1',
    port: Number(process.env.PORT ?? 3000),
    localToken: ensureLocalToken(projectRoot),
    dataDir,
    dbPath: resolve(projectRoot, process.env.DB_PATH ?? './data/state.db'),
    musicApiBase: process.env.MUSIC_API_BASE ?? 'http://127.0.0.1:3001',
    defaultPlaylistIds: (process.env.DEFAULT_PLAYLIST_IDS ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    llm: {
      mode: (process.env.LLM_MODE as 'api' | 'cli') ?? 'api',
      provider: process.env.LLM_PROVIDER ?? 'deepseek',
      model: process.env.LLM_MODEL ?? 'deepseek-chat',
      apiKey: process.env.LLM_API_KEY ?? '',
      baseUrl: process.env.LLM_BASE_URL ?? 'https://api.deepseek.com/v1',
    },
    isProduction: process.env.NODE_ENV === 'production',
  };
}

export { projectRoot };
