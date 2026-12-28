/**
 * Source of truth for every colour in the product.
 *
 * Authored in OKLCH [lightness, chroma, hue], shipped as the sRGB `H S% L%` triplets that
 * `hsl(var(--token))` expects. Hospital PCs still run Chrome 109 (the last build for Windows 7),
 * which cannot parse `oklch()`: shipping it raw would leave those screens without any colour.
 *
 * After an edit: `npm run tokens:build`. `src/test/design/tokens.test.ts` fails when the
 * generated CSS is stale or a pair below drops under its contrast floor.
 */

// One hue for neutrals and brand. Everything saturated outside it is a clinical status.
const N = 220;

/** @type {Record<string, [number, number, number]>} */
export const light = {
  background: [0.975, 0.004, N],
  foreground: [0.24, 0.022, N],
  card: [1, 0, N],
  'card-foreground': [0.24, 0.022, N],
  popover: [1, 0, N],
  'popover-foreground': [0.24, 0.022, N],

  primary: [0.42, 0.078, N],
  'primary-hover': [0.36, 0.07, N],
  'primary-foreground': [1, 0, N],
  'primary-subtle': [0.952, 0.018, N],
  'primary-border': [0.83, 0.045, N],

  secondary: [0.95, 0.007, N],
  'secondary-foreground': [0.24, 0.022, N],
  muted: [0.957, 0.006, N],
  'muted-foreground': [0.475, 0.02, N],
  accent: [0.94, 0.009, N],
  'accent-foreground': [0.24, 0.022, N],

  border: [0.9, 0.008, N],
  'border-strong': [0.82, 0.012, N],
  input: [0.63, 0.018, N],
  ring: [0.5, 0.1, N],
  overlay: [0.2, 0.02, N],

  destructive: [0.49, 0.185, 27],
  'destructive-foreground': [1, 0, 27],
  'destructive-subtle': [0.965, 0.017, 22],
  'destructive-border': [0.82, 0.085, 24],
  critical: [0.49, 0.185, 27],
  'critical-foreground': [1, 0, 27],
  warning: [0.5, 0.105, 62],
  'warning-foreground': [1, 0, 62],
  'warning-subtle': [0.965, 0.034, 85],
  'warning-border': [0.83, 0.09, 78],
  success: [0.46, 0.1, 155],
  'success-foreground': [1, 0, 155],
  'success-subtle': [0.962, 0.024, 158],
  'success-border': [0.82, 0.07, 156],
  info: [0.48, 0.125, 262],
  'info-foreground': [1, 0, 262],
  'info-subtle': [0.962, 0.018, 262],
  'info-border': [0.83, 0.06, 262],

  sidebar: [0.957, 0.006, N],
  'sidebar-foreground': [0.4, 0.02, N],
  'sidebar-active': [1, 0, N],
  'sidebar-active-foreground': [0.24, 0.022, N],
  'sidebar-border': [0.9, 0.008, N],

  // Categorical chart slots. Fixed order; see docs/product/DESIGN_SYSTEM.md.
  'chart-1': [0.55, 0.106, 225],
  'chart-2': [0.68, 0.15, 55],
  'chart-3': [0.52, 0.17, 300],
  'chart-4': [0.65, 0.13, 160],
  'chart-5': [0.55, 0.18, 5],
  'chart-6': [0.62, 0.13, 262],
};

/** @type {Record<string, [number, number, number]>} */
export const dark = {
  background: [0.17, 0.012, N],
  foreground: [0.94, 0.007, N],
  card: [0.212, 0.014, N],
  'card-foreground': [0.94, 0.007, N],
  popover: [0.252, 0.016, N],
  'popover-foreground': [0.94, 0.007, N],

  primary: [0.79, 0.085, N],
  'primary-hover': [0.85, 0.07, N],
  'primary-foreground': [0.19, 0.03, N],
  'primary-subtle': [0.29, 0.038, N],
  'primary-border': [0.44, 0.055, N],

  secondary: [0.275, 0.016, N],
  'secondary-foreground': [0.94, 0.007, N],
  muted: [0.25, 0.014, N],
  'muted-foreground': [0.735, 0.016, N],
  accent: [0.295, 0.018, N],
  'accent-foreground': [0.94, 0.007, N],

  border: [0.315, 0.016, N],
  'border-strong': [0.41, 0.02, N],
  input: [0.55, 0.02, N],
  ring: [0.82, 0.1, N],
  overlay: [0.08, 0.01, N],

  destructive: [0.76, 0.13, 24],
  'destructive-foreground': [0.19, 0.03, 24],
  'destructive-subtle': [0.27, 0.055, 24],
  'destructive-border': [0.46, 0.105, 24],
  // Stays a deep solid in dark mode: a pale red bar reads as a highlight, not an alarm.
  critical: [0.52, 0.19, 27],
  'critical-foreground': [1, 0, 27],
  warning: [0.83, 0.115, 80],
  'warning-foreground': [0.2, 0.03, 80],
  'warning-subtle': [0.275, 0.042, 78],
  'warning-border': [0.46, 0.075, 78],
  success: [0.8, 0.115, 156],
  'success-foreground': [0.19, 0.03, 156],
  'success-subtle': [0.265, 0.038, 156],
  'success-border': [0.44, 0.065, 156],
  info: [0.78, 0.09, 262],
  'info-foreground': [0.19, 0.03, 262],
  'info-subtle': [0.275, 0.042, 262],
  'info-border': [0.45, 0.075, 262],

  sidebar: [0.19, 0.013, N],
  'sidebar-foreground': [0.79, 0.013, N],
  'sidebar-active': [0.275, 0.016, N],
  'sidebar-active-foreground': [0.94, 0.007, N],
  'sidebar-border': [0.29, 0.015, N],

  'chart-1': [0.63, 0.115, 225],
  'chart-2': [0.69, 0.14, 60],
  'chart-3': [0.62, 0.15, 300],
  'chart-4': [0.7, 0.13, 165],
  'chart-5': [0.56, 0.19, 5],
  'chart-6': [0.68, 0.12, 262],
};

