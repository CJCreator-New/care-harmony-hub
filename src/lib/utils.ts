import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

// tailwind-merge only knows Tailwind's own scale names; these are ours (tailwind.config.ts).
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      z: [{ z: ['header', 'dock', 'sidebar', 'modal', 'popover', 'toast', 'skip'] }],
      duration: [{ duration: ['press', 'enter', 'exit'] }],
      ease: [{ ease: ['spring'] }],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
