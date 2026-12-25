import crypto from 'node:crypto';
import { chromium, type Browser, type BrowserContext, type Frame, type Page } from 'playwright';
import { logger } from '../logger.js';
import { resolveUserAgent } from '../user-agent.js';

export interface SniffRequestOptions {
  taskId?: string;
  episodeUrl: string;
  userAgent?: string;
  referer?: string;
  useLegacyParser?: boolean;
  timeoutMs?: number;
  cookies?: Array<{ name: string; value: string; domain?: string; path?: string }>;
}

export interface SniffResult {
  originalUrl: string;
  format: 'hls' | 'mp4';
  cachedPlaylistBody?: string;
  referer: string;
  userAgent: string;
}

const AD_BLOCK_PATTERNS = [
  'devtools-detector.js',
  'googleads',
  'googlesyndication.com',
  'prestrain.html',
  'prestrain%2Ehtml',
  'adtrafficquality',
  'doubleclick.net',
];

function isBlockedRequestUrl(url: string): boolean {
  const lower = url.toLowerCase();
  return AD_BLOCK_PATTERNS.some((p) => lower.includes(p.toLowerCase()));
}

export function decodeVideoSource(rawUrl: string): { url: string; format: 'hls' | 'mp4' } | null {
  if (!rawUrl) return null;
  const directMatch = rawUrl.match(/(https?:\/\/[^\s"'&<>]+\.m3u8[^\s"'&<>]*)|(https?:\/\/[^\s"'&<>]+\.mp4[^\s"'&<>]*)/i);
  if (directMatch) {
    const matched = directMatch[0];
    const format: 'hls' | 'mp4' = /\.m3u8/i.test(matched) ? 'hls' : 'mp4';
    return { url: matched, format };
  }

  try {
    const parsed = new URL(rawUrl);
    for (const val of parsed.searchParams.values()) {
      const decoded = decodeURIComponent(val);
      const nested = decodeVideoSource(decoded);
      if (nested) return nested;
    }
  } catch {
    // ignore invalid URL
  }
  return null;
}

function detectFormatFromUrlOrType(url: string, contentType = ''): 'hls' | 'mp4' | null {
  const lowerType = contentType.toLowerCase();
  if (
    lowerType.includes('text/html') ||
    lowerType.includes('javascript') ||
    lowerType.includes('text/css') ||
    lowerType.includes('application/json')
  ) {
    return null;
  }

  if (
    lowerType.includes('application/vnd.apple.mpegurl') ||
    lowerType.includes('application/x-mpegurl')
  ) {
    return 'hls';
  }
  if (lowerType.includes('video/mp4')) {
    return 'mp4';
  }

  let pathname = url.toLowerCase();
  try {
    pathname = new URL(url).pathname.toLowerCase();
  } catch {
    pathname = url.split('?')[0]!.split('#')[0]!.toLowerCase();
  }

  if (pathname.endsWith('.m3u8')) {
    return 'hls';
  }
  if (pathname.endsWith('.mp4')) {
    return 'mp4';
  }
  return null;
}

function absolutizeM3u8IfNeeded(body: string, baseUrl: string): string {
  const lines = body.split(/\r?\n/);
  return (
    lines
      .map((raw) => {
        const line = raw.trim();
        if (!line) return '';
        if (line.startsWith('#')) {
          return line.replace(/URI="([^"]+)"/gi, (_m, uri: string) => {
            try {
              return `URI="${new URL(uri, baseUrl).toString()}"`;
            } catch {
              return `URI="${uri}"`;
            }
          });
        }
        try {
          return new URL(line, baseUrl).toString();
        } catch {
          return line;
        }
      })
      .filter(Boolean)
      .join('\n') + '\n'
  );
}

export class PlaywrightPool {
  private browser: Browser | null = null;
  private launching: Promise<Browser> | null = null;
  private activeTasks = new Map<string, { context: BrowserContext; cancel: (reason?: string) => void }>();

  constructor(private executablePath?: string) {}

