import { curated, look, lookName, readLook, shareLook, type Look } from '../../../../extension/shared/gallery.ts';
import { boosts, boostSite, cases, fonts, initialBoost, sizes, tones, type Boost } from '../../../../extension/shared/boosts.ts';
import { menuGlyphs } from '../compact-glyphs.ts';
import { checkPointed, LIT, looks, PANEL_STYLE, panelTheme } from '../easel-style.ts';
import { dismissBeside, followAppearance, panelRoot, placePanel } from '../panel-root.ts';
import type { Rt } from '../runtime.ts';
import { drawMark } from '../look-marks.ts';
import { arcadiaBuilt } from '../themes/packages.ts';

const style = PANEL_STYLE + `
dialog[open]{display:grid;place-items:center}
dialog[data-theme=arcadia].editor{justify-items:start;background:transparent;padding:8px;--m-well:color-mix(in srgb,var(--m-ink) 7%,transparent)}
dialog[data-theme=arcadia].editor.right{justify-items:end}
.editor[data-theme=arcadia] main{outline:none;width:min(184px,100%);border-radius:13px;background:light-dark(#fcfcfe,#242429);
 box-shadow:0 0 0 .5px #0003,0 7px 19px #0002,0 2px 5px #0001;overscroll-behavior:contain;scrollbar-width:none}
.editor[data-theme=arcadia] header{position:sticky;top:0;z-index:2;flex-wrap:nowrap;gap:2px;padding:4px 6px;height:40px;flex:none;
 background:light-dark(#f5f5f8,#2c2c32);border-bottom:var(--m-edge)}
.editor[data-theme=arcadia] button,.editor[data-theme=arcadia] select{cursor:default;font-size:13px;min-height:29px;padding:5px 7px}
.editor[data-theme=arcadia] header button{width:28px;padding:0;color:color-mix(in srgb,var(--m-ink) 42%,transparent)}
.editor[data-theme=arcadia] header .browse{flex:1;color:var(--m-ink);font-weight:580}
.browse svg{width:12px;opacity:.55}
.editor[data-theme=arcadia] header .dismiss svg{border-radius:50%;padding:1px;background:currentColor;width:16px;height:16px}
.editor[data-theme=arcadia] header .dismiss path{stroke:var(--m-paper);stroke-width:3}
.editor[data-theme=arcadia] section{padding:14px 17px;gap:12px;font-size:12px;grid-template-columns:minmax(0,1fr)}
.editor[data-theme=arcadia] article{position:relative;display:grid;place-items:center;aspect-ratio:1;height:auto;min-height:0;isolation:isolate;
 border:7px solid transparent;border-radius:19px;padding:8px;box-shadow:0 2px 9px #0002;
 background:radial-gradient(var(--m-line) .6px,transparent .9px) 0 0/4px 4px padding-box,
 linear-gradient(var(--m-surface),var(--m-paper)) padding-box,linear-gradient(155deg,#434371,#bd88b2 46%,#ffd39a) border-box}
.editor[data-theme=arcadia] article i{position:absolute;top:39%;right:6%;width:36px;height:36px;border-radius:50%;transform:translateY(-50%);
 background:linear-gradient(#f6947a,#efad92);border:3px solid white;box-shadow:0 1px 6px #0003}
.editor[data-theme=arcadia] article i::after{content:'';position:absolute;top:30px;right:14px;width:20px;height:20px;border:2px solid white;
 background:linear-gradient(#514378,#9d74b8);border-radius:50%;box-shadow:0 1px 6px #0002}
.editor[data-theme=arcadia] article span{opacity:0;max-height:100%;overflow:auto}
.editor[data-theme=arcadia] article:is(:hover,.previewing,.empty) span{opacity:1}
.editor[data-theme=arcadia] article:is(:hover,.previewing) i{opacity:0}
.editor[data-theme=arcadia] .tray{display:flex;gap:9px}
.editor[data-theme=arcadia] .tray>*{flex:1;display:grid;place-items:center;min-width:0}
.editor[data-theme=arcadia] .well{display:flex;align-items:center;position:relative;height:38px;border-radius:9px;justify-content:space-between;
 background:var(--m-well);padding:0 12px;font-size:14px;font-weight:580;color:inherit}
.editor[data-theme=arcadia] .tray .well{justify-content:center;padding:0}
.editor[data-theme=arcadia] .well:not(:disabled):hover,.editor[data-theme=arcadia] .well.on{background:var(--m-line)}
/* (A look's own rule for a button gives these their ground, and says nothing of the pointer.) */
.editor:is(${looks('blocks', 'dots', 'duolingo', 'fluent', 'linear', 'luna', 'nextstep', 'pixel', 'platinum', 'shadcn', 'ubuntu')}) label.well:hover,.editor[data-look=dots] button.well:not(:disabled,.on):hover{${LIT}}
.editor[data-look=metro] .well:not(:disabled,.on):hover{background:color-mix(in srgb,var(--m-ink) 14%,var(--m-paper))!important}
.editor[data-look=dos] label.well:hover{background:#5ff!important}
.editor[data-theme=arcadia] .well svg{width:18px;height:18px}
.editor[data-theme=arcadia] .well select{position:absolute;inset:0;opacity:0;width:100%;height:100%;max-width:none;min-width:0;padding:0}
.editor[data-theme=arcadia] label:has(:focus-visible){outline:2px solid var(--m-key);outline-offset:1px}
.editor[data-theme=arcadia] .samples{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:0;padding:8px 4px;background:var(--m-surface);
 border-radius:10px;box-shadow:0 2px 10px #11112817,0 1px 3px #1111280d}
.editor[data-theme=arcadia] .samples button{padding:0;font-size:13px;min-height:26px;color:color-mix(in srgb,var(--m-ink) 72%,transparent);border-radius:6px}
.editor[data-theme=arcadia] .samples button:is(:hover,[aria-pressed=true]){background:var(--m-well);color:var(--m-ink)}
.editor[data-theme=arcadia] .samples button[aria-pressed=true]{font-weight:650}
.editor[data-theme=arcadia] .tones{grid-template-columns:repeat(7,minmax(0,1fr));padding:2px;background:none;box-shadow:none}
.editor[data-theme=arcadia] .tones i{width:14px;height:14px}
.editor[data-theme=arcadia] .tones button:hover i{transform:scale(1.2)}
.editor[data-theme=arcadia] .tones button[aria-pressed=true]{box-shadow:inset 0 0 0 1.5px var(--m-line)}
.editor[data-theme=arcadia] .field{gap:3px;display:grid;min-width:0}
.editor[data-theme=arcadia] .field select{font-size:12px;border:0;background:transparent;max-width:100%;min-height:20px;padding:0;text-overflow:ellipsis}
.editor[data-theme=arcadia] .field:not(:focus-within) select{opacity:.8}
.editor[data-theme=arcadia] .field select:hover{opacity:1}
.editor[data-theme=arcadia] footer{position:sticky;bottom:0;background:var(--m-paper);justify-content:center;flex-wrap:wrap;padding:7px;gap:4px}
.editor[data-theme=arcadia] footer button:first-child{margin:0;color:light-dark(#ba2432,#ffa6ad)}
.editor[data-theme=arcadia] footer .primary{flex:1}
.editor[data-theme=arcadia] footer button{min-width:max-content}
.editor[data-theme=arcadia] input[type=checkbox]{appearance:none;background:var(--m-line);border-radius:12px;width:30px;height:18px;margin:0;padding:2px;flex:none}
.editor[data-theme=arcadia] input[type=checkbox]:checked{background:var(--m-key)}
.editor[data-theme=arcadia] input[type=checkbox]::after{content:'';display:block;border-radius:50%;width:14px;height:14px;background:white;box-shadow:0 1px 2px #0003}
.editor[data-theme=arcadia] input[type=checkbox]:checked::after{transform:translateX(12px)}
.editor[data-theme=arcadia] [role=alert]:empty{display:none}
.editor[data-theme=arcadia] small{line-height:1.35;font-size:11px}
.editor[data-theme=arcadia] .tools{display:flex;flex-wrap:wrap;justify-content:space-between}
.editor[data-theme=arcadia] .tools button{font-size:11px;padding-inline:3px}
@media(prefers-reduced-motion:no-preference){
 .editor[data-theme=arcadia] input[type=checkbox]::after{transition:transform 120ms ease-out}
 .editor[data-theme=arcadia] article :is(i,span){transition:opacity 90ms ease-out}
 .editor[data-theme=arcadia] main{animation:show-boost 140ms cubic-bezier(.2,.8,.3,1)}
 @keyframes show-boost{from{opacity:.65;transform:scale(.97)}}
}
dialog[data-theme=arcadia].editor .gallery-title,
dialog[data-theme=arcadia]:not(.editor) .dismiss{display:none}
.editor[data-theme=arcadia] article.plain{background-image:radial-gradient(var(--m-line) .6px,transparent .9px),linear-gradient(var(--m-surface),var(--m-paper)),linear-gradient(153deg,#242426,#777 32%,#eee 65%,#777)}
.editor[data-theme=arcadia] .well:disabled{opacity:.61}
.editor[data-theme=arcadia] .well:disabled:active{transform:none}
.editor[data-theme=arcadia] .tones{margin-block:-8px}
.editor[data-theme=arcadia] section>.field{width:100%}
main{width:min(496px,100%);min-width:0;max-height:100%;height:auto;overflow:auto}
header{padding:16px 20px;justify-content:space-between;font-size:17px;letter-spacing:-.02em}
section{flex:none;padding:16px 20px;display:grid;gap:13px}
label{display:flex;align-items:center;justify-content:space-between;gap:12px}
select{max-width:70%;min-width:110px;color:inherit;font:inherit;padding:6px;background:var(--m-surface);border-radius:calc(var(--m-r)*.6);border:var(--m-edge)}
input[type=checkbox]{appearance:auto;accent-color:var(--m-key);width:17px;height:17px}
${checkPointed('dialog')}
dialog[data-look=liquid-glass] label:not(.well)>select:hover{${LIT}}dialog[data-look=raycast] label:not(.well)>select:hover{background-color:color-mix(in srgb,var(--m-ink) 12%,var(--m-paper))!important}dialog[data-look=luna] label:not(.well)>select:hover{outline:2px solid #fbc761;outline-offset:-3px}
article{display:flex;align-items:center;gap:14px;min-height:94px;padding:16px;border-radius:var(--m-r);background:var(--m-surface);box-shadow:var(--m-lift);overflow-wrap:anywhere}
i{flex:none;width:54px;height:54px;border-radius:50%;background:radial-gradient(circle at 30% 25%,#fff6b5,#f59278 32%,#b078d7 60%,#5383c4)}
small{font-size:12px;opacity:.76}
footer{justify-content:flex-end;gap:8px;padding:12px 16px;border-top:1px solid var(--m-line)}
footer button:first-child{margin-right:auto}
[hidden]{display:none!important}
.gallery{display:grid;grid-template-columns:repeat(auto-fit,minmax(168px,1fr));gap:10px}
.gallery button{min-width:0;display:grid;text-align:left;justify-content:stretch;align-content:start;gap:3px;background:var(--m-surface);box-shadow:var(--m-lift);border:var(--m-edge);border-radius:var(--m-r);padding:10px;white-space:normal}
.gallery button:hover{outline:2px solid var(--m-key)}dialog[data-look=airbnb] .gallery button:hover strong{outline:1px solid var(--m-ink)}
.gallery strong{font-size:20px;line-height:40px;border-radius:calc(var(--m-r)*.72);padding:0 10px;background:linear-gradient(120deg,#b4baff,#f4c5e8 54%,#ffdaae);color:#202332}
.gallery b{margin-top:5px}
.gallery small{opacity:.72}
aside{padding:12px 18px;display:grid;gap:10px}
aside input{width:100%;border:var(--m-edge);background:var(--m-surface);user-select:text;-webkit-user-select:text}
aside nav{display:flex;gap:6px;flex-wrap:wrap}
/* (Featured or Community: buttons to a theme, whose ground for one would be on both. The one chosen in what each says is chosen.) */
dialog:is(${looks('airbnb', 'crowd', 'dos', 'material', 'nextstep', 'omarchy', 'pixel')}) aside nav button[aria-pressed=true]{background:var(--m-key)!important;color:var(--own-on-key,var(--m-paper))!important}
dialog[data-look=crowd] aside nav button[aria-pressed=true]{background:var(--m-ink)!important;color:var(--m-paper)!important}
dialog[data-look=pixel] aside nav button[aria-pressed=true]{background:var(--m-main)!important;color:var(--m-on-main)!important}
dialog[data-look=one-ui] aside nav button:not([aria-pressed=true]):hover{background:color-mix(in srgb,var(--m-ink) 11%,var(--m-paper))!important}
dialog:is(${looks('linear', 'raycast', 'vercel')}) aside nav button:not([aria-pressed=true]):hover{color:var(--m-ink)!important}
dialog[data-look=teenage-engineering] :is(.samples:not(.tones) button:not([aria-pressed=true]),.tools button):hover{${LIT}}
dialog[data-look=luna] .browse:hover{outline:1px solid color-mix(in srgb,currentColor 60%,transparent);outline-offset:-3px}
header button{font-size:13px}
header strong{margin-right:auto}
`;

