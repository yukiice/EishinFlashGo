export type RuleMode = 'xpath' | 'api';
export type RuleMirrorType = 'ghProxy' | 'ghfast' | 'gitcode' | 'direct';

export interface ApiRequestObject {
  url?: string;
  method?: 'GET' | 'POST';
  headers?: Record<string, string>;
  query?: Record<string, string>;
  bodyType?: 'none' | 'json' | 'form';
  body?: string;
}

export interface ApiSearchConfig {
  request?: ApiRequestObject;
  requestURL?: string;
  method?: 'GET' | 'POST';
  headers?: Record<string, string>;
  queryParams?: Record<string, string>;
  bodyType?: 'none' | 'json' | 'form';
  bodyTemplate?: string;
  listPath?: string;
  namePath?: string;
  resultPath?: string;
  sourcePath?: string;
  sourceTemplate?: string;
  variables?: Record<string, string>;
}

export interface ApiChapterConfig {
  request?: ApiRequestObject;
  requestURL?: string;
  method?: 'GET' | 'POST';
  headers?: Record<string, string>;
  queryParams?: Record<string, string>;
  bodyType?: 'none' | 'json' | 'form';
  bodyTemplate?: string;
  format?: 'nested' | 'delimited';
  roadsPath?: string;
  roadNamePath?: string;
  episodesPath?: string;
  episodeNamePath?: string;
  episodeUrlPath?: string;
  delimitedRoadsPath?: string;
  roadNamesPath?: string;
  roadEpisodesPath?: string;
  roadSeparator?: string;
  episodeSeparator?: string;
  fieldSeparator?: string;
  episodePage?: string | { url?: string; query?: Record<string, string> };
  variables?: Record<string, string>;
}

export interface AntiCrawlerConfig {
  enabled?: boolean;
  detectType?: 1 | 2 | 3; // 1: xpath, 2: text, 3: regex
  detectPattern?: string;
  captchaType?: 1 | 2 | 3; // 1: image captcha, 2: auto click button, 3: custom script
  captchaImage?: string;
  captchaInput?: string;
  captchaButton?: string;
  captchaScript?: string;
  waitAfterSubmitMs?: number;
}

export interface Plugin {
  api: string;
  type: string;
  name: string;
  version: string;
  muliSources: boolean;
  useWebview: boolean;
  useNativePlayer: boolean;
  usePost: boolean;
  useLegacyParser: boolean;
  adBlocker: boolean;
  userAgent: string;
  referer: string;
  baseURL: string;
  searchURL: string;
  searchList: string;
  searchName: string;
  searchResult: string;
  chapterRoads: string;
  chapterResult: string;
  searchMode?: RuleMode;
  chapterMode?: RuleMode;
  searchApiConfig?: ApiSearchConfig;
  chapterApiConfig?: ApiChapterConfig;
  antiCrawlerConfig?: AntiCrawlerConfig;
}

export interface SearchItem {
  name: string;
  src: string;
}

export interface ChapterRoad {
  name: string;
  data: string[];
  identifier: string[];
}

export interface PluginTraceStep {
  stage: string;
  url?: string;
  statusCode?: number;
  matchedCount?: number;
  durationMs: number;
  message?: string;
}

export interface PluginSearchResponse {
  items: SearchItem[];
  trace?: PluginTraceStep[];
}

export interface PluginChaptersResponse {
  roads: ChapterRoad[];
  trace?: PluginTraceStep[];
}

export interface PluginCatalogItem {
  name: string;
  version: string;
  useNativePlayer?: boolean;
  author?: string;
  lastUpdate?: number;
  status: 'install' | 'installed' | 'update';
  installedVersion?: string;
}

export interface CaptchaChallenge {
  sessionId: string;
  pluginName: string;
  captchaType: 1 | 2 | 3;
  imageBase64?: string;
  message: string;
}