  async getBrowser(): Promise<Browser> {
    if (this.browser && this.browser.isConnected()) {
      return this.browser;
    }
    if (this.launching) {
      return this.launching;
    }

    this.launching = (async () => {
      try {
        const browser = await chromium.launch({
          headless: true,
          executablePath: this.executablePath || undefined,
          args: [
            '--no-sandbox',
            '--disable-setuid-sandbox',
            '--disable-dev-shm-usage',
            '--autoplay-policy=no-user-gesture-required',
          ],
        });
        browser.on('disconnected', () => {
          if (this.browser === browser) {
            this.browser = null;
          }
        });
        this.browser = browser;
        logger.info('Sniffer', 'Playwright Chromium launched');
        return browser;
      } finally {
        this.launching = null;
      }
    })();

    return this.launching;
  }

  getActiveContextCount(): number {
    return this.activeTasks.size;
  }

  async cancelTask(taskId: string): Promise<boolean> {
    const task = this.activeTasks.get(taskId);
    if (!task) return false;
    task.cancel('任务已被用户取消');
    return true;
  }

  async closeAll(): Promise<void> {
    for (const [id, task] of this.activeTasks.entries()) {
      task.cancel('服务关闭');
      await task.context.close().catch(() => {});
      this.activeTasks.delete(id);
    }
    if (this.browser) {
      await this.browser.close().catch(() => {});
      this.browser = null;
    }
  }

