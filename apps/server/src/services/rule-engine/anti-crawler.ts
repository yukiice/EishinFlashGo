import crypto from 'node:crypto';
import type { BrowserContext, Page } from 'playwright';
import { JSDOM } from 'jsdom';
import type { AntiCrawlerConfig, CaptchaChallenge, Plugin, SearchItem } from '@kazumi/shared';
import type { KazumiDatabase } from '../../db/database.js';
import type { PlaywrightPool } from '../sniffer/playwright-pool.js';
import { logger } from '../logger.js';
import { evaluateXPathNodes, parseXPathSearchHtml } from './xpath-strategy.js';

export function detectAntiCrawler(html: string, config?: AntiCrawlerConfig): boolean {
  if (!config || !config.enabled || !config.detectPattern) {
    return false;
  }

  const pattern = config.detectPattern;
  if (config.detectType === 2) {
    return html.includes(pattern);
  }
  if (config.detectType === 3) {
    try {
      return new RegExp(pattern, 'i').test(html);
    } catch {
      return false;
    }
  }
  // Default / detectType === 1: xpath
  try {
    const dom = new JSDOM(html);
    const nodes = evaluateXPathNodes(dom.window.document, dom.window.document, pattern);
    return nodes.length > 0;
  } catch {
    return false;
  }
}

interface CaptchaSession {
  id: string;
  plugin: Plugin;
  context: BrowserContext;
  page: Page;
  createdAt: number;
}

export class AntiCrawlerError extends Error {
  constructor(public readonly challenge: CaptchaChallenge) {
    super(challenge.message);
    this.name = 'AntiCrawlerError';
  }
}

export class AntiCrawlerManager {
  private sessions = new Map<string, CaptchaSession>();
  private ttlMs = 3 * 60 * 1000;

  constructor(
    private db: KazumiDatabase,
    private pool: PlaywrightPool,
  ) {}

  private cleanupExpired() {
    const now = Date.now();
    for (const [id, session] of this.sessions.entries()) {
      if (now - session.createdAt > this.ttlMs) {
        this.sessions.delete(id);
        session.context.close().catch(() => {});
      }
    }
  }

  async handleChallenge(plugin: Plugin, targetUrl: string, userAgent: string): Promise<{
    solvedHtml?: string;
    challenge?: CaptchaChallenge;
  }> {
    this.cleanupExpired();
    const cfg = plugin.antiCrawlerConfig;
    if (!cfg || !cfg.enabled) {
      throw new Error('Anti-crawler not configured');
    }

    const browser = await this.pool.getBrowser();
    const context = await browser.newContext({
      userAgent,
      ignoreHTTPSErrors: true,
    });

    const existingCookies = this.db.getPluginCookies(plugin.name);
    if (existingCookies.length > 0) {
      await context.addCookies(
        existingCookies
          .filter((c) => c.domain)
          .map((c) => ({
            name: c.name,
            value: c.value,
            domain: c.domain!,
            path: c.path || '/',
          })),
      );
    }

    const page = await context.newPage();
    try {
      await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 15000 });
      const captchaType = cfg.captchaType ?? 1;

      if (captchaType === 2 && cfg.captchaButton) {
        const btn = page.locator(`xpath=${cfg.captchaButton}`).first();
        await btn.click({ timeout: 5000 });
        await page.waitForTimeout(cfg.waitAfterSubmitMs ?? 1500);
        const cookies = await context.cookies();
        this.db.setPluginCookies(plugin.name, cookies);
        const html = await page.content();
        await context.close();
        return { solvedHtml: html };
      }

      if (captchaType === 3 && cfg.captchaScript) {
        // Sandboxed inside Playwright browser context, NEVER in Node.js process
        await page.evaluate((script) => {
          const fn = new Function(script);
          return fn();
        }, cfg.captchaScript);
        await page.waitForTimeout(cfg.waitAfterSubmitMs ?? 1500);
        const cookies = await context.cookies();
        this.db.setPluginCookies(plugin.name, cookies);
        const html = await page.content();
        await context.close();
        return { solvedHtml: html };
      }

      // captchaType === 1: image captcha requiring user input
      let imageBase64 = '';
      if (cfg.captchaImage) {
        const imgLoc = page.locator(`xpath=${cfg.captchaImage}`).first();
        const buf = await imgLoc.screenshot({ timeout: 5000 });
        imageBase64 = `data:image/png;base64,${buf.toString('base64')}`;
      } else {
        const buf = await page.screenshot();
        imageBase64 = `data:image/png;base64,${buf.toString('base64')}`;
      }

      const sessionId = crypto.randomUUID();
      this.sessions.set(sessionId, {
        id: sessionId,
        plugin,
        context,
        page,
        createdAt: Date.now(),
      });

      return {
        challenge: {
          sessionId,
          pluginName: plugin.name,
          captchaType: 1,
          imageBase64,
          message: `规则 ${plugin.name} 触发人机验证，请输入验证码`,
        },
      };
    } catch (err) {
      await context.close().catch(() => {});
      throw err;
    }
  }

  async submitCaptcha(sessionId: string, code: string): Promise<{ items: SearchItem[]; pluginName: string }> {
    const session = this.sessions.get(sessionId);
    if (!session) {
      throw new Error('验证码会话已过期或不存在，请重新搜索');
    }
    this.sessions.delete(sessionId);
    const { plugin, context, page } = session;
    const cfg = plugin.antiCrawlerConfig;

    try {
      if (cfg?.captchaInput) {
        await page.locator(`xpath=${cfg.captchaInput}`).first().fill(code);
      }
      if (cfg?.captchaButton) {
        await Promise.all([
          page.waitForLoadState('domcontentloaded', { timeout: 10000 }).catch(() => {}),
          page.locator(`xpath=${cfg.captchaButton}`).first().click(),
        ]);
      }
      await page.waitForTimeout(cfg?.waitAfterSubmitMs ?? 1200);

      const cookies = await context.cookies();
      this.db.setPluginCookies(plugin.name, cookies);
      logger.info('AntiCrawler', `Saved ${cookies.length} cookies for plugin ${plugin.name}`);

      const html = await page.content();
      const { items } = parseXPathSearchHtml(html, plugin);
      return { items, pluginName: plugin.name };
    } finally {
      await context.close().catch(() => {});
    }
  }
}
