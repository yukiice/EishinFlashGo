import {
  evalRestrictedJsonPath,
  evalRestrictedJsonPathFirst,
  normalizeEpisodeUrl,
  validateRestrictedJsonPath,
  type ApiChapterConfig,
  type ApiSearchConfig,
  type ChapterRoad,
  type Plugin,
  type SearchItem,
} from '@kazumi/shared';

function renderTemplate(template: string, vars: Record<string, string>): string {
  let out = template;
  for (const [k, v] of Object.entries(vars)) {
    out = out.replaceAll(`@${k}`, v);
    out = out.replaceAll(`{${k}}`, v);
  }
  return out;
}

function asString(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'string') return val.trim();
  if (typeof val === 'number' || typeof val === 'boolean') return String(val);
  return '';
}

function extractVariables(
  data: unknown,
  variables?: Record<string, string>,
): Record<string, string> {
  const result: Record<string, string> = {};
  if (!variables) return result;
  for (const [key, pathExpr] of Object.entries(variables)) {
    if (pathExpr.trim().startsWith('$') && validateRestrictedJsonPath(pathExpr)) {
      result[key] = asString(evalRestrictedJsonPathFirst(data, pathExpr));
    } else {
      result[key] = pathExpr;
    }
  }
  return result;
}

export interface ApiRequestSpec {
  url: string;
  method: 'GET' | 'POST';
  headers: Record<string, string>;
  body?: string;
}

export function buildApiRequest(
  config: ApiSearchConfig | ApiChapterConfig,
  vars: Record<string, string>,
  fallbackUrl: string,
  userAgent: string,
  referer?: string,
  cookieHeader?: string,
): ApiRequestSpec {
  const nested = config.request;
  const rawUrl = renderTemplate(nested?.url || config.requestURL || fallbackUrl, vars);
  const url = new URL(rawUrl);

  const queryMap = nested?.query ?? config.queryParams;
  if (queryMap) {
    for (const [k, v] of Object.entries(queryMap)) {
      url.searchParams.set(k, renderTemplate(v, vars));
    }
  }

  const headers: Record<string, string> = {
    'User-Agent': userAgent,
    Accept: 'application/json, text/plain, */*',
  };
  if (referer) {
    headers.Referer = referer;
  }
  if (cookieHeader) {
    headers.Cookie = cookieHeader;
  }
  const customHeaders = nested?.headers ?? config.headers;
  if (customHeaders) {
    for (const [k, v] of Object.entries(customHeaders)) {
      headers[k] = renderTemplate(v, vars);
    }
  }

  const method = (nested?.method ?? config.method) === 'POST' ? 'POST' : 'GET';
  const bodyType = nested?.bodyType ?? config.bodyType;
  const rawBody = nested?.body ?? config.bodyTemplate;
  let body: string | undefined;

  if (method === 'POST' && bodyType && bodyType !== 'none' && rawBody) {
    body = renderTemplate(rawBody, vars);
    if (bodyType === 'json' && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json; charset=utf-8';
    } else if (bodyType === 'form' && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/x-www-form-urlencoded; charset=UTF-8';
    }
  }

  return { url: url.toString(), method, headers, body };
}

function renderEpisodePage(
  episodePage: ApiChapterConfig['episodePage'],
  vars: Record<string, string>,
): string {
  if (!episodePage) return '';
  if (typeof episodePage === 'string') {
    return renderTemplate(episodePage, vars);
  }
  if (!episodePage.url) return '';
  const renderedUrl = renderTemplate(episodePage.url, vars);
  if (episodePage.query && Object.keys(episodePage.query).length > 0) {
    const u = new URL(renderedUrl);
    for (const [k, v] of Object.entries(episodePage.query)) {
      u.searchParams.set(k, renderTemplate(v, vars));
    }
    return u.toString();
  }
  return renderedUrl;
}

export function parseApiSearchResponse(json: unknown, plugin: Plugin): SearchItem[] {
  const cfg = plugin.searchApiConfig;
  if (!cfg || !cfg.listPath) {
    throw new Error('searchApiConfig 缺少 listPath');
  }
  if (!validateRestrictedJsonPath(cfg.listPath)) {
    throw new Error(`非法的 listPath: ${cfg.listPath}`);
  }

  const baseVars = extractVariables(json, cfg.variables);
  const list = evalRestrictedJsonPath(json, cfg.listPath);
  const items: SearchItem[] = [];
  const seen = new Set<string>();

  const resultPathExpr = cfg.sourcePath || cfg.resultPath;

  for (const entry of list) {
    const entryVars = { ...baseVars };
    if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
      for (const [k, v] of Object.entries(entry as Record<string, unknown>)) {
        const s = asString(v);
        if (s) entryVars[k] = s;
      }
    }

    const name =
      cfg.namePath && validateRestrictedJsonPath(cfg.namePath)
        ? asString(evalRestrictedJsonPathFirst(entry, cfg.namePath))
        : '';

    let rawResult = '';
    if (cfg.sourceTemplate) {
      rawResult = renderTemplate(cfg.sourceTemplate, entryVars);
    } else if (resultPathExpr && validateRestrictedJsonPath(resultPathExpr)) {
      rawResult = asString(evalRestrictedJsonPathFirst(entry, resultPathExpr));
    }

    if (!rawResult) continue;

    // When chapterMode is 'api' and rawResult is an ID (e.g. "5366") without path separators, keep it verbatim for @source
    const isPlainId = plugin.chapterMode === 'api' && !rawResult.includes('/') && !/^https?:/i.test(rawResult);
    const src = isPlainId ? rawResult : normalizeEpisodeUrl(plugin.baseURL, rawResult);
    if (name && src && !seen.has(src)) {
      seen.add(src);
      items.push({ name, src });
    }
  }

  return items;
}

