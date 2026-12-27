import { useEffect, useRef, type ReactNode } from 'react';

/**
 * Fixed strip for messages that need someone now: critical results, then connection trouble.
 *
 * It sits at the bottom so a result that arrives late never pushes the page down under someone's
 * pointer, and it stays in view while the page scrolls. The page reserves room through `--dock-height`.
 */
export function StatusDock({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const dock = ref.current;
    if (!dock || typeof ResizeObserver === 'undefined') return;
    const root = document.documentElement;
    const observer = new ResizeObserver(() =>
      root.style.setProperty('--dock-height', `${dock.offsetHeight}px`)
    );
    observer.observe(dock);
    return () => {
      observer.disconnect();
      root.style.removeProperty('--dock-height');
    };
  }, []);

  return (
    <div ref={ref} data-shell-chrome className="shell-dock">
      {children}
    </div>
  );
}
