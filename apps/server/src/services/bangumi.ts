import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { logger } from './logger.js';

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

export class BangumiService {
  private cache = new Map<string, CacheEntry<unknown>>();

  constructor(private imageCacheDir: string) {}

  private getCached<T>(key: string): T | null {
    const entry = this.cache.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.cache.delete(key);
      return null;
    }
    return entry.value as T;
  }

  private setCached<T>(key: string, value: T, ttlMs: number): T {
    this.cache.set(key, { value, expiresAt: Date.now() + ttlMs });
    return value;
  }

  private async fetchBgmJson<T>(url: string, init?: RequestInit, ttlMs = 10 * 60 * 1000): Promise<T> {
    const cacheKey = `${init?.method || 'GET'}:${url}:${typeof init?.body === 'string' ? init.body : ''}`;
    const cached = this.getCached<T>(cacheKey);
    if (cached !== null) return cached;

    const res = await fetch(url, {
      ...init,
      headers: {
        'User-Agent': 'KazumiWeb/1.0 (https://github.com/Predidit/Kazumi)',
        Accept: 'application/json',
        ...(init?.headers ?? {}),
      },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(`Bangumi API 请求失败 (${res.status}): ${txt.slice(0, 200)}`);
    }
    const data = (await res.json()) as T;
    return this.setCached(cacheKey, data, ttlMs);
  }

  async getCalendar() {
    return this.fetchBgmJson<unknown>('https://next.bgm.tv/p1/calendar', undefined, 60 * 60 * 1000);
  }

  async getTrending(limit = 24, offset = 0) {
    return this.fetchBgmJson<unknown>(
      `https://next.bgm.tv/p1/trending/subjects?type=2&limit=${limit}&offset=${offset}`,
      undefined,
      15 * 60 * 1000,
    );
  }

  async searchSubjects(params: {
    keyword?: string;
    tag?: string;
    airDate?: string[];
    sort?: string;
    limit?: number;
    offset?: number;
  }) {
    const limit = params.limit ?? 24;
    const offset = params.offset ?? 0;
    const filter: Record<string, unknown> = { type: [2] };
    if (params.tag) filter.tag = [params.tag];
    if (params.airDate && params.airDate.length > 0) filter.air_date = params.airDate;

    const body: Record<string, unknown> = {
      sort: params.sort || 'heat',
      filter,
    };
    if (params.keyword) {
      body.keyword = params.keyword;
    }

    return this.fetchBgmJson<unknown>(
      `https://api.bgm.tv/v0/search/subjects?limit=${limit}&offset=${offset}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      },
      15 * 60 * 1000,
    );
  }

  async getSubject(id: number) {
    return this.fetchBgmJson<unknown>(`https://api.bgm.tv/v0/subjects/${id}`, undefined, 30 * 60 * 1000);
  }

  async getSubjectRelations(id: number) {
    return this.fetchBgmJson<unknown>(`https://api.bgm.tv/v0/subjects/${id}/subjects`, undefined, 60 * 60 * 1000);
  }

  async getSubjectCharacters(id: number) {
    return this.fetchBgmJson<unknown>(`https://api.bgm.tv/v0/subjects/${id}/characters`, undefined, 60 * 60 * 1000);
  }

  async getSubjectPersons(id: number) {
    return this.fetchBgmJson<unknown>(`https://api.bgm.tv/v0/subjects/${id}/persons`, undefined, 60 * 60 * 1000);
  }

  async getSubjectEpisodes(id: number, limit = 100, offset = 0) {
    return this.fetchBgmJson<unknown>(
      `https://api.bgm.tv/v0/episodes?subject_id=${id}&type=0&limit=${limit}&offset=${offset}`,
      undefined,
      30 * 60 * 1000,
    );
  }

  async getSubjectComments(id: number, limit = 20, offset = 0) {
    return this.fetchBgmJson<unknown>(
      `https://next.bgm.tv/p1/subjects/${id}/comments?limit=${limit}&offset=${offset}`,
      undefined,
      10 * 60 * 1000,
    );
  }

  async getEpisodeComments(episodeId: number) {
    return this.fetchBgmJson<unknown>(
      `https://next.bgm.tv/p1/episodes/${episodeId}/comments`,
      undefined,
      10 * 60 * 1000,
    );
  }

  async proxyImage(rawUrl: string): Promise<{ buffer: Buffer; contentType: string }> {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('Invalid image URL protocol');
    }

    await fs.mkdir(this.imageCacheDir, { recursive: true });
    const hash = crypto.createHash('sha256').update(rawUrl).digest('hex');
    const cachePath = path.join(this.imageCacheDir, hash);
    const metaPath = `${cachePath}.json`;

    try {
      const [buf, metaRaw] = await Promise.all([
        fs.readFile(cachePath),
        fs.readFile(metaPath, 'utf8'),
      ]);
      const meta = JSON.parse(metaRaw) as { contentType: string };
      return { buffer: buf, contentType: meta.contentType || 'image/jpeg' };
    } catch {
      // Cache miss
    }

    const res = await fetch(rawUrl, {
      headers: {
        'User-Agent': 'KazumiWeb/1.0',
        Referer: 'https://bgm.tv/',
      },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      throw new Error(`Image fetch failed (${res.status})`);
    }
    const contentType = res.headers.get('content-type') || 'image/jpeg';
    const buffer = Buffer.from(await res.arrayBuffer());

    Promise.all([
      fs.writeFile(cachePath, buffer),
      fs.writeFile(metaPath, JSON.stringify({ contentType })),
    ]).catch((err) => {
      logger.warn('BangumiImageCache', `Failed to write cache: ${(err as Error).message}`);
    });

    return { buffer, contentType };
  }
}
