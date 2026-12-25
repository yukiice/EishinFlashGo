import type { BangumiSubject } from './bangumi.js';
import type { RuleMirrorType } from './plugin.js';

export type CollectType = 1 | 2 | 3 | 4 | 5; // 1: 在看, 2: 想看, 3: 搁置, 4: 看过, 5: 抛弃

export const COLLECT_TYPE_LABELS: Record<CollectType, string> = {
  1: '在看',
  2: '想看',
  3: '搁置',
  4: '看过',
  5: '抛弃',
};

export interface CollectionItem {
  bangumiId: number;
  collectType: CollectType;
  bangumi: BangumiSubject;
  updatedAt: number;
}

export interface WatchHistoryItem {
  historyKey: string;
  bangumiId: number;
  adapterName: string;
  lastEpisode: number;
  lastEpisodeName: string;
  lastRoad: number;
  lastSrc: string;
  episodePageUrl: string;
  bangumi: BangumiSubject;
  lastWatchTime: number;
  progressMs?: number;
  durationMs?: number;
}

export interface WatchProgressItem {
  historyKey: string;
  episode: number;
  road: number;
  progressMs: number;
  durationMs: number;
  updatedAt: number;
}

export interface DailyWatchStat {
  dateStr: string;
  watchedSeconds: number;
}

export interface AppSettings {
  onboardingCompleted: boolean;
  themeMode: 'system' | 'light' | 'dark';
  seedColor: string;
  mirrorType: RuleMirrorType;
  customRepoUrl: string;
  autoUpdatePlugins: boolean;
  defaultSkipSeconds: number;
  defaultPlaybackRate: number;
  defaultAspectRatio: 'auto' | 'contain' | 'cover' | '16:9' | '4:3';
  autoPlayNext: boolean;
  danmakuEnabled: boolean;
  danmakuFontSize: number;
  danmakuOpacity: number;
  danmakuStroke: boolean;
  danmakuStrokeWidth: number;
  danmakuArea: number; // 0.25 | 0.5 | 0.75 | 1
  danmakuSpeed: number; // seconds across screen, e.g. 8
  danmakuMassive: boolean;
  danmakuDeduplicate: boolean;
  danmakuShowScroll: boolean;
  danmakuShowTop: boolean;
  danmakuShowBottom: boolean;
  danmakuChConvert: 0 | 1 | 2;
  danmakuOffsetSeconds: number;
  snifferTimeoutMs: number;
  bangumiToken: string;
  webdavUrl: string;
  webdavUsername: string;
  webdavPassword: string;
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  onboardingCompleted: false,
  themeMode: 'system',
  seedColor: '#6750A4',
  mirrorType: 'ghProxy',
  customRepoUrl: '',
  autoUpdatePlugins: false,
  defaultSkipSeconds: 80,
  defaultPlaybackRate: 1.0,
  defaultAspectRatio: 'auto',
  autoPlayNext: true,
  danmakuEnabled: true,
  danmakuFontSize: 22,
  danmakuOpacity: 1.0,
  danmakuStroke: true,
  danmakuStrokeWidth: 1.5,
  danmakuArea: 0.75,
  danmakuSpeed: 8,
  danmakuMassive: false,
  danmakuDeduplicate: true,
  danmakuShowScroll: true,
  danmakuShowTop: true,
  danmakuShowBottom: true,
  danmakuChConvert: 0,
  danmakuOffsetSeconds: 0,
  snifferTimeoutMs: 15000,
  bangumiToken: '',
  webdavUrl: '',
  webdavUsername: '',
  webdavPassword: '',
};
