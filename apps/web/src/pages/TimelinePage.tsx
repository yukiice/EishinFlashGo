import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUpDown, Loader2 } from 'lucide-react';
import type { BangumiSubject, CalendarDay } from '@kazumi/shared';
import { api } from '../api/client';
import { BangumiCard } from '../components/BangumiCard';
import { PageHeader } from '../components/PageHeader';

const WEEKDAYS = [
  { id: 1, label: '周一' },
  { id: 2, label: '周二' },
  { id: 3, label: '周三' },
  { id: 4, label: '周四' },
  { id: 5, label: '周五' },
  { id: 6, label: '周六' },
  { id: 7, label: '周日' },
];

function buildSeasonOptions() {
  const options: Array<{ value: string; label: string; start?: string; end?: string }> = [
    { value: 'current', label: '本季每日放送' },
  ];
  const nowYear = new Date().getFullYear();
  const quarters = [
    { m: 10, label: '10月秋番', startMonth: '10-01', endMonth: '01-01', nextYear: true },
    { m: 7, label: '7月夏番', startMonth: '07-01', endMonth: '10-01', nextYear: false },
    { m: 4, label: '4月春番', startMonth: '04-01', endMonth: '07-01', nextYear: false },
    { m: 1, label: '1月冬番', startMonth: '01-01', endMonth: '04-01', nextYear: false },
  ];

  for (let y = nowYear; y >= nowYear - 3; y--) {
    for (const q of quarters) {
      const endYear = q.nextYear ? y + 1 : y;
      options.push({
        value: `${y}-${q.m}`,
        label: `${y}年${q.label}`,
        start: `${y}-${q.startMonth}`,
        end: `${endYear}-${q.endMonth}`,
      });
    }
  }
  return options;
}

export function TimelinePage() {
  const navigate = useNavigate();
  const todayId = ((new Date().getDay() + 6) % 7) + 1;
  const [selectedDay, setSelectedDay] = useState<number>(todayId);
  const [season, setSeason] = useState('current');
  const [sortByScore, setSortByScore] = useState(false);
  const [calendar, setCalendar] = useState<CalendarDay[]>([]);
  const [seasonSubjects, setSeasonSubjects] = useState<BangumiSubject[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const seasonOptions = useMemo(() => buildSeasonOptions(), []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError('');
      try {
        if (season === 'current') {
          const data = await api.getCalendar();
          if (!cancelled) setCalendar(Array.isArray(data) ? data : []);
        } else {
          const opt = seasonOptions.find((o) => o.value === season);
          if (opt?.start && opt?.end) {
            const res = await api.searchBangumi({
              airDate: [`>=${opt.start}`, `<${opt.end}`],
              sort: sortByScore ? 'rank' : 'heat',
              limit: 48,
              offset: 0,
            });
            if (!cancelled) setSeasonSubjects(res.data ?? []);
          }
        }
      } catch (err) {
        if (!cancelled) setError((err as Error).message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [season, sortByScore, seasonOptions]);

  const displayedItems = useMemo(() => {
    let list: BangumiSubject[] = [];
    if (season === 'current') {
      const dayEntry = calendar.find((d) => d.weekday?.id === selectedDay);
      list = [...(dayEntry?.items ?? [])];
    } else {
      list = [...seasonSubjects];
    }
    if (sortByScore) {
      list.sort((a, b) => (b.rating?.score ?? 0) - (a.rating?.score ?? 0));
    }
    return list;
  }, [season, calendar, selectedDay, seasonSubjects, sortByScore]);

  return (
    <div className="min-h-full flex flex-col">
      <PageHeader
        title="时间表"
        showPortraitSearch
        actions={
          <div className="flex items-center gap-2">
            <select
              value={season}
              onChange={(e) => setSeason(e.target.value)}
              aria-label="选择季度"
              className="px-3 py-1.5 rounded-full text-xs font-medium bg-[var(--md-sys-color-surface-container-high)] outline-none cursor-pointer"
            >
              {seasonOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setSortByScore((v) => !v)}
              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-medium cursor-pointer ${
                sortByScore
                  ? 'bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)]'
                  : 'bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface-variant)]'
              }`}
            >
              <ArrowUpDown className="w-3.5 h-3.5" />
              <span>{sortByScore ? '按评分' : '默认'}</span>
            </button>
          </div>
        }
      />

      {season === 'current' && (
        <div className="flex items-center gap-2 px-4 py-3 overflow-x-auto no-scrollbar shrink-0">
          {WEEKDAYS.map((wd) => {
            const active = selectedDay === wd.id;
            const isToday = wd.id === todayId;
            return (
              <button
                key={wd.id}
                type="button"
                onClick={() => setSelectedDay(wd.id)}
                className={`px-4 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)]'
                    : 'bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface-variant)]'
                }`}
              >
                {wd.label}
                {isToday ? ' (今天)' : ''}
              </button>
            );
          })}
        </div>
      )}

      {error && (
        <div className="mx-4 my-2 p-3 rounded-2xl bg-[var(--md-sys-color-error)]/10 text-[var(--md-sys-color-error)] text-sm">
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex-1 flex items-center justify-center py-16">
          <Loader2 className="w-6 h-6 animate-spin text-[var(--md-sys-color-primary)]" />
        </div>
      ) : (
        <div className="px-4 py-3 grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 xl:grid-cols-6 gap-3.5">
          {displayedItems.map((subject) => (
            <BangumiCard
              key={subject.id}
              subject={subject}
              onClick={() => navigate(`/info/${subject.id}`, { state: { subject } })}
            />
          ))}
        </div>
      )}
    </div>
  );
}
