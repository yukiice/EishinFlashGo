import http from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Plugin } from '@kazumi/shared';
import { createServerApp, type AppContext } from '../apps/server/src/app.js';

function createMockUpstream() {
  const mp4Bytes = Buffer.alloc(4096);
  for (let i = 0; i < mp4Bytes.length; i++) {
    mp4Bytes[i] = i % 256;
  }

  let postM3u8CallCount = 0;
  const tsSegmentBytes = Buffer.from([0x47, 0x40, 0x00, 0x10, 0xaa, 0xbb, 0xcc, 0xdd]);

  const server = http.createServer((req, res) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1');

    if (url.pathname === '/search') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`
        <html><body>
          <ul class="results">
            <li><a href="/anime/1">Mock 动画</a></li>
          </ul>
        </body></html>
      `);
      return;
    }

    if (url.pathname === '/anime/1') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`
        <html><body>
          <div class="roads">
            <ul>
              <li><a href="/play/1-1">第1集</a></li>
              <li><a href="/play/slow">慢速集</a></li>
              <li><a href="/play/post-m3u8">POST流</a></li>
            </ul>
          </div>
        </body></html>
      `);
      return;
    }

    if (url.pathname === '/play/1-1') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`
        <html><body>
          <script>
            setTimeout(() => {
              fetch('/hls/ep1/index.m3u8');
            }, 80);
          </script>
        </body></html>
      `);
      return;
    }

    if (url.pathname === '/play/slow') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`
        <html><body>
          <script>
            setTimeout(() => {
              fetch('/hls/ep1/index.m3u8');
            }, 4000);
          </script>
        </body></html>
      `);
      return;
    }

    if (url.pathname === '/play/post-m3u8') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`
        <html><body>
          <script>
            fetch('/api/dynamic.m3u8', { method: 'POST', body: 'token=1' });
          </script>
        </body></html>
      `);
      return;
    }

    if (url.pathname === '/api/dynamic.m3u8') {
      postM3u8CallCount++;
      if (req.method !== 'POST') {
        res.writeHead(405);
        res.end('Method Not Allowed');
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/vnd.apple.mpegurl' });
      res.end('#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:5\n#EXTINF:5.0,\n/hls/ep1/seg0.ts\n#EXT-X-ENDLIST\n');
      return;
    }

    if (url.pathname === '/hls/ep1/index.m3u8') {
      if (req.headers.referer !== 'https://referer.required.test/') {
        res.writeHead(403);
        res.end('Forbidden Referer');
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/vnd.apple.mpegurl' });
      res.end('#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:5\n#EXTINF:5.0,\nseg0.ts\n#EXT-X-ENDLIST\n');
      return;
    }

    if (url.pathname === '/hls/ep1/seg0.ts') {
      res.writeHead(200, { 'Content-Type': 'video/mp2t' });
      res.end(tsSegmentBytes);
      return;
    }

    if (url.pathname === '/video/sample.mp4') {
      const range = req.headers.range;
      if (range) {
        const match = range.match(/bytes=(\d+)-(\d*)/);
        if (match) {
          const start = Number.parseInt(match[1]!, 10);
          const end = match[2] ? Number.parseInt(match[2], 10) : mp4Bytes.length - 1;
          const slice = mp4Bytes.subarray(start, end + 1);
          res.writeHead(206, {
            'Content-Type': 'video/mp4',
            'Content-Range': `bytes ${start}-${end}/${mp4Bytes.length}`,
            'Accept-Ranges': 'bytes',
            'Content-Length': String(slice.length),
          });
          res.end(slice);
          return;
        }
      }
      res.writeHead(200, {
        'Content-Type': 'video/mp4',
        'Accept-Ranges': 'bytes',
        'Content-Length': String(mp4Bytes.length),
      });
      res.end(mp4Bytes);
      return;
    }

    res.writeHead(404);
    res.end('Not found');
  });

  return {
    server,
    mp4Bytes,
    tsSegmentBytes,
    getPostM3u8CallCount: () => postM3u8CallCount,
  };
}