export function parseApiChaptersResponse(json: unknown, plugin: Plugin, source: string): ChapterRoad[] {
  const cfg = plugin.chapterApiConfig;
  if (!cfg) {
    throw new Error('缺少 chapterApiConfig');
  }

  const globalVars = {
    source,
    ...extractVariables(json, cfg.variables),
  };

  if (cfg.format === 'delimited') {
    const roadSep = cfg.roadSeparator ?? '$$$';
    const epSep = cfg.episodeSeparator ?? '#';
    const fieldSep = cfg.fieldSeparator ?? '$';

    const episodesPathExpr = cfg.roadEpisodesPath || cfg.delimitedRoadsPath;
    const rawDelimited =
      episodesPathExpr && validateRestrictedJsonPath(episodesPathExpr)
        ? asString(evalRestrictedJsonPathFirst(json, episodesPathExpr))
        : '';

    if (!rawDelimited) return [];

    const roadNamesRaw =
      cfg.roadNamesPath && validateRestrictedJsonPath(cfg.roadNamesPath)
        ? asString(evalRestrictedJsonPathFirst(json, cfg.roadNamesPath))
        : '';
    const roadNames = roadNamesRaw
      ? roadNamesRaw.split(roadSep).map((s) => s.trim())
      : [];

    const roadStrings = rawDelimited.split(roadSep).filter((s) => s.trim().length > 0);
    const roads: ChapterRoad[] = [];

    roadStrings.forEach((roadStr, roadIdx) => {
      const epTokens = roadStr.split(epSep).filter((s) => s.trim().length > 0);
      const data: string[] = [];
      const identifier: string[] = [];

      epTokens.forEach((epToken, epIdx) => {
        const parts = epToken.split(fieldSep);
        const epName = (parts[0] ?? '').trim() || `第${epIdx + 1}集`;
        const rawUrl = (parts[1] ?? '').trim();

        const vars = {
          ...globalVars,
          roadNumber: String(roadIdx + 1),
          episodeNumber: String(epIdx + 1),
          road: String(roadIdx + 1),
          roadIndex: String(roadIdx),
          episode: String(epIdx + 1),
          episodeIndex: String(epIdx),
          name: epName,
          url: rawUrl,
        };

        const finalUrl = cfg.episodePage ? renderEpisodePage(cfg.episodePage, vars) : rawUrl;
        const normalized = normalizeEpisodeUrl(plugin.baseURL, finalUrl);
        if (normalized) {
          data.push(normalized);
          identifier.push(epName);
        }
      });

      if (data.length > 0) {
        roads.push({
          name: roadNames[roadIdx] || `线路${roadIdx + 1}`,
          data,
          identifier,
        });
      }
    });

    return roads;
  }

  // nested format
  if (!cfg.roadsPath || !validateRestrictedJsonPath(cfg.roadsPath)) {
    throw new Error(`非法的 roadsPath: ${cfg.roadsPath ?? '(empty)'}`);
  }
  const roadItems = evalRestrictedJsonPath(json, cfg.roadsPath);
  const roads: ChapterRoad[] = [];

  roadItems.forEach((roadObj, roadIdx) => {
    const roadName =
      cfg.roadNamePath && validateRestrictedJsonPath(cfg.roadNamePath)
        ? asString(evalRestrictedJsonPathFirst(roadObj, cfg.roadNamePath)) || `线路${roadIdx + 1}`
        : `线路${roadIdx + 1}`;

    const epItems =
      cfg.episodesPath && validateRestrictedJsonPath(cfg.episodesPath)
        ? evalRestrictedJsonPath(roadObj, cfg.episodesPath)
        : [];

    const data: string[] = [];
    const identifier: string[] = [];

    epItems.forEach((epObj, epIdx) => {
      const epName =
        cfg.episodeNamePath && validateRestrictedJsonPath(cfg.episodeNamePath)
          ? asString(evalRestrictedJsonPathFirst(epObj, cfg.episodeNamePath)) || `第${epIdx + 1}集`
          : `第${epIdx + 1}集`;

      const rawEpUrl =
        cfg.episodeUrlPath && validateRestrictedJsonPath(cfg.episodeUrlPath)
          ? asString(evalRestrictedJsonPathFirst(epObj, cfg.episodeUrlPath))
          : '';

      const epVars: Record<string, string> = {
        ...globalVars,
        roadNumber: String(roadIdx + 1),
        episodeNumber: String(epIdx + 1),
        road: String(roadIdx + 1),
        roadIndex: String(roadIdx),
        episode: String(epIdx + 1),
        episodeIndex: String(epIdx),
        name: epName,
        url: rawEpUrl,
      };
      if (epObj && typeof epObj === 'object' && !Array.isArray(epObj)) {
        for (const [k, v] of Object.entries(epObj as Record<string, unknown>)) {
          const s = asString(v);
          if (s) epVars[k] = s;
        }
      }

      const finalUrl = cfg.episodePage ? renderEpisodePage(cfg.episodePage, epVars) : rawEpUrl;
      const normalized = normalizeEpisodeUrl(plugin.baseURL, finalUrl);
      if (normalized) {
        data.push(normalized);
        identifier.push(epName);
      }
    });

    if (data.length > 0) {
      roads.push({ name: roadName, data, identifier });
    }
  });

  return roads;
}
