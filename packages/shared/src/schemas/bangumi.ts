export interface BangumiImages {
  large?: string;
  common?: string;
  medium?: string;
  small?: string;
  grid?: string;
}

export interface BangumiRating {
  rank?: number;
  total?: number;
  count?: Record<string, number>;
  score?: number;
}

export interface BangumiTag {
  name: string;
  count: number;
}

export interface BangumiInfoboxItem {
  key: string;
  value: string | Array<{ v: string; k?: string }>;
}

export interface BangumiSubject {
  id: number;
  type?: number;
  name: string;
  name_cn?: string;
  summary?: string;
  date?: string;
  images?: BangumiImages;
  rating?: BangumiRating;
  eps?: number;
  total_episodes?: number;
  tags?: BangumiTag[];
  infobox?: BangumiInfoboxItem[];
  meta_tags?: string[];
  collection?: {
    wish?: number;
    collect?: number;
    doing?: number;
    on_hold?: number;
    dropped?: number;
  };
}

export interface BangumiEpisode {
  id: number;
  type: number;
  name: string;
  name_cn: string;
  sort: number;
  ep?: number;
  airdate?: string;
  comment?: number;
  duration?: string;
  desc?: string;
}

export interface BangumiComment {
  id?: number;
  user?: {
    id?: number;
    username?: string;
    nickname?: string;
    avatar?: {
      large?: string;
      medium?: string;
      small?: string;
    };
  };
  rate?: number;
  comment?: string;
  content?: string;
  updated_at?: number;
  createdAt?: number;
  replies?: BangumiComment[];
}

export interface BangumiCharacter {
  id: number;
  name: string;
  relation?: string;
  type?: number;
  images?: BangumiImages;
  actors?: Array<{
    id: number;
    name: string;
    images?: BangumiImages;
  }>;
}

export interface BangumiPerson {
  id: number;
  name: string;
  relation?: string;
  career?: string[];
  images?: BangumiImages;
}

export interface BangumiRelation {
  id: number;
  name: string;
  name_cn?: string;
  relation: string;
  type?: number;
  images?: BangumiImages;
}

export interface CalendarDay {
  weekday: {
    id: number;
    en: string;
    cn: string;
    ja: string;
  };
  items: BangumiSubject[];
}
