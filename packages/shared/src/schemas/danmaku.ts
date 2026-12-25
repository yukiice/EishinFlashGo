export type DanmakuType = 1 | 4 | 5; // 1: scroll, 4: bottom, 5: top

export interface DanmakuEntry {
  time: number;
  type: DanmakuType;
  color: string; // hex e.g. #ffffff
  colorInt: number;
  source: string;
  message: string;
}

export type DanmakuShieldType = 'keyword' | 'regex' | 'source';

export interface DanmakuShieldRule {
  id: number;
  ruleType: DanmakuShieldType;
  pattern: string;
  enabled: boolean;
  createdAt: number;
}

export interface DanmakuSearchAnime {
  animeId: number;
  animeTitle: string;
  type?: string;
  typeDescription?: string;
  imageUrl?: string;
  episodeCount?: number;
}

export interface DanmakuEpisodeOption {
  episodeId: number;
  episodeTitle: string;
}

export interface DanmakuMatchResult {
  matched: boolean;
  dandanBangumiId?: number;
  episodeId?: number;
  episodeTitle?: string;
  comments: DanmakuEntry[];
  warning?: string;
}
