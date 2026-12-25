import crypto from 'node:crypto';
import {
  parseDanmakuList,
  type DanmakuEpisodeOption,
  type DanmakuMatchResult,
  type DanmakuSearchAnime,
} from '@kazumi/shared';

const DANDAN_BASE = 'https://api.dandanplay.net';

export function generateDandanSignature(
  appId: string,
  appSecret: string,
  timestampSeconds: number,
  pathname: string,
): string {
  const raw = `${appId}${timestampSeconds}${pathname}${appSecret}`;
  return crypto.createHash('sha256').update(raw, 'utf8').digest('base64');
}

export class DanmakuService {
  constructor(
    private appId: string,
    private appSecret: string,
  ) {}

  isConfigured(): boolean {
    return Boolean(this.appId.trim() && this.appSecret.trim());
  }

  private async fetchDandan<T>(pathnameWithQuery: string): Promise<T> {
    const url = new URL(pathnameWithQuery, DANDAN_BASE);
    const timestamp = Math.floor(Date.now() / 1000);
    const headers: Record<string, string> = {
      'User-Agent': 'KazumiWeb/1.0',
      Accept: 'application/json',
    };

    if (this.isConfigured()) {
      headers['X-Auth'] = '1';
      headers['X-AppId'] = this.appId;
      headers['X-Timestamp'] = String(timestamp);
      headers['X-Signature'] = generateDandanSignature(
        this.appId,
        this.appSecret,
        timestamp,
        url.pathname,
      );
    }

    const res = await fetch(url.toString(), {
      headers,
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      throw new Error(`DanDanPlay API 请求失败 (${res.status})`);
    }
    return (await res.json()) as T;
  }

  async matchByBangumiId(
    bgmId: number,
    episode: number,
    chConvert: 0 | 1 | 2 = 0,
  ): Promise<DanmakuMatchResult> {
    if (!this.isConfigured()) {
      return {
        matched: false,
        comments: [],
        warning: '未配置 DANDANAPI_APPID / DANDANAPI_KEY，可在播放页手动导入本地 XML 弹幕或在 .env 配置开发者凭证',
      };
    }

    try {
      const mapping = await this.fetchDandan<{
        bangumi?: {
          animeId?: number;
          episodes?: Array<{ episodeId: number; episodeTitle: string; episodeNumber?: string }>;
        };
      }>(`/api/v2/bangumi/bgmtv/${bgmId}`);

      const dandanId = mapping?.bangumi?.animeId;
      if (!dandanId) {
        return { matched: false, comments: [] };
      }

      const eps = mapping.bangumi?.episodes ?? [];
      const matchedEp =
        eps.find((e) => Number.parseInt(e.episodeNumber || '', 10) === episode) ??
        eps[episode - 1];

      const epId = matchedEp
        ? matchedEp.episodeId
        : Number.parseInt(`${dandanId}${String(episode).padStart(4, '0')}`, 10);

      const commentRes = await this.fetchDandan<{
        comments?: Array<{ p?: string; m?: string }>;
      }>(`/api/v2/comment/${epId}?withRelated=true&chConvert=${chConvert}`);

      return {
        matched: true,
        dandanBangumiId: dandanId,
        episodeId: epId,
        episodeTitle: matchedEp?.episodeTitle,
        comments: parseDanmakuList(commentRes.comments ?? []),
      };
    } catch (err) {
      return {
        matched: false,
        comments: [],
        warning: (err as Error).message,
      };
    }
  }

  async searchAnime(title: string): Promise<DanmakuSearchAnime[]> {
    if (!this.isConfigured()) {
      return [];
    }
    const res = await this.fetchDandan<{
      animes?: Array<{
        animeId: number;
        animeTitle: string;
        type?: string;
        typeDescription?: string;
        imageUrl?: string;
        episodes?: unknown[];
      }>;
    }>(`/api/v2/search/episodes?anime=${encodeURIComponent(title)}&v2=true`);

    return (res.animes ?? []).map((a) => ({
      animeId: a.animeId,
      animeTitle: a.animeTitle,
      type: a.type,
      typeDescription: a.typeDescription,
      imageUrl: a.imageUrl,
      episodeCount: a.episodes?.length,
    }));
  }

  async getBangumiEpisodes(dandanId: number): Promise<DanmakuEpisodeOption[]> {
    if (!this.isConfigured()) {
      return [];
    }
    const res = await this.fetchDandan<{
      bangumi?: {
        episodes?: Array<{ episodeId: number; episodeTitle: string }>;
      };
    }>(`/api/v2/bangumi/${dandanId}`);
    return (res.bangumi?.episodes ?? []).map((e) => ({
      episodeId: e.episodeId,
      episodeTitle: e.episodeTitle,
    }));
  }

  async getComments(episodeId: number, chConvert: 0 | 1 | 2 = 0) {
    if (!this.isConfigured()) {
      return [];
    }
    const res = await this.fetchDandan<{
      comments?: Array<{ p?: string; m?: string }>;
    }>(`/api/v2/comment/${episodeId}?withRelated=true&chConvert=${chConvert}`);
    return parseDanmakuList(res.comments ?? []);
  }
}
