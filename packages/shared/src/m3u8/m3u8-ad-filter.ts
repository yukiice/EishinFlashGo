export interface M3u8Segment {
  duration: number;
  extinfLine: string;
  extraTags: string[];
  uri: string;
}

export interface M3u8Group {
  segments: M3u8Segment[];
  totalDuration: number;
}

export function resolveM3u8Uri(baseUrl: string, rawUri: string): string {
  const trimmed = rawUri.trim();
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return new URL(trimmed, baseUrl).toString();
}

function rewriteQuotedUriAttribute(line: string, baseUrl: string, wrapUri: (absUrl: string) => string): string {
  return line.replace(/URI="([^"]+)"/gi, (_match, rawUri: string) => {
    const abs = resolveM3u8Uri(baseUrl, rawUri);
    return `URI="${wrapUri(abs)}"`;
  });
}

export function isMasterPlaylist(content: string): boolean {
  return /^#EXT-X-STREAM-INF/m.test(content);
}

/**
 * Exact implementation of Kazumi M3u8AdFilter:
 * - Split segments into continuity groups by #EXT-X-DISCONTINUITY
 * - If groups <= 1, keep as-is
 * - Otherwise find maxDuration group and filter out groups satisfying any of:
 *   1. groupDuration < maxDuration * 0.3
 *   2. (isFirst || isLast) && groupDuration < 30.0
 *   3. groupDuration < 10.0
 * - Recalculate #EXT-X-TARGETDURATION and rebuild playlist
 */
export function filterM3u8Ads(content: string): { content: string; removedSegments: number } {
  if (isMasterPlaylist(content)) {
    return { content, removedSegments: 0 };
  }

  const lines = content.split(/\r?\n/);
  const headerLines: string[] = [];
  const footerLines: string[] = [];
  const groups: M3u8Group[] = [{ segments: [], totalDuration: 0 }];

  let currentExtraTags: string[] = [];
  let pendingExtinf: { duration: number; line: string } | null = null;
  let seenFirstSegment = false;
  let seenEndList = false;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (line.startsWith('#EXT-X-ENDLIST')) {
      seenEndList = true;
      footerLines.push(line);
      continue;
    }

    if (seenEndList) {
      footerLines.push(line);
      continue;
    }

    if (line.startsWith('#EXT-X-DISCONTINUITY')) {
      if (groups[groups.length - 1]!.segments.length > 0) {
        groups.push({ segments: [], totalDuration: 0 });
      }
      continue;
    }

    if (line.startsWith('#EXTINF:')) {
      seenFirstSegment = true;
      const durMatch = line.match(/^#EXTINF:([\d.]+)/);
      const duration = durMatch ? Number.parseFloat(durMatch[1]!) : 0;
      pendingExtinf = { duration: Number.isFinite(duration) ? duration : 0, line };
      continue;
    }

    if (line.startsWith('#')) {
      if (line.startsWith('#EXT-X-KEY') || line.startsWith('#EXT-X-MAP') || line.startsWith('#EXT-X-BYTERANGE') || line.startsWith('#EXT-X-PROGRAM-DATE-TIME')) {
        if (!seenFirstSegment && !pendingExtinf && line.startsWith('#EXT-X-KEY')) {
          currentExtraTags.push(line);
          seenFirstSegment = true;
        } else {
          currentExtraTags.push(line);
        }
      } else if (!seenFirstSegment) {
        headerLines.push(line);
      } else {
        currentExtraTags.push(line);
      }
      continue;
    }

    // URI line
    if (pendingExtinf) {
      const seg: M3u8Segment = {
        duration: pendingExtinf.duration,
        extinfLine: pendingExtinf.line,
        extraTags: currentExtraTags,
        uri: line,
      };
      const group = groups[groups.length - 1]!;
      group.segments.push(seg);
      group.totalDuration += seg.duration;
      pendingExtinf = null;
      currentExtraTags = [];
    }
  }

  const nonEmptyGroups = groups.filter((g) => g.segments.length > 0);
  if (nonEmptyGroups.length <= 1) {
    return { content, removedSegments: 0 };
  }

  let maxDuration = 0;
  let longestIndex = 0;
  for (let i = 0; i < nonEmptyGroups.length; i++) {
    if (nonEmptyGroups[i]!.totalDuration > maxDuration) {
      maxDuration = nonEmptyGroups[i]!.totalDuration;
      longestIndex = i;
    }
  }

  let removedSegments = 0;
  const keptGroups: M3u8Group[] = [];

  for (let i = 0; i < nonEmptyGroups.length; i++) {
    const group = nonEmptyGroups[i]!;
    if (i === longestIndex) {
      keptGroups.push(group);
      continue;
    }
    const isFirstOrLast = i === 0 || i === nonEmptyGroups.length - 1;
    const isAd =
      group.totalDuration < maxDuration * 0.3 ||
      (isFirstOrLast && group.totalDuration < 30.0) ||
      group.totalDuration < 10.0;

    if (isAd) {
      removedSegments += group.segments.length;
    } else {
      keptGroups.push(group);
    }
  }

  if (keptGroups.length === 0) {
    return { content, removedSegments: 0 };
  }

  let maxSegDuration = 1;
  for (const g of keptGroups) {
    for (const seg of g.segments) {
      if (seg.duration > maxSegDuration) {
        maxSegDuration = seg.duration;
      }
    }
  }
  const targetDuration = Math.max(1, Math.ceil(maxSegDuration));

  const rebuiltHeaders = headerLines.map((line) =>
    line.startsWith('#EXT-X-TARGETDURATION:') ? `#EXT-X-TARGETDURATION:${targetDuration}` : line,
  );
  if (!rebuiltHeaders.some((l) => l.startsWith('#EXT-X-TARGETDURATION:'))) {
    rebuiltHeaders.push(`#EXT-X-TARGETDURATION:${targetDuration}`);
  }

  const outLines: string[] = [...rebuiltHeaders];
  for (let gi = 0; gi < keptGroups.length; gi++) {
    if (gi > 0) {
      outLines.push('#EXT-X-DISCONTINUITY');
    }
    for (const seg of keptGroups[gi]!.segments) {
      for (const tag of seg.extraTags) {
        outLines.push(tag);
      }
      outLines.push(seg.extinfLine);
      outLines.push(seg.uri);
    }
  }
  outLines.push(...footerLines);

  return {
    content: outLines.join('\n') + '\n',
    removedSegments,
  };
}

export interface RewriteM3u8Options {
  baseUrl: string;
  enableAdFilter?: boolean;
  wrapPlaylistUri: (absoluteUrl: string) => string;
  wrapSegmentUri: (absoluteUrl: string) => string;
}

export function rewriteM3u8Playlist(rawContent: string, options: RewriteM3u8Options): string {
  const workingContent = options.enableAdFilter
    ? filterM3u8Ads(rawContent).content
    : rawContent;

  const master = isMasterPlaylist(workingContent);
  const lines = workingContent.split(/\r?\n/);
  const output: string[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      continue;
    }

    if (line.startsWith('#')) {
      if (/URI="[^"]+"/i.test(line)) {
        const wrapper = line.startsWith('#EXT-X-MEDIA') ? options.wrapPlaylistUri : options.wrapSegmentUri;
        output.push(rewriteQuotedUriAttribute(line, options.baseUrl, wrapper));
      } else {
        output.push(line);
      }
      continue;
    }

    const abs = resolveM3u8Uri(options.baseUrl, line);
    output.push(master ? options.wrapPlaylistUri(abs) : options.wrapSegmentUri(abs));
  }

  return output.join('\n') + '\n';
}
