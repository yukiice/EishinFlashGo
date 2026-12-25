import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  DEFAULT_APP_SETTINGS,
  type AppSettings,
  type BangumiSubject,
  type CollectType,
  type CollectionItem,
  type DailyWatchStat,
  type DanmakuShieldRule,
  type DanmakuShieldType,
  type Plugin,
  type WatchHistoryItem,
  type WatchProgressItem,
} from '@kazumi/shared';

export interface StoredCookie {
  name: string;
  value: string;
  domain?: string;
  path?: string;
  expires?: number;
  httpOnly?: boolean;
  secure?: boolean;
}

export class KazumiDatabase {
  private db: DatabaseSync;

  constructor(dbPath: string) {
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.migrate();
  }

  private migrate() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS plugins (
        name_key TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        version TEXT NOT NULL,
        api_level INTEGER NOT NULL,
        sort_order INTEGER NOT NULL,
        payload_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS collections (
        bangumi_id INTEGER PRIMARY KEY,
        collect_type INTEGER NOT NULL,
        bangumi_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS watch_history (
        history_key TEXT PRIMARY KEY,
        bangumi_id INTEGER NOT NULL,
        adapter_name TEXT NOT NULL,
        last_episode INTEGER NOT NULL,
        last_episode_name TEXT NOT NULL,
        last_road INTEGER NOT NULL DEFAULT 0,
        last_src TEXT NOT NULL,
        episode_page_url TEXT NOT NULL DEFAULT '',
        bangumi_json TEXT NOT NULL,
        last_watch_time INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS watch_progress (
        history_key TEXT NOT NULL,
        episode INTEGER NOT NULL,
        road INTEGER NOT NULL DEFAULT 0,
        progress_ms INTEGER NOT NULL,
        duration_ms INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (history_key, episode)
      );

      CREATE TABLE IF NOT EXISTS watch_stats_daily (
        date_str TEXT PRIMARY KEY,
        watched_seconds INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS danmaku_shields (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        rule_type TEXT NOT NULL,
        pattern TEXT NOT NULL,
        enabled INTEGER NOT NULL DEFAULT 1,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS search_history (
        keyword TEXT PRIMARY KEY,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS plugin_cookies (
        name_key TEXT PRIMARY KEY,
        cookies_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL
      );
    `);
  }

  close() {
    this.db.close();
  }

  // --- Plugins ---
  listPlugins(): Plugin[] {
    const rows = this.db
      .prepare('SELECT payload_json FROM plugins ORDER BY sort_order ASC, updated_at ASC')
      .all() as Array<{ payload_json: string }>;
    return rows.map((r) => JSON.parse(r.payload_json) as Plugin);
  }

  getPlugin(name: string): Plugin | null {
    const row = this.db
      .prepare('SELECT payload_json FROM plugins WHERE name_key = ?')
      .get(name.trim().toLowerCase()) as { payload_json: string } | undefined;
    return row ? (JSON.parse(row.payload_json) as Plugin) : null;
  }

  upsertPlugin(plugin: Plugin): void {
    const nameKey = plugin.name.trim().toLowerCase();
    const existing = this.db
      .prepare('SELECT sort_order FROM plugins WHERE name_key = ?')
      .get(nameKey) as { sort_order: number } | undefined;
    const maxOrderRow = this.db
      .prepare('SELECT COALESCE(MAX(sort_order), -1) AS max_order FROM plugins')
      .get() as { max_order: number };
    const sortOrder = existing ? existing.sort_order : maxOrderRow.max_order + 1;
    const apiLevel = Number.parseInt(plugin.api, 10) || 1;

    this.db
      .prepare(
        `INSERT INTO plugins (name_key, name, version, api_level, sort_order, payload_json, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(name_key) DO UPDATE SET
           name = excluded.name,
           version = excluded.version,
           api_level = excluded.api_level,
           payload_json = excluded.payload_json,
           updated_at = excluded.updated_at`,
      )
      .run(nameKey, plugin.name, plugin.version, apiLevel, sortOrder, JSON.stringify(plugin), Date.now());
  }

  deletePlugin(name: string): boolean {
    const res = this.db.prepare('DELETE FROM plugins WHERE name_key = ?').run(name.trim().toLowerCase());
    return Number(res.changes) > 0;
  }

  deletePluginsBulk(names: string[]): number {
    let deleted = 0;
    const stmt = this.db.prepare('DELETE FROM plugins WHERE name_key = ?');
    this.db.exec('BEGIN');
    try {
      for (const n of names) {
        const res = stmt.run(n.trim().toLowerCase());
        deleted += Number(res.changes);
      }
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
    return deleted;
  }

  reorderPlugins(names: string[]): void {
    const stmt = this.db.prepare('UPDATE plugins SET sort_order = ? WHERE name_key = ?');
    this.db.exec('BEGIN');
    try {
      names.forEach((name, idx) => {
        stmt.run(idx, name.trim().toLowerCase());
      });
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  // --- Cookies ---
  getPluginCookies(name: string): StoredCookie[] {
    const row = this.db
      .prepare('SELECT cookies_json FROM plugin_cookies WHERE name_key = ?')
      .get(name.trim().toLowerCase()) as { cookies_json: string } | undefined;
    if (!row) return [];
    try {
      return JSON.parse(row.cookies_json) as StoredCookie[];
    } catch {
      return [];
    }
  }

  getPluginCookieHeader(name: string): string {
    const cookies = this.getPluginCookies(name);
    return cookies.map((c) => `${c.name}=${c.value}`).join('; ');
  }

  setPluginCookies(name: string, cookies: StoredCookie[]): void {
    this.db
      .prepare(
        `INSERT INTO plugin_cookies (name_key, cookies_json, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(name_key) DO UPDATE SET
           cookies_json = excluded.cookies_json,
           updated_at = excluded.updated_at`,
      )
      .run(name.trim().toLowerCase(), JSON.stringify(cookies), Date.now());
  }

  // --- Collections ---
  listCollections(collectType?: CollectType): CollectionItem[] {
    const rows = (
      collectType
        ? this.db
            .prepare('SELECT * FROM collections WHERE collect_type = ? ORDER BY updated_at DESC')
            .all(collectType)
        : this.db.prepare('SELECT * FROM collections ORDER BY updated_at DESC').all()
    ) as Array<{
      bangumi_id: number;
      collect_type: number;
      bangumi_json: string;
      updated_at: number;
    }>;

    return rows.map((r) => ({
      bangumiId: r.bangumi_id,
      collectType: r.collect_type as CollectType,
      bangumi: JSON.parse(r.bangumi_json) as BangumiSubject,
      updatedAt: r.updated_at,
    }));
  }

  upsertCollection(bangumiId: number, collectType: CollectType, bangumi: BangumiSubject): void {
    this.db
      .prepare(
        `INSERT INTO collections (bangumi_id, collect_type, bangumi_json, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(bangumi_id) DO UPDATE SET
           collect_type = excluded.collect_type,
           bangumi_json = excluded.bangumi_json,
           updated_at = excluded.updated_at`,
      )
      .run(bangumiId, collectType, JSON.stringify(bangumi), Date.now());
  }

  deleteCollection(bangumiId: number): boolean {
    const res = this.db.prepare('DELETE FROM collections WHERE bangumi_id = ?').run(bangumiId);
    return Number(res.changes) > 0;
  }

  // --- Watch History & Progress ---
  listHistory(): WatchHistoryItem[] {
    const rows = this.db
      .prepare(
        `SELECT h.*, p.progress_ms, p.duration_ms
         FROM watch_history h
         LEFT JOIN watch_progress p
           ON h.history_key = p.history_key AND h.last_episode = p.episode
         ORDER BY h.last_watch_time DESC`,
      )
      .all() as Array<{
      history_key: string;
      bangumi_id: number;
      adapter_name: string;
      last_episode: number;
      last_episode_name: string;
      last_road: number;
      last_src: string;
      episode_page_url: string;
      bangumi_json: string;
      last_watch_time: number;
      progress_ms: number | null;
      duration_ms: number | null;
    }>;

    return rows.map((r) => ({
      historyKey: r.history_key,
      bangumiId: r.bangumi_id,
      adapterName: r.adapter_name,
      lastEpisode: r.last_episode,
      lastEpisodeName: r.last_episode_name,
      lastRoad: r.last_road,
      lastSrc: r.last_src,
      episodePageUrl: r.episode_page_url,
      bangumi: JSON.parse(r.bangumi_json) as BangumiSubject,
      lastWatchTime: r.last_watch_time,
      progressMs: r.progress_ms ?? 0,
      durationMs: r.duration_ms ?? 0,
    }));
  }

  upsertHistory(item: Omit<WatchHistoryItem, 'lastWatchTime'> & { lastWatchTime?: number }): void {
    const now = item.lastWatchTime ?? Date.now();
    this.db
      .prepare(
        `INSERT INTO watch_history (
           history_key, bangumi_id, adapter_name, last_episode, last_episode_name,
           last_road, last_src, episode_page_url, bangumi_json, last_watch_time
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(history_key) DO UPDATE SET
           last_episode = excluded.last_episode,
           last_episode_name = excluded.last_episode_name,
           last_road = excluded.last_road,
           last_src = excluded.last_src,
           episode_page_url = excluded.episode_page_url,
           bangumi_json = excluded.bangumi_json,
           last_watch_time = excluded.last_watch_time`,
      )
      .run(
        item.historyKey,
        item.bangumiId,
        item.adapterName,
        item.lastEpisode,
        item.lastEpisodeName,
        item.lastRoad,
        item.lastSrc,
        item.episodePageUrl,
        JSON.stringify(item.bangumi),
        now,
      );
  }

  deleteHistory(historyKey: string): boolean {
    this.db.prepare('DELETE FROM watch_progress WHERE history_key = ?').run(historyKey);
    const res = this.db.prepare('DELETE FROM watch_history WHERE history_key = ?').run(historyKey);
    return Number(res.changes) > 0;
  }

  clearAllHistory(): void {
    this.db.exec('DELETE FROM watch_progress; DELETE FROM watch_history;');
  }

  getHistoryProgress(historyKey: string): WatchProgressItem[] {
    const rows = this.db
      .prepare('SELECT * FROM watch_progress WHERE history_key = ? ORDER BY episode ASC')
      .all(historyKey) as Array<{
      history_key: string;
      episode: number;
      road: number;
      progress_ms: number;
      duration_ms: number;
      updated_at: number;
    }>;

    return rows.map((r) => ({
      historyKey: r.history_key,
      episode: r.episode,
      road: r.road,
      progressMs: r.progress_ms,
      durationMs: r.duration_ms,
      updatedAt: r.updated_at,
    }));
  }

  upsertProgress(input: {
    historyKey: string;
    episode: number;
    road: number;
    progressMs: number;
    durationMs: number;
    watchedDeltaSeconds?: number;
  }): void {
    const now = Date.now();
    this.db
      .prepare(
        `INSERT INTO watch_progress (history_key, episode, road, progress_ms, duration_ms, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(history_key, episode) DO UPDATE SET
           road = excluded.road,
           progress_ms = excluded.progress_ms,
           duration_ms = excluded.duration_ms,
           updated_at = excluded.updated_at`,
      )
      .run(input.historyKey, input.episode, input.road, input.progressMs, input.durationMs, now);

    if (input.watchedDeltaSeconds && input.watchedDeltaSeconds > 0) {
      const today = new Date().toISOString().slice(0, 10);
      this.db
        .prepare(
          `INSERT INTO watch_stats_daily (date_str, watched_seconds)
           VALUES (?, ?)
           ON CONFLICT(date_str) DO UPDATE SET
             watched_seconds = watched_seconds + excluded.watched_seconds`,
        )
        .run(today, Math.round(input.watchedDeltaSeconds));
    }
  }

  getWeeklyWatchStats(): DailyWatchStat[] {
    const days: DailyWatchStat[] = [];
    const now = new Date();
    const map = new Map<string, number>();

    const rows = this.db
      .prepare('SELECT date_str, watched_seconds FROM watch_stats_daily ORDER BY date_str DESC LIMIT 14')
      .all() as Array<{ date_str: string; watched_seconds: number }>;
    for (const r of rows) {
      map.set(r.date_str, r.watched_seconds);
    }

    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const dateStr = d.toISOString().slice(0, 10);
      days.push({
        dateStr,
        watchedSeconds: map.get(dateStr) ?? 0,
      });
    }
    return days;
  }

  // --- Danmaku Shields ---
  listDanmakuShields(): DanmakuShieldRule[] {
    const rows = this.db
      .prepare('SELECT * FROM danmaku_shields ORDER BY created_at DESC')
      .all() as Array<{
      id: number;
      rule_type: string;
      pattern: string;
      enabled: number;
      created_at: number;
    }>;

    return rows.map((r) => ({
      id: r.id,
      ruleType: r.rule_type as DanmakuShieldType,
      pattern: r.pattern,
      enabled: Boolean(r.enabled),
      createdAt: r.created_at,
    }));
  }

  addDanmakuShield(ruleType: DanmakuShieldType, pattern: string): DanmakuShieldRule {
    const now = Date.now();
    const res = this.db
      .prepare(
        'INSERT INTO danmaku_shields (rule_type, pattern, enabled, created_at) VALUES (?, ?, 1, ?)',
      )
      .run(ruleType, pattern.trim(), now);
    return {
      id: Number(res.lastInsertRowid),
      ruleType,
      pattern: pattern.trim(),
      enabled: true,
      createdAt: now,
    };
  }

  deleteDanmakuShield(id: number): boolean {
    const res = this.db.prepare('DELETE FROM danmaku_shields WHERE id = ?').run(id);
    return Number(res.changes) > 0;
  }

  // --- Search History ---
  listSearchHistory(limit = 20): string[] {
    const rows = this.db
      .prepare('SELECT keyword FROM search_history ORDER BY updated_at DESC LIMIT ?')
      .all(limit) as Array<{ keyword: string }>;
    return rows.map((r) => r.keyword);
  }

  addSearchHistory(keyword: string): void {
    const trimmed = keyword.trim();
    if (!trimmed) return;
    this.db
      .prepare(
        `INSERT INTO search_history (keyword, updated_at)
         VALUES (?, ?)
         ON CONFLICT(keyword) DO UPDATE SET updated_at = excluded.updated_at`,
      )
      .run(trimmed, Date.now());
  }

  clearSearchHistory(): void {
    this.db.exec('DELETE FROM search_history;');
  }

  // --- Settings ---
  getSettings(): AppSettings {
    const rows = this.db.prepare('SELECT key, value_json FROM settings').all() as Array<{
      key: string;
      value_json: string;
    }>;
    const merged: Record<string, unknown> = { ...DEFAULT_APP_SETTINGS };
    for (const r of rows) {
      try {
        merged[r.key] = JSON.parse(r.value_json);
      } catch {
        // Ignore corrupt setting value
      }
    }
    return merged as unknown as AppSettings;
  }

  patchSettings(patch: Partial<AppSettings>): AppSettings {
    const stmt = this.db.prepare(
      `INSERT INTO settings (key, value_json)
       VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json`,
    );
    this.db.exec('BEGIN');
    try {
      for (const [k, v] of Object.entries(patch)) {
        if (v !== undefined) {
          stmt.run(k, JSON.stringify(v));
        }
      }
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
    return this.getSettings();
  }
}
