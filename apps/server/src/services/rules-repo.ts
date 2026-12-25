import {
  API_LEVEL,
  DEFAULT_OFFICIAL_REPO,
  compareVersions,
  normalizePlugin,
  normalizeRepoUrl,
  rewriteRepoUrl,
  type Plugin,
  type PluginCatalogItem,
} from '@kazumi/shared';
import type { KazumiDatabase } from '../db/database.js';
import { logger } from './logger.js';

interface RawCatalogItem {
  name: string;
  version: string;
  useNativePlayer?: boolean;
  author?: string;
  lastUpdate?: number;
}

interface CatalogCacheEntry {
  repoBase: string;
  items: RawCatalogItem[];
  expiresAt: number;
}

export class RulesRepoService {
  private cache: CatalogCacheEntry | null = null;
  private inflightCatalog: Promise<RawCatalogItem[]> | null = null;
  private cacheTtlMs = 5 * 60 * 1000;

  constructor(private db: KazumiDatabase) {}

  private getEffectiveRepo(): { repoBase: string; isCustom: boolean; mirrorType: 'ghProxy' | 'ghfast' | 'gitcode' | 'direct' } {
    const settings = this.db.getSettings();
    const custom = settings.customRepoUrl?.trim();
    if (custom) {
      return {
        repoBase: normalizeRepoUrl(custom),
        isCustom: true,
        mirrorType: 'direct',
      };
    }
    return {
      repoBase: DEFAULT_OFFICIAL_REPO,
      isCustom: false,
      mirrorType: settings.mirrorType || 'ghProxy',
    };
  }

  private async fetchRawJson<T>(rawUrl: string): Promise<T> {
    const { isCustom, mirrorType } = this.getEffectiveRepo();
    const effectiveUrl = rewriteRepoUrl(rawUrl, mirrorType, isCustom);
    logger.debug('RulesRepo', `Fetching ${effectiveUrl}`);
    const res = await fetch(effectiveUrl, {
      headers: {
        'User-Agent': 'KazumiWeb/1.0',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      throw new Error(`规则仓库请求失败 (${res.status}): ${effectiveUrl}`);
    }
    return (await res.json()) as T;
  }

  private async getRawCatalog(forceRefresh = false): Promise<RawCatalogItem[]> {
    const { repoBase } = this.getEffectiveRepo();
    const now = Date.now();
    if (!forceRefresh && this.cache && this.cache.repoBase === repoBase && this.cache.expiresAt > now) {
      return this.cache.items;
    }

    if (this.inflightCatalog) {
      return this.inflightCatalog;
    }

    this.inflightCatalog = (async () => {
      try {
        const indexUrl = `${repoBase}index.json`;
        const raw = await this.fetchRawJson<unknown>(indexUrl);
        if (!Array.isArray(raw)) {
          throw new Error('规则仓库 index.json 格式错误，应为数组');
        }
        const items = raw.filter(
          (item): item is RawCatalogItem =>
            Boolean(item && typeof item === 'object' && typeof (item as RawCatalogItem).name === 'string'),
        );
        this.cache = {
          repoBase,
          items,
          expiresAt: Date.now() + this.cacheTtlMs,
        };
        return items;
      } finally {
        this.inflightCatalog = null;
      }
    })();

    return this.inflightCatalog;
  }

  invalidateCache() {
    this.cache = null;
  }

  async getCatalog(forceRefresh = false): Promise<PluginCatalogItem[]> {
    const rawItems = await this.getRawCatalog(forceRefresh);
    const installed = this.db.listPlugins();
    const installedMap = new Map(installed.map((p) => [p.name.toLowerCase(), p]));

    return rawItems.map((item) => {
      const local = installedMap.get(item.name.toLowerCase());
      let status: PluginCatalogItem['status'] = 'install';
      if (local) {
        status = compareVersions(item.version, local.version) > 0 ? 'update' : 'installed';
      }
      return {
        name: item.name,
        version: item.version,
        useNativePlayer: item.useNativePlayer,
        author: item.author,
        lastUpdate: item.lastUpdate,
        status,
        installedVersion: local?.version,
      };
    });
  }

  async installPlugin(name: string): Promise<Plugin> {
    const { repoBase } = this.getEffectiveRepo();
    const ruleUrl = `${repoBase}${encodeURIComponent(name)}.json`;
    const raw = await this.fetchRawJson<unknown>(ruleUrl);
    const plugin = normalizePlugin(raw);

    if (plugin.name.toLowerCase() !== name.trim().toLowerCase()) {
      throw new Error(`规则校验失败：期望名称 "${name}"，实际返回 "${plugin.name}"`);
    }
    const apiLevel = Number.parseInt(plugin.api, 10);
    if (!Number.isFinite(apiLevel) || apiLevel > API_LEVEL) {
      throw new Error(`规则 API 等级 ${plugin.api} 超出支持上限 ${API_LEVEL}`);
    }

    const existing = this.db.getPlugin(plugin.name);
    if (existing && compareVersions(plugin.version, existing.version) < 0) {
      throw new Error(`拒绝降级安装：本地版本 ${existing.version} 高于远程版本 ${plugin.version}`);
    }

    this.db.upsertPlugin(plugin);
    logger.info('RulesRepo', `Installed/updated plugin ${plugin.name} v${plugin.version}`);
    return plugin;
  }

  async updateAllPlugins(): Promise<{ updated: string[]; failed: Array<{ name: string; error: string }> }> {
    const catalog = await this.getCatalog(true);
    const updatable = catalog.filter((item) => item.status === 'update');
    const updated: string[] = [];
    const failed: Array<{ name: string; error: string }> = [];

    // Concurrency limit = 4
    const queue = [...updatable];
    const workers = Array.from({ length: Math.min(4, queue.length) }, async () => {
      while (queue.length > 0) {
        const next = queue.shift();
        if (!next) break;
        try {
          await this.installPlugin(next.name);
          updated.push(next.name);
        } catch (err) {
          failed.push({ name: next.name, error: (err as Error).message });
        }
      }
    });

    await Promise.all(workers);
    return { updated, failed };
  }
}
