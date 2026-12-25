import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { rewriteM3u8Playlist } from '@kazumi/shared';

export interface StreamSession {
  id: string;
  targetUrl: string;
  format: 'hls' | 'mp4';
  cachedPlaylistBody?: string;
  referer: string;
  userAgent: string;
  adBlocker: boolean;
  createdAt: number;
}

export interface UpstreamResponseData {
  status: number;
  headers: Record<string, string>;
  body: Buffer | Readable;
}

export class StreamProxyService {
  private sessions = new Map<string, StreamSession>();
  private ttlMs = 4 * 60 * 60 * 1000;
  private hmacSecret = crypto.randomBytes(32);

  registerSession(input: Omit<StreamSession, 'id' | 'createdAt'>): StreamSession {
    this.cleanupExpired();
    const id = crypto.randomUUID();
    const session: StreamSession = {
      ...input,
      id,
      createdAt: Date.now(),
    };
    this.sessions.set(id, session);
    return session;
  }

  getSession(streamId: string): StreamSession | null {
    this.cleanupExpired();
    return this.sessions.get(streamId) ?? null;
  }

  private cleanupExpired() {
    const now = Date.now();
    for (const [id, s] of this.sessions.entries()) {
      if (now - s.createdAt > this.ttlMs) {
        this.sessions.delete(id);
      }
    }
  }

  signUrl(streamId: string, targetUrl: string): string {
    return crypto
      .createHmac('sha256', this.hmacSecret)
      .update(`${streamId}:${targetUrl}`)
      .digest('hex')
      .slice(0, 24);
  }

  verifySignedUrl(streamId: string, targetUrl: string, sig: string): boolean {
    if (!sig || !targetUrl) return false;
    const expected = this.signUrl(streamId, targetUrl);
    const bufA = Buffer.from(expected);
    const bufB = Buffer.from(sig);
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
  }

  private buildProxyUri(streamId: string, routeType: 'playlist' | 'seg', targetUrl: string): string {
    const sig = this.signUrl(streamId, targetUrl);
    return `/api/stream/${streamId}/${routeType}?u=${encodeURIComponent(targetUrl)}&sig=${sig}`;
  }

  private buildUpstreamHeaders(session: StreamSession, rangeHeader?: string): Record<string, string> {
    const headers: Record<string, string> = {
      'User-Agent': session.userAgent,
      Accept: '*/*',
    };
    if (session.referer) {
      headers.Referer = session.referer;
    }
    if (rangeHeader) {
      headers.Range = rangeHeader;
    }
    return headers;
  }

