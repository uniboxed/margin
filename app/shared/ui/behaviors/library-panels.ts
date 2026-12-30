// Arcadia supplies the rail, the section's name with the one search field all of them have, and space for a list. Keep
// history, file names, rule controls and Easel data inside Margin, out of the theme's view model.
import { browserList } from '../browsers/needs.ts';
import { panelRoot } from '../panel-root.ts';
import type { Rt } from '../runtime.ts';
import { dayLabel, noResults, type ViewModel } from '../view-model.ts';
import { focusRow, listKeys, type ListKeys } from './list-keys.ts';
import { normalizePattern } from '../../../../extension/shared/air-traffic.ts';
import { boosts, boostWords } from '../../../../extension/shared/boosts.ts';
import { installActivity } from './activity.ts';
import { drawMark } from '../look-marks.ts';
import { LIBRARY_SHAPES } from '../library-shapes.ts';
import { arcadiaBuilt } from '../themes/packages.ts';
import { arranged } from '../own-layout.ts';
import { LIT } from '../easel-style.ts';

/** A section as the Library works it: the keys its search field gives it, and what's typed there. */
export interface LibraryPart {
  keys: ListKeys;
  /** What's looked for (the view model's `library.query`) is another now. */
  look(): void;
  /** Enter in the field, for one that does something with what's typed. */
  enter?(): void;
}

const style = `
:host{display:flex;flex-direction:column;padding:0 8px 10px;gap:9px;
  color:var(--fg);font:400 14px/1.35 var(--own-font,-apple-system,system-ui,sans-serif);overflow:auto;overscroll-behavior:contain;
  --m-wash:color-mix(in srgb,currentColor 8%,transparent);--m-edge:color-mix(in srgb,currentColor 15%,transparent)}
*{box-sizing:border-box;min-width:0}
footer,form,section{display:flex;align-items:center;gap:6px}
footer{border-top:1px solid var(--m-edge);padding-top:8px;flex-wrap:wrap}
footer:empty{display:none}
button,select{margin:0;font:inherit;color:inherit;appearance:none;border:none;background:none;border-radius:9px;padding:8px}
select{appearance:auto;background:var(--m-wash);width:100%;padding:0 12px}form select{height:34px;border-radius:9px;background:var(--m-wash);font:inherit}
select:hover{background:var(--m-edge);${LIT}}
option{color:CanvasText;background:Canvas}
button{cursor:default;font-weight:500;flex:none}
button:hover{background:var(--m-wash)}button:active{background:var(--m-edge)}
button:disabled{opacity:.55}:focus-visible{outline:2px solid Highlight;outline-offset:-2px}
footer button,form button{background:var(--own-button,var(--m-wash));color:var(--own-on-button,inherit);border:var(--own-button-edge,none);border-radius:var(--own-button-r,9px);flex:1;font-size:13px;font-weight:580;white-space:nowrap}
footer button:hover,form button:hover{background:var(--m-edge)}
small,output{font-size:12px;opacity:.86;line-height:1.4;display:block}
output:empty{display:none}
form select{flex:1.5}form button{--m-go:color-mix(in srgb,var(--accent) 90%,black);color:var(--own-on-main,white);background:var(--own-main,var(--m-go))}
@supports (color:oklch(from red l c h)){form button{--m-go:oklch(from color-mix(in srgb,var(--accent) 90%,black) min(l,.56) c h)}}
form button:hover{background:color-mix(in srgb,var(--own-main,var(--m-go)) 88%,black)}
main{overflow:auto;overscroll-behavior:contain;flex:1;min-height:90px}
section{min-height:56px;padding:0 4px;gap:4px}
section button{font-size:12px;padding:5px}section button svg{display:block;width:12px;height:12px;stroke-width:2.4}
label{position:relative;display:flex;max-width:100%;align-items:center;gap:3px;width:max-content;font-size:12px;opacity:.9;line-height:1.4;border-radius:5px}
label:hover,label:focus-within{opacity:1}label:focus-within{outline:2px solid Highlight;outline-offset:1px}
label b{overflow:hidden;text-overflow:ellipsis;font-weight:400}label:hover b{text-decoration:underline;text-underline-offset:2px}
label svg{flex:none;width:9px;height:9px;stroke-width:3}
label select{position:absolute;inset:0;width:100%;height:100%;padding:0;opacity:0}
button[role=switch]{width:29px;border-radius:16px;background:var(--m-edge);padding:2px}
button[role=switch]:not(:focus-visible):hover{outline:3px solid color-mix(in srgb,currentColor 13%,transparent);outline-offset:0}
button[role=switch]:after{content:'';display:block;width:14px;height:14px;background:white;border-radius:50%;box-shadow:0 1px 3px #0003}
button[aria-checked=true]{background:var(--accent,Highlight)}
button[aria-checked=true]:after{margin-left:auto}
span{flex:1;display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
strong{font-weight:570}
.item{display:flex;gap:8px;align-items:center;width:100%;min-height:56px;padding:0 9px 0 8px;font-weight:400;line-height:17px;text-align:left}
.item small{margin-top:2px;overflow:hidden;color:var(--own-note,color-mix(in srgb,currentColor 86%,transparent));opacity:1;line-height:15px;text-overflow:ellipsis}
.item i{display:grid;place-items:center;font-style:normal;width:28px;height:28px;border-radius:8px;background:var(--m-wash)}
svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.65;stroke-linecap:round;stroke-linejoin:round}
.empty{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;min-height:100%;padding:20px;text-align:center;text-wrap:balance}
.empty svg{width:42px;height:42px;margin-bottom:8px;opacity:.72}
.empty strong{font-size:17px;letter-spacing:-.3px}
.empty small{font-size:13px}
[hidden]{display:none!important}
`;

