import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  filterDanmakuByShields,
  parseDanmakuPField,
  parseDanmakuXml,
} from '@kazumi/shared';
import { generateDandanSignature } from '../apps/server/src/services/danmaku.js';

describe('danmaku-auth and parser', () => {
  it('generates exact SHA256 Base64 signature matching DanDanPlay specification', () => {
    const appId = 'myAppId';
    const secret = 'mySecret';
    const ts = 1700000000;
    const pathname = '/api/v2/comment/12345';

    const expected = crypto
      .createHash('sha256')
      .update(`${appId}${ts}${pathname}${secret}`, 'utf8')
      .digest('base64');

    expect(generateDandanSignature(appId, secret, ts, pathname)).toBe(expected);
  });

  it('parses DanmakuEntry p field, XML, and applies shield filters', () => {
    const entry = parseDanmakuPField('12.5,5,16711680,[BiliBili]', '前方高能');
    expect(entry).toEqual({
      time: 12.5,
      type: 5,
      colorInt: 16711680,
      color: '#ff0000',
      source: '[BiliBili]',
      message: '前方高能',
    });

    const xml = `<i><d p="3.2,1,25,65280,1700,0,abc,1">草</d><d p="5.0,4,25,16777215,1700,0,def,2">剧透警告</d></i>`;
    const xmlEntries = parseDanmakuXml(xml);
    expect(xmlEntries).toHaveLength(2);
    expect(xmlEntries[0]!.color).toBe('#00ff00');

    const filtered = filterDanmakuByShields(xmlEntries, [
      { id: 1, ruleType: 'keyword', pattern: '剧透', enabled: true, createdAt: 0 },
    ]);
    expect(filtered).toHaveLength(1);
    expect(filtered[0]!.message).toBe('草');
  });
});