  async sniff(
    options: SniffRequestOptions,
    onLog?: (msg: string) => void,
    abortSignal?: AbortSignal,
  ): Promise<SniffResult> {
    const taskId = options.taskId || crypto.randomUUID();
    const timeoutMs = options.timeoutMs ?? 15000;
    const ua = resolveUserAgent(options.userAgent);
    const emit = (msg: string) => {
      logger.debug('Sniffer', `[${taskId.slice(0, 8)}] ${msg}`);
      onLog?.(msg);
    };

    const browser = await this.getBrowser();
    const context = await browser.newContext({
      userAgent: ua,
      ignoreHTTPSErrors: true,
      extraHTTPHeaders: options.referer ? { Referer: options.referer } : undefined,
    });

    if (options.cookies && options.cookies.length > 0) {
      const validCookies = options.cookies.filter((c) => c.domain);
      if (validCookies.length > 0) {
        await context.addCookies(
          validCookies.map((c) => ({
            name: c.name,
            value: c.value,
            domain: c.domain!,
            path: c.path || '/',
          })),
        );
      }
    }

    let settled = false;
    let page: Page | null = null;

    return new Promise<SniffResult>((resolve, reject) => {
      let timer: NodeJS.Timeout | undefined;

      const cleanupAndResolve = (result: SniffResult) => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        this.activeTasks.delete(taskId);
        context.close().catch(() => {});
        resolve(result);
      };

      const cleanupAndReject = (err: Error) => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        this.activeTasks.delete(taskId);
        context.close().catch(() => {});
        reject(err);
      };

      this.activeTasks.set(taskId, {
        context,
        cancel: (reason = '嗅探已取消') => {
          cleanupAndReject(new Error(reason));
        },
      });

      if (abortSignal) {
        if (abortSignal.aborted) {
          cleanupAndReject(new Error('嗅探已取消'));
          return;
        }
        abortSignal.addEventListener(
          'abort',
          () => {
            cleanupAndReject(new Error('嗅探已取消'));
          },
          { once: true },
        );
      }

      timer = setTimeout(() => {
        emit(`嗅探超时 (${timeoutMs}ms)`);
        cleanupAndReject(new Error(`视频流嗅探超时 (${timeoutMs}ms)`));
      }, timeoutMs);

      (async () => {
        try {
          // Resource blocking for speed and ad suppression
          await context.route('**/*', async (route) => {
            const req = route.request();
            const type = req.resourceType();
            const reqUrl = req.url();
            if (type === 'image' || type === 'font' || isBlockedRequestUrl(reqUrl)) {
              await route.abort().catch(() => {});
              return;
            }
            await route.continue().catch(() => {});
          });

          if (!options.useLegacyParser) {
            await context.addInitScript(() => {
              // Remove lazy loading on iframes
              const unblockLazyIframes = () => {
                document.querySelectorAll('iframe[loading="lazy"]').forEach((el) => {
                  el.removeAttribute('loading');
                });
              };

              const notify = (url: string, cachedBody?: string) => {
                const fn = (window as unknown as Record<string, unknown>).__kazumiNotifySniffed;
                if (typeof fn === 'function') {
                  (fn as (u: string, b?: string) => void)(url, cachedBody);
                }
              };

              // Hook fetch
              const origFetch = window.fetch;
              window.fetch = async function (...args: Parameters<typeof fetch>) {
                const res = await origFetch.apply(this, args);
                try {
                  const clone = res.clone();
                  const ct = clone.headers.get('content-type') || '';
                  const resUrl = clone.url || (typeof args[0] === 'string' ? args[0] : '');
                  if (
                    ct.toLowerCase().includes('mpegurl') ||
                    /\.m3u8(\?|$)/i.test(resUrl)
                  ) {
                    const text = await clone.text();
                    if (text.trim().startsWith('#EXTM3U')) {
                      const reqInit = args[1];
                      const method = (reqInit?.method || 'GET').toUpperCase();
                      notify(resUrl, method !== 'GET' ? text : undefined);
                    }
                  }
                } catch {
                  // ignore opaque / cross-origin body errors
                }
                return res;
              };

              // Hook XMLHttpRequest
              const origOpen = XMLHttpRequest.prototype.open;
              const origSend = XMLHttpRequest.prototype.send;
              XMLHttpRequest.prototype.open = function (
                method: string,
                url: string | URL,
                async?: boolean,
                user?: string | null,
                password?: string | null,
              ) {
                (this as unknown as Record<string, string>).__kzMethod = (method || 'GET').toUpperCase();
                (this as unknown as Record<string, string>).__kzUrl = String(url);
                return origOpen.call(this, method, url, async ?? true, user ?? null, password ?? null);
              };
              XMLHttpRequest.prototype.send = function (body?: Document | XMLHttpRequestBodyInit | null) {
                this.addEventListener('load', () => {
                  try {
                    if (typeof this.responseText === 'string' && this.responseText.trim().startsWith('#EXTM3U')) {
                      const method = (this as unknown as Record<string, string>).__kzMethod || 'GET';
                      const url = this.responseURL || (this as unknown as Record<string, string>).__kzUrl || '';
                      notify(url, method !== 'GET' ? this.responseText : undefined);
                    }
                  } catch {
                    // ignore non-text responses
                  }
                });
                return origSend.call(this, body);
              };

              // Scan <video> / <source> elements via MutationObserver
              const checkMediaNodes = () => {
                unblockLazyIframes();
                document.querySelectorAll('video, source').forEach((el) => {
                  const src = el.getAttribute('src') || (el as HTMLMediaElement).currentSrc || '';
                  if (src && !src.startsWith('blob:') && !src.startsWith('data:')) {
                    notify(src);
                  }
                });
              };

              if (document.readyState === 'loading') {
                document.addEventListener('DOMContentLoaded', checkMediaNodes);
              } else {
                checkMediaNodes();
              }

              const observer = new MutationObserver(() => checkMediaNodes());
              const attachObserver = () => {
                const target = document.documentElement || document.body;
                if (target) {
                  observer.observe(target, {
                    childList: true,
                    subtree: true,
                    attributes: true,
                    attributeFilter: ['src'],
                  });
                }
              };
              if (document.documentElement) {
                attachObserver();
              } else {
                document.addEventListener('DOMContentLoaded', attachObserver, { once: true });
              }
            });
          }

          page = await context.newPage();

          if (!options.useLegacyParser) {
            await page.exposeBinding('__kazumiNotifySniffed', async (_source, rawUrl: string, cachedBody?: string) => {
              if (settled || !rawUrl) return;
              let resolvedUrl = rawUrl;
              try {
                resolvedUrl = new URL(rawUrl, options.episodeUrl).toString();
              } catch {
                // keep rawUrl
              }
              if (isBlockedRequestUrl(resolvedUrl)) return;
              const format = detectFormatFromUrlOrType(resolvedUrl) || (cachedBody?.trim().startsWith('#EXTM3U') ? 'hls' : null);
              if (!format) return;

              emit(`脚本层捕获到视频源 (${format}): ${resolvedUrl}`);
              cleanupAndResolve({
                originalUrl: resolvedUrl,
                format,
                cachedPlaylistBody: cachedBody ? absolutizeM3u8IfNeeded(cachedBody, resolvedUrl) : undefined,
                referer: options.referer || '',
                userAgent: ua,
              });
            });
          }

          // Native Playwright network response listener (modern mode)
          page.on('response', async (response) => {
            if (settled || options.useLegacyParser) return;
            try {
              const status = response.status();
              if (status < 200 || status >= 400) return;

              const req = response.request();
              const resType = req.resourceType();
              if (resType === 'document' || resType === 'stylesheet' || resType === 'script' || resType === 'image' || resType === 'font') {
                return;
              }

              const resUrl = response.url();
              if (isBlockedRequestUrl(resUrl)) return;
              const headers = response.headers();
              const ct = (headers['content-type'] || '').toLowerCase();
              if (ct.includes('text/html') || ct.includes('javascript') || ct.includes('text/css')) {
                return;
              }

              const reqReferer = req.headers()['referer'] ?? '';
              const resolvedReferer = options.referer || reqReferer || '';

              let format = detectFormatFromUrlOrType(resUrl, ct);

              let pathname = '';
              try {
                pathname = new URL(resUrl).pathname.toLowerCase();
              } catch {
                pathname = resUrl.split('?')[0]!.toLowerCase();
              }

              const isTextLike =
                ct.includes('mpegurl') ||
                ct.includes('text/plain') ||
                ct.includes('application/octet-stream') ||
                pathname.endsWith('.m3u8');

              if (isTextLike) {
                const text = await response.text().catch(() => '');
                if (text.trim().startsWith('#EXTM3U')) {
                  format = 'hls';
                  const method = req.method().toUpperCase();
                  emit(`网络层命中 #EXTM3U (${method}): ${resUrl}`);
                  cleanupAndResolve({
                    originalUrl: resUrl,
                    format: 'hls',
                    cachedPlaylistBody: method !== 'GET' ? absolutizeM3u8IfNeeded(text, resUrl) : undefined,
                    referer: resolvedReferer,
                    userAgent: ua,
                  });
                  return;
                }
              }

              if (format) {
                emit(`网络层命中视频源 (${format}): ${resUrl}`);
                cleanupAndResolve({
                  originalUrl: resUrl,
                  format,
                  referer: resolvedReferer,
                  userAgent: ua,
                });
              }
            } catch {
              // ignore closed context / aborted response
            }
          });

          // Legacy iframe parser listener
          const inspectFramesForLegacy = async (frame: Frame) => {
            if (settled || !options.useLegacyParser) return;
            try {
              const frameUrl = frame.url();
              const decoded = decodeVideoSource(frameUrl);
              if (decoded) {
                emit(`传统模式命中 iframe 参数源 (${decoded.format}): ${decoded.url}`);
                cleanupAndResolve({
                  originalUrl: decoded.url,
                  format: decoded.format,
                  referer: options.referer || '',
                  userAgent: ua,
                });
                return;
              }
              const srcs = await frame
                .evaluate(() =>
                  Array.from(document.querySelectorAll('iframe'))
                    .map((el) => el.getAttribute('src') || '')
                    .filter(Boolean),
                )
                .catch(() => []);
              for (const src of srcs) {
                const abs = new URL(src, frameUrl || options.episodeUrl).toString();
                const hit = decodeVideoSource(abs);
                if (hit) {
                  emit(`传统模式命中嵌套 iframe (${hit.format}): ${hit.url}`);
                  cleanupAndResolve({
                    originalUrl: hit.url,
                    format: hit.format,
                    referer: options.referer || '',
                    userAgent: ua,
                  });
                  return;
                }
              }
            } catch {
              // ignore detached frame
            }
          };

          page.on('frameattached', (frame) => {
            emit(`检测到 iframe: ${frame.url() || '(pending)'}`);
            if (options.useLegacyParser) {
              void inspectFramesForLegacy(frame);
            }
          });
          page.on('framenavigated', (frame) => {
            if (options.useLegacyParser) {
              void inspectFramesForLegacy(frame);
            }
          });

          emit(`开始加载播放页: ${options.episodeUrl}`);
          await page.goto(options.episodeUrl, {
            waitUntil: 'domcontentloaded',
            referer: options.referer || undefined,
            timeout: Math.min(timeoutMs, 12000),
          });
          emit('页面 DOMContentLoaded 完成，继续等待流嗅探...');

          if (options.useLegacyParser && page && !settled) {
            for (const f of page.frames()) {
              await inspectFramesForLegacy(f);
            }
          }
        } catch (err) {
          if (!settled) {
            const msg = (err as Error).message || '嗅探异常';
            emit(`嗅探失败: ${msg}`);
            cleanupAndReject(err as Error);
          }
        }
      })();
    });
  }
}
