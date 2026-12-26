import { useRef, useState } from 'react';
import { Upload, X } from 'lucide-react';
import { parseDanmakuXml, type DanmakuEntry, type DanmakuSearchAnime } from '@kazumi/shared';
import { api } from '../api/client';
import { useApp } from '../context/AppContext';

export function DanmakuSettingsDialog({ onClose }: { onClose: () => void }) {
  const { settings, updateSettings } = useApp();
  return (
    <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/55 p-0 md:p-4">
      <div className="w-full md:max-w-md max-h-[85vh] rounded-t-3xl md:rounded-3xl bg-[var(--md-sys-color-surface)] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[var(--md-sys-color-outline-variant)]/40">
          <h3 className="font-bold text-base">弹幕设置</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-full hover:bg-[var(--md-sys-color-surface-container-high)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-sm">
          <div className="flex items-center justify-between">
            <span>字号 ({settings.danmakuFontSize}px)</span>
            <input
              type="range"
              min={14}
              max={36}
              value={settings.danmakuFontSize}
              onChange={(e) => void updateSettings({ danmakuFontSize: Number(e.target.value) })}
            />
          </div>
          <div className="flex items-center justify-between">
            <span>不透明度 ({Math.round(settings.danmakuOpacity * 100)}%)</span>
            <input
              type="range"
              min={0.2}
              max={1}
              step={0.05}
              value={settings.danmakuOpacity}
              onChange={(e) => void updateSettings({ danmakuOpacity: Number(e.target.value) })}
            />
          </div>
          <div className="flex items-center justify-between">
            <span>时间偏移 ({settings.danmakuOffsetSeconds}s)</span>
            <input
              type="range"
              min={-30}
              max={30}
              step={0.5}
              value={settings.danmakuOffsetSeconds}
              onChange={(e) =>
                void updateSettings({ danmakuOffsetSeconds: Number(e.target.value) })
              }
            />
          </div>
          <div className="flex items-center justify-between">
            <span>显示区域</span>
            <select
              value={settings.danmakuArea}
              onChange={(e) => void updateSettings({ danmakuArea: Number(e.target.value) })}
              className="px-3 py-1 rounded-full bg-[var(--md-sys-color-surface-container-high)] text-xs"
            >
              <option value={0.25}>1/4 屏</option>
              <option value={0.5}>半屏</option>
              <option value={0.75}>3/4 屏</option>
              <option value={1}>全屏</option>
            </select>
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            {(
              [
                { key: 'danmakuShowScroll', label: '滚动弹幕' },
                { key: 'danmakuShowTop', label: '顶部弹幕' },
                { key: 'danmakuShowBottom', label: '底部弹幕' },
                { key: 'danmakuStroke', label: '文字描边' },
                { key: 'danmakuMassive', label: '海量模式' },
                { key: 'danmakuDeduplicate', label: '同屏去重' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => void updateSettings({ [opt.key]: !settings[opt.key] })}
                className={`px-3 py-1.5 rounded-full text-xs font-medium cursor-pointer ${
                  settings[opt.key]
                    ? 'bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)]'
                    : 'bg-[var(--md-sys-color-surface-container-high)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

interface DanmakuSearchProps {
  title: string;
  episodeIndex: number;
  onEntries: (entries: DanmakuEntry[]) => void;
  onClose: () => void;
}

export function DanmakuSearchDialog({ title, episodeIndex, onEntries, onClose }: DanmakuSearchProps) {
  const { settings } = useApp();
  const [danmakuSearchTitle, setDanmakuSearchTitle] = useState(title);
  const [danmakuCandidates, setDanmakuCandidates] = useState<DanmakuSearchAnime[]>([]);
  const xmlInputRef = useRef<HTMLInputElement | null>(null);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="w-full max-w-lg max-h-[80vh] rounded-3xl bg-[var(--md-sys-color-surface)] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[var(--md-sys-color-outline-variant)]/40">
          <h3 className="font-bold text-base">弹幕搜索与本地导入</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-full hover:bg-[var(--md-sys-color-surface-container-high)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-4 space-y-3 overflow-y-auto">
          <div className="flex gap-2">
            <input
              type="text"
              value={danmakuSearchTitle}
              onChange={(e) => setDanmakuSearchTitle(e.target.value)}
              placeholder="搜索弹弹Play番剧..."
              className="flex-1 px-3.5 py-2 rounded-full bg-[var(--md-sys-color-surface-container-high)] text-sm outline-none"
            />
            <button
              type="button"
              onClick={async () => {
                const res = await api.searchDanmakuAnime(danmakuSearchTitle);
                setDanmakuCandidates(res.animes);
              }}
              className="px-4 py-2 rounded-full bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)] text-xs font-medium cursor-pointer"
            >
              搜索
            </button>
            <button
              type="button"
              onClick={() => xmlInputRef.current?.click()}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-full bg-[var(--md-sys-color-surface-container-high)] text-xs cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" /> XML
            </button>
            <input
              ref={xmlInputRef}
              type="file"
              accept=".xml"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                const text = await f.text();
                const parsed = parseDanmakuXml(text);
                onEntries(parsed);
                onClose();
              }}
            />
          </div>

          <div className="space-y-2">
            {danmakuCandidates.map((c) => (
              <button
                key={c.animeId}
                type="button"
                onClick={async () => {
                  const eps = await api.getDanmakuEpisodes(c.animeId);
                  const ep = eps.episodes[episodeIndex] ?? eps.episodes[0];
                  if (ep) {
                    const cmts = await api.getDanmakuComments(ep.episodeId, settings.danmakuChConvert);
                    onEntries(cmts.comments);
                    onClose();
                  }
                }}
                className="w-full text-left p-3 rounded-2xl bg-[var(--md-sys-color-surface-container-low)] hover:bg-[var(--md-sys-color-surface-container-high)] text-sm cursor-pointer"
              >
                <div className="font-semibold">{c.animeTitle}</div>
                <div className="text-xs text-[var(--md-sys-color-on-surface-variant)]">
                  {c.typeDescription || ''} · {c.episodeCount ?? '?'} 集
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
