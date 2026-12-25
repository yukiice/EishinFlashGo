import type { Plugin } from '../schemas/plugin.js';
import { API_LEVEL } from './rules-repository-config.js';

export interface ParsedPluginImportResult {
  plugins: Plugin[];
  rejected: Array<{ name?: string; reason: string }>;
}

function utf8ToBase64(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  if (typeof btoa === 'function') {
    return btoa(binary);
  }
  return Buffer.from(bytes).toString('base64');
}

function base64ToUtf8(b64: string): string {
  const normalized = b64
    .replace(/\s+/g, '')
    .replace(/-/g, '+')
    .replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + '='.repeat(padLen);

  if (typeof atob === 'function') {
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  }
  return Buffer.from(padded, 'base64').toString('utf8');
}

export function encodeKazumiLink(plugin: Plugin): string {
  const json = JSON.stringify(plugin);
  return `kazumi://${utf8ToBase64(json)}`;
}

export function decodeKazumiLink(link: string): unknown {
  let raw = link.trim();
  if (raw.toLowerCase().startsWith('kazumi://')) {
    raw = raw.slice('kazumi://'.length);
  }
  // Handle URL-encoded base64 payloads if pasted from chat/web links
  if (raw.includes('%')) {
    try {
      raw = decodeURIComponent(raw);
    } catch {
      // keep raw if malformed percent encoding
    }
  }
  const decoded = base64ToUtf8(raw);
  return JSON.parse(decoded);
}

export function normalizePlugin(raw: unknown): Plugin {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('规则格式无效：必须是 JSON 对象');
  }
  const obj = raw as Record<string, unknown>;
  const name = typeof obj.name === 'string' ? obj.name.trim() : '';
  if (!name) {
    throw new Error('规则缺少必填字段 name');
  }

  const apiStr = String(obj.api ?? '1').trim();
  const apiNum = Number.parseInt(apiStr, 10);
  if (!Number.isFinite(apiNum) || apiNum > API_LEVEL) {
    throw new Error(`规则 "${name}" 的 api 等级 (${apiStr}) 高于当前支持的最高等级 (${API_LEVEL})`);
  }

  return {
    api: apiStr,
    type: typeof obj.type === 'string' && obj.type.trim() ? obj.type.trim() : 'anime',
    name,
    version: typeof obj.version === 'string' && obj.version.trim() ? obj.version.trim() : '1.0',
    muliSources: Boolean(obj.muliSources ?? true),
    useWebview: Boolean(obj.useWebview ?? true),
    useNativePlayer: Boolean(obj.useNativePlayer ?? true),
    usePost: Boolean(obj.usePost ?? false),
    useLegacyParser: Boolean(obj.useLegacyParser ?? false),
    adBlocker: Boolean(obj.adBlocker ?? false),
    userAgent: typeof obj.userAgent === 'string' ? obj.userAgent : '',
    referer: typeof obj.referer === 'string' ? obj.referer : '',
    baseURL: typeof obj.baseURL === 'string' ? obj.baseURL.trim() : '',
    searchURL: typeof obj.searchURL === 'string' ? obj.searchURL.trim() : '',
    searchList: typeof obj.searchList === 'string' ? obj.searchList : '',
    searchName: typeof obj.searchName === 'string' ? obj.searchName : '',
    searchResult: typeof obj.searchResult === 'string' ? obj.searchResult : '',
    chapterRoads: typeof obj.chapterRoads === 'string' ? obj.chapterRoads : '',
    chapterResult: typeof obj.chapterResult === 'string' ? obj.chapterResult : '',
    searchMode: obj.searchMode === 'api' ? 'api' : obj.searchMode === 'xpath' ? 'xpath' : undefined,
    chapterMode: obj.chapterMode === 'api' ? 'api' : obj.chapterMode === 'xpath' ? 'xpath' : undefined,
    searchApiConfig:
      obj.searchApiConfig && typeof obj.searchApiConfig === 'object'
        ? (obj.searchApiConfig as Plugin['searchApiConfig'])
        : undefined,
    chapterApiConfig:
      obj.chapterApiConfig && typeof obj.chapterApiConfig === 'object'
        ? (obj.chapterApiConfig as Plugin['chapterApiConfig'])
        : undefined,
    antiCrawlerConfig:
      obj.antiCrawlerConfig && typeof obj.antiCrawlerConfig === 'object'
        ? (obj.antiCrawlerConfig as Plugin['antiCrawlerConfig'])
        : undefined,
  };
}

