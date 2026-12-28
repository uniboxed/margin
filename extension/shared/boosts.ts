// Settings only carry site names and choices. Page styles are assembled exclusively from these presets.
export const tones = {
  Original: '', Warm: 'sepia(.45) saturate(.95)', Cool: 'sepia(.3) hue-rotate(165deg)',
  Mono: 'grayscale(1)', Vivid: 'saturate(1.55)', Dim: 'brightness(.78)', Contrast: 'contrast(1.2)',
};
// A fixed grid of local faces. Never enumerate installed fonts or fetch a typeface.
export const fonts = {
  Default: '', Sans: 'system-ui,sans-serif', Serif: 'Georgia,serif', Mono: 'ui-monospace,monospace', Rounded: 'ui-rounded,system-ui,sans-serif',
  Avenir: 'Avenir,system-ui,sans-serif', Helvetica: 'Helvetica,Arial,sans-serif', Futura: 'Futura,Trebuchet MS,sans-serif',
  Gill: 'Gill Sans,Gill Sans MT,sans-serif', Optima: 'Optima,Calibri,sans-serif',
  Baskerville: 'Baskerville,Cambria,serif', Bodoni: '"Bodoni 72",Didot,serif', Palatino: 'Palatino,Book Antiqua,serif',
  Times: 'Times New Roman,serif', Charter: 'Charter,Georgia,serif',
  Script: 'Snell Roundhand,Segoe Script,cursive', Chalk: 'Chalkboard SE,Comic Sans MS,cursive',
  Typewriter: 'American Typewriter,Courier New,monospace', Courier: 'Courier New,monospace', Marker: 'Marker Felt,Comic Sans MS,cursive',
};
// How the page's words are written; 'As is' is never saved, so a Boost from before says it too.
export const cases = { 'As is': '', UPPERCASE: 'uppercase', lowercase: 'lowercase', Capitalize: 'capitalize' };
export const sizes = [80, 90, 100, 110, 125, 150, 175, 200];
export type Boost = {
  site: string, tone: keyof typeof tones, font: keyof typeof fonts, size: number,
  still: boolean, hideImages: boolean, enabled: boolean, case?: keyof typeof cases,
};
export const initialBoost = (site: string): Boost => ({ site, tone: 'Original', font: 'Default', size: 100, still: false, hideImages: false, enabled: true });

export function boostSite(address: string): string {
  try {
    const url = new URL(address);
    if (['http:', 'https:'].includes(url.protocol) && !url.hostname.includes('*') && url.hostname.length <= 253) return url.hostname;
  } catch { /* Internal tabs and incomplete addresses have no site. */ }
  return '';
}

export function boosts(raw: unknown): Map<string, Boost> {
  const list = new Map<string, Boost>();
  if (Array.isArray(raw)) for (const entry of raw.slice(0, 500)) {
    if (typeof entry !== 'string' || entry.length > 500) continue;
    try {
      const { site, tone, font, size, still, hideImages, enabled, case: letters } = JSON.parse(entry);
      if (typeof site !== 'string' || !site || boostSite('https://' + site) !== site
        || typeof tone !== 'string' || !Object.hasOwn(tones, tone) || typeof font !== 'string' || !Object.hasOwn(fonts, font)
        || !sizes.includes(size) || ![still, hideImages, enabled].every(b => typeof b === 'boolean')) continue;
      list.set(site, { site, tone: tone as Boost['tone'], font: font as Boost['font'], size, still, hideImages, enabled,
        ...(typeof letters === 'string' && letters !== 'As is' && Object.hasOwn(cases, letters) ? { case: letters as Boost['case'] } : {}) });
    } catch { /* Skip this entry. */ }
  }
  return list;
}

/** What a Boost changes, in a few words (the Library's list): nothing that's as the site has it. */
export function boostWords(b: Boost): string {
  return [b.tone !== 'Original' && b.tone, b.font !== 'Default' && b.font, b.size !== 100 && b.size + '%', b.case && b.case !== 'As is' && b.case,
    b.still && 'Less motion', b.hideImages && 'Images hidden'].filter(Boolean).join(' · ') || 'No changes';
}

export function boostCss(b?: Boost): string {
  if (!b?.enabled) return '';
  return [
    tones[b.tone] && 'html{filter:' + tones[b.tone] + '!important}',
    b.size !== 100 && 'html{zoom:' + b.size + '%!important}',
    fonts[b.font] && 'body,article,section,p,li,h1,h2,h3,h4,h5,h6,blockquote,button,input,textarea,a,td{font-family:' + fonts[b.font] + '!important}',
    // (Never in a field: what's typed there is what's sent.)
    b.case && cases[b.case] && 'body,body *{text-transform:' + cases[b.case] + '!important}input,textarea,[contenteditable],[contenteditable] *{text-transform:none!important}',
    b.still && '*,*::before,*::after{animation:none!important;transition:none!important;scroll-behavior:auto!important}',
    b.hideImages && 'img,picture,image{visibility:hidden!important}',
  ].filter(Boolean).join('\n');
}

// Install only our own sheet. Never touch author sheets or leave the effect on a window Margin releases.
export function pageBoost(doc: Document, address: string) {
  const site = boostSite(address);
  let sheet: CSSStyleSheet | undefined;
  let previous: unknown;
  let css = '';
  return (raw: unknown) => {
    if (!site || previous === raw) return;
    previous = raw;
    const next = boostCss(boosts(raw).get(site));
    if (css === next) return;
    if (!next) {
      if (sheet) doc.adoptedStyleSheets = doc.adoptedStyleSheets.filter(s => s !== sheet);
      sheet = undefined;
    } else {
      const style = sheet ?? new CSSStyleSheet();
      style.replaceSync(next);
      if (!sheet) doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, style];
      sheet = style;
    }
    css = next;
  };
}
