import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Search } from 'lucide-react';
import { useIsLandscape } from '../layouts/ScaffoldMenu';

interface PageHeaderProps {
  title: string;
  showBack?: boolean;
  showPortraitSearch?: boolean;
  actions?: React.ReactNode;
}

export function PageHeader({
  title,
  showBack = false,
  showPortraitSearch = false,
  actions,
}: PageHeaderProps) {
  const navigate = useNavigate();
  const isLandscape = useIsLandscape();

  return (
    <header className="sticky top-0 z-20 flex items-center justify-between gap-3 px-4 py-3 bg-[var(--md-sys-color-surface)]/90 backdrop-blur-md border-b border-[var(--md-sys-color-outline-variant)]/30">
      <div className="flex items-center gap-2 min-w-0">
        {showBack && (
          <button
            type="button"
            onClick={() => navigate(-1)}
            aria-label="返回"
            className="w-10 h-10 rounded-full flex items-center justify-center hover:bg-[var(--md-sys-color-surface-container-high)] cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
        )}
        <h1 className="text-xl font-bold tracking-tight truncate">{title}</h1>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {actions}
        {showPortraitSearch && !isLandscape && (
          <button
            type="button"
            onClick={() => navigate('/search')}
            aria-label="搜索"
            className="w-10 h-10 rounded-full flex items-center justify-center bg-[var(--md-sys-color-surface-container-high)] hover:bg-[var(--md-sys-color-primary-container)] cursor-pointer"
          >
            <Search className="w-5 h-5" />
          </button>
        )}
      </div>
    </header>
  );
}
