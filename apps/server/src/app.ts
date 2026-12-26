import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Fastify, { type FastifyInstance } from 'fastify';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import {
  normalizePlugin,
  normalizeRepoUrl,
  parsePluginImportContent,
  type AppSettings,
  type BangumiSubject,
  type CollectType,
  type DanmakuShieldType,
  type Plugin,
  type WatchHistoryItem,
} from '@kazumi/shared';
import { getServerConfig, type ServerConfig } from './config.js';
import { KazumiDatabase } from './db/database.js';
import { BangumiService } from './services/bangumi.js';
import { DanmakuService } from './services/danmaku.js';
import { logger } from './services/logger.js';
import { AntiCrawlerError, AntiCrawlerManager } from './services/rule-engine/anti-crawler.js';
import { RuleExecutor } from './services/rule-engine/rule-executor.js';
import { RulesRepoService } from './services/rules-repo.js';
import { PlaywrightPool } from './services/sniffer/playwright-pool.js';
import { StreamProxyService } from './services/stream-proxy.js';
import { searchByImageTraceMoe } from './services/trace.js';

export interface AppContext {
  app: FastifyInstance;
  db: KazumiDatabase;
  pool: PlaywrightPool;
  streamProxy: StreamProxyService;
  rulesRepo: RulesRepoService;
  ruleExecutor: RuleExecutor;
  bangumi: BangumiService;
  danmaku: DanmakuService;
  close: () => Promise<void>;
}

