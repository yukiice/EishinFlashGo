import type {
  AppSettings,
  BangumiCharacter,
  BangumiComment,
  BangumiEpisode,
  BangumiPerson,
  BangumiRelation,
  BangumiSubject,
  CalendarDay,
  CaptchaChallenge,
  CollectType,
  CollectionItem,
  DailyWatchStat,
  DanmakuEntry,
  DanmakuEpisodeOption,
  DanmakuMatchResult,
  DanmakuSearchAnime,
  DanmakuShieldRule,
  DanmakuShieldType,
  Plugin,
  PluginCatalogItem,
  PluginChaptersResponse,
  PluginSearchResponse,
  SearchItem,
  WatchHistoryItem,
  WatchProgressItem,
} from '@kazumi/shared';

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {
    ...(init?.headers as Record<string, string> | undefined),
  };
  if (init?.body && typeof init.body === 'string' && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(url, { ...init, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error((data as { error?: string }).error || `请求失败 (${res.status})`) as Error & {
      status?: number;
      payload?: unknown;
    };
    err.status = res.status;
    err.payload = data;
    throw err;
  }
  return data as T;
}

export function getProxyImageUrl(url?: string): string {
  if (!url) return '';
  if (url.startsWith('/') || url.startsWith('data:') || url.startsWith('blob:')) return url;
  return `/api/image?url=${encodeURIComponent(url)}`;
}

export const api = {
  // Health & Logs
  health: () =>
    requestJson<{ ok: boolean; pluginCount: number; activeSniffers: number; dandanConfigured: boolean }>(
      '/api/health',
    ),
  getLogs: (limit = 200) =>
    requestJson<{ logs: Array<{ id: number; timestamp: number; level: string; scope: string; message: string }> }>(
      `/api/logs?limit=${limit}`,
    ),
  clearLogs: () => requestJson<{ ok: boolean }>('/api/logs', { method: 'DELETE' }),

  // Settings
  getSettings: () => requestJson<{ settings: AppSettings }>('/api/settings'),
  patchSettings: (patch: Partial<AppSettings>) =>
    requestJson<{ settings: AppSettings }>('/api/settings', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  // Rules & Plugins
  getRulesCatalog: (refresh = false) =>
    requestJson<{ items: PluginCatalogItem[] }>(`/api/rules/catalog?refresh=${refresh ? '1' : '0'}`),
  listPlugins: () => requestJson<{ plugins: Plugin[] }>('/api/plugins'),
  installPlugin: (name: string) =>
    requestJson<{ plugin: Plugin }>('/api/plugins/install', {
      method: 'POST',
      body: JSON.stringify({ name }),
    }),
  updateAllPlugins: () =>
    requestJson<{ updated: string[]; failed: Array<{ name: string; error: string }> }>(
      '/api/plugins/update-all',
      { method: 'POST' },
    ),
  importPlugins: (content: string) =>
    requestJson<{ imported: string[]; count: number; rejected: Array<{ name?: string; reason: string }> }>(
      '/api/plugins/import',
      {
        method: 'POST',
        body: JSON.stringify({ content }),
      },
    ),
  savePlugin: (originalName: string, plugin: Plugin) =>
    requestJson<{ plugin: Plugin }>(`/api/plugins/${encodeURIComponent(originalName)}`, {
      method: 'PUT',
      body: JSON.stringify(plugin),
    }),
  deletePlugin: (name: string) =>
    requestJson<{ deleted: boolean }>(`/api/plugins/${encodeURIComponent(name)}`, {
      method: 'DELETE',
    }),
  bulkDeletePlugins: (names: string[]) =>
    requestJson<{ deleted: number }>('/api/plugins/bulk-delete', {
      method: 'POST',
      body: JSON.stringify({ names }),
    }),
  reorderPlugins: (names: string[]) =>
    requestJson<{ plugins: Plugin[] }>('/api/plugins/reorder', {
      method: 'PUT',
      body: JSON.stringify({ names }),
    }),

  // Rule execution
  searchPlugin: (name: string, keyword: string, trace = false) =>
    requestJson<PluginSearchResponse>(`/api/plugins/${encodeURIComponent(name)}/search`, {
      method: 'POST',
      body: JSON.stringify({ keyword, trace }),
    }),
  getChapters: (name: string, source: string, trace = false) =>
    requestJson<PluginChaptersResponse>(`/api/plugins/${encodeURIComponent(name)}/chapters`, {
      method: 'POST',
      body: JSON.stringify({ source, trace }),
    }),
  submitCaptcha: (sessionId: string, code: string) =>
    requestJson<{ items: SearchItem[]; pluginName: string }>(`/api/captcha/${sessionId}/submit`, {
      method: 'POST',
      body: JSON.stringify({ code }),
    }),

  // Bangumi
  getTrending: (limit = 24, offset = 0, signal?: AbortSignal) =>
    requestJson<{ data?: BangumiSubject[]; total?: number }>(
      `/api/bangumi/trending?limit=${limit}&offset=${offset}`,
      { signal },
    ),
  getPopular: (params: { tag?: string; sort?: string; limit?: number; offset?: number }, signal?: AbortSignal) => {
    const q = new URLSearchParams();
    if (params.tag) q.set('tag', params.tag);
    if (params.sort) q.set('sort', params.sort);
    q.set('limit', String(params.limit ?? 24));
    q.set('offset', String(params.offset ?? 0));
    return requestJson<{ data?: BangumiSubject[]; total?: number }>(`/api/bangumi/popular?${q.toString()}`, { signal });
  },
  getCalendar: () => requestJson<CalendarDay[]>('/api/bangumi/calendar'),
  searchBangumi: (params: {
    keyword?: string;
    tag?: string;
    airDate?: string[];
    sort?: string;
    limit?: number;
    offset?: number;
  }) =>
    requestJson<{ data?: BangumiSubject[]; total?: number }>('/api/bangumi/search', {
      method: 'POST',
      body: JSON.stringify(params),
    }),
  getSubject: (id: number) => requestJson<BangumiSubject>(`/api/bangumi/subjects/${id}`),
  getSubjectComments: (id: number, limit = 20, offset = 0) =>
    requestJson<{ data?: BangumiComment[]; list?: BangumiComment[]; total?: number }>(
      `/api/bangumi/subjects/${id}/comments?limit=${limit}&offset=${offset}`,
    ),
  getSubjectCharacters: (id: number) =>
    requestJson<BangumiCharacter[]>(`/api/bangumi/subjects/${id}/characters`),
  getSubjectStaff: (id: number) =>
    requestJson<BangumiPerson[]>(`/api/bangumi/subjects/${id}/staff`),
  getSubjectRelations: (id: number) =>
    requestJson<BangumiRelation[]>(`/api/bangumi/subjects/${id}/relations`),
  getSubjectEpisodes: (id: number) =>
    requestJson<{ data?: BangumiEpisode[] }>(`/api/bangumi/subjects/${id}/episodes`),
  getEpisodeComments: (episodeId: number) =>
    requestJson<{ data?: BangumiComment[]; list?: BangumiComment[] }>(
      `/api/bangumi/episodes/${episodeId}/comments`,
    ),

  // Trace.moe
  traceImage: (imageBase64: string) =>
    requestJson<{
      result: Array<{
        anilist?: { id?: number; title?: { native?: string; romaji?: string; english?: string } };
        filename: string;
        episode: number | string | null;
        from: number;
        similarity: number;
        image?: string;
      }>;
    }>('/api/trace', {
      method: 'POST',
      body: JSON.stringify({ imageBase64 }),
    }),

  // Danmaku
  matchDanmaku: (bgmId: number, episode: number, chConvert?: 0 | 1 | 2) => {
    const q = new URLSearchParams({ bgmId: String(bgmId), episode: String(episode) });
    if (chConvert !== undefined) q.set('chConvert', String(chConvert));
    return requestJson<DanmakuMatchResult>(`/api/danmaku/match?${q.toString()}`);
  },
  searchDanmakuAnime: (title: string) =>
    requestJson<{ animes: DanmakuSearchAnime[] }>(
      `/api/danmaku/search?title=${encodeURIComponent(title)}`,
    ),
  getDanmakuEpisodes: (bangumiId: number) =>
    requestJson<{ episodes: DanmakuEpisodeOption[] }>(`/api/danmaku/episodes/${bangumiId}`),
  getDanmakuComments: (episodeId: number, chConvert?: 0 | 1 | 2) =>
    requestJson<{ comments: DanmakuEntry[] }>(
      `/api/danmaku/comments/${episodeId}${chConvert !== undefined ? `?chConvert=${chConvert}` : ''}`,
    ),
  listDanmakuShields: () => requestJson<{ shields: DanmakuShieldRule[] }>('/api/danmaku/shields'),
  addDanmakuShield: (ruleType: DanmakuShieldType, pattern: string) =>
    requestJson<{ shield: DanmakuShieldRule }>('/api/danmaku/shields', {
      method: 'POST',
      body: JSON.stringify({ ruleType, pattern }),
    }),
  deleteDanmakuShield: (id: number) =>
    requestJson<{ deleted: boolean }>(`/api/danmaku/shields/${id}`, { method: 'DELETE' }),

  // Collections
  listCollections: (type?: CollectType) =>
    requestJson<{ collections: CollectionItem[] }>(
      `/api/collections${type ? `?type=${type}` : ''}`,
    ),
  upsertCollection: (bangumiId: number, collectType: CollectType, bangumi: BangumiSubject) =>
    requestJson<{ ok: boolean }>('/api/collections', {
      method: 'PUT',
      body: JSON.stringify({ bangumiId, collectType, bangumi }),
    }),
  deleteCollection: (bangumiId: number) =>
    requestJson<{ deleted: boolean }>(`/api/collections/${bangumiId}`, { method: 'DELETE' }),

  // History & Progress & Stats
  listHistory: () => requestJson<{ history: WatchHistoryItem[] }>('/api/history'),
  upsertHistory: (item: Omit<WatchHistoryItem, 'lastWatchTime'>) =>
    requestJson<{ ok: boolean }>('/api/history', {
      method: 'POST',
      body: JSON.stringify(item),
    }),
  deleteHistory: (historyKey: string) =>
    requestJson<{ deleted: boolean }>(`/api/history/${encodeURIComponent(historyKey)}`, {
      method: 'DELETE',
    }),
  clearHistory: () => requestJson<{ ok: boolean }>('/api/history', { method: 'DELETE' }),
  getHistoryProgress: (historyKey: string) =>
    requestJson<{ progress: WatchProgressItem[] }>(
      `/api/history/${encodeURIComponent(historyKey)}/progress`,
    ),
  upsertProgress: (payload: {
    historyKey: string;
    episode: number;
    road: number;
    progressMs: number;
    durationMs: number;
    watchedDeltaSeconds?: number;
  }) =>
    requestJson<{ ok: boolean }>('/api/history/progress', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  getWeeklyStats: () => requestJson<{ stats: DailyWatchStat[] }>('/api/stats/weekly'),

  // Search history
  listSearchHistory: () => requestJson<{ keywords: string[] }>('/api/search-history'),
  addSearchHistory: (keyword: string) =>
    requestJson<{ keywords: string[] }>('/api/search-history', {
      method: 'POST',
      body: JSON.stringify({ keyword }),
    }),
  clearSearchHistory: () => requestJson<{ ok: boolean }>('/api/search-history', { method: 'DELETE' }),
};

export type SseSearchEvent =
  | { event: 'init'; data: { total: number; plugins: string[] } }
  | {
      event: 'plugin_result';
      data: {
        pluginName: string;
        status: 'ok' | 'error' | 'captcha';
        items: SearchItem[];
        error?: string;
        challenge?: CaptchaChallenge;
      };
    }
  | { event: 'done'; data: { total: number } };

export async function streamSearchAllPlugins(
  keyword: string,
  onEvent: (ev: SseSearchEvent) => void,
  signal?: AbortSignal,
  pluginNames?: string[],
): Promise<void> {
  const res = await fetch('/api/plugins/search-all?stream=1', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
    },
    body: JSON.stringify({ keyword, pluginNames }),
    signal,
  });

  if (!res.ok || !res.body) {
    throw new Error(`并发搜索失败 (${res.status})`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const chunks = buffer.split('\n\n');
    buffer = chunks.pop() ?? '';

    for (const chunk of chunks) {
      let eventName = 'message';
      let dataStr = '';
      for (const line of chunk.split('\n')) {
        if (line.startsWith('event:')) {
          eventName = line.slice(6).trim();
        } else if (line.startsWith('data:')) {
          dataStr += line.slice(5).trim();
        }
      }
      if (dataStr) {
        try {
          onEvent({ event: eventName as SseSearchEvent['event'], data: JSON.parse(dataStr) } as SseSearchEvent);
        } catch {
          // ignore malformed SSE chunk
        }
      }
    }
  }
}
