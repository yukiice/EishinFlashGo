import React from 'react';
import { Star } from 'lucide-react';
import type { BangumiSubject } from '@kazumi/shared';
import { COLLECT_TYPE_LABELS } from '@kazumi/shared';
import { getProxyImageUrl } from '../api/client';
import { useApp } from '../context/AppContext';

interface BangumiCardProps {
  subject: BangumiSubject;
  onClick?: () => void;
  subtitle?: string;
}

export function BangumiCard({ subject, onClick, subtitle }: BangumiCardProps) {
  const { collections } = useApp();
  const collected = collections.find((c) => c.bangumiId === subject.id);
  const title = subject.name_cn?.trim() || subject.name;
  const coverUrl = getProxyImageUrl(
    subject.images?.large || subject.images?.common || subject.images?.medium || subject.images?.small,
  );
  const score = subject.rating?.score;

  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex flex-col text-left rounded-2xl overflow-hidden bg-[var(--md-sys-color-surface-container-low)] hover:bg-[var(--md-sys-color-surface-container-high)] transition-all active:scale-[0.98] cursor-pointer"
    >
      <div className="relative w-full aspect-[3/4] overflow-hidden bg-[var(--md-sys-color-surface-container-high)]">
        {coverUrl ? (
          <img
            src={coverUrl}
            alt={title}
            loading="lazy"
            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-xs text-[var(--md-sys-color-on-surface-variant)]">
            暂无封面
          </div>
        )}

        {typeof score === 'number' && score > 0 && (
          <div className="absolute top-2 right-2 flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-black/65 text-amber-300 backdrop-blur-sm">
            <Star className="w-3 h-3 fill-amber-300 text-amber-300" />
            <span>{score.toFixed(1)}</span>
          </div>
        )}

        {collected && (
          <div className="absolute top-2 left-2 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)] shadow">
            {COLLECT_TYPE_LABELS[collected.collectType]}
          </div>
        )}
      </div>

      <div className="p-2.5 flex flex-col gap-0.5">
        <div className="text-[13px] font-medium leading-snug line-clamp-2 text-[var(--md-sys-color-on-surface)]">
          {title}
        </div>
        {subtitle ? (
          <div className="text-[11px] text-[var(--md-sys-color-on-surface-variant)] truncate">{subtitle}</div>
        ) : (
          subject.date && (
            <div className="text-[11px] text-[var(--md-sys-color-on-surface-variant)] truncate">
              {subject.date}
            </div>
          )
        )}
      </div>
    </button>
  );
}
