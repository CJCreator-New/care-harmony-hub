interface SkipNavigationProps {
  /** Target element ID (without #) */
  targetId?: string;
  /** Custom label for screen readers */
  label?: string;
}

export function SkipNavigation({
  targetId = 'main-content',
  label = 'Skip to main content',
}: SkipNavigationProps) {
  return (
    <a
      href={`#${targetId}`}
      className="fixed left-4 top-4 z-skip -translate-y-24 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-lg transition-transform focus:translate-y-0"
    >
      {label}
    </a>
  );
}
