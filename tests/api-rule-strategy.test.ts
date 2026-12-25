import { describe, expect, it } from 'vitest';
import {
  evalRestrictedJsonPath,
  validateRestrictedJsonPath,
  type Plugin,
} from '@kazumi/shared';
import {
  parseApiChaptersResponse,
  parseApiSearchResponse,
} from '../apps/server/src/services/rule-engine/api-strategy.js';

describe('api-rule-strategy', () => {
  it('validates restricted JSONPath and rejects unsafe expressions', () => {
    expect(validateRestrictedJsonPath('$.data.list[*]')).toBe(true);
    expect(validateRestrictedJsonPath("$['data'][0].title")).toBe(true);
    expect(validateRestrictedJsonPath('$..title')).toBe(false);
    expect(validateRestrictedJsonPath('$.list[?(@.id==1)]')).toBe(false);
    expect(validateRestrictedJsonPath('data.list')).toBe(false);

    const sample = { data: { items: [{ name: 'A' }, { name: 'B' }] } };
    expect(evalRestrictedJsonPath(sample, '$.data.items[*].name')).toEqual(['A', 'B']);
  });

  it('parses API search with sourceTemplate', () => {
    const plugin: Plugin = {
      api: '10',
      type: 'anime',
      name: 'ApiMock',
      version: '1.0',
      muliSources: true,
      useWebview: false,
      useNativePlayer: true,
      usePost: false,
      useLegacyParser: false,
      adBlocker: false,
      userAgent: '',
      referer: '',
      baseURL: 'https://api.example.com',
      searchURL: '',
      searchList: '',
      searchName: '',
      searchResult: '',
      chapterRoads: '',
      chapterResult: '',
      searchMode: 'api',
      searchApiConfig: {
        listPath: '$.data[*]',
        namePath: '$.vod_name',
        sourceTemplate: '/detail/@vod_id',
      },
    };

    const json = {
      data: [
        { vod_id: 42, vod_name: '孤独摇滚' },
        { vod_id: 43, vod_name: '轻音少女' },
      ],
    };

    const items = parseApiSearchResponse(json, plugin);
    expect(items).toEqual([
      { name: '孤独摇滚', src: 'https://api.example.com/detail/42' },
      { name: '轻音少女', src: 'https://api.example.com/detail/43' },
    ]);
  });

  it('parses nested and delimited chapter modes with episodePage template', () => {
    const nestedPlugin: Plugin = {
      api: '10',
      type: 'anime',
      name: 'NestedApi',
      version: '1.0',
      muliSources: true,
      useWebview: false,
      useNativePlayer: true,
      usePost: false,
      useLegacyParser: false,
      adBlocker: false,
      userAgent: '',
      referer: '',
      baseURL: 'https://api.example.com',
      searchURL: '',
      searchList: '',
      searchName: '',
      searchResult: '',
      chapterRoads: '',
      chapterResult: '',
      chapterMode: 'api',
      chapterApiConfig: {
        format: 'nested',
        roadsPath: '$.roads[*]',
        roadNamePath: '$.label',
        episodesPath: '$.eps[*]',
        episodeNamePath: '$.title',
        episodePage: '/watch/@id/@road/@episode',
        variables: { id: '$.animeId' },
      },
    };

    const nestedJson = {
      animeId: '999',
      roads: [
        {
          label: '主线路',
          eps: [{ title: '第1话' }, { title: '第2话' }],
        },
      ],
    };
    const nestedRoads = parseApiChaptersResponse(nestedJson, nestedPlugin, '999');
    expect(nestedRoads).toEqual([
      {
        name: '主线路',
        data: [
          'https://api.example.com/watch/999/1/1',
          'https://api.example.com/watch/999/1/2',
        ],
        identifier: ['第1话', '第2话'],
      },
    ]);

    const delimitedPlugin: Plugin = {
      ...nestedPlugin,
      chapterApiConfig: {
        format: 'delimited',
        delimitedRoadsPath: '$.vod_play_url',
        roadSeparator: '$$$',
        episodeSeparator: '#',
        fieldSeparator: '$',
      },
    };
    const delimitedRoads = parseApiChaptersResponse(
      {
        vod_play_url: '第1集$https://cdn.test/1.m3u8#第2集$https://cdn.test/2.m3u8$$$HD1$https://cdn.test/hd1.m3u8',
      },
      delimitedPlugin,
      '1',
    );
    expect(delimitedRoads).toHaveLength(2);
    expect(delimitedRoads[0]!.data).toEqual(['https://cdn.test/1.m3u8', 'https://cdn.test/2.m3u8']);
    expect(delimitedRoads[1]!.identifier).toEqual(['HD1']);
  });

  it('supports KazumiRules v10 nested request, sourcePath, roadNamesPath, roadEpisodesPath and episodePage object', () => {
    const cyfzLike: Plugin = {
      api: '10',
      type: 'anime',
      name: 'cyfzLike',
      version: '1.1',
      muliSources: true,
      useWebview: true,
      useNativePlayer: true,
      usePost: false,
      useLegacyParser: false,
      adBlocker: false,
      userAgent: '',
      referer: '',
      baseURL: 'https://www.cyfz.org',
      searchURL: '',
      searchList: '',
      searchName: '',
      searchResult: '',
      chapterRoads: '',
      chapterResult: '',
      searchMode: 'api',
      chapterMode: 'api',
      searchApiConfig: {
        request: {
          method: 'GET',
          url: 'https://www.cyfz.org/index.php/ajax/suggest',
          query: { mid: '1', wd: '@keyword', limit: '30' },
        },
        listPath: '$.list[*]',
        namePath: '$.name',
        sourcePath: '$.id',
      },
      chapterApiConfig: {
        request: {
          method: 'GET',
          url: 'https://www.cyfz.org/api.php/app/video_detail',
          query: { id: '@source' },
        },
        format: 'delimited',
        roadNamesPath: '$.data.vod_play_from',
        roadEpisodesPath: '$.data.vod_play_url',
        roadSeparator: '$$$',
        episodeSeparator: '#',
        fieldSeparator: '$',
        episodePage: {
          url: 'https://www.cyfz.org/vodplay/@source-@episodeNumber-@roadNumber.html',
          query: {},
        },
      },
    };

    const items = parseApiSearchResponse(
      { list: [{ id: 5366, name: '学生会也有洞！' }] },
      cyfzLike,
    );
    expect(items).toEqual([{ name: '学生会也有洞！', src: '5366' }]);

    const roads = parseApiChaptersResponse(
      {
        data: {
          vod_play_from: 'jsm3u8$$$cyfunC',
          vod_play_url: '第1集$a.m3u8#第2集$b.m3u8$$$第1集$c.m3u8',
        },
      },
      cyfzLike,
      '5366',
    );
    expect(roads).toHaveLength(2);
    expect(roads[0]!.name).toBe('jsm3u8');
    expect(roads[0]!.data).toEqual([
      'https://www.cyfz.org/vodplay/5366-1-1.html',
      'https://www.cyfz.org/vodplay/5366-2-1.html',
    ]);
    expect(roads[1]!.name).toBe('cyfunC');
    expect(roads[1]!.data).toEqual(['https://www.cyfz.org/vodplay/5366-1-2.html']);
  });
});