export function parsePluginImportContent(content: string): ParsedPluginImportResult {
  const trimmed = content.trim();
  const candidates: unknown[] = [];
  const rejected: Array<{ name?: string; reason: string }> = [];

  if (!trimmed) {
    return { plugins: [], rejected: [{ reason: '导入内容为空' }] };
  }

  // Try direct JSON parse first (object or array)
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        candidates.push(...parsed);
      } else {
        candidates.push(parsed);
      }
    } catch (err) {
      rejected.push({ reason: `JSON 解析失败: ${(err as Error).message}` });
    }
  } else {
    // Extract one or more kazumi:// links from mixed text (allowing whitespace/line breaks inside base64 if single link)
    const linkMatches = trimmed.match(/kazumi:\/\/[A-Za-z0-9\-_+/=%\s]+?(?=(?:kazumi:\/\/|\n\s*\n|$|[^\w\-_+/=%\s]))/gi);
    if (linkMatches && linkMatches.length > 0) {
      // Also handle clean split by kazumi:// when whitespace is inside a link or multiple links on lines
      const chunks = trimmed
        .split(/(?=kazumi:\/\/)/gi)
        .map((c) => c.trim())
        .filter((c) => c.toLowerCase().startsWith('kazumi://'));

      for (const chunk of chunks) {
        // Extract base64-like characters (stopping at obvious non-link trailing prose after a newline)
        const match = chunk.match(/^kazumi:\/\/([A-Za-z0-9\-_+/=%\r\n ]+)/i);
        const rawToken = match ? `kazumi://${match[1]}` : chunk;
        try {
          const decoded = decodeKazumiLink(rawToken);
          if (Array.isArray(decoded)) {
            candidates.push(...decoded);
          } else {
            candidates.push(decoded);
          }
        } catch (err) {
          rejected.push({ reason: `kazumi:// 链接解析失败: ${(err as Error).message}` });
        }
      }
    } else {
      rejected.push({ reason: '未检测到合法的 JSON 或 kazumi:// 分享链接' });
    }
  }

  const dedupMap = new Map<string, Plugin>();
  for (const item of candidates) {
    try {
      const plugin = normalizePlugin(item);
      dedupMap.set(plugin.name.toLowerCase(), plugin);
    } catch (err) {
      const maybeName =
        item && typeof item === 'object' && typeof (item as Record<string, unknown>).name === 'string'
          ? ((item as Record<string, unknown>).name as string)
          : undefined;
      rejected.push({ name: maybeName, reason: (err as Error).message });
    }
  }

  return {
    plugins: Array.from(dedupMap.values()),
    rejected,
  };
}

export function normalizeEpisodeUrl(baseURL: string, source: string): string {
  const src = source.trim();
  if (!src) return '';
  if (/^https?:\/\//i.test(src)) {
    return src;
  }
  const base = baseURL.trim();
  if (!base) return src;
  try {
    return new URL(src, base.endsWith('/') ? base : `${base}/`).toString();
  } catch {
    if (src.startsWith('//')) {
      const proto = base.startsWith('https:') ? 'https:' : 'http:';
      return `${proto}${src}`;
    }
    const cleanBase = base.replace(/\/+$/, '');
    const cleanSrc = src.startsWith('/') ? src : `/${src}`;
    return `${cleanBase}${cleanSrc}`;
  }
}