export async function createServerApp(overrides?: {
  config?: Partial<ServerConfig>;
  dbPath?: string;
  webDistDir?: string;
}): Promise<AppContext> {
  const baseConfig = getServerConfig();
  const config: ServerConfig = { ...baseConfig, ...overrides?.config };
  const password = config.accessPassword;
  if (!password.trim() && !['127.0.0.1', '::1', 'localhost'].includes(config.host)) {
    throw new Error('非本机访问需要设置 KAZUMI_ACCESS_PASSWORD，请在 .env 中配置后重启。');
  }
  const dbPath = overrides?.dbPath ?? config.dbPath;

  const db = new KazumiDatabase(dbPath);
  const pool = new PlaywrightPool(config.playwrightExecutablePath);
  const antiCrawler = new AntiCrawlerManager(db, pool);
  const rulesRepo = new RulesRepoService(db);
  const ruleExecutor = new RuleExecutor(db, antiCrawler);
  const streamProxy = new StreamProxyService();
  const bangumi = new BangumiService(config.imageCacheDir);
  const danmaku = new DanmakuService(config.dandanAppId, config.dandanAppKey);

  const app = Fastify({
    logger: false,
    bodyLimit: 15 * 1024 * 1024,
  });

  // Protect the initial document too so browsers authenticate before opening SSE and media URLs.
  if (password.trim()) {
    const expected = Buffer.from(`kazumi:${password}`, 'utf8');
    app.addHook('onRequest', async (req, reply) => {
      const token = /^Basic +([A-Za-z0-9+/]+=*)$/i.exec(req.headers.authorization ?? '')?.[1];
      const provided = Buffer.from(token ?? '', 'base64');
      if (provided.length !== expected.length || !crypto.timingSafeEqual(provided, expected)) {
        return reply
          .header('WWW-Authenticate', 'Basic realm="Kazumi Web", charset="UTF-8"')
          .header('Cache-Control', 'no-store')
          .code(401)
          .send({ error: '请使用 kazumi 和访问密码登录' });
      }
    });
  }

  await app.register(multipart, {
    limits: { fileSize: 12 * 1024 * 1024 },
  });

  // Global error handler
  app.setErrorHandler((error, _req, reply) => {
    if (error instanceof AntiCrawlerError) {
      return reply.status(428).send(error.challenge);
    }
    const statusCode = (error as { statusCode?: number }).statusCode || 500;
    const message = error instanceof Error ? error.message : 'Internal server error';
    logger.error('HTTP', `${statusCode}: ${message}`);
    return reply.status(statusCode).send({ error: message });
  });

  // --- Health & Logs ---
  app.get('/api/health', async () => {
    return {
      ok: true,
      timestamp: Date.now(),
      pluginCount: db.listPlugins().length,
      activeSniffers: pool.getActiveContextCount(),
      dandanConfigured: danmaku.isConfigured(),
    };
  });

  app.get('/api/logs', async (req) => {
    const query = req.query as { limit?: string };
    const limit = Number.parseInt(query.limit || '200', 10) || 200;
    return { logs: logger.getLogs(limit) };
  });

  app.delete('/api/logs', async () => {
    logger.clear();
    return { ok: true };
  });

  // --- Rules Repo & Plugins ---
  app.get('/api/rules/catalog', async (req) => {
    const query = req.query as { refresh?: string };
    const refresh = query.refresh === '1' || query.refresh === 'true';
    const items = await rulesRepo.getCatalog(refresh);
    return { items };
  });

  app.get('/api/plugins', async () => {
    return { plugins: db.listPlugins() };
  });

  app.post('/api/plugins/install', async (req, reply) => {
    const body = req.body as { name?: string };
    if (!body?.name) {
      return reply.status(400).send({ error: '缺少规则名称 name' });
    }
    const plugin = await rulesRepo.installPlugin(body.name);
    return { plugin };
  });

  app.post('/api/plugins/update-all', async () => {
    return rulesRepo.updateAllPlugins();
  });

  app.post('/api/plugins/import', async (req, reply) => {
    const body = req.body as { content?: string };
    if (!body?.content) {
      return reply.status(400).send({ error: '缺少导入内容 content' });
    }
    const parsed = parsePluginImportContent(body.content);
    for (const plugin of parsed.plugins) {
      db.upsertPlugin(plugin);
    }
    if (parsed.plugins.length === 0 && parsed.rejected.length > 0) {
      return reply.status(400).send({
        error: parsed.rejected[0]!.reason,
        rejected: parsed.rejected,
      });
    }
    return {
      imported: parsed.plugins.map((p) => p.name),
      count: parsed.plugins.length,
      rejected: parsed.rejected,
    };
  });

  app.put('/api/plugins/reorder', async (req, reply) => {
    const body = req.body as { names?: string[] };
    if (!Array.isArray(body?.names)) {
      return reply.status(400).send({ error: 'names 必须是字符串数组' });
    }
    db.reorderPlugins(body.names);
    return { plugins: db.listPlugins() };
  });

  app.post('/api/plugins/bulk-delete', async (req, reply) => {
    const body = req.body as { names?: string[] };
    if (!Array.isArray(body?.names)) {
      return reply.status(400).send({ error: 'names 必须是字符串数组' });
    }
    const deleted = db.deletePluginsBulk(body.names);
    return { deleted };
  });

  app.put('/api/plugins/:name', async (req) => {
    const params = req.params as { name: string };
    const raw = req.body as Record<string, unknown>;
    const plugin = normalizePlugin({ ...raw, name: (raw.name as string) || params.name });
    if (plugin.name.toLowerCase() !== params.name.trim().toLowerCase()) {
      db.deletePlugin(params.name);
    }
    db.upsertPlugin(plugin);
    return { plugin };
  });

  app.delete('/api/plugins/:name', async (req) => {
    const params = req.params as { name: string };
    const deleted = db.deletePlugin(decodeURIComponent(params.name));
    return { deleted };
  });

  // --- Rule Execution ---
  app.post('/api/plugins/:name/search', async (req, reply) => {
    const params = req.params as { name: string };
    const body = req.body as { keyword?: string; trace?: boolean };
    const pluginName = decodeURIComponent(params.name);
    const plugin = db.getPlugin(pluginName);
    if (!plugin) {
      return reply.status(404).send({ error: `未找到规则: ${pluginName}` });
    }
    if (!body?.keyword?.trim()) {
      return reply.status(400).send({ error: '缺少搜索关键词 keyword' });
    }
    return ruleExecutor.search(plugin, body.keyword.trim(), Boolean(body.trace));
  });

  app.post('/api/plugins/search-all', async (req, reply) => {
    const body = req.body as { keyword?: string; pluginNames?: string[] };
    const query = req.query as { stream?: string };
    const keyword = body?.keyword?.trim();
    if (!keyword) {
      return reply.status(400).send({ error: '缺少搜索关键词 keyword' });
    }

    let plugins = db.listPlugins();
    if (Array.isArray(body?.pluginNames) && body.pluginNames.length > 0) {
      const allowed = new Set(body.pluginNames.map((n) => n.toLowerCase()));
      plugins = plugins.filter((p) => allowed.has(p.name.toLowerCase()));
    }

    const useSse = query.stream === '1' || req.headers.accept?.includes('text/event-stream');
    if (!useSse) {
      const results = await Promise.all(
        plugins.map(async (plugin) => {
          try {
            const res = await ruleExecutor.search(plugin, keyword);
            return { pluginName: plugin.name, status: 'ok' as const, items: res.items };
          } catch (err) {
            if (err instanceof AntiCrawlerError) {
              return {
                pluginName: plugin.name,
                status: 'captcha' as const,
                items: [],
                challenge: err.challenge,
              };
            }
            return {
              pluginName: plugin.name,
              status: 'error' as const,
              items: [],
              error: (err as Error).message,
            };
          }
        }),
      );
      return { results };
    }

    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    });

    const writeEvent = (event: string, data: unknown) => {
      if (!reply.raw.writableEnded) {
        reply.raw.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      }
    };

    writeEvent('init', { total: plugins.length, plugins: plugins.map((p) => p.name) });

    await Promise.all(
      plugins.map(async (plugin) => {
        try {
          const res = await ruleExecutor.search(plugin, keyword);
          writeEvent('plugin_result', {
            pluginName: plugin.name,
            status: 'ok',
            items: res.items,
          });
        } catch (err) {
          if (err instanceof AntiCrawlerError) {
            writeEvent('plugin_result', {
              pluginName: plugin.name,
              status: 'captcha',
              items: [],
              challenge: err.challenge,
            });
          } else {
            writeEvent('plugin_result', {
              pluginName: plugin.name,
              status: 'error',
              items: [],
              error: (err as Error).message,
            });
          }
        }
      }),
    );

    writeEvent('done', { total: plugins.length });
    reply.raw.end();
    return reply;
  });

  app.post('/api/plugins/:name/chapters', async (req, reply) => {
    const params = req.params as { name: string };
    const body = req.body as { source?: string; trace?: boolean };
    const pluginName = decodeURIComponent(params.name);
    const plugin = db.getPlugin(pluginName);
    if (!plugin) {
      return reply.status(404).send({ error: `未找到规则: ${pluginName}` });
    }
    if (!body?.source?.trim()) {
      return reply.status(400).send({ error: '缺少番剧源地址 source' });
    }
    return ruleExecutor.getChapters(plugin, body.source.trim(), Boolean(body.trace));
  });

  app.post('/api/captcha/:sessionId/submit', async (req, reply) => {
    const params = req.params as { sessionId: string };
    const body = req.body as { code?: string };
    if (typeof body?.code !== 'string') {
      return reply.status(400).send({ error: '缺少验证码 code' });
    }
    return antiCrawler.submitCaptcha(params.sessionId, body.code);
  });

  // --- Video Sniffer & Stream Proxy ---
  app.get('/api/video/resolve/stream', async (req, reply) => {
    const query = req.query as {
      plugin?: string;
      episodeUrl?: string;
      taskId?: string;
    };

    const episodeUrl = query.episodeUrl?.trim();
    if (!episodeUrl) {
      return reply.status(400).send({ error: '缺少 episodeUrl 参数' });
    }

    const plugin: Plugin | null = query.plugin ? db.getPlugin(query.plugin) : null;
    const taskId = query.taskId?.trim() || crypto.randomUUID();
    const settings = db.getSettings();
    const cookies = plugin ? db.getPluginCookies(plugin.name) : [];

    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    });

    const abortController = new AbortController();
    req.raw.on('close', () => {
      abortController.abort();
    });

    const sendEvent = (event: string, data: unknown) => {
      if (!reply.raw.writableEnded) {
        reply.raw.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      }
    };

    sendEvent('started', { taskId, episodeUrl });

    try {
      const sniffed = await pool.sniff(
        {
          taskId,
          episodeUrl,
          userAgent: plugin?.userAgent,
          referer: plugin?.referer || undefined,
          useLegacyParser: plugin?.useLegacyParser ?? false,
          timeoutMs: settings.snifferTimeoutMs || config.snifferTimeoutMs,
          cookies,
        },
        (msg) => {
          sendEvent('log', { timestamp: Date.now(), message: msg });
        },
        abortController.signal,
      );

      const session = streamProxy.registerSession({
        targetUrl: sniffed.originalUrl,
        format: sniffed.format,
        cachedPlaylistBody: sniffed.cachedPlaylistBody,
        referer: sniffed.referer,
        userAgent: sniffed.userAgent,
        adBlocker: plugin?.adBlocker ?? false,
      });

      const streamUrl =
        sniffed.format === 'hls'
          ? `/api/stream/${session.id}/index.m3u8`
          : `/api/stream/${session.id}/media`;

      sendEvent('resolved', {
        taskId,
        streamId: session.id,
        streamUrl,
        format: sniffed.format,
        originalUrl: sniffed.originalUrl,
      });
    } catch (err) {
      sendEvent('failed', {
        taskId,
        error: (err as Error).message,
      });
    } finally {
      if (!reply.raw.writableEnded) {
        reply.raw.end();
      }
    }
    return reply;
  });

  app.delete('/api/video/resolve/:taskId', async (req) => {
    const params = req.params as { taskId: string };
    const cancelled = await pool.cancelTask(params.taskId);
    return { cancelled };
  });

  app.get('/api/stream/:streamId/index.m3u8', async (req, reply) => {
    const params = req.params as { streamId: string };
    const m3u8 = await streamProxy.getIndexM3u8(params.streamId);
    reply.header('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
    reply.header('Cache-Control', 'no-cache');
    reply.header('Access-Control-Allow-Origin', '*');
    return reply.send(m3u8);
  });

  app.get('/api/stream/:streamId/playlist', async (req, reply) => {
    const params = req.params as { streamId: string };
    const query = req.query as { u?: string; sig?: string };
    if (!query.u || !query.sig) {
      return reply.status(403).send({ error: 'Missing stream parameters' });
    }
    const m3u8 = await streamProxy.getSubPlaylist(params.streamId, query.u, query.sig);
    reply.header('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
    reply.header('Cache-Control', 'no-cache');
    reply.header('Access-Control-Allow-Origin', '*');
    return reply.send(m3u8);
  });

  app.get('/api/stream/:streamId/seg', async (req, reply) => {
    const params = req.params as { streamId: string };
    const query = req.query as { u?: string; sig?: string };
    if (!query.u || !query.sig) {
      return reply.status(403).send({ error: 'Missing segment parameters' });
    }
    const data = await streamProxy.fetchSegmentOrMedia(
      params.streamId,
      query.u,
      query.sig,
      req.headers.range,
      false,
    );
    reply.status(data.status);
    for (const [k, v] of Object.entries(data.headers)) {
      reply.header(k, v);
    }
    reply.header('Access-Control-Allow-Origin', '*');
    return reply.send(data.body);
  });

  app.get('/api/stream/:streamId/media', async (req, reply) => {
    const params = req.params as { streamId: string };
    const session = streamProxy.getSession(params.streamId);
    if (!session) {
      return reply.status(404).send({ error: 'Stream session not found' });
    }
    const ac = new AbortController();
    req.raw.on('close', () => ac.abort());
    const data = await streamProxy.fetchSegmentOrMedia(
      params.streamId,
      session.targetUrl,
      null,
      req.headers.range,
      true,
      ac.signal,
    );
    reply.status(data.status);
    for (const [k, v] of Object.entries(data.headers)) {
      reply.header(k, v);
    }
    reply.header('Access-Control-Allow-Origin', '*');
    return reply.send(data.body);
  });

  // --- Bangumi & Trace.moe ---
  app.get('/api/bangumi/trending', async (req) => {
    const query = req.query as { limit?: string; offset?: string };
    return bangumi.getTrending(
      Number.parseInt(query.limit || '24', 10) || 24,
      Number.parseInt(query.offset || '0', 10) || 0,
    );
  });

  app.get('/api/bangumi/popular', async (req) => {
    const query = req.query as { tag?: string; sort?: string; limit?: string; offset?: string };
    return bangumi.searchSubjects({
      tag: query.tag || undefined,
      sort: query.sort || 'heat',
      limit: Number.parseInt(query.limit || '24', 10) || 24,
      offset: Number.parseInt(query.offset || '0', 10) || 0,
    });
  });

  app.get('/api/bangumi/calendar', async () => {
    return bangumi.getCalendar();
  });

  app.get('/api/bangumi/search', async (req) => {
    const query = req.query as {
      keyword?: string;
      tag?: string;
      sort?: string;
      airDateStart?: string;
      airDateEnd?: string;
      limit?: string;
      offset?: string;
    };
    const airDate: string[] = [];
    if (query.airDateStart) airDate.push(`>=${query.airDateStart}`);
    if (query.airDateEnd) airDate.push(`<${query.airDateEnd}`);
    return bangumi.searchSubjects({
      keyword: query.keyword,
      tag: query.tag,
      sort: query.sort,
      airDate: airDate.length > 0 ? airDate : undefined,
      limit: Number.parseInt(query.limit || '24', 10) || 24,
      offset: Number.parseInt(query.offset || '0', 10) || 0,
    });
  });

  app.post('/api/bangumi/search', async (req) => {
    const body = req.body as {
      keyword?: string;
      tag?: string;
      airDate?: string[];
      sort?: string;
      limit?: number;
      offset?: number;
    };
    return bangumi.searchSubjects(body || {});
  });

  app.get('/api/bangumi/subjects/:id', async (req) => {
    const params = req.params as { id: string };
    return bangumi.getSubject(Number.parseInt(params.id, 10));
  });

  app.get('/api/bangumi/subjects/:id/comments', async (req) => {
    const params = req.params as { id: string };
    const query = req.query as { limit?: string; offset?: string };
    return bangumi.getSubjectComments(
      Number.parseInt(params.id, 10),
      Number.parseInt(query.limit || '20', 10) || 20,
      Number.parseInt(query.offset || '0', 10) || 0,
    );
  });

  app.get('/api/bangumi/subjects/:id/characters', async (req) => {
    const params = req.params as { id: string };
    return bangumi.getSubjectCharacters(Number.parseInt(params.id, 10));
  });

  app.get('/api/bangumi/subjects/:id/staff', async (req) => {
    const params = req.params as { id: string };
    return bangumi.getSubjectPersons(Number.parseInt(params.id, 10));
  });

  app.get('/api/bangumi/subjects/:id/relations', async (req) => {
    const params = req.params as { id: string };
    return bangumi.getSubjectRelations(Number.parseInt(params.id, 10));
  });

  app.get('/api/bangumi/subjects/:id/episodes', async (req) => {
    const params = req.params as { id: string };
    const query = req.query as { limit?: string; offset?: string };
    return bangumi.getSubjectEpisodes(
      Number.parseInt(params.id, 10),
      Number.parseInt(query.limit || '100', 10) || 100,
      Number.parseInt(query.offset || '0', 10) || 0,
    );
  });

  app.get('/api/bangumi/episodes/:id/comments', async (req) => {
    const params = req.params as { id: string };
    return bangumi.getEpisodeComments(Number.parseInt(params.id, 10));
  });

  app.get('/api/image', async (req, reply) => {
    const query = req.query as { url?: string };
    if (!query.url) {
      return reply.status(400).send({ error: 'Missing url' });
    }
    const { buffer, contentType } = await bangumi.proxyImage(query.url);
    reply.header('Content-Type', contentType);
    reply.header('Cache-Control', 'public, max-age=86400');
    return reply.send(buffer);
  });

  app.post('/api/trace', async (req, reply) => {
    const ct = req.headers['content-type'] || '';
    if (ct.includes('multipart/form-data')) {
      const file = await req.file();
      if (!file) {
        return reply.status(400).send({ error: '请上传需要识别的截图文件' });
      }
      const buffer = await file.toBuffer();
      return searchByImageTraceMoe(buffer, file.mimetype);
    }

    const body = req.body as { imageBase64?: string };
    if (!body?.imageBase64) {
      return reply.status(400).send({ error: '请提供 imageBase64 或 multipart 图片文件' });
    }
    const match = body.imageBase64.match(/^data:([^;]+);base64,(.+)$/);
    const mimeType = match ? match[1]! : 'image/jpeg';
    const b64 = match ? match[2]! : body.imageBase64;
    return searchByImageTraceMoe(Buffer.from(b64, 'base64'), mimeType);
  });

  // --- Danmaku ---
  app.get('/api/danmaku/match', async (req, reply) => {
    const query = req.query as { bgmId?: string; episode?: string; chConvert?: string };
    const bgmId = Number.parseInt(query.bgmId || '', 10);
    const episode = Number.parseInt(query.episode || '1', 10) || 1;
    if (!Number.isFinite(bgmId)) {
      return reply.status(400).send({ error: '缺少 bgmId' });
    }
    const settings = db.getSettings();
    const chConvert =
      query.chConvert !== undefined
        ? (Number.parseInt(query.chConvert, 10) as 0 | 1 | 2)
        : settings.danmakuChConvert;
    return danmaku.matchByBangumiId(bgmId, episode, chConvert);
  });

  app.get('/api/danmaku/search', async (req) => {
    const query = req.query as { title?: string };
    if (!query.title?.trim()) return { animes: [] };
    return { animes: await danmaku.searchAnime(query.title.trim()) };
  });

  app.get('/api/danmaku/episodes/:bangumiId', async (req) => {
    const params = req.params as { bangumiId: string };
    return { episodes: await danmaku.getBangumiEpisodes(Number.parseInt(params.bangumiId, 10)) };
  });

  app.get('/api/danmaku/comments/:episodeId', async (req) => {
    const params = req.params as { episodeId: string };
    const query = req.query as { chConvert?: string };
    const settings = db.getSettings();
    const chConvert =
      query.chConvert !== undefined
        ? (Number.parseInt(query.chConvert, 10) as 0 | 1 | 2)
        : settings.danmakuChConvert;
    return {
      comments: await danmaku.getComments(Number.parseInt(params.episodeId, 10), chConvert),
    };
  });

  app.get('/api/danmaku/shields', async () => {
    return { shields: db.listDanmakuShields() };
  });

  app.post('/api/danmaku/shields', async (req, reply) => {
    const body = req.body as { ruleType?: DanmakuShieldType; pattern?: string };
    if (!body?.pattern?.trim()) {
      return reply.status(400).send({ error: '缺少屏蔽词 pattern' });
    }
    const ruleType: DanmakuShieldType =
      body.ruleType === 'regex' || body.ruleType === 'source' ? body.ruleType : 'keyword';
    return { shield: db.addDanmakuShield(ruleType, body.pattern) };
  });

  app.delete('/api/danmaku/shields/:id', async (req) => {
    const params = req.params as { id: string };
    return { deleted: db.deleteDanmakuShield(Number.parseInt(params.id, 10)) };
  });

  // --- Collections ---
  app.get('/api/collections', async (req) => {
    const query = req.query as { type?: string };
    const t = query.type ? (Number.parseInt(query.type, 10) as CollectType) : undefined;
    return { collections: db.listCollections(t) };
  });

  app.put('/api/collections', async (req, reply) => {
    const body = req.body as { bangumiId?: number; collectType?: CollectType; bangumi?: BangumiSubject };
    if (!body?.bangumiId || !body?.collectType || !body?.bangumi) {
      return reply.status(400).send({ error: '缺少 bangumiId / collectType / bangumi' });
    }
    db.upsertCollection(body.bangumiId, body.collectType, body.bangumi);
    return { ok: true };
  });

  app.delete('/api/collections/:bangumiId', async (req) => {
    const params = req.params as { bangumiId: string };
    return { deleted: db.deleteCollection(Number.parseInt(params.bangumiId, 10)) };
  });

  // --- History & Progress & Stats ---
  app.get('/api/history', async () => {
    return { history: db.listHistory() };
  });

  app.post('/api/history', async (req, reply) => {
    const body = req.body as Omit<WatchHistoryItem, 'lastWatchTime'>;
    if (!body?.historyKey || !body?.adapterName) {
      return reply.status(400).send({ error: '缺少 historyKey / adapterName' });
    }
    db.upsertHistory(body);
    return { ok: true };
  });

  app.delete('/api/history', async () => {
    db.clearAllHistory();
    return { ok: true };
  });

  app.delete('/api/history/:historyKey', async (req) => {
    const params = req.params as { historyKey: string };
    return { deleted: db.deleteHistory(decodeURIComponent(params.historyKey)) };
  });

  app.get('/api/history/:historyKey/progress', async (req) => {
    const params = req.params as { historyKey: string };
    return { progress: db.getHistoryProgress(decodeURIComponent(params.historyKey)) };
  });

  app.put('/api/history/progress', async (req, reply) => {
    const body = req.body as {
      historyKey?: string;
      episode?: number;
      road?: number;
      progressMs?: number;
      durationMs?: number;
      watchedDeltaSeconds?: number;
    };
    if (!body?.historyKey || body.episode === undefined) {
      return reply.status(400).send({ error: '缺少 historyKey / episode' });
    }
    db.upsertProgress({
      historyKey: body.historyKey,
      episode: body.episode,
      road: body.road ?? 0,
      progressMs: Math.max(0, Math.round(body.progressMs ?? 0)),
      durationMs: Math.max(0, Math.round(body.durationMs ?? 0)),
      watchedDeltaSeconds: body.watchedDeltaSeconds,
    });
    return { ok: true };
  });

  app.get('/api/stats/weekly', async () => {
    return { stats: db.getWeeklyWatchStats() };
  });

  // --- Search History ---
  app.get('/api/search-history', async () => {
    return { keywords: db.listSearchHistory() };
  });

  app.post('/api/search-history', async (req) => {
    const body = req.body as { keyword?: string };
    if (body?.keyword?.trim()) {
      db.addSearchHistory(body.keyword.trim());
    }
    return { keywords: db.listSearchHistory() };
  });

  app.delete('/api/search-history', async () => {
    db.clearSearchHistory();
    return { ok: true };
  });

  // --- Settings ---
  app.get('/api/settings', async () => {
    return { settings: db.getSettings() };
  });

  app.patch('/api/settings', async (req) => {
    const patch = (req.body || {}) as Partial<AppSettings>;
    if (typeof patch.customRepoUrl === 'string' && patch.customRepoUrl.trim()) {
      patch.customRepoUrl = normalizeRepoUrl(patch.customRepoUrl);
    }
    const updated = db.patchSettings(patch);
    if (patch.mirrorType !== undefined || patch.customRepoUrl !== undefined) {
      rulesRepo.invalidateCache();
    }
    return { settings: updated };
  });

  // --- Serve built frontend SPA if present ---
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const defaultWebDist = path.resolve(currentDir, '../../web/dist');
  const webDistDir = overrides?.webDistDir ?? defaultWebDist;

  if (fs.existsSync(path.join(webDistDir, 'index.html'))) {
    await app.register(fastifyStatic, {
      root: webDistDir,
      prefix: '/',
      wildcard: false,
    });

    app.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith('/api/')) {
        return reply.status(404).send({ error: `Route not found: ${req.method} ${req.url}` });
      }
      return reply.sendFile('index.html');
    });
  }

  return {
    app,
    db,
    pool,
    streamProxy,
    rulesRepo,
    ruleExecutor,
    bangumi,
    danmaku,
    close: async () => {
      await app.close();
      await pool.closeAll();
      db.close();
    },
  };
}
