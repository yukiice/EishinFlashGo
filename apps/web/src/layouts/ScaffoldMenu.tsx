import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { BookmarkCheck, CalendarDays, Flame, Search, User } from 'lucide-react';

const NAV_ITEMS = [
  { path: '/popular', label: '推荐', icon: Flame },
  { path: '/timeline', label: '时间表', icon: CalendarDays },
  { path: '/collect', label: '追番', icon: BookmarkCheck },
  { path: '/my', label: '我的', icon: User },
] as const;

export function useIsLandscape(): boolean {
  const [isLandscape, setIsLandscape] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth > window.innerHeight : true,
  );

  useEffect(() => {
    const onResize = () => setIsLandscape(window.innerWidth > window.innerHeight);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  return isLandscape;
}

export function ScaffoldMenu({ children }: { children: React.ReactNode }) {
  const isLandscape = useIsLandscape();
  const location = useLocation();
  const navigate = useNavigate();

  const isActive = (path: string) =>
    location.pathname === path || (path === '/popular' && location.pathname === '/');

  if (isLandscape) {
    return (
      <div className="flex h-full w-full bg-[var(--md-sys-color-surface-container)] overflow-hidden safe-pl">
        <aside
          aria-label="主导航"
          className="w-[80px] shrink-0 flex flex-col items-center py-4 gap-3 safe-pt safe-pb bg-[var(--md-sys-color-surface-container)]"
        >
          <button
            type="button"
            onClick={() => navigate('/search')}
            aria-label="搜索番剧"
            title="搜索番剧"
            className="w-14 h-14 rounded-2xl flex items-center justify-center bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)] shadow-sm hover:shadow transition-all active:scale-95 mb-2 cursor-pointer"
          >
            <Search className="w-6 h-6" />
          </button>

          <nav className="flex flex-col items-center gap-3 flex-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = isActive(item.path);
              return (
                <button
                  key={item.path}
                  type="button"
                  onClick={() => navigate(item.path)}
                  className="flex flex-col items-center gap-1 w-16 py-1 group cursor-pointer"
                >
                  <div
                    className={`w-14 h-8 rounded-full flex items-center justify-center transition-colors ${
                      active
                        ? 'bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)]'
                        : 'text-[var(--md-sys-color-on-surface-variant)] group-hover:bg-[var(--md-sys-color-surface-container-high)]'
                    }`}
                  >
                    <Icon className="w-5 h-5" />
                  </div>
                  <span
                    className={`text-[12px] leading-tight ${
                      active
                        ? 'font-semibold text-[var(--md-sys-color-on-surface)]'
                        : 'font-medium text-[var(--md-sys-color-on-surface-variant)]'
                    }`}
                  >
                    {item.label}
                  </span>
                </button>
              );
            })}
          </nav>
        </aside>

        <main className="flex-1 h-full overflow-y-auto bg-[var(--md-sys-color-surface)] rounded-l-[16px] shadow-sm safe-pt safe-pr">
          {children}
        </main>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full w-full bg-[var(--md-sys-color-surface)] overflow-hidden">
      <main className="flex-1 overflow-y-auto safe-pt">{children}</main>

      <nav
        aria-label="底部导航"
        className="shrink-0 flex items-center justify-around bg-[var(--md-sys-color-surface-container)] border-t border-[var(--md-sys-color-outline-variant)]/40 pt-2 pb-2 safe-pb"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = isActive(item.path);
          return (
            <button
              key={item.path}
              type="button"
              onClick={() => navigate(item.path)}
              className="flex flex-col items-center gap-1 min-w-[64px] cursor-pointer"
            >
              <div
                className={`w-16 h-8 rounded-full flex items-center justify-center transition-colors ${
                  active
                    ? 'bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)]'
                    : 'text-[var(--md-sys-color-on-surface-variant)]'
                }`}
              >
                <Icon className="w-5 h-5" />
              </div>
              <span
                className={`text-[12px] ${
                  active
                    ? 'font-semibold text-[var(--md-sys-color-on-surface)]'
                    : 'text-[var(--md-sys-color-on-surface-variant)]'
                }`}
              >
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
