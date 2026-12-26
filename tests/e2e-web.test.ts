import path from 'node:path';
import { chromium, type Browser, type Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createServerApp, type AppContext } from '../apps/server/src/app.js';

async function setPlayerFixture(page: Page) {
  await page.addInitScript(() => {
    sessionStorage.setItem(
      'kazumi_playback_payload',
      JSON.stringify({
        bangumi: { id: 1, name: 'HoverTest', name_cn: 'HoverTest' },
        pluginName: 'E2EMockRule',
        animeTitle: 'HoverTest',
        animeSrc: 'https://example.com/1',
        roads: [{ name: 'Road 1', data: ['https://example.com/play/1'], identifier: ['第1集'] }],
        roadIndex: 0,
        episodeIndex: 0,
      }),
    );
  });
}

describe('Web UI E2E (iPad Portrait & Landscape viewports)', () => {
  let ctx: AppContext;
  let baseUrl = '';
  let browser: Browser;

  beforeAll(async () => {
    const webDistDir = path.resolve(process.cwd(), 'apps/web/dist');
    ctx = await createServerApp({
      dbPath: ':memory:',
      webDistDir,
      config: { host: '127.0.0.1', accessPassword: '', dandanAppId: '', dandanAppKey: '' },
    });
    await ctx.app.listen({ host: '127.0.0.1', port: 0 });
    const addr = ctx.app.server.address() as { port: number };
    baseUrl = `http://127.0.0.1:${addr.port}`;
    browser = await chromium.launch({ headless: true });
  });

  afterAll(async () => {
    await browser?.close();
    await ctx?.close();
  });

  it('completes onboarding, renders NavigationRail on iPad landscape, NavigationBar on portrait, and imports/manages plugins', async () => {
    const context = await browser.newContext({
      viewport: { width: 1180, height: 820 }, // iPad Air landscape
    });
    const page = await context.newPage();

    await page.route('**/api/bangumi/trending?*', (route) => route.fulfill({ json: { data: [] } }));
    await page.goto(baseUrl);

    // Onboarding step 1 -> 2 -> 3 -> skip
    await page.getByText('欢迎使用 Kazumi Web').waitFor({ state: 'visible' });
    await page.getByRole('button', { name: '同意并继续' }).click();
    await page.getByRole('button', { name: '下一步' }).click();
    await page.getByRole('button', { name: /跳过/ }).click();

    // Landscape: should show NavigationRail ("主导航") and search FAB
    await page.waitForURL('**/popular');
    await page.locator('aside[aria-label="主导航"]').waitFor({ state: 'visible' });
    await expect(page.locator('nav[aria-label="底部导航"]').count()).resolves.toBe(0);

    // Switch to portrait iPad viewport (820x1180)
    await page.setViewportSize({ width: 820, height: 1180 });
    await page.locator('nav[aria-label="底部导航"]').waitFor({ state: 'visible' });
    await expect(page.locator('aside[aria-label="主导航"]').count()).resolves.toBe(0);

    // Switch back to landscape and navigate to My -> Plugin Manage
    await page.setViewportSize({ width: 1180, height: 820 });
    await page.locator('aside[aria-label="主导航"]').waitFor({ state: 'visible' });
    await page.getByRole('button', { name: '我的' }).click();
    await page.waitForURL('**/my');
    await page.getByText('近 7 天观看时长').waitFor({ state: 'visible' });

    await page.getByRole('button', { name: /规则管理/ }).click();
    await page.waitForURL('**/settings/plugin');

    // Import a rule via FAB -> text import
    await page.getByRole('button', { name: '添加规则' }).click();
    await page.getByRole('button', { name: /从文本/ }).click();

    const samplePlugin = {
      api: '10',
      type: 'anime',
      name: 'E2EMockRule',
      version: '1.0',
      muliSources: true,
      useWebview: true,
      useNativePlayer: true,
      usePost: false,
      useLegacyParser: false,
      adBlocker: true,
      userAgent: '',
      referer: '',
      baseURL: 'https://example.com',
      searchURL: 'https://example.com/s?q=@keyword',
      searchList: '//li',
      searchName: '//a',
      searchResult: '//a',
      chapterRoads: '//ul',
      chapterResult: '//a',
    };
    await page.locator('textarea').fill(JSON.stringify(samplePlugin));
    await page.getByRole('button', { name: '解析并导入' }).click();

    await page.getByText('E2EMockRule').first().waitFor({ state: 'visible' });
    await context.close();
  });

  it('retries startup without redirecting an existing user to onboarding', async () => {
    const page = await browser.newPage();
    try {
      const settings = { ...ctx.db.getSettings(), onboardingCompleted: true };
      let attempts = 0;
      await page.route('**/api/settings', (route) => {
        attempts++;
        return attempts === 1
          ? route.fulfill({ status: 503, json: { error: 'offline' } })
          : route.fulfill({ json: { settings } });
      });
      await page.route('**/api/bangumi/trending?*', (route) => route.fulfill({ json: { data: [] } }));
      await page.goto(baseUrl);
      await page.getByRole('alert').waitFor();
      expect(new URL(page.url()).pathname).toBe('/');
      await page.getByRole('button', { name: '重试' }).click();
      await page.waitForURL('**/popular');
      expect(attempts).toBe(2);
    } finally {
      await page.close();
    }
  });

  it('pauses after an error and retries exactly the failed page without losing earlier results', async () => {
    const page = await browser.newPage();
    try {
      const offsets: number[] = [];
      await page.route('**/api/bangumi/trending?*', (route) => {
        const offset = Number(new URL(route.request().url()).searchParams.get('offset'));
        offsets.push(offset);
        if (offsets.length === 1 || offsets.length === 3) {
          return route.fulfill({ status: 503, json: { error: '加载失败' } });
        }
        const data = Array.from({ length: offset === 0 ? 24 : 1 }, (_, i) => ({
          id: offset + i + 1, name: '番剧 ' + (offset + i + 1),
        }));
        return route.fulfill({ json: { data } });
      });
      await page.goto(baseUrl + '/popular');
      const retry = page.getByRole('button', { name: '重试' });
      await retry.waitFor();
      await page.waitForLoadState('networkidle');
      expect(offsets).toEqual([0]);
      await retry.click();
      await page.getByText('番剧 24', { exact: true }).scrollIntoViewIfNeeded();
      await retry.waitFor();
      await page.waitForLoadState('networkidle');
      expect(offsets).toEqual([0, 0, 24]);
      await retry.click();
      await page.getByText('番剧 25', { exact: true }).waitFor();
      expect(await page.getByText('番剧 1', { exact: true }).count()).toBe(1);
      expect(offsets).toEqual([0, 0, 24, 24]);
    } finally {
      await page.close();
    }
  });

  it('recovers from a missing lazy route bundle by reloading the same page', async () => {
    const page = await browser.newPage();
    try {
      await page.route('**/assets/MyPage-*.js', (route) => route.abort(), { times: 1 });
      await page.goto(baseUrl + '/my');
      await page.getByRole('button', { name: '重新加载' }).click({ timeout: 5000 });
      await page.getByText('近 7 天观看时长').waitFor({ timeout: 5000 });
      expect(new URL(page.url()).pathname).toBe('/my');
    } finally {
      await page.close();
    }
  });

  it('authenticates browser navigation, retries SSE and loads the protected HLS playlist on demand', async () => {
    const credentials = { username: 'kazumi', password: 'only-for-this-test' };
    const secured = await createServerApp({
      dbPath: ':memory:',
      config: {
        host: '127.0.0.1', accessPassword: credentials.password, dandanAppId: '', dandanAppKey: '',
      },
    });
    const page = await browser.newPage({ httpCredentials: credentials });
    try {
      const origin = await secured.app.listen({ host: '127.0.0.1', port: 0 });
      const sniff = vi.spyOn(secured.pool, 'sniff')
        .mockRejectedValueOnce(new Error('测试解析失败'))
        .mockResolvedValue({
          originalUrl: 'https://example.invalid/index.m3u8',
          format: 'hls', referer: '', userAgent: 'test',
          cachedPlaylistBody: '#EXTM3U\n#EXT-X-TARGETDURATION:5\n#EXTINF:5,\nfixture.ts\n#EXT-X-ENDLIST',
        });
      // The playlist is real. Never request media from the external fixture URL.
      await page.route('**/api/stream/*/seg?*', (route) => route.abort());
      await setPlayerFixture(page);
      const scriptPaths: string[] = [];
      page.on('request', (req) => {
        if (req.resourceType() === 'script') scriptPaths.push(new URL(req.url()).pathname);
      });
      await page.goto(origin + '/video');
      await page.getByText('测试解析失败').waitFor({ timeout: 5000 });
      expect(scriptPaths.some((path) => path.includes('/hls-'))).toBe(false);
      const playlist = page.waitForResponse('**/api/stream/*/index.m3u8', { timeout: 5000 });
      await page.getByRole('button', { name: '重试嗅探' }).click();
      expect((await playlist).status()).toBe(200);
      expect(sniff).toHaveBeenCalledTimes(2);
      const native = await page.evaluate(() =>
        Boolean(document.createElement('video').canPlayType('application/vnd.apple.mpegurl')),
      );
      expect(scriptPaths.some((path) => path.includes('/hls-'))).toBe(!native);
    } finally {
      await page.close();
      await secured.close();
    }
  });

  it('does not trigger brightness or seek gestures on desktop mouse hover over /video player', async () => {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
    });
    const page = await context.newPage();

    await page.route('**/api/bangumi/subjects/*/episodes', (route) => route.fulfill({ json: { data: [] } }));
    // Keep resolution pending so no upstream site or playback error can cover the gesture layer.
    await page.route('**/api/video/resolve/stream?*', () => {});
    await setPlayerFixture(page);

    await page.goto(`${baseUrl}/video`, { waitUntil: 'domcontentloaded' });
    const touchArea = page.locator('.player-touch-area');
    await touchArea.waitFor({ state: 'visible' });

    const brightness = page.getByText(/画面亮度/);
    const seek = page.getByText(/^(?:\d+:)?\d{2}:\d{2} \([+-]\d+s\)$/);
    // Check after each movement so a second HUD cannot mask an earlier one.
    await page.mouse.move(100, 100);
    for (const [x, y] of [[600, 100], [200, 100], [200, 500]] as const) {
      await page.mouse.move(x, y, { steps: 5 });
      expect(await brightness.count()).toBe(0);
      expect(await seek.count()).toBe(0);
    }

    // Positive controls verify the same locators actually detect the two touch HUDs.
    const start = { pointerId: 7, pointerType: 'touch', clientX: 150, clientY: 180 };
    for (const [x, y, hud] of [[450, 180, seek], [50, 180, seek], [150, 420, brightness]] as const) {
      await touchArea.dispatchEvent('pointerdown', start);
      await touchArea.dispatchEvent('pointermove', { ...start, clientX: x, clientY: y });
      await hud.waitFor({ state: 'visible', timeout: 2000 });
      if (hud === seek) expect(await hud.textContent()).toContain(x > start.clientX ? '(+' : '(-');
      await touchArea.dispatchEvent('pointerup', start);
    }
    await context.close();
  });
});
