import { describe, expect, it } from 'vitest';
import { filterM3u8Ads, rewriteM3u8Playlist } from '@kazumi/shared';

describe('m3u8-ad-filter', () => {
  it('keeps single continuity group untouched', () => {
    const m3u8 = [
      '#EXTM3U',
      '#EXT-X-VERSION:3',
      '#EXT-X-TARGETDURATION:6',
      '#EXTINF:5.0,',
      'seg1.ts',
      '#EXTINF:5.0,',
      'seg2.ts',
      '#EXT-X-ENDLIST',
    ].join('\n');

    const res = filterM3u8Ads(m3u8);
    expect(res.removedSegments).toBe(0);
    expect(res.content).toBe(m3u8);
  });

  it('filters out ad discontinuity groups and recalculates TARGETDURATION', () => {
    const m3u8 = [
      '#EXTM3U',
      '#EXT-X-VERSION:3',
      '#EXT-X-TARGETDURATION:15',
      // Head ad (<30s and <30%)
      '#EXTINF:12.0,',
      'ad-head-1.ts',
      '#EXT-X-DISCONTINUITY',
      // Main content (120s total)
      '#EXTINF:6.0,',
      'main-1.ts',
      '#EXTINF:6.0,',
      'main-2.ts',
      '#EXTINF:108.0,',
      'main-3.ts',
      '#EXT-X-DISCONTINUITY',
      // Mid ad (<10s)
      '#EXTINF:5.0,',
      'ad-mid.ts',
      '#EXT-X-DISCONTINUITY',
      // Tail ad (<30s)
      '#EXTINF:14.0,',
      'ad-tail.ts',
      '#EXT-X-ENDLIST',
    ].join('\n');

    const res = filterM3u8Ads(m3u8);
    expect(res.removedSegments).toBe(3);
    expect(res.content).not.toContain('ad-head-1.ts');
    expect(res.content).not.toContain('ad-mid.ts');
    expect(res.content).not.toContain('ad-tail.ts');
    expect(res.content).toContain('main-1.ts');
    expect(res.content).toContain('main-3.ts');
    expect(res.content).toContain('#EXT-X-TARGETDURATION:108');
  });

  it('absolutizes and rewrites relative segment URIs and EXT-X-KEY URIs', () => {
    const m3u8 = [
      '#EXTM3U',
      '#EXT-X-TARGETDURATION:5',
      '#EXT-X-KEY:METHOD=AES-128,URI="enc.key"',
      '#EXTINF:5.0,',
      'chunks/001.ts',
      '#EXT-X-ENDLIST',
    ].join('\n');

    const rewritten = rewriteM3u8Playlist(m3u8, {
      baseUrl: 'https://cdn.example.com/hls/ep1/index.m3u8',
      enableAdFilter: true,
      wrapPlaylistUri: (u) => `/p?u=${encodeURIComponent(u)}`,
      wrapSegmentUri: (u) => `/s?u=${encodeURIComponent(u)}`,
    });

    expect(rewritten).toContain(
      'URI="/s?u=https%3A%2F%2Fcdn.example.com%2Fhls%2Fep1%2Fenc.key"',
    );
    expect(rewritten).toContain('/s?u=https%3A%2F%2Fcdn.example.com%2Fhls%2Fep1%2Fchunks%2F001.ts');
  });
});