  async getIndexM3u8(streamId: string): Promise<string> {
    const session = this.getSession(streamId);
    if (!session) {
      throw Object.assign(new Error('Stream session not found'), { statusCode: 404 });
    }

    let rawM3u8 = session.cachedPlaylistBody;
    if (!rawM3u8) {
      const res = await fetch(session.targetUrl, {
        headers: this.buildUpstreamHeaders(session),
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) {
        throw Object.assign(new Error(`Upstream m3u8 returned ${res.status}`), { statusCode: 502 });
      }
      rawM3u8 = await res.text();
    }

    return rewriteM3u8Playlist(rawM3u8, {
      baseUrl: session.targetUrl,
      enableAdFilter: session.adBlocker,
      wrapPlaylistUri: (abs) => this.buildProxyUri(streamId, 'playlist', abs),
      wrapSegmentUri: (abs) => this.buildProxyUri(streamId, 'seg', abs),
    });
  }

  async getSubPlaylist(streamId: string, targetUrl: string, sig: string): Promise<string> {
    const session = this.getSession(streamId);
    if (!session) {
      throw Object.assign(new Error('Stream session not found'), { statusCode: 404 });
    }
    if (!this.verifySignedUrl(streamId, targetUrl, sig)) {
      throw Object.assign(new Error('Invalid or tampered stream signature'), { statusCode: 403 });
    }

    const res = await fetch(targetUrl, {
      headers: this.buildUpstreamHeaders(session),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      throw Object.assign(new Error(`Upstream playlist returned ${res.status}`), { statusCode: 502 });
    }
    const rawM3u8 = await res.text();
    return rewriteM3u8Playlist(rawM3u8, {
      baseUrl: targetUrl,
      enableAdFilter: session.adBlocker,
      wrapPlaylistUri: (abs) => this.buildProxyUri(streamId, 'playlist', abs),
      wrapSegmentUri: (abs) => this.buildProxyUri(streamId, 'seg', abs),
    });
  }

  async fetchSegmentOrMedia(
    streamId: string,
    targetUrl: string,
    sig: string | null,
    rangeHeader?: string,
    isDirectMedia = false,
    clientSignal?: AbortSignal,
  ): Promise<UpstreamResponseData> {
    const session = this.getSession(streamId);
    if (!session) {
      throw Object.assign(new Error('Stream session not found'), { statusCode: 404 });
    }
    if (!isDirectMedia) {
      if (!sig || !this.verifySignedUrl(streamId, targetUrl, sig)) {
        throw Object.assign(new Error('Invalid or tampered stream signature'), { statusCode: 403 });
      }
    }

    const upstreamRes = await fetch(targetUrl, {
      headers: this.buildUpstreamHeaders(session, rangeHeader),
      signal: isDirectMedia ? clientSignal : AbortSignal.timeout(30000),
    });

    const outHeaders: Record<string, string> = {};
    const passHeaderKeys = ['content-type', 'content-range', 'accept-ranges', 'content-length', 'cache-control'];
    for (const k of passHeaderKeys) {
      const val = upstreamRes.headers.get(k);
      if (val) {
        outHeaders[k] = val;
      }
    }

    if (!outHeaders['accept-ranges']) {
      outHeaders['accept-ranges'] = 'bytes';
    }

    // Stream large MP4 media directly without buffering entire file in RAM
    if (isDirectMedia && upstreamRes.body) {
      if (!outHeaders['content-type']) {
        outHeaders['content-type'] = 'video/mp4';
      }
      return {
        status: upstreamRes.status,
        headers: outHeaders,
        body: Readable.fromWeb(upstreamRes.body as unknown as import('node:stream/web').ReadableStream),
      };
    }

    const arrBuf = await upstreamRes.arrayBuffer();
    let body: Buffer<ArrayBufferLike> = Buffer.from(arrBuf);

    // Handle disguised TS segments (e.g. .png/.jpg URLs or tiny fake image header before MPEG-TS 0x47 sync byte)
    if (!isDirectMedia) {
      const lowerUrl = targetUrl.toLowerCase();
      let pathname = lowerUrl;
      try {
        pathname = new URL(targetUrl).pathname.toLowerCase();
      } catch {
        // keep lowerUrl
      }
      const ct = (outHeaders['content-type'] || '').toLowerCase();
      if (!rangeHeader && (ct.startsWith('image/') || /\.(png|jpg|jpeg|gif|bmp|webp)(\?|$)/i.test(lowerUrl))) {
        if (body.length > 376 && body[0] !== 0x47) {
          const maxSearch = Math.min(512, body.length - 189);
          for (let i = 1; i < maxSearch; i++) {
            if (body[i] === 0x47 && body[i + 188] === 0x47) {
              body = body.subarray(i);
              break;
            }
          }
        }
        outHeaders['content-type'] = 'video/mp2t';
      } else if (
        (!ct || ct === 'application/octet-stream') &&
        (pathname.endsWith('.ts') || (body.length > 189 && body[0] === 0x47 && body[188] === 0x47))
      ) {
        outHeaders['content-type'] = 'video/mp2t';
      }
    }

    outHeaders['content-length'] = String(body.length);

    return {
      status: upstreamRes.status,
      headers: outHeaders,
      body,
    };
  }
}