// Each change is saved as it's made, so the page beside the editor shows it at once (Arc's); Done, Escape and a press on
// the page only close it. Nothing is written before the first change. Revert is the Boost as it was when the editor opened.
export function installBoosts(rt: Rt) {
  const { doc } = rt;
  let close: (() => void) | null = null;
  const saved = () => boosts(rt.host.getState()?.settings?.siteBoosts);
  function open(showGallery = false, editing = '') {
    if (close || rt.behaviors.easels.busy() || rt.behaviors.activity.busy()) return false;
    const site = boostSite(rt.vm?.tab?.url ?? '');
    const list = saved();
    rt.behaviors.menus.close();
    if (rt.ui.library?.section !== 'boosts') rt.behaviors.ends.closeLibrary();
    const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '') => {
      const elem = doc.createElement(tag);
      elem.textContent = text;
      return elem;
    };
    const compact = arcadiaBuilt(rt.themeInfo.id);
    const host = el('div');
    host.setAttribute('data-boosts', '');
    const shadow = panelRoot(host, rt, 'boosts', style);
    const dialog = el('dialog');
    dialog.setAttribute('aria-label', 'Site Boosts');
    panelTheme(dialog, rt.themeInfo, rt.state?.settings);
    dialog.classList.toggle('right', rt.vm?.window.side !== 'right');
    dialog.style.setProperty('--m-tint', rt.vm?.space.color || '#bac7fd');
    followAppearance(dialog, rt);
    const main = el('main'), header = el('header'), body = el('section'), footer = el('footer');
    const error = el('small');
    error.setAttribute('role', 'alert');
    header.append(el('strong', 'Site Boosts'));
    const revert = el('button', 'Revert'), done = el('button', 'Done'), remove = el('button', 'Remove');
    rt.view.help(revert, 'As it was when you opened it');
    done.className = 'primary';
    footer.append(remove, revert, done);
    main.append(header, body, footer);
    dialog.append(main);
    shadow.append(dialog);
    const field = <T extends HTMLElement>(label: string, control: T) => {
      const row = el('label', label);
      control.setAttribute('aria-label', label);
      row.append(control);
      body.append(row);
      return control;
    };
    const choice = (label: string, choices: (string | number)[], suffix = '') => {
      const select = field(label, el('select'));
      for (const item of choices) {
        const option = el('option', item + suffix);
        option.value = String(item);
        select.append(option);
      }
      return select;
    };
    const check = (label: string) => {
      const toggle = field(label, el('input'));
      toggle.type = 'checkbox';
      return toggle;
    };
    // (A new one is for the page in front: with none, there's no site to pick, saved ones or not.)
    const sites = choice('Site', site || editing ? [...new Set([site, ...[...list.keys()].sort()].filter(Boolean))] : []);
    if (editing && list.has(editing)) sites.value = editing;
    const sample = el('article'), orb = el('i'), text = el('span', 'A quiet place to read.');
    sample.append(orb, text);
    body.append(sample);
    const tone = choice('Color', Object.keys(tones)), font = choice('Typeface', Object.keys(fonts)), size = choice('Page size', sizes, '%'), letters = choice('Case', Object.keys(cases));
    const previews: { button: HTMLButtonElement, field: HTMLSelectElement, value: string }[] = [];
    if (compact) {
      const reset = el('button');
      reset.className = 'reset';
      rt.view.help(reset, 'Reset style');
      reset.setAttribute('aria-label', 'Reset style');
      reset.onclick = () => { load(initialBoost(sites.value)); changed(); };
      header.append(reset);
      for (const field of [tone, font]) {
        const group = el('div');
        group.className = 'samples';
        for (const option of field.options) {
          const value = option.value;
          const button = el('button');
          rt.view.help(button, value);
          button.setAttribute('aria-label', value + (field === tone ? ' tone' : ' font'));
          if (field === tone) {
            const swatch = el('i');
            swatch.style.filter = tones[value as Boost['tone']];
            button.append(swatch);
          } else {
            button.textContent = 'Aa';
            button.style.fontFamily = fonts[value as Boost['font']];
          }
          button.onclick = () => {
            field.value = value;
            field.dispatchEvent(new Event('change', { bubbles: true }));
          };
          previews.push({ button, field, value });
          group.append(button);
        }
        field.parentElement!.after(group);
      }
    }
    const still = check('Reduce motion'), hide = check('Hide images'), enabled = check('Enable Boost');
    body.append(el('small', 'For this site in every profile.'), error);
    const read = (): Boost => ({
      site: sites.value, tone: tone.value as Boost['tone'], font: font.value as Boost['font'], size: Number(size.value),
      still: still.checked, hideImages: hide.checked, enabled: enabled.checked,
      ...(letters.value !== 'As is' ? { case: letters.value as Boost['case'] } : {}),
    });
    let updateSwatches: (() => void) | undefined;
    function paint() {
      const b = enabled.checked ? read() : initialBoost(sites.value);
      for (const p of previews) p.button.setAttribute('aria-pressed', String(p.field.value === p.value));
      sample.style.filter = tones[b.tone];
      text.style.fontFamily = fonts[b.font];
      text.style.fontSize = b.size + '%';
      text.style.textTransform = cases[b.case ?? 'As is'];
      orb.hidden = b.hideImages;
      updateSwatches?.();
      remove.textContent = 'Remove';
      error.textContent = '';
    }
    function load(b = list.get(sites.value) ?? initialBoost(sites.value)) {
      tone.value = b.tone;
      font.value = b.font;
      size.value = String(b.size);
      letters.value = b.case ?? 'As is';
      still.checked = b.still;
      hide.checked = b.hideImages;
      enabled.checked = b.enabled;
      paint();
      offer();
    }
    // Remove while there's one saved; Revert once it isn't as it was when the editor opened.
    const opened = new Map(list);
    function offer() {
      const now = list.get(sites.value), was = opened.get(sites.value);
      remove.hidden = !now || !gallery.hidden;
      revert.hidden = !was || JSON.stringify(now) === JSON.stringify(was) || !gallery.hidden;
    }
    const workspace = async (payload: object) => {
      try { return await rt.host.send('workspace', payload); } catch { return null; }
    };
    const gallery = el('aside'), grid = el('div'), hint = el('small'), code = el('input');
    const back = el('button', 'Editor'), browse = el('button', 'Boost Gallery');
    const copy = el('button', 'Copy style'), publish = el('button', 'Publish…');
    const options = el('nav'), community = el('button', 'Community'), featured = el('button', 'Featured');
    const apply = el('button', 'Try code');
    grid.className = 'gallery';
    code.placeholder = 'Paste a Boost code';
    code.setAttribute('aria-label', code.placeholder);
    const search = el('input');
    search.placeholder = 'Search Boost Gallery';
    search.type = 'search';
    search.setAttribute('aria-label', search.placeholder);
    header.append(browse, back);
    const tools = el('div');
    tools.append(copy, publish);
    body.append(tools);
    if (compact && sites.value) {
      const glyph = (d: string, solid = false, mark = '') => {
        const own = drawMark(doc, rt.themeInfo.marks, 'panel', mark);
        if (own) return own;
        const ns = 'http://www.w3.org/2000/svg';
        const svg = doc.createElementNS(ns, 'svg'), path = doc.createElementNS(ns, 'path');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('aria-hidden', 'true');
        svg.setAttribute('fill', solid ? 'currentColor' : 'none');
        svg.setAttribute('stroke', solid ? 'none' : 'currentColor');
        svg.setAttribute('stroke-width', '1.9');
        svg.setAttribute('stroke-linecap', 'round');
        svg.setAttribute('stroke-linejoin', 'round');
        path.setAttribute('d', d);
        svg.append(path);
        return svg;
      };
      const named = (b: HTMLButtonElement, label: string, d: string, mark: string) => {
        b.setAttribute('aria-label', label);
        rt.view.help(b, label);
        b.replaceChildren(glyph(d, false, mark));
      };
      const dismissButton = el('button');
      dismissButton.className = 'dismiss';
      named(dismissButton, 'Close', menuGlyphs.close.d, 'close');
      dismissButton.onclick = () => done.click();
      const reset = header.querySelector<HTMLButtonElement>('.reset')!;
      named(reset, 'Reset style', menuGlyphs.reset.d, 'reset');
      browse.className = 'browse';
      named(browse, 'Boost Gallery', 'm4 8 8 8 8-8', 'chevron-down');
      browse.prepend(list.has(sites.value) ? 'Edit Boost' : 'New Boost');
      header.prepend(dismissButton);
      header.append(reset);
      header.querySelector('strong')!.className = 'gallery-title';
      const siteRow = sites.parentElement!;
      siteRow.className = 'field';
      siteRow.firstChild!.remove();
      const tray = el('div');
      tray.className = 'tray';
      function tile(field: HTMLSelectElement, d: string, mark: string) {
        const row = field.parentElement!;
        row.className = 'well';
        row.firstChild!.remove();
        row.prepend(glyph(d, false, mark));
        tray.append(row);
      }
      const preview = el('button');
      preview.className = 'well';
      named(preview, 'Preview text', 'M9 17c0-5-3.5-5-3.5-10a6.5 6.5 0 0 1 13 0C18.5 12 15 12 15 17ZM10 20h4m-3 3h2', 'bulb');
      preview.onclick = () => {
        const on = sample.classList.toggle('previewing');
        preview.classList.toggle('on', on);
        preview.setAttribute('aria-pressed', String(on));
      };
      preview.setAttribute('aria-pressed', 'false');
      tray.append(preview);
      tile(tone, 'M2 6h12m5 0h3M2 12h4m5 0h11M2 18h10m5 0h5M14 4h5v4h-5ZM6 10h5v4H6Zm6 6h5v4h-5Z', 'controls');
      const power = el('button');
      power.className = 'well';
      named(power, 'Disable Boost', 'M5 5l14 14M22 12a10 10 0 1 0-20 0 10 10 0 1 0 20 0Z', 'power');
      power.onclick = () => enabled.click();
      enabled.parentElement!.hidden = true;
      tray.append(power);
      const looks = body.querySelector<HTMLElement>('.samples')!;
      looks.classList.add('tones');
      const faces = body.querySelector<HTMLElement>('.samples:not(.tones)')!;
      const sizeRow = el('div');
      sizeRow.className = 'tray';
      const sizeLabel = size.parentElement!;
      sizeLabel.firstChild!.remove();
      sizeLabel.className = 'well';
      const sizeText = el('span');
      sizeLabel.prepend(sizeText);
      const caseLabel = letters.parentElement!;
      caseLabel.firstChild!.remove();
      caseLabel.className = 'well';
      const caseText = el('span');
      caseLabel.prepend(caseText);
      sizeRow.append(sizeLabel, caseLabel);
      const fontRow = font.parentElement!;
      fontRow.className = 'field';
      fontRow.firstChild!.remove();
      // Keep the native picker for its keyboard search and named fonts.
      body.prepend(sample, tray, looks, faces, sizeRow, siteRow, fontRow);
      tools.className = 'tools';
      updateSwatches = () => {
        power.classList.toggle('on', !enabled.checked);
        power.setAttribute('aria-pressed', String(!enabled.checked));
        rt.view.help(power, enabled.checked ? 'Disable Boost' : 'Enable Boost');
        sizeText.textContent = size.value === '100' ? 'Size' : size.value + '%';
        rt.view.help(sizeLabel, 'Page size ' + size.value + '%');
        caseText.textContent = ({ UPPERCASE: 'AA', lowercase: 'aa', Capitalize: 'Aa' } as Record<string, string>)[letters.value] ?? 'Case';
        rt.view.help(caseLabel, 'Case · ' + letters.value);
        rt.view.help(tone.parentElement!, 'Color · ' + tone.value);
        sample.classList.toggle('empty', !!orb.hidden);
        sample.classList.toggle('plain', enabled.checked && (tone.value === 'Mono' || tone.value === 'Dim'));
      };
    }
    options.append(featured, community);
    const importer = el('div');
    importer.className = 'row';
    importer.append(code, apply);
    gallery.append(options, search, grid, hint, importer);
    main.insertBefore(gallery, footer);
    let ticket = 0;
    let collection = curated;
    function mode(show: boolean) {
      ticket++;
      dialog.classList.toggle('editor', !show && !!sites.value);
      const reset = header.querySelector<HTMLElement>('.reset');
      if (reset) reset.hidden = show || !sites.value;
      gallery.hidden = back.hidden = !show;
      body.hidden = browse.hidden = show;
      offer();
      publish.textContent = 'Publish…';
      if (show) search.focus();
      else if (compact && dialog.open) { main.focus({ preventScroll: true }); main.scrollTop = 0; }
    }
    function use(style: Look) {
      if (!sites.value) { hint.textContent = 'Open a web page to use this style.'; return; }
      load({ ...style, site: sites.value, enabled: true });
      changed();
      mode(false);
    }
    function renderGallery() {
      grid.replaceChildren();
      const q = search.value.trim().toLowerCase();
      for (const [name, style] of collection) {
        if (!(name + ' ' + lookName(style)).toLowerCase().includes(q)) continue;
        const card = el('button'), sample = el('strong', 'Aa 123');
        sample.style.filter = tones[style.tone];
        sample.style.fontFamily = fonts[style.font];
        card.append(sample, el('b', name), el('small', lookName(style)));
        card.onclick = () => use(style);
        grid.append(card);
      }
      hint.textContent = grid.childElementCount ? (sites.value ? 'Choose a style for ' + sites.value + '.' : 'Open a web page to use one of these.') :
        q ? 'No matching styles' : 'No published Boosts yet.';
    }
    function showFeatured() {
      ticket++;
      featured.setAttribute('aria-pressed','true');
      community.setAttribute('aria-pressed','false');
      collection = curated;
      search.value = '';
      renderGallery();
    }
    search.oninput = renderGallery;
    featured.onclick = showFeatured;
    community.onclick = async () => {
      const n = ++ticket;
      featured.setAttribute('aria-pressed','false');
      community.setAttribute('aria-pressed','true');
      collection = [];
      search.value = '';
      grid.replaceChildren();
      hint.textContent = 'Loading…';
      const response = await workspace({ op: 'gallery' });
      if (ticket !== n) return;
      if (!Array.isArray(response?.rows)) {
        hint.textContent = response?.error === 'disabled' ? 'Community sharing is off. You can still paste a code.' : 'Couldn’t load community styles.';
        return;
      }
      for (const value of response.rows.slice(0, 100)) {
        const b = look(value);
        if (b) collection.push([b.tone + ' · ' + b.font, b]);
      }
      renderGallery();
    };
    apply.onclick = () => {
      const b = readLook(code.value.trim());
      if (b) use(b); else hint.textContent = 'Paste a valid Margin Boost code.';
    };
    copy.onclick = () => {
      const value = shareLook(read());
      if (rt.host.perform?.('copyUrl', { url: value })) error.textContent = 'Style copied without the site address.';
      else { mode(true); code.value = value; code.select(); }
    };
    let ready = '';
    publish.onclick = async () => {
      const style = look(read());
      const fingerprint = JSON.stringify(style);
      const confirm = ready === fingerprint && publish.textContent === 'Publish style';
      publish.disabled = true;
      const result = await workspace(confirm ? { op: 'publish', style } : { op: 'info' });
      publish.disabled = false;
      ready = '';
      publish.textContent = 'Publish…';
      if (result?.published) error.textContent = 'Published to Community.';
      else if (result?.origin && !confirm) {
        ready = fingerprint;
        error.textContent = 'Publish these style settings publicly on ' + result.origin + '? No site address is included.';
        publish.textContent = 'Publish style';
      } else error.textContent = result?.error === 'disabled' ? 'Publishing is off. Use Copy style to share a code.' : 'Couldn’t publish. Try again.';
    };
    browse.onclick = () => { mode(true); showFeatured(); };
    back.onclick = () => mode(false);
    showFeatured();
    mode(showGallery);
    const dismiss = () => {
      ticket++;
      dialog.close();
      host.remove();
      close = null;
      rt.panelChanged();
    };
    // One write after another, each over the settings as they are then. This editor's own writes are known (a state that's
    // still to catch up with one isn't another window's change).
    const known = new Map<string, Set<string>>();
    const ours = new Map<string, Boost | undefined>();
    let writes: Promise<unknown> = Promise.resolve();
    const as = (b?: Boost) => JSON.stringify(b) ?? '';
    function keep(to: string, b: Boost | undefined): Promise<boolean> {
      const mine = known.get(to) ?? new Set([as(opened.get(to))]);
      known.set(to, mine.add(as(b)));
      if (b) list.set(to, b); else list.delete(to);
      offer();
      const wrote = writes.then(async () => {
        const next = saved();
        if (!mine.has(as(next.get(to)))) {
          error.textContent = 'This Boost changed in another window. Reopen it to see the latest version.';
          return false;
        }
        ours.set(to, b);
        for (const [name, own] of ours) if (own) next.set(name, own); else next.delete(name);
        if (next.size > 500) {
          ours.delete(to);
          error.textContent = 'Remove a Boost before adding another site.';
          return false;
        }
        const siteBoosts = [...next.values()].map(v => JSON.stringify(v));
        try {
          const result = await rt.host.send('updateSettings', { patch: { siteBoosts } });
          if (result?.ok === false || result?.error) throw new Error();
          return true;
        } catch {
          error.textContent = 'Couldn’t save this Boost. Try again.';
          return false;
        }
      });
      writes = wrote;
      return wrote;
    }
    function changed() {
      publish.textContent = 'Publish…';
      void keep(sites.value, read());
    }
    body.onchange = e => {
      if (e.target === sites) { publish.textContent = 'Publish…'; load(); } else { paint(); changed(); }
    };
    if (sites.value) load();
    else {
      body.replaceChildren(el('p', 'Open a web page to create a Boost for it.'));
      remove.hidden = revert.hidden = true;
    }
    revert.onclick = () => {
      const was = opened.get(sites.value);
      load(was);
      void keep(sites.value, was);
    };
    remove.onclick = async () => {
      if (remove.textContent !== 'Remove Boost?') { remove.textContent = 'Remove Boost?'; return; }
      if (await keep(sites.value, undefined) && host.isConnected) dismiss();
    };
    close = dismiss;
    done.onclick = dismiss;
    dialog.onkeydown = e => e.stopPropagation();
    dialog.oncancel = e => { e.preventDefault(); dismiss(); };
    dismissBeside(dialog, dismiss);
    placePanel(host, rt);
    dialog.showModal();
    if (showGallery) search.focus({ preventScroll: true });
    if (compact && sites.value) {
      main.tabIndex = -1;
      if (!showGallery) main.focus({ preventScroll: true });
    }
    rt.panelChanged();
    return true;
  }
  return {
    open, busy: () => !!close, destroy: () => close?.(),
    rect: () => close ? [0, 0, rt.win.innerWidth, rt.win.innerHeight] : null,
  };
}