export function installLibraryPanels(rt: Rt) {
  const { doc } = rt;
  // This instance participates in the Library's existing slide and hit region.
  // It must never block the swipe or reserve a full-window modal rectangle.
  const activity = installActivity(rt);
  let host: HTMLElement | undefined, current = '', version = '';
  let styles: readonly string[] | undefined;
  let update: (() => void) | undefined;
  let part: LibraryPart | null = null;
  let looked = ''; // what it was last asked to look for
  function destroy() {
    activity.destroy();
    host?.remove();
    part = null;
    host = update = undefined;
    current = version = '';
    styles = undefined;
  }
  function drawSection(vm: ViewModel) {
    const { shown, section } = vm.library;
    if (!shown || !arcadiaBuilt(rt.themeInfo.id) || section === 'archive' || section === 'spaces') {
      if (host) destroy();
      return;
    }
    if (part && host?.isConnected && section === current && looked !== vm.library.query) { looked = vm.library.query; part.look(); }
    const state = rt.state;
    const saved = state?.settings?.siteBoosts;
    if (section === 'boosts' && section === current && host?.isConnected &&
        (styles === saved || (styles && saved && styles.length === saved.length && styles.every((s, i) => s === saved[i])))) return;
    const key = section === 'routing' ? JSON.stringify([state?.airTraffic, state?.spaces?.map(s => [s.id, s.name, s.emoji])])
      : String(state?.settings?.keepHistory !== false);
    if (current === section && host?.isConnected) {
      if (section !== 'boosts' && key === version) return;
      styles = saved;
      if (update) { version = key; update(); return; }
    }
    destroy();
    const slot = rt.view.rootElement()?.querySelector('.library .lib-main');
    if (!slot) return;
    current = section;
    styles = saved;
    version = key;
    const node = doc.createElement('div');
    node.dataset.libraryContent = section;
    host = node;
    looked = vm.library.query;
    slot.append(node);
    if (section === 'downloads' || section === 'media') {
      part = activity.dock(section === 'downloads', node);
      return;
    }
    if (section !== 'easels' && section !== 'routing' && section !== 'boosts') return;
    const root = panelRoot(node, rt, 'library-panels', style);
    const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '') => {
      const child = doc.createElement(tag);
      child.textContent = text;
      return child;
    };
    const button = (label: string, run: () => void) => {
      const b = el('button', label);
      b.type = 'button';
      b.onclick = run;
      return b;
    };
    const icon = () => {
      const own = drawMark(doc, rt.themeInfo.marks, 'panel', section);
      if (own) return own;
      const ns = 'http://www.w3.org/2000/svg';
      const svg = doc.createElementNS(ns, 'svg'), path = doc.createElementNS(ns, 'path');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('aria-hidden', 'true');
      path.setAttribute('d', LIBRARY_SHAPES[section]);
      svg.append(path);
      return svg;
    };
    const cross = () => {
      const own = drawMark(doc, rt.themeInfo.marks, 'panel', 'close');
      if (own) return own;
      const svg = chevron();
      svg.firstElementChild!.setAttribute('d', 'm6 6 12 12M18 6 6 18');
      return svg;
    };
    const chevron = () => {
      const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg'), path = doc.createElementNS('http://www.w3.org/2000/svg', 'path');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('aria-hidden', 'true');
      path.setAttribute('d', 'm5 9 7 7 7-7');
      svg.append(path);
      return svg;
    };
    const list = el('main'), footer = el('footer'), status = el('output');
    status.setAttribute('aria-live', 'polite');
    // Link Routing's field finds a rule as its site is typed, and adds one: its form is what else a rule needs.
    const form = section === 'routing' ? el('form') : null;
    const field = () => rt.view.input('library-search') as HTMLInputElement | null;
    root.append(...arranged(rt.theme?.own, 'library-panels', doc, { form, list, status, foot: footer }));
    // (A rule's row is its switch.)
    const keys: ListKeys = form ? { rows: () => [...list.querySelectorAll<HTMLElement>('section:not([hidden]) [role=switch]')],
      remove: (row: HTMLElement) => row.closest('section')!.querySelector<HTMLElement>('[data-does=remove]')!.click() }
      : { rows: () => [...list.querySelectorAll<HTMLElement>('.item:not([hidden])')] };
    part = { keys, look: () => { status.textContent = ''; filter(); list.scrollTop = 0; }, enter: form ? () => form.requestSubmit() : undefined };
    root.addEventListener('keydown', event => {
      const e = event as KeyboardEvent;
      e.stopPropagation();
      if (!(form && e.key === 'Enter') && listKeys(e, field(), keys)) return;
      if (e.key !== 'Escape' || e.isComposing) return;
      e.preventDefault();
      rt.behaviors.ends.back();
    });
    const empty = (title: string, text: string) => {
      const hint = el('div');
      hint.className = 'empty';
      hint.append(icon(), el('strong', title), el('small', text));
      list.replaceChildren(hint);
    };
    const item = (title: string, detail: string, action: () => void) => {
      const b = button('', action), text = el('span', title), mark = el('i');
      b.className = 'item';
      rt.view.help(b, title);
      mark.append(icon());
      text.append(el('small', detail));
      b.append(mark, text);
      list.append(b);
    };
    // (Nothing found, said as the archive says it.)
    let describeRoute: ((typed: string) => void) | undefined;
    const none = el('div');
    none.className = 'empty none';
    function filter() {
      const typed = looked.trim(), query = typed.toLowerCase();
      describeRoute?.(typed);
      let count = 0;
      none.remove();
      if (list.querySelector('.empty')) return; // (nothing here yet to look through)
      for (const row of list.children as HTMLCollectionOf<HTMLElement>) {
        // (What a menu in it could say isn't what it says.)
        row.hidden = !(row.dataset.words ?? row.textContent ?? '').toLowerCase().includes(query);
        if (!row.hidden) count++;
      }
      if (!count && query) { none.replaceChildren(icon(), el('small', form ? 'No rule for this yet. Choose a space to add one.' : noResults(typed))); list.append(none); }
    }
    if (section === 'easels') {
      footer.append(button('Join…', () => rt.behaviors.easels.open(false, undefined, 'join')),
        button('+ New Easel', () => rt.behaviors.easels.open(true)));
      status.textContent = 'Loading…';
      let request = 0;
      update = async () => {
        const turn = ++request;
        const rows = await rt.host.send('easel.list', {}).catch(() => null);
        if (host !== node || turn !== request) return;
        status.textContent = '';
        if (!Array.isArray(rows)) { empty('Couldn’t load Easels', 'Reopen this section to try again.'); return; }
        list.replaceChildren();
        for (const row of rows) {
          item(row.title.trim() || 'Untitled Easel', row.count + (row.count === 1 ? ' item' : ' items') + ' · ' + dayLabel(new Date(row.updated).getTime(), Date.now()),
            () => rt.behaviors.easels.open(false, undefined, { id: row.id }));
        }
        if (!rows.length) empty('Your first Easel', 'Collect notes, links and sketches as you browse.');
        filter();
      };
    } else if (section === 'boosts') {
      footer.append(button('Boost Gallery', () => rt.behaviors.boosts.open(true)),
        button('+ New Boost', () => rt.behaviors.boosts.open()));
      update = () => {
        list.replaceChildren();
        const saved = boosts(rt.state?.settings?.siteBoosts);
        for (const [site, rule] of saved) {
          item(site, rule.enabled ? boostWords(rule) : 'Off',
            () => rt.behaviors.boosts.open(false, site));
        }
        if (!saved.size) empty('Site Boosts', 'Change a site’s colors, text and motion.');
        filter();
      };
    } else {
      const destination = el('select');
      destination.setAttribute('aria-label', 'Destination space');
      const submit = el('button', 'Add rule');
      const preview = el('output');
      preview.setAttribute('aria-live', 'polite');
      preview.style.flexBasis = '100%';
      preview.style.overflowWrap = 'anywhere';
      form!.style.flexWrap = 'wrap';
      destination.style.flex = '1 1 90px';
      form!.append(preview, destination, submit);
      let request = 0;
      describeRoute = async typed => {
        const token = ++request;
        preview.hidden = true;
        preview.textContent = '';
        const pattern = normalizePattern(typed);
        if (!pattern || pattern.includes('*')) return;
        let url: URL;
        try { url = new URL(/^https?:\/\//i.test(typed) ? typed : 'https://' + typed); } catch { return; }
        const result = await rt.host.send('where.opens', { url: url.href, space: rt.vm?.space.id, windowId: rt.ui.windowId }).catch(() => null);
        if (!result?.name || token !== request || !form!.isConnected) return;
        const browser = browserList((rt.state?.settings as any)?.browserSetup).find(b => b.id === result.browser);
        const profile = browser?.names?.find(n => n.id === result.profile);
        const place = [browser?.short || browser?.name, profile?.name].filter(Boolean).join(' · ');
        preview.textContent = 'Opens in ' + result.name + (place ? ', in ' + place : '') + '. ' +
          (result.rule ? 'Because of the rule ' + result.rule + '.' : 'No rule. Always open ' + pattern + ' in');
        preview.hidden = false;
      };
      const exact = el('small', 'The most exact rule wins: docs.example.com before *.example.com.');
      form!.onsubmit = async e => {
        e.preventDefault();
        const normalized = normalizePattern(looked);
        if (!normalized) { status.textContent = looked.trim() ? 'Enter a domain, wildcard or domain with a path.' : 'Type a site first.'; field()?.focus({ preventScroll: true }); return; }
        const rules = rt.state?.airTraffic ?? [];
        // (One it has already: moved to the space chosen, and on.)
        const had = rules.find(r => r.pattern === normalized);
        if (!had && rules.length >= 100) { status.textContent = 'Remove a rule before adding another.'; return; }
        if (submit.disabled || !destination.value) return;
        submit.disabled = true;
        const result = await rt.host.send('addAirTrafficRule', { pattern: normalized, spaceId: destination.value }).catch(() => null);
        submit.disabled = false;
        if (!result || result.error || result.ok === false) { status.textContent = 'Couldn’t add the rule.'; return; }
        rt.behaviors.ends.onInput('library-search', '');
        const to = rt.state?.spaces?.find(s => s.id === destination.value)?.name;
        status.textContent = had && to ? normalized + ' opens in ' + to + ' now.' : '';
      };
      update = () => {
        const spaces = rt.state?.spaces ?? [], selected = destination.value || rt.vm?.space.id;
        destination.replaceChildren();
        for (const sp of spaces) {
          const option = el('option', [sp.emoji, sp.name].filter(Boolean).join(' '));
          option.value = sp.id;
          option.selected = sp.id === selected;
          destination.append(option);
        }
        // (By site: their order says nothing, the most exact one wins.)
        const site = (r: { pattern: string }) => r.pattern.replace(/^\*\./, '');
        const rules = [...(rt.state?.airTraffic ?? [])].sort((a,b) => site(a).localeCompare(site(b)) || a.pattern.localeCompare(b.pattern));
        // The control that has the keys keeps them through the new list: by its rule's pattern (a rule moved to another
        // space is a new one of the same pattern) and what it is.
        const at = root.activeElement as HTMLElement | null, kept = at && list.contains(at) ? [at.closest('section')?.dataset.pattern, at.dataset.does] : null;
        list.replaceChildren();
        for (const r of rules) {
          const row = el('section'), info = el('span', r.pattern);
          row.dataset.pattern = r.pattern;
          row.dataset.words = r.pattern + ' ' + (spaces.find(s => s.id === r.spaceId)?.name ?? '');
          rt.view.help(info, r.pattern);
          const where = el('label'), space = el('select'), name = el('b');
          const now = spaces.find(s => s.id === r.spaceId);
          name.textContent = now ? [now.emoji, now.name].filter(Boolean).join(' ') : 'Missing space';
          space.setAttribute('aria-label', 'Space for ' + r.pattern);
          space.dataset.does = 'space';
          for (const sp of spaces) {
            const option = el('option', [sp.emoji, sp.name].filter(Boolean).join(' '));
            option.value = sp.id;
            space.append(option);
          }
          space.value = r.spaceId;
          space.onchange = async () => {
            const result = await rt.host.send('addAirTrafficRule', { pattern: r.pattern, spaceId: space.value, enabled: r.enabled !== false }).catch(() => null);
            if (!result || result.error || result.ok === false) { status.textContent = 'Couldn’t move the rule.'; space.value = r.spaceId; }
          };
          where.append(name, chevron(), space);
          info.append(where);
          const toggle = button('', () => rt.dispatch('linkRules.toggle', r.id));
          toggle.setAttribute('role', 'switch');
          toggle.setAttribute('aria-checked', String(r.enabled !== false));
          toggle.setAttribute('aria-label', 'Route ' + r.pattern);
          toggle.dataset.does = 'toggle';
          // (Out at once: the toast has Undo. Its keys go to the rule that takes its place.)
          const remove = button('', () => {
            if (root.activeElement === remove) {
              const all = [...list.querySelectorAll<HTMLElement>('section:not([hidden]) [data-does=remove]')], i = all.indexOf(remove), next = all[i + 1] ?? all[i - 1];
              if (next) focusRow(next); else field()?.focus({ preventScroll: true });
            }
            rt.dispatch('linkRules.remove', r.id);
          });
          remove.append(cross());
          remove.setAttribute('aria-label', 'Remove ' + r.pattern);
          remove.dataset.does = 'remove';
          remove.onmousedown = e => e.preventDefault();
          row.append(info, toggle, remove);
          list.append(row);
        }
        // (Said only where it's a question: a rule for a whole site beside one for a part of it.)
        const host = (r: { pattern: string }) => r.pattern.split('/')[0];
        const covers = (all: string, one: string) => (all.startsWith('*.') ? one !== all && one.endsWith(all.slice(1)) : one === all);
        footer.replaceChildren(...(rules.some(r => rules.some(o => o !== r && covers(host(o), host(r)))) ? [exact] : []));
        if (!rules.length) empty('No rules yet', 'Type a site in the search field, or *.example.com for all of it, and choose the space its links open in.');
        filter();
        if (kept) {
          const row = [...list.querySelectorAll<HTMLElement>('section')].find(s => s.dataset.pattern === kept[0]);
          (row?.querySelector<HTMLElement>(`[data-does="${kept[1]}"]`) ?? field())?.focus({ preventScroll: true });
        }
      };
    }
    update();
  }
  return { afterRender(vm: ViewModel) { drawSection(vm); rt.behaviors.ends.takeKeys(); }, destroy, refresh: () => update?.(),
    /** The section shown, for the keys of the Library's search field; null: the archive's (the theme's own), or none drawn. */
    part: (): LibraryPart | null => (host?.isConnected ? part : null),
  };
}
