import { curated, look, lookName, readLook, shareLook, type Look } from '../../../../extension/shared/gallery.ts';
import { boosts, boostSite, fonts, initialBoost, sizes, tones, type Boost } from '../../../../extension/shared/boosts.ts';
import { PANEL_STYLE } from '../easel-style.ts';
import { panelRoot } from '../panel-root.ts';
import type { Rt } from '../runtime.ts';

const style = PANEL_STYLE + `
dialog[open]{display:grid;place-items:center}
dialog[data-theme=arcadia].editor{justify-items:start;background:transparent;padding:8px}
dialog[data-theme=arcadia].editor.right{justify-items:end}
.editor[data-theme=arcadia] main{width:min(274px,100%);border-radius:15px;box-shadow:0 8px 32px #0003,0 1px 4px #0001}
.editor[data-theme=arcadia] header{padding:6px 9px 6px 14px;font-size:14px;background:var(--surface);border-bottom:var(--edge)}
.editor[data-theme=arcadia] section{padding:12px 14px;gap:8px;font-size:13px;grid-template-columns:minmax(0,1fr)}
.editor[data-theme=arcadia] article{position:relative;min-height:clamp(94px,19vh,158px);padding:18px 12px;box-shadow:var(--lift);gap:10px;
 border:7px solid transparent;border-radius:19px;background:radial-gradient(var(--line) .7px,transparent .9px) 0 0/5px 5px padding-box,
 linear-gradient(var(--surface),var(--surface)) padding-box,linear-gradient(145deg,#363862,#8a74d4 34%,#f39282 68%,#ffd584) border-box}
.editor[data-theme=arcadia] i{width:40px;height:40px;border:3px solid white;box-shadow:0 2px 6px #0003}
.editor[data-theme=arcadia] .samples{display:flex;gap:2px;padding:4px;background:var(--surface);border-radius:10px;box-shadow:var(--lift)}
.editor[data-theme=arcadia] .samples button{flex:1;display:grid;place-items:center;padding:0;font-size:15px}
.editor[data-theme=arcadia] .samples button:hover{background:var(--line)}
.editor[data-theme=arcadia] .samples button[aria-pressed=true]{box-shadow:inset 0 0 0 1.5px var(--key);color:var(--key)}
.editor[data-theme=arcadia] .samples i{width:19px;height:19px;border-width:1px;box-shadow:none}
.editor[data-theme=arcadia] select{padding:4px 6px;max-width:66%;min-width:95px}
.editor[data-theme=arcadia] .reset{font-size:19px;line-height:1}
.editor[data-theme=arcadia] footer{position:sticky;bottom:0;background:var(--paper);flex-wrap:wrap}
.editor[data-theme=arcadia] button{font-size:13px;min-height:29px;padding:6px 9px}
.editor[data-theme=arcadia] footer{padding:9px 12px;gap:4px}
.editor[data-theme=arcadia] input[type=checkbox]{appearance:none;background:var(--line);border-radius:12px;width:30px;height:18px;margin:0;padding:2px}
.editor[data-theme=arcadia] input[type=checkbox]:checked{background:var(--key)}
.editor[data-theme=arcadia] input[type=checkbox]::after{content:'';display:block;border-radius:50%;width:14px;height:14px;background:white;box-shadow:0 1px 2px #0003}
.editor[data-theme=arcadia] input[type=checkbox]:checked::after{margin-left:auto}
.editor[data-theme=arcadia] [role=alert]:empty{display:none}
.editor[data-theme=arcadia] select{font-weight:450}
.editor[data-theme=arcadia] small{line-height:1.35}
.editor[data-theme=arcadia] header button{color:var(--key)}
.editor[data-theme=arcadia] footer button:first-child{color:light-dark(#ba2432,#ffa6ad)}
main{width:min(496px,100%);min-width:0;max-height:100%;height:auto;overflow:auto}
header{padding:16px 20px;justify-content:space-between;font-size:17px;letter-spacing:-.02em}
section{flex:none;padding:16px 20px;display:grid;gap:13px}
label{display:flex;align-items:center;justify-content:space-between;gap:12px}
select{max-width:70%;min-width:110px;color:inherit;font:inherit;padding:6px;background:var(--surface);border-radius:calc(var(--r)*.6);border:var(--edge)}
input[type=checkbox]{appearance:auto;accent-color:var(--key);width:17px;height:17px}
article{display:flex;align-items:center;gap:14px;min-height:94px;padding:16px;border-radius:var(--r);background:var(--surface);box-shadow:var(--lift);overflow-wrap:anywhere}
i{flex:none;width:54px;height:54px;border-radius:50%;background:radial-gradient(circle at 30% 25%,#fff6b5,#f59278 32%,#b078d7 60%,#5383c4)}
small{font-size:12px;opacity:.76}
footer{justify-content:flex-end;gap:8px;padding:12px 16px;border-top:1px solid var(--line)}
footer button:first-child{margin-right:auto}
[hidden]{display:none!important}
.gallery{display:grid;grid-template-columns:repeat(auto-fit,minmax(168px,1fr));gap:10px}
.gallery button{min-width:0;display:grid;text-align:left;justify-content:stretch;align-content:start;gap:3px;background:var(--surface);box-shadow:var(--lift);border:var(--edge);border-radius:var(--r);padding:10px;white-space:normal}
.gallery button:hover{outline:2px solid var(--key)}
.gallery strong{font-size:20px;line-height:40px;border-radius:calc(var(--r)*.72);padding:0 10px;background:linear-gradient(120deg,#b4baff,#f4c5e8 54%,#ffdaae);color:#202332}
.gallery b{margin-top:5px}
.gallery small{opacity:.72}
aside{padding:12px 18px;display:grid;gap:10px}
aside input{width:100%;border:var(--edge);background:var(--surface);user-select:text;-webkit-user-select:text}
aside nav{display:flex;gap:6px;flex-wrap:wrap}
header button{font-size:13px}
header strong{margin-right:auto}
`;

