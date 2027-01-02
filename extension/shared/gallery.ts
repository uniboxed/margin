// Publishing never includes the target hostname, markup, authors, URLs or free-form style rules.
import { tones, fonts, sizes, type Boost } from './boosts.ts';
export type Look = Omit<Boost, 'enabled' | 'site' | 'case'>;

export function look(value: unknown): Look | null {
  if (!value || typeof value !== 'object') return null;
  const { tone, font, size, still, hideImages } = value as Look;
  if (typeof tone !== 'string' || !Object.hasOwn(tones, tone) || typeof font !== 'string' || !Object.hasOwn(fonts, font)
      || !sizes.includes(size) || typeof still !== 'boolean' || typeof hideImages !== 'boolean') return null;
  return { tone, font, size, still, hideImages };
}

export const curated: [string, Look][] = [
  ['Paperback', { tone: 'Warm', font: 'Serif', size: 110, still: true, hideImages: false }],
  ['Blue hour', { tone: 'Cool', font: 'Rounded', size: 100, still: false, hideImages: false }],
  ['Quiet focus', { tone: 'Mono', font: 'Sans', size: 110, still: true, hideImages: true }],
  ['After hours', { tone: 'Dim', font: 'Default', size: 100, still: true, hideImages: false }],
  ['Large print', { tone: 'Contrast', font: 'Sans', size: 150, still: true, hideImages: false }],
  ['Technicolor', { tone: 'Vivid', font: 'Default', size: 100, still: false, hideImages: false }],
  ['Terminal', { tone: 'Mono', font: 'Mono', size: 90, still: true, hideImages: false }],
  ['Still life', { tone: 'Original', font: 'Default', size: 100, still: true, hideImages: false }],
];

export const lookName = (p: Look) => [p.tone, p.font, p.size + '%', p.still && 'Still', p.hideImages && 'Text only'].filter(Boolean).join(' · ');
export function readLook(code: string) {
  if (!code.startsWith('margin-boost:1:') || code.length > 512) return null;
  try { return look(JSON.parse(code.slice('margin-boost:1:'.length))); } catch { return null; }
}
export const shareLook = (b: Look) => 'margin-boost:1:' + JSON.stringify(look(b));
