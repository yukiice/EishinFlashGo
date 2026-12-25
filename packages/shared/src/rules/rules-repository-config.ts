import type { RuleMirrorType } from '../schemas/plugin.js';

export const API_LEVEL = 10;
export const DEFAULT_OFFICIAL_REPO = 'https://raw.githubusercontent.com/Predidit/KazumiRules/main/';
export const GITCODE_MIRROR_BASE = 'https://raw.gitcode.com/gh_mirrors/ka/KazumiRules/raw/main/';

export function normalizeRepoUrl(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new Error('仓库地址不能为空');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('仓库地址格式无效，请提供合法的 HTTP/HTTPS URL');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('仓库地址必须使用 http 或 https 协议');
  }

  if (parsed.username || parsed.password) {
    throw new Error('仓库地址不能包含用户信息 (userInfo)');
  }

  if (parsed.search || parsed.hash) {
    throw new Error('仓库地址不能包含 query 参数或 fragment (#)');
  }

  const host = parsed.hostname.toLowerCase();
  if (host === 'github.com' || host === 'www.github.com') {
    throw new Error('请使用 raw.githubusercontent.com 地址，不能直接填写 github.com 网页地址');
  }

  let pathname = parsed.pathname || '/';
  if (pathname.toLowerCase().endsWith('/index.json')) {
    pathname = pathname.slice(0, -'index.json'.length);
  } else if (pathname.toLowerCase() === 'index.json') {
    pathname = '/';
  } else if (!pathname.endsWith('/')) {
    const lastSegment = pathname.split('/').pop() ?? '';
    if (lastSegment.includes('.')) {
      throw new Error('仓库地址必须是目录路径（以 / 结尾或末段不含文件名后缀）');
    }
    pathname = `${pathname}/`;
  }

  return `${parsed.origin}${pathname}`;
}

export function rewriteRepoUrl(
  rawUrl: string,
  mirrorType: RuleMirrorType,
  isCustomRepo = false,
): string {
  if (isCustomRepo || mirrorType === 'direct') {
    return rawUrl;
  }

  switch (mirrorType) {
    case 'ghProxy':
      return `https://gh-proxy.org/${rawUrl}`;
    case 'ghfast':
      return `https://ghfast.top/${rawUrl}`;
    case 'gitcode': {
      if (rawUrl.startsWith(DEFAULT_OFFICIAL_REPO)) {
        const relative = rawUrl.slice(DEFAULT_OFFICIAL_REPO.length);
        return `${GITCODE_MIRROR_BASE}${relative}`;
      }
      return rawUrl;
    }
    default:
      return rawUrl;
  }
}

export function compareVersions(a: string, b: string): -1 | 0 | 1 {
  const partsA = String(a)
    .trim()
    .split(/[^0-9a-zA-Z]+/)
    .filter(Boolean);
  const partsB = String(b)
    .trim()
    .split(/[^0-9a-zA-Z]+/)
    .filter(Boolean);
  const maxLen = Math.max(partsA.length, partsB.length);

  for (let i = 0; i < maxLen; i++) {
    const segA = partsA[i] ?? '0';
    const segB = partsB[i] ?? '0';
    const numA = /^\d+$/.test(segA) ? Number(segA) : NaN;
    const numB = /^\d+$/.test(segB) ? Number(segB) : NaN;

    if (!Number.isNaN(numA) && !Number.isNaN(numB)) {
      if (numA > numB) return 1;
      if (numA < numB) return -1;
    } else {
      const cmp = segA.localeCompare(segB);
      if (cmp > 0) return 1;
      if (cmp < 0) return -1;
    }
  }
  return 0;
}