export function installBoosts(rt: Rt) {
  const { doc, container } = rt;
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
    const host = el('div');
    host.setAttribute('data-boosts', '');
    const shadow = panelRoot(host);
    const dialog = el('dialog');
    dialog.setAttribute('aria-label', 'Site Boosts');
    dialog.dataset.theme = rt.themeInfo.id;
    dialog.classList.toggle('right', rt.vm?.window.side === 'right');
    dialog.style.setProperty('--tint', rt.vm?.space.color || '#bac7fd');
    const appearance = rt.view.rootElement()?.getAttribute('m-appearance');
    if (appearance === 'light' || appearance === 'dark') dialog.style.colorScheme = appearance;
    const main = el('main'), header = el('header'), body = el('section'), footer = el('footer');
    const error = el('small');
    error.setAttribute('role', 'alert');
    header.append(el('strong', 'Site Boosts'));
    const cancel = el('button', 'Cancel'), save = el('button', 'Save Boost'), remove = el('button', 'Remove');
    save.className = 'primary';
    footer.append(remove, cancel, save);
    main.append(header, body, footer);
    dialog.append(main);
    shadow.append(el('style', style), dialog);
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
    const sites = choice('Site', [...new Set([site, ...[...list.keys()].sort()].filter(Boolean))]);
    if (editing && list.has(editing)) sites.value = editing;
    const sample = el('article'), orb = el('i'), text = el('span', 'A quiet place to read.');
    sample.append(orb, text);
    body.append(sample);
    const tone = choice('Color', Object.keys(tones)), font = choice('Typeface', Object.keys(fonts)), size = choice('Page size', sizes, '%');
    const previews: { button: HTMLButtonElement, field: HTMLSelectElement, value: string }[] = [];
    if (rt.themeInfo.id === 'arcadia') {
      const reset = el('button', '↺');
      reset.className = 'reset';
      reset.title = 'Reset style';
      reset.setAttribute('aria-label', reset.title);
      reset.onclick = () => { load(initialBoost(sites.value)); publish.textContent = 'Publish…'; };
      header.append(reset);
      for (const field of [tone, font]) {
        const group = el('div');
        group.className = 'samples';
        for (const option of field.options) {
          const value = option.value;
          const button = el('button');
          button.title = value;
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
    body.append(el('small', 'Applies to this exact site across Margin profiles on this device.'), error);
    const read = (): Boost => ({
      site: sites.value, tone: tone.value as Boost['tone'], font: font.value as Boost['font'], size: Number(size.value),
      still: still.checked, hideImages: hide.checked, enabled: enabled.checked,
    });
    function paint() {
      const b = enabled.checked ? read() : initialBoost(sites.value);
      for (const p of previews) p.button.setAttribute('aria-pressed', String(p.field.value === p.value));
      sample.style.filter = tones[b.tone];
      text.style.fontFamily = fonts[b.font];
      text.style.fontSize = b.size + '%';
      orb.hidden = b.hideImages;
      remove.textContent = 'Remove';
      error.textContent = '';
    }
    function load(b = list.get(sites.value) ?? initialBoost(sites.value)) {
      tone.value = b.tone;
      font.value = b.font;
      size.value = String(b.size);
      still.checked = b.still;
      hide.checked = b.hideImages;
      enabled.checked = b.enabled;
      remove.hidden = !list.has(sites.value);
      paint();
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
      dialog.classList.toggle('editor', !show);
      const reset = header.querySelector<HTMLElement>('.reset');
      if (reset) reset.hidden = show || !sites.value;
      gallery.hidden = back.hidden = !show;
      body.hidden = browse.hidden = show;
      save.hidden = show || !sites.value;
      remove.hidden = show || !list.has(sites.value);
      publish.textContent = 'Publish…';
      if (show) search.focus();
    }
    function use(style: Look) {
      if (!sites.value) { hint.textContent = 'Open a site to apply this style.'; return; }
      load({ ...style, site: sites.value, enabled: true });
      mode(false);
      error.textContent = 'Save Boost to apply this style to ' + sites.value + '.';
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
      hint.textContent = grid.childElementCount ? 'Choose a style to preview. Save Boost applies it to your site.' :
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
    async function commit(deleting: boolean) {
      const b = read(), next = saved();
      if (JSON.stringify(next.get(b.site)) !== JSON.stringify(list.get(b.site))) {
        error.textContent = 'This Boost changed in another window. Reopen it to see the latest version.';
        return;
      }
      if (deleting) next.delete(b.site); else next.set(b.site, b);
      if (next.size > 500) {
        error.textContent = 'Remove a Boost before adding another site.';
        return;
      }
      save.disabled = remove.disabled = true;
      const siteBoosts = [...next.values()].map(v => JSON.stringify(v));
      try {
        const result = await rt.host.send('updateSettings', { patch: { siteBoosts } });
        if (result?.ok === false || result?.error) throw new Error();
        if (host.isConnected) dismiss();
      } catch {
        error.textContent = 'Couldn’t save this Boost. Try again.';
        save.disabled = remove.disabled = false;
      }
    }
    body.onchange = e => {
      publish.textContent = 'Publish…';
      if (e.target === sites) load(); else paint();
    };
    if (sites.value) load();
    else {
      body.replaceChildren(el('p', 'Open a web page to create your first Boost.'));
      remove.hidden = save.hidden = true;
      cancel.textContent = 'Done';
    }
    save.onclick = () => void commit(false);
    remove.onclick = () => {
      if (remove.textContent === 'Remove Boost?') void commit(true);
      else remove.textContent = 'Remove Boost?';
    };
    close = dismiss;
    cancel.onclick = dismiss;
    dialog.onkeydown = e => e.stopPropagation();
    dialog.oncancel = e => { e.preventDefault(); dismiss(); };
    dialog.onclick = e => { if (e.target === dialog) dismiss(); };
    (container.nodeType === 9 ? doc.body : container).appendChild(host);
    dialog.showModal();
    if (dialog.dataset.theme === 'arcadia' && !showGallery && sites.value) sites.focus({ preventScroll: true });
    rt.panelChanged();
    return true;
  }
  return {
    open, busy: () => !!close, destroy: () => close?.(),
    rect: () => close ? [0, 0, rt.win.innerWidth, rt.win.innerHeight] : null,
  };
}
