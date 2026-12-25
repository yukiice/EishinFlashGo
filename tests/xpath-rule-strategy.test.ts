import { describe, expect, it } from 'vitest';
import { normalizeEpisodeUrl, type Plugin } from '@kazumi/shared';
import {
  buildXPathSearchRequest,
  parseXPathChaptersHtml,
  parseXPathSearchHtml,
} from '../apps/server/src/services/rule-engine/xpath-strategy.js';

const mockPlugin: Plugin = {
  api: '10',
  type: 'anime',
  name: 'MockXPath',
  version: '1.0',
  muliSources: true,
  useWebview: true,
  useNativePlayer: true,
  usePost: false,
  useLegacyParser: false,
  adBlocker: false,
  userAgent: 'TestUA/1.0',
  referer: 'https://mock.anime.test',
  baseURL: 'https://mock.anime.test',
  searchURL: 'https://mock.anime.test/search?wd=@keyword&page=1',
  searchList: '//div[@class="list"]/article',
  searchName: '//h3/a',
  searchResult: '//h3/a',
  chapterRoads: '//div[@class="roads"]/ul',
  chapterResult: '//li/a',
};

describe('xpath-rule-strategy', () => {
  it('constructs GET and POST form search requests properly', () => {
    const getReq = buildXPathSearchRequest(mockPlugin, '芙莉莲', 'TestUA/1.0', 'sid=abc');
    expect(getReq.method).toBe('GET');
    expect(getReq.url).toBe('https://mock.anime.test/search?wd=%E8%8A%99%E8%8E%89%E8%8E%B2&page=1');
    expect(getReq.headers.Cookie).toBe('sid=abc');

    const postPlugin = { ...mockPlugin, usePost: true };
    const postReq = buildXPathSearchRequest(postPlugin, '芙莉莲', 'TestUA/1.0');
    expect(postReq.method).toBe('POST');
    expect(postReq.url).toBe('https://mock.anime.test/search');
    expect(postReq.body).toBe('wd=%E8%8A%99%E8%8E%89%E8%8E%B2&page=1');
    expect(postReq.headers['Content-Type']).toContain('application/x-www-form-urlencoded');
  });

  it('rewrites // relative XPaths to .// scoped per searchList node', () => {
    const html = `
      <html><body>
        <div class="list">
          <article><h3><a href="/detail/101">葬送的芙莉莲</a></h3></article>
          <article><h3><a href="detail/102">迷宫饭</a></h3></article>
        </div>
      </body></html>
    `;
    const { items } = parseXPathSearchHtml(html, mockPlugin);
    expect(items).toEqual([
      { name: '葬送的芙莉莲', src: 'https://mock.anime.test/detail/101' },
      { name: '迷宫饭', src: 'https://mock.anime.test/detail/102' },
    ]);
  });

  it('normalizes relative episode URLs and parses multi-road chapters', () => {
    expect(normalizeEpisodeUrl('https://mock.anime.test', '//cdn.test/v/1')).toBe('https://cdn.test/v/1');
    expect(normalizeEpisodeUrl('https://mock.anime.test', '/play/1-1')).toBe('https://mock.anime.test/play/1-1');

    const chapterHtml = `
      <html><body>
        <div class="roads">
          <ul>
            <li><a href="/play/101-1">第01集</a></li>
            <li><a href="/play/101-2">第02集</a></li>
          </ul>
          <ul>
            <li><a href="/play/101-b-1">备用01</a></li>
          </ul>
        </div>
      </body></html>
    `;
    const { roads } = parseXPathChaptersHtml(chapterHtml, mockPlugin);
    expect(roads).toHaveLength(2);
    expect(roads[0]).toEqual({
      name: '线路1',
      data: ['https://mock.anime.test/play/101-1', 'https://mock.anime.test/play/101-2'],
      identifier: ['第01集', '第02集'],
    });
    expect(roads[1]!.identifier).toEqual(['备用01']);
  });
});
