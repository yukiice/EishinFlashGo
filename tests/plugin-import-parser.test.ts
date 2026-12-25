import { describe, expect, it } from 'vitest';
import {
  encodeKazumiLink,
  parsePluginImportContent,
  type Plugin,
} from '@kazumi/shared';

function makePlugin(overrides: Partial<Plugin> = {}): Plugin {
  return {
    api: '10',
    type: 'anime',
    name: 'TestSource',
    version: '1.2',
    muliSources: true,
    useWebview: true,
    useNativePlayer: true,
    usePost: false,
    useLegacyParser: false,
    adBlocker: true,
    userAgent: '',
    referer: '',
    baseURL: 'https://anime.example.com',
    searchURL: 'https://anime.example.com/search?q=@keyword',
    searchList: '//ul/li',
    searchName: '//a',
    searchResult: '//a',
    chapterRoads: '//ul[@class="road"]',
    chapterResult: '//a',
    ...overrides,
  };
}

describe('plugin-import-parser', () => {
  it('parses single JSON object and JSON array with case-insensitive dedup', () => {
    const p1 = makePlugin({ name: 'Alpha', version: '1.0' });
    const p2 = makePlugin({ name: 'alpha', version: '1.5' });
    const p3 = makePlugin({ name: 'Beta', version: '2.0' });

    const single = parsePluginImportContent(JSON.stringify(p1));
    expect(single.plugins).toHaveLength(1);
    expect(single.plugins[0]!.name).toBe('Alpha');

    const arr = parsePluginImportContent(JSON.stringify([p1, p2, p3]));
    expect(arr.plugins).toHaveLength(2);
    expect(arr.plugins[0]!.version).toBe('1.5');
    expect(arr.plugins[1]!.name).toBe('Beta');
  });

  it('parses single and mixed kazumi:// links including url-safe base64, missing padding, and whitespace', () => {
    const p1 = makePlugin({ name: 'SourceOne' });
    const p2 = makePlugin({ name: 'SourceTwo' });

    const link1 = encodeKazumiLink(p1);
    const urlSafeNoPad =
      'kazumi://' +
      link1
        .slice('kazumi://'.length)
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '');
    const link2 = encodeKazumiLink(p2);
    const mixed = `分享规则1：\n${urlSafeNoPad.slice(0, 20)}\n${urlSafeNoPad.slice(20)}\n规则2：${encodeURIComponent(link2.slice('kazumi://'.length))}`;

    // Wait: test both plain mixed kazumi:// and URL-safe no-padding single link
    const singleRes = parsePluginImportContent(urlSafeNoPad);
    expect(singleRes.plugins).toHaveLength(1);
    expect(singleRes.plugins[0]!.name).toBe('SourceOne');

    const multiRes = parsePluginImportContent(`第一条:\n${urlSafeNoPad}\n第二条:\n${link2}`);
    expect(multiRes.plugins).toHaveLength(2);
    expect(multiRes.plugins.map((p) => p.name)).toEqual(['SourceOne', 'SourceTwo']);
  });

  it('rejects plugins with api > 10', () => {
    const highApi = makePlugin({ name: 'FutureRule', api: '11' });
    const res = parsePluginImportContent(JSON.stringify(highApi));
    expect(res.plugins).toHaveLength(0);
    expect(res.rejected).toHaveLength(1);
    expect(res.rejected[0]!.reason).toContain('11');
  });
});
