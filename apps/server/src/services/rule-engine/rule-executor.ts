import {
  normalizeEpisodeUrl,
  type Plugin,
  type PluginChaptersResponse,
  type PluginSearchResponse,
  type PluginTraceStep,
} from '@kazumi/shared';
import type { KazumiDatabase } from '../../db/database.js';
import { resolveUserAgent } from '../user-agent.js';
import { AntiCrawlerError, AntiCrawlerManager, detectAntiCrawler } from './anti-crawler.js';
import {
  buildApiRequest,
  parseApiChaptersResponse,
  parseApiSearchResponse,
} from './api-strategy.js';
import {
  buildXPathSearchRequest,
  parseXPathChaptersHtml,
  parseXPathSearchHtml,
} from './xpath-strategy.js';

export class RuleExecutor {
  constructor(
    private db: KazumiDatabase,
    private antiCrawler: AntiCrawlerManager,
  ) {}

  async search(plugin: Plugin, keyword: string, includeTrace = false): Promise<PluginSearchResponse> {
    const trace: PluginTraceStep[] = [];
    const ua = resolveUserAgent(plugin.userAgent);
    const cookieHeader = this.db.getPluginCookieHeader(plugin.name);

    if (plugin.searchMode === 'api' && plugin.searchApiConfig) {
      const started = Date.now();
      const req = buildApiRequest(
        plugin.searchApiConfig,
        { keyword: encodeURIComponent(keyword), rawKeyword: keyword },
        plugin.searchURL.replace(/@keyword/g, encodeURIComponent(keyword)),
        ua,
        plugin.referer || plugin.baseURL,
        cookieHeader,
      );
      const res = await fetch(req.url, {
        method: req.method,
        headers: req.headers,
        body: req.body,
        signal: AbortSignal.timeout(15000),
      });
      const json = await res.json();
      const items = parseApiSearchResponse(json, plugin);
      trace.push({
        stage: 'api-search',
        url: req.url,
        statusCode: res.status,
        matchedCount: items.length,
        durationMs: Date.now() - started,
      });
      return includeTrace ? { items, trace } : { items };
    }

    // XPath strategy
    const started = Date.now();
    const req = buildXPathSearchRequest(plugin, keyword, ua, cookieHeader);
    const res = await fetch(req.url, {
      method: req.method,
      headers: req.headers,
      body: req.body,
      signal: AbortSignal.timeout(15000),
    });
    let html = await res.text();

    if (detectAntiCrawler(html, plugin.antiCrawlerConfig)) {
      trace.push({
        stage: 'anti-crawler-detected',
        url: req.url,
        statusCode: res.status,
        durationMs: Date.now() - started,
        message: '触发反爬检测，进入验证流程',
      });
      const result = await this.antiCrawler.handleChallenge(plugin, req.url, ua);
      if (result.challenge) {
        throw new AntiCrawlerError(result.challenge);
      }
      if (result.solvedHtml) {
        html = result.solvedHtml;
      }
    }

    const { items } = parseXPathSearchHtml(html, plugin);
    trace.push({
      stage: 'xpath-search',
      url: req.url,
      statusCode: res.status,
      matchedCount: items.length,
      durationMs: Date.now() - started,
    });

    return includeTrace ? { items, trace } : { items };
  }

  async getChapters(plugin: Plugin, source: string, includeTrace = false): Promise<PluginChaptersResponse> {
    const trace: PluginTraceStep[] = [];
    const ua = resolveUserAgent(plugin.userAgent);
    const cookieHeader = this.db.getPluginCookieHeader(plugin.name);
    const targetUrl = normalizeEpisodeUrl(plugin.baseURL, source);

    if (plugin.chapterMode === 'api' && plugin.chapterApiConfig) {
      const started = Date.now();
      const req = buildApiRequest(
        plugin.chapterApiConfig,
        { source, rawSource: source },
        targetUrl,
        ua,
        plugin.referer || plugin.baseURL,
        cookieHeader,
      );
      const res = await fetch(req.url, {
        method: req.method,
        headers: req.headers,
        body: req.body,
        signal: AbortSignal.timeout(15000),
      });
      const json = await res.json();
      const roads = parseApiChaptersResponse(json, plugin, source);
      trace.push({
        stage: 'api-chapters',
        url: req.url,
        statusCode: res.status,
        matchedCount: roads.reduce((acc, r) => acc + r.data.length, 0),
        durationMs: Date.now() - started,
      });
      return includeTrace ? { roads, trace } : { roads };
    }

    // XPath strategy
    const started = Date.now();
    const headers: Record<string, string> = {
      'User-Agent': ua,
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    };
    if (plugin.referer || plugin.baseURL) {
      headers.Referer = plugin.referer || plugin.baseURL;
    }
    if (cookieHeader) {
      headers.Cookie = cookieHeader;
    }

    const res = await fetch(targetUrl, {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(15000),
    });
    const html = await res.text();
    const { roads } = parseXPathChaptersHtml(html, plugin);
    trace.push({
      stage: 'xpath-chapters',
      url: targetUrl,
      statusCode: res.status,
      matchedCount: roads.reduce((acc, r) => acc + r.data.length, 0),
      durationMs: Date.now() - started,
    });

    return includeTrace ? { roads, trace } : { roads };
  }
}
