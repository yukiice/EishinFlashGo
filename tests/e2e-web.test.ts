import path from 'node:path';
import { chromium, type Browser } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServerApp, type AppContext } from '../apps/server/src/app.js';

describe('Web UI E2E (iPad Portrait & Landscape viewports)', () => {
  let ctx: AppContext;
  let baseUrl = '';
  let browser: Browser;

  beforeAll(async () => {
    const webDistDir = path.resolve(process.cwd(), 'apps/web/dist');
    ctx = await createServerApp({ dbPath: ':memory:', webDistDir });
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

    await page.goto(baseUrl, { waitUntil: 'networkidle' });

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

  it('does not trigger brightness or seek gestures on desktop mouse hover over /video player', async () => {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
    });
    const page = await context.newPage();

    await page.goto(baseUrl, { waitUntil: 'networkidle' });
    await page.evaluate(() => {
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

    await page.goto(`${baseUrl}/video`, { waitUntil: 'domcontentloaded' });
    const touchArea = page.locator('.player-touch-area');
    await touchArea.waitFor({ state: 'visible' });

    // Move mouse across the player surface without pressing buttons
    await page.mouse.move(100, 100);
    await page.mouse.move(600, 300, { steps: 10 });
    await page.mouse.move(200, 500, { steps: 10 });

    await expect(page.getByText(/画面亮度/).count()).resolves.toBe(0);
    await expect(page.getByText(/^\(\+\d+s\)$/).count()).resolves.toBe(0);
    await context.close();
  });
});
