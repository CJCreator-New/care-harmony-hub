import type { Config } from 'tailwindcss';
import tailwindcssAnimate from 'tailwindcss-animate';
import plugin from 'tailwindcss/plugin';

const token = (name: string) => `hsl(var(--${name}))`;

const status = (name: string) => ({
  DEFAULT: token(name),
  foreground: token(`${name}-foreground`),
  subtle: token(`${name}-subtle`),
  border: token(`${name}-border`),
});

export default {
  darkMode: ['class'],
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    // rem, not px: someone who sets their browser text to 200% gets the layout that fits it.
    screens: { sm: '40rem', md: '48rem', lg: '64rem', xl: '80rem', '2xl': '96rem' },
    container: {
      center: true,
      padding: { DEFAULT: '1rem', sm: '1.5rem', lg: '2rem' },
      screens: { sm: '40rem', md: '48rem', lg: '64rem', xl: '75rem' },
    },
    fontSize: {
      // 12px is the floor. Fluid steps start at 3xl; everything below is UI text.
      xs: ['0.75rem', { lineHeight: '1rem' }],
      sm: ['0.875rem', { lineHeight: '1.25rem' }],
      base: ['1rem', { lineHeight: '1.5rem' }],
      lg: ['1.125rem', { lineHeight: '1.625rem', letterSpacing: '-0.005em' }],
      xl: ['1.25rem', { lineHeight: '1.75rem', letterSpacing: '-0.01em' }],
      '2xl': ['1.5rem', { lineHeight: '2rem', letterSpacing: '-0.015em' }],
      '3xl': [
        'clamp(1.625rem, 1.5rem + 0.5vw, 1.875rem)',
        { lineHeight: '1.2', letterSpacing: '-0.02em' },
      ],
      '4xl': [
        'clamp(1.875rem, 1.6rem + 1.2vw, 2.5rem)',
        { lineHeight: '1.12', letterSpacing: '-0.025em' },
      ],
      '5xl': [
        'clamp(2.25rem, 1.7rem + 2.3vw, 3.25rem)',
        { lineHeight: '1.06', letterSpacing: '-0.03em' },
      ],
      '6xl': [
        'clamp(2.5rem, 1.7rem + 3.4vw, 4rem)',
        { lineHeight: '1.02', letterSpacing: '-0.035em' },
      ],
    },
    // Named layers. Raw z-10 to z-50 stay for local stacking inside one component.
    zIndex: {
      auto: 'auto',
      0: '0',
      10: '10',
      20: '20',
      30: '30',
      40: '40',
      50: '50',
      header: '100',
      dock: '110',
      sidebar: '120',
      modal: '200',
      popover: '300',
      toast: '400',
      skip: '500',
    },
    extend: {
      fontFamily: {
        sans: [
          "'Atkinson Hyperlegible Next Variable'",
          "'Atkinson Fallback'",
          "'Noto Sans Tamil'",
          "'Noto Sans Devanagari'",
          'system-ui',
          'sans-serif',
        ],
        mono: [
          "'Atkinson Hyperlegible Mono Variable'",
          "'Atkinson Mono Fallback'",
          'ui-monospace',
          'monospace',
        ],
      },
      colors: {
        border: { DEFAULT: token('border'), strong: token('border-strong') },
        input: token('input'),
        ring: token('ring'),
        overlay: token('overlay'),
        background: token('background'),
        foreground: token('foreground'),
        primary: { ...status('primary'), hover: token('primary-hover') },
        secondary: { DEFAULT: token('secondary'), foreground: token('secondary-foreground') },
        muted: { DEFAULT: token('muted'), foreground: token('muted-foreground') },
        accent: { DEFAULT: token('accent'), foreground: token('accent-foreground') },
        popover: { DEFAULT: token('popover'), foreground: token('popover-foreground') },
        card: { DEFAULT: token('card'), foreground: token('card-foreground') },
        destructive: status('destructive'),
        success: status('success'),
        warning: status('warning'),
        info: status('info'),
        critical: { DEFAULT: token('critical'), foreground: token('critical-foreground') },
        sidebar: {
          DEFAULT: token('sidebar'),
          foreground: token('sidebar-foreground'),
          active: token('sidebar-active'),
          'active-foreground': token('sidebar-active-foreground'),
          border: token('sidebar-border'),
        },
        chart: {
          1: token('chart-1'),
          2: token('chart-2'),
          3: token('chart-3'),
          4: token('chart-4'),
          5: token('chart-5'),
          6: token('chart-6'),
        },
      },
      borderRadius: {
        sm: 'calc(var(--radius) - 4px)',
        md: 'calc(var(--radius) - 2px)',
        lg: 'var(--radius)',
        xl: 'calc(var(--radius) + 4px)',
        '2xl': 'calc(var(--radius) + 8px)',
      },
      boxShadow: {
        sm: 'var(--shadow-raised)',
        DEFAULT: 'var(--shadow-raised)',
        md: 'var(--shadow-float)',
        lg: 'var(--shadow-float)',
        xl: 'var(--shadow-modal)',
        '2xl': 'var(--shadow-modal)',
      },
      maxWidth: {
        page: '90rem',
        measure: '65ch',
      },
      transitionDuration: {
        DEFAULT: '160ms',
        press: '100ms',
        enter: '240ms',
        exit: '160ms',
      },
      transitionTimingFunction: {
        DEFAULT: 'var(--ease-out)',
        out: 'var(--ease-out)',
        in: 'var(--ease-in)',
        spring: 'var(--ease-spring)',
      },
      keyframes: {
        'accordion-down': {
          from: { height: '0' },
          to: { height: 'var(--radix-accordion-content-height)' },
        },
        'accordion-up': {
          from: { height: 'var(--radix-accordion-content-height)' },
          to: { height: '0' },
        },
        'fade-in': { from: { opacity: '0' }, to: { opacity: '1' } },
        rise: {
          from: { opacity: '0', transform: 'translateY(6px)' },
          to: { opacity: '1', transform: 'none' },
        },
        shimmer: { to: { transform: 'translateX(100%)' } },
      },
      animation: {
        'accordion-down': 'accordion-down 200ms var(--ease-out)',
        'accordion-up': 'accordion-up 160ms var(--ease-out)',
        'fade-in': 'fade-in 240ms var(--ease-out)',
        rise: 'rise 320ms var(--ease-out) both',
        shimmer: 'shimmer 1.6s ease-in-out infinite',
      },
    },
  },
  plugins: [
    tailwindcssAnimate,
    plugin(({ addVariant, matchVariant, addUtilities }) => {
      addVariant('touch', '@media (pointer: coarse)');
      addVariant('fine', '@media (hover: hover) and (pointer: fine)');
      // `cq` on a parent, `cq-md:` on a child: responds to the space it has, and to enlarged text.
      addUtilities({
        '.cq': { 'container-type': 'inline-size' },
        // For a vertical stack of blocks that load. A block waits until the ones above it have their
        // final height, so an empty or failed list cannot pull the rest of the page up. The page
        // header keeps the height of its own line, so nothing waits for it.
        '.load-in-order > :not(header):has([data-slot="skeleton"]) ~ *': { display: 'none' },
      });
      matchVariant('cq', (width) => `@container (min-width: ${width})`, {
        values: { sm: '24rem', md: '36rem', lg: '48rem', xl: '64rem' },
      });
    }),
  ],
} satisfies Config;
