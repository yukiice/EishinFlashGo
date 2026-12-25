import type { DanmakuEntry, DanmakuShieldRule, DanmakuType } from '../schemas/danmaku.js';

export function colorIntToHex(colorInt: number): string {
  const normalized = Number.isFinite(colorInt) ? (colorInt >>> 0) & 0xffffff : 0xffffff;
  return `#${normalized.toString(16).padStart(6, '0')}`;
}

export function parseDanmakuPField(p: string, message: string): DanmakuEntry | null {
  const parts = p.split(',');
  if (parts.length < 3) return null;

  const time = Number.parseFloat(parts[0]!);
  const rawType = Number.parseInt(parts[1]!, 10);
  const colorInt = Number.parseInt(parts[2]!, 10);
  const source = (parts[3] ?? '').trim() || '[DanDan]';

  if (!Number.isFinite(time) || time < 0) return null;

  let type: DanmakuType = 1;
  if (rawType === 4) type = 4;
  else if (rawType === 5) type = 5;

  return {
    time,
    type,
    colorInt: Number.isFinite(colorInt) ? colorInt : 16777215,
    color: colorIntToHex(Number.isFinite(colorInt) ? colorInt : 16777215),
    source,
    message: message.trim(),
  };
}

export function parseDanmakuList(
  comments: Array<{ p?: string; m?: string }>,
): DanmakuEntry[] {
  const entries: DanmakuEntry[] = [];
  for (const c of comments) {
    if (!c.p || !c.m) continue;
    const parsed = parseDanmakuPField(c.p, c.m);
    if (parsed && parsed.message) {
      entries.push(parsed);
    }
  }
  entries.sort((a, b) => a.time - b.time);
  return entries;
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCodePoint(Number.parseInt(dec, 10)));
}

export function parseDanmakuXml(xml: string): DanmakuEntry[] {
  const entries: DanmakuEntry[] = [];
  const regex = /<d\s+p="([^"]+)"[^>]*>([\s\S]*?)<\/d>/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(xml)) !== null) {
    const pAttr = match[1]!;
    const msg = decodeXmlEntities(match[2]!).trim();
    if (!msg) continue;
    // Bilibili XML format: time,type,fontSize,colorInt,timestamp,pool,hash,dmid
    const parts = pAttr.split(',');
    const mappedP =
      parts.length >= 4
        ? `${parts[0]},${parts[1]},${parts[3]},[XML]`
        : pAttr;
    const parsed = parseDanmakuPField(mappedP, msg);
    if (parsed) entries.push(parsed);
  }
  entries.sort((a, b) => a.time - b.time);
  return entries;
}

export function filterDanmakuByShields(
  entries: DanmakuEntry[],
  shields: DanmakuShieldRule[],
): DanmakuEntry[] {
  const active = shields.filter((s) => s.enabled && s.pattern.trim());
  if (active.length === 0) return entries;

  const compiledRegexes: RegExp[] = [];
  const keywords: string[] = [];
  const sources: string[] = [];

  for (const rule of active) {
    if (rule.ruleType === 'keyword') {
      keywords.push(rule.pattern.toLowerCase());
    } else if (rule.ruleType === 'source') {
      sources.push(rule.pattern.toLowerCase());
    } else if (rule.ruleType === 'regex') {
      try {
        compiledRegexes.push(new RegExp(rule.pattern, 'i'));
      } catch {
        // Ignore invalid user regex
      }
    }
  }

  return entries.filter((entry) => {
    const msgLower = entry.message.toLowerCase();
    const srcLower = entry.source.toLowerCase();
    if (keywords.some((kw) => msgLower.includes(kw))) return false;
    if (sources.some((src) => srcLower.includes(src))) return false;
    if (compiledRegexes.some((re) => re.test(entry.message))) return false;
    return true;
  });
}