/** `prefers-contrast: more` overrides. */
export const highContrast = {
  light: {
    'muted-foreground': [0.36, 0.02, N],
    border: [0.6, 0.015, N],
    'border-strong': [0.5, 0.015, N],
    input: [0.45, 0.02, N],
    ring: [0.35, 0.08, N],
    'sidebar-foreground': [0.3, 0.02, N],
  },
  dark: {
    'muted-foreground': [0.86, 0.01, N],
    border: [0.58, 0.02, N],
    'border-strong': [0.66, 0.02, N],
    input: [0.72, 0.02, N],
    ring: [0.92, 0.06, N],
    'sidebar-foreground': [0.9, 0.01, N],
  },
};

/** [foreground, background, minimum ratio]: 4.5 for text, 3 for control edges and focus rings. */
export const contrastPairs = [
  ...['background', 'card', 'popover', 'muted', 'secondary', 'accent', 'sidebar'].flatMap(
    (surface) => [
      ['foreground', surface, 7],
      ['muted-foreground', surface, 4.5],
    ]
  ),
  ...['background', 'card', 'primary-subtle', 'muted', 'sidebar'].map((surface) => [
    'primary',
    surface,
    4.5,
  ]),
  ['primary-foreground', 'primary', 4.5],
  ['primary-foreground', 'primary-hover', 4.5],
  ...['destructive', 'warning', 'success', 'info'].flatMap((status) => [
    [`${status}-foreground`, status, 4.5],
    [status, `${status}-subtle`, 4.5],
    [status, 'card', 4.5],
    [status, 'background', 4.5],
    ['foreground', `${status}-subtle`, 7],
    ['muted-foreground', `${status}-subtle`, 4.5],
  ]),
  ['sidebar-foreground', 'sidebar', 4.5],
  ['sidebar-active-foreground', 'sidebar-active', 7],
  ...['background', 'card', 'popover', 'sidebar'].map((surface) => ['ring', surface, 3]),
  ['input', 'card', 3],
  ['input', 'background', 3],
];

// ── Colour maths ────────────────────────────────────────────────────────────

function oklchToLinear([L, C, H]) {
  const h = (H * Math.PI) / 180;
  const a = C * Math.cos(h);
  const b = C * Math.sin(h);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

const inGamut = (rgb) => rgb.every((v) => v >= -0.0005 && v <= 1.0005);

/** OKLCH to sRGB 0..1. Out-of-gamut colours lose chroma, never lightness or hue. */
export function toSrgb([L, C, H]) {
  let chroma = C;
  while (chroma > 0 && !inGamut(oklchToLinear([L, chroma, H]))) chroma -= 0.001;
  return oklchToLinear([L, Math.max(chroma, 0), H]).map((v) => {
    const c = Math.min(1, Math.max(0, v));
    return c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
  });
}

export function toHslTriplet(color) {
  const [r, g, b] = toSrgb(color);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  let h = 0;
  let s = 0;
  if (d > 1e-6) {
    s = d / (1 - Math.abs(2 * l - 1));
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h = (h * 60 + 360) % 360;
  }
  // Number() drops a trailing ".0", which is also how Prettier writes it.
  const round = (value) => Number(value.toFixed(1));
  return `${round(h)} ${round(s * 100)}% ${round(l * 100)}%`;
}

export const toHex = (color) =>
  `#${toSrgb(color)
    .map((v) =>
      Math.round(v * 255)
        .toString(16)
        .padStart(2, '0')
    )
    .join('')}`;

const luminance = (color) => {
  const [r, g, b] = toSrgb(color).map((v) =>
    v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Every contrast pair that misses its floor, across both themes and high contrast. */
export function contrastFailures() {
  const themes = {
    light,
    dark,
    'light, high contrast': { ...light, ...highContrast.light },
    'dark, high contrast': { ...dark, ...highContrast.dark },
  };
  return Object.entries(themes).flatMap(([theme, tokens]) =>
    contrastPairs
      .map(([fg, bg, floor]) => ({ theme, fg, bg, floor, ratio: contrast(tokens[fg], tokens[bg]) }))
      .filter(({ ratio, floor }) => ratio < floor)
  );
}

export function renderCss() {
  const block = (selector, tokens, indent = '') =>
    `${indent}${selector} {\n${Object.entries(tokens)
      .map(([name, color]) => `${indent}  --${name}: ${toHslTriplet(color)};`)
      .join('\n')}\n${indent}}`;
  const sections = [
    '/* Generated by scripts/design/build-tokens.mjs from scripts/design/tokens.mjs. Do not edit. */',
    block(':root', light),
    block('.dark', dark),
    `@media (prefers-contrast: more) {\n${block(':root', highContrast.light, '  ')}\n${block('.dark', highContrast.dark, '  ')}\n}`,
  ];
  return `${sections.join('\n\n')}\n`;
}
