/*
 * config/theme.js — Askari Bank brand color tokens as JS constants.
 *
 * Use these wherever Tailwind classes can't reach:
 *   - Recharts / Chart.js color props
 *   - HTML canvas drawing
 *   - Inline style overrides
 *
 * For everything else, prefer the Tailwind classes (bg-brand-blue, etc.)
 * that read from tailwind.config.js, which uses the same hex values.
 */

export const COLORS = {
  blue:       '#2E9FD6',
  blueDark:   '#1B6FA8',
  blueDeep:   '#0E4A75',
  gray:       '#8B9299',
  bg:         '#EEF2F6',
  card:       '#FFFFFF',
  shell:      '#F4F7FA',
  border:     '#E4EAEF',
  text:       '#16242F',
  textDim:    '#5C6B78',
  textFaint:  '#94A3AF',
  good:       '#2FA86A',
  warn:       '#D69A1F',
  bad:        '#DE4B45',
};