describe('backend integration tests', () => {
  const upstream = createMockUpstream();
  let upstreamBase = '';
  let ctx: AppContext;
  let serverBase = '';

  beforeAll(async () => {
    await new Promise<void>((resolve) => {
      upstream.server.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = upstream.server.address() as { port: number };
    upstreamBase = `http://127.0.0.1:${addr.port}`;

    ctx = await createServerApp({ dbPath: ':memory:', config: { host: '127.0.0.1', accessPassword: '' } });
    await ctx.app.listen({ host: '127.0.0.1', port: 0 });
    const appAddr = ctx.app.server.address() as { port: number };
    serverBase = `http://127.0.0.1:${appAddr.port}`;
  });

  afterAll(async () => {
    await ctx.close();
    await new Promise<void>((resolve) => upstream.server.close(() => resolve()));
  });

  it('prevents SSRF on stream proxy with unregistered streamId or tampered signature', async () => {
    const missingRes = await fetch(`${serverBase}/api/stream/non-existent-id/index.m3u8`);
    expect(missingRes.status).toBe(404);

    const session = ctx.streamProxy.registerSession({
      targetUrl: `${upstreamBase}/hls/ep1/index.m3u8`,
      format: 'hls',
      referer: 'https://referer.required.test/',
      userAgent: 'TestUA',
      adBlocker: false,
    });

    const tamperedRes = await fetch(
      `${serverBase}/api/stream/${session.id}/seg?u=${encodeURIComponent('http://127.0.0.1:22/')}&sig=deadbeef`,
    );
    expect(tamperedRes.status).toBe(403);
  });

  it('supports Range 206 Partial Content passthrough for MP4 media', async () => {
    const session = ctx.streamProxy.registerSession({
      targetUrl: `${upstreamBase}/video/sample.mp4`,
      format: 'mp4',
      referer: upstreamBase,
      userAgent: 'TestUA',
      adBlocker: false,
    });

    const probe = await fetch(`${serverBase}/api/stream/${session.id}/media`, {
      headers: { Range: 'bytes=0-1' },
    });
    expect(probe.status).toBe(206);
    expect(probe.headers.get('content-range')).toBe('bytes 0-1/4096');
    const probeBuf = Buffer.from(await probe.arrayBuffer());
    expect(probeBuf.equals(upstream.mp4Bytes.subarray(0, 2))).toBe(true);

    const chunk = await fetch(`${serverBase}/api/stream/${session.id}/media`, {
      headers: { Range: 'bytes=1024-2047' },
    });
    expect(chunk.status).toBe(206);
    expect(chunk.headers.get('content-range')).toBe('bytes 1024-2047/4096');
    const chunkBuf = Buffer.from(await chunk.arrayBuffer());
    expect(chunkBuf.length).toBe(1024);
    expect(chunkBuf.equals(upstream.mp4Bytes.subarray(1024, 2048))).toBe(true);
  });

  it('runs full M1 flow: import rule -> search -> chapters -> SSE sniff -> proxy m3u8 + seg', async () => {
    const plugin: Plugin = {
      api: '10',
      type: 'anime',
      name: 'LocalMockSite',
      version: '1.0',
      muliSources: true,
      useWebview: true,
      useNativePlayer: true,
      usePost: false,
      useLegacyParser: false,
      adBlocker: true,
      userAgent: 'TestUA/1.0',
      referer: 'https://referer.required.test/',
      baseURL: upstreamBase,
      searchURL: `${upstreamBase}/search?q=@keyword`,
      searchList: '//ul[@class="results"]/li',
      searchName: '//a',
      searchResult: '//a',
      chapterRoads: '//div[@class="roads"]/ul',
      chapterResult: '//li/a',
    };

    const imp = await fetch(`${serverBase}/api/plugins/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: JSON.stringify(plugin) }),
    });
    expect(imp.status).toBe(200);

    const searchRes = await fetch(`${serverBase}/api/plugins/LocalMockSite/search`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ keyword: 'Mock' }),
    });
    const searchData = (await searchRes.json()) as { items: Array<{ name: string; src: string }> };
    expect(searchData.items).toHaveLength(1);

    const chapRes = await fetch(`${serverBase}/api/plugins/LocalMockSite/chapters`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ source: searchData.items[0]!.src }),
    });
    const chapData = (await chapRes.json()) as { roads: Array<{ data: string[] }> };
    expect(chapData.roads[0]!.data[0]).toBe(`${upstreamBase}/play/1-1`);

    // Sniff via SSE
    const sseRes = await fetch(
      `${serverBase}/api/video/resolve/stream?plugin=LocalMockSite&episodeUrl=${encodeURIComponent(
        chapData.roads[0]!.data[0]!,
      )}`,
    );
    const sseText = await sseRes.text();
    const resolvedMatch = sseText.match(/event: resolved\ndata: (.+)/);
    expect(resolvedMatch).not.toBeNull();
    const resolved = JSON.parse(resolvedMatch![1]!) as { streamUrl: string; format: string };
    expect(resolved.format).toBe('hls');

    // Fetch proxied m3u8 and segment
    const m3u8Res = await fetch(`${serverBase}${resolved.streamUrl}`);
    expect(m3u8Res.status).toBe(200);
    const m3u8Body = await m3u8Res.text();
    const segLine = m3u8Body.split('\n').find((l) => l.startsWith('/api/stream/'));
    expect(segLine).toBeTruthy();

    const segRes = await fetch(`${serverBase}${segLine}`);
    expect(segRes.status).toBe(200);
    const segBuf = Buffer.from(await segRes.arrayBuffer());
    expect(segBuf.equals(upstream.tsSegmentBytes)).toBe(true);
  });

  it('caches non-GET POST #EXTM3U body in sniffer and serves it via stream proxy', async () => {
    const sseRes = await fetch(
      `${serverBase}/api/video/resolve/stream?plugin=LocalMockSite&episodeUrl=${encodeURIComponent(
        `${upstreamBase}/play/post-m3u8`,
      )}`,
    );
    const sseText = await sseRes.text();
    const resolvedMatch = sseText.match(/event: resolved\ndata: (.+)/);
    expect(resolvedMatch).not.toBeNull();
    const resolved = JSON.parse(resolvedMatch![1]!) as { streamUrl: string };

    const callsBefore = upstream.getPostM3u8CallCount();
    const m3u8Res = await fetch(`${serverBase}${resolved.streamUrl}`);
    expect(m3u8Res.status).toBe(200);
    const m3u8Body = await m3u8Res.text();
    expect(m3u8Body).toContain('/api/stream/');
    // Upstream POST endpoint was NOT called again when serving index.m3u8
    expect(upstream.getPostM3u8CallCount()).toBe(callsBefore);
  });

  it('cancels rapid sniffer requests cleanly without leaking BrowserContexts', async () => {
    const controllers = Array.from({ length: 4 }, () => new AbortController());
    const slowPromises = controllers.map((ac, idx) =>
      ctx.pool
        .sniff(
          {
            taskId: `rapid-${idx}`,
            episodeUrl: `${upstreamBase}/play/slow`,
            referer: 'https://referer.required.test/',
            timeoutMs: 10000,
          },
          undefined,
          ac.signal,
        )
        .catch((e) => e as Error),
    );

    // Wait briefly so contexts spin up, then cancel all 4
    await new Promise((r) => setTimeout(r, 200));
    controllers.forEach((ac) => ac.abort());

    const finalPromise = ctx.pool.sniff({
      taskId: 'rapid-final',
      episodeUrl: `${upstreamBase}/play/1-1`,
      referer: 'https://referer.required.test/',
      timeoutMs: 10000,
    });

    const settledSlow = await Promise.all(slowPromises);
    expect(settledSlow.every((e) => e instanceof Error)).toBe(true);

    const finalRes = await finalPromise;
    expect(finalRes.format).toBe('hls');

    // Allow microtasks to settle and verify zero active contexts remain
    await new Promise((r) => setTimeout(r, 100));
    expect(ctx.pool.getActiveContextCount()).toBe(0);
  });
});
