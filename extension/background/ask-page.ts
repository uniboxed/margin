// Injected into the extension's isolated world, top frame only. No source,
// selectors, URLs, scripts or coordinates are accepted from a model.
export type PageJob = {
  mode: 'text' | 'selection' | 'outline' | 'table' | 'controls' | 'picture' | 'draft' | 'act';
  view?: string;
  documentToken?: string;
  op?: 'press' | 'fill' | 'choose' | 'down' | 'up';
  ref?: string;
  value?: string;
};
export type PageResult = { text: string, documentToken?: string, view?: string, targets?: Record<string, string>, error?: string };

export function askPage(address: string, job: PageJob): PageResult {
  const fail = (error: string) => ({ text: '', error });
  const stale = () => fail('The page or control changed. Inspect it again.');
  const manual = () => fail('Please handle this on the site.');
  if (location.href !== address || window !== window.top || !document.body || document.designMode === 'on') return stale();
  const live = ['act', 'controls', 'picture', 'selection'].includes(job.mode);
  if (live && document.visibilityState !== 'visible') return stale();
  const url = new URL(address);
  const risk = /password|passcode|one.?time|security.?code|verification|credit.?card|debit.?card|card.?number|cvv|cvc|captcha|sign.?in|log.?in|two.?factor|2fa|authenticat|banking|checkout|wire.?transfer|payment|patient.?portal|\botp\b|\bpin\b|ssn|social.security|routing.number|account.number|api.key|access.token|recovery.phrase/i;
  const host = url.hostname;
  if (url.protocol !== 'https:' || url.username || url.password || url.port || !host.includes('.') ||
    /(^|\.)(localhost|local|internal|test|onion|lan|home|corp)$|^[\d.]+$|bank|paypal|venmo|cash\.app|chase|wellsfargo|capitalone|fidelity|vanguard|schwab|citi\.|amex|americanexpress|coinbase|stripe|mychart|robinhood|usaa|barclays|hsbc|td\.com/i.test(host) ||
    risk.test(host + url.pathname + ' ' + document.title) ||
    document.querySelector('input[type=password],input[autocomplete*=password i],[autocomplete*=one-time-code i],[autocomplete^="cc-" i]')) return manual();

  // A reload may reuse both URL and browser tab. An earlier task's second
  // read must never move to that replacement document.
  const doc = globalThis as typeof globalThis & { __marginDocument?: string };
  if (job.documentToken && job.documentToken !== doc.__marginDocument) return stale();
  if (!doc.__marginDocument) {
    doc.__marginDocument = crypto.randomUUID();
    window.addEventListener('pagehide', () => { delete doc.__marginDocument; }, { once: true });
  }
  const documentToken = doc.__marginDocument;
  if (job.mode === 'draft') {
    const edited = (globalThis as any).Margin?.content?.edits;
    if (typeof edited !== 'function' || edited.late) return fail('This tab could not be checked.');
    return { documentToken, text: edited() ? 'Possible unfinished typing.' : 'No unsent edits detected.' };
  }
  const skip = 'script,style,noscript,template,input,textarea,select,option,button,[hidden],[inert],[aria-hidden="true"],[aria-disabled="true"],[autocomplete],[data-private],[contenteditable],[role="textbox"],[role="searchbox"],[role="combobox"]';
  const visible = (el: Element) => {
    if (!el.isConnected || !el.getClientRects().length) return false;
    for (let p: Element | null = el, i = 0; p; p = p.parentElement) {
      if (++i > 64) return false;
      const s = getComputedStyle(p);
      if (s.visibility !== 'visible' || s.opacity === '0' || s.contentVisibility === 'hidden' ||
        /disc|circle|square/.test(s.getPropertyValue('-webkit-text-security'))) return false;
    }
    return true;
  };
  const clean = (text: string) => text.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ')
    .replace(/\s+/g, ' ').trim();
  const secret = (s: string) => risk.test(s) || /(?:\d[ -]?){12,}|\b\d{6}\b|\b[a-z0-9_-]{28,}\b/i.test(s);
  if (job.mode === 'picture') {
    // No cross-origin content or controls in a picture. A final document
    // check discards a capture made during a change of page.
    if (document.querySelector('iframe,frame,object,embed,input,textarea,select,video,canvas,[contenteditable],[data-private],[role="textbox"]')) return manual();
  }

  type Target = { el: Element, label: string, href: string, kind: string, options: string[], values?: string[], selected?: number };
  type View = { token: string, until: number, address: string, targets: Map<string, Target> };
  const world = globalThis as typeof globalThis & { __marginView?: View };
  const save = () => {
    const token = crypto.randomUUID();
    const view: View = { token, until: performance.now() + 60000, address, targets: new Map() };
    world.__marginView = view;
    const clear = () => { if (world.__marginView === view) delete world.__marginView; };
    window.addEventListener('pagehide', clear, { once: true });
    setTimeout(() => { window.removeEventListener('pagehide', clear); clear(); }, 60000);
    return view;
  };
  if (job.mode === 'picture') {
    if (!job.view) return { text: 'Ready', view: save().token };
    const view = world.__marginView;
    delete world.__marginView;
    return view && view.token === job.view && view.address === address && view.until >= performance.now() ? { text: 'Ready' } : stale();
  }
  const inspect = (el: Element): Target | null => {
    if (!visible(el) || el.closest('[hidden],[aria-hidden=true],[aria-disabled=true],[inert],[data-private],[contenteditable],:disabled')) return null;
    const field = el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement;
    const rect = el.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
    if (!hit || !el.contains(hit)) return null;
    const source = field ? el.labels?.[0] : el;
    let label = el.getAttribute('aria-label');
    if (!label && source) {
      const walker = document.createTreeWalker(source, NodeFilter.SHOW_TEXT);
      const words = [];
      for (let node = walker.nextNode(), i = 0; node; node = walker.nextNode()) {
        if (++i > 40 || (node.nodeValue?.length ?? 0) > 500) return null;
        const parent = node.parentElement;
        if (parent && !parent.closest(skip) && visible(parent)) words.push(node.nodeValue);
      }
      label = words.join(' ');
    }
    label = clean(label || (field && el.getAttribute('placeholder')) || '');
    if (!label || label.length > 80 || secret(label) || risk.test(el.id + ' ' + (el.getAttribute('name') ?? ''))) return null;
    const target = { el, label, href: '', kind: '', options: [] as string[] };
    if (el instanceof HTMLAnchorElement && el.href && !el.download && !el.hasAttribute('download') && !el.target) {
      let link: URL;
      try { link = new URL(el.href); } catch { return null; }
      if (link.pathname.includes('%') || link.origin !== url.origin || link.username || link.password || link.search || link.hash ||
          /logout|log-out|signout|unsubscribe|delete|remove|purchase|order|confirm|accept|reject|send|submit|publish|cancel|invite|share|pay|cart|buy|upload|download|security|settings|account|oauth|token|reset|verify/i.test(link.pathname + label)
          || secret(link.pathname) || link.pathname.length > 100) return null;
      return { ...target, kind: 'press', href: link.href };
    }
    if (el instanceof HTMLElement && el.tagName === 'SUMMARY' && el.parentElement instanceof HTMLDetailsElement) {
      return { ...target, kind: 'press', href: el.parentElement.open ? 'collapse' : 'expand' };
    }
    if (!field || el.autocomplete && el.autocomplete !== 'off') return null;
    if (el instanceof HTMLSelectElement && !el.multiple && el.options.length <= 24) {
      const options = Array.from(el.options).map(o => o.matches(':disabled') || o.closest('[hidden],[aria-disabled=true]') ? '' : clean(o.label));
      if (options.some(s => s.length > 60 || secret(s))) return null;
      // Values are compared only in this document. Never send them to the app.
      return { ...target, kind: 'choose', options, values: Array.from(el.options, o => o.value), selected: el.selectedIndex };
    }
    if (el instanceof HTMLInputElement && ['text', 'search'].includes(el.type) || el instanceof HTMLTextAreaElement) {
      if (!el.readOnly && !el.value) return { ...target, kind: 'fill' };
    }
    return null;
  };
  if (job.mode === 'controls') {
    const view = save(), targets: Record<string, string> = {};
    let n = 0;
    for (const el of document.querySelectorAll('summary,a[href],input,textarea,select')) {
      if (++n > 500 || view.targets.size >= 35) break;
      const found = inspect(el);
      if (!found) continue;
      const ref = 'r' + (view.targets.size + 1);
      view.targets.set(ref, found);
      targets[ref] = found.kind + ' “' + found.label + '”' + (found.href ? ' → ' + (found.el instanceof HTMLAnchorElement ? new URL(found.href).pathname : found.href) : '');
    }
    const rows = Array.from(view.targets, ([key, t]) => key + ' ' + targets[key] + (t.options.length ? ' ' + JSON.stringify(t.options) : ''));
    return { documentToken, text: rows.join('\n') || 'No supported controls in view. You can scroll.', view: view.token, targets };
  }
  if (job.mode === 'act') {
    const view = world.__marginView;
    delete world.__marginView; // One use, including a stale or failed attempt.
    if (!view || view.token !== job.view || view.address !== address || performance.now() > view.until) return stale();
    if (job.op === 'down' || job.op === 'up') {
      const y = scrollY;
      window.scrollBy({ top: (job.op === 'down' ? 1 : -1) * innerHeight * 0.8, behavior: 'instant' });
      return { text: y === scrollY ? 'Scroll position did not change.' : 'Scrolled one screen.' };
    }
    const was = view.targets.get(job.ref ?? '');
    const now = was && inspect(was.el);
    if (!was || !now || now.kind !== job.op || now.label !== was.label || now.href !== was.href ||
        now.selected !== was.selected || JSON.stringify(now.values) !== JSON.stringify(was.values) ||
        JSON.stringify(now.options) !== JSON.stringify(was.options)) return stale();
    const el = was.el;
    if (job.op === 'press' && el instanceof HTMLAnchorElement) {
      // Do not run click handlers, open popups or follow a changed destination.
      location.assign(was.href);
      return { text: 'Navigation requested. Wait for a new page before reporting success.' };
    }
    if (job.op === 'press' && el.parentElement instanceof HTMLDetailsElement) {
      el.parentElement.open = !el.parentElement.open;
      return { text: el.parentElement.open ? 'Expanded.' : 'Collapsed.' };
    }
    const value = job.value;
    if (!value || value.length > 200 || /\b\d{4,8}\b/.test(value) || secret(value) || clean(value) !== value) return manual();
    if (job.op === 'fill' && (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) {
      if (el.maxLength >= 0 && el.maxLength < value.length) return manual();
      el.value = value;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      return { text: el.isConnected && el.value === value ? 'Text entered. Nothing submitted by Ask.' : 'Unable to verify. Check the site.' };
    }
    if (job.op === 'choose' && el instanceof HTMLSelectElement && was.options.filter(v => v === value).length === 1) {
      el.selectedIndex = was.options.indexOf(value);
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return { text: el.isConnected && el.selectedIndex === was.options.indexOf(value) ? 'Choice selected.' : 'Unable to verify. Check the site.' };
    }
    return manual();
  }
  if (!['selection', 'outline', 'table', 'text'].includes(job.mode)) return manual();
  const range = job.mode === 'selection' && getSelection()?.rangeCount ? getSelection()!.getRangeAt(0) : null;
  if (job.mode === 'selection' && (!range || range.collapsed)) return fail('Select some ordinary page text first.');
  const root = range ? document.body : document.querySelector('main, article, [role="main"]') ?? document.body;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const rows = new Map<Element, string>();
  let size = 0, n = 0;
  for (; n < 4000 && size < 9500; n++) {
    const node = walker.nextNode();
    if (!node) break;
    const el = node.parentElement;
    if (!el || el.closest(skip + ',form') || !visible(el) || range && !range.intersectsNode(node)) continue;
    const block = job.mode === 'table' ? el.closest('th,td') : job.mode === 'outline' ? el.closest('h1,h2,h3,h4,h5,h6,[role=heading]') :
      el.closest('h1,h2,h3,h4,p,li,td,th,blockquote,pre,div') ?? el;
    if (!block) continue;
    const start = range?.startContainer === node ? range.startOffset : 0;
    const end = range?.endContainer === node ? range.endOffset : undefined;
    const part = clean((node.nodeValue || '').slice(start, end).slice(0, 9500 - size));
    if (!part) continue;
    const words = secret(part) ? '[omitted]' : part;
    rows.set(block, ((rows.get(block) || '') + ' ' + words).trim());
    size += words.length + 1;
  }
  const tables = new Map<Element, number>();
  const lines = Array.from(rows, ([el, words]) => {
    if (el instanceof HTMLTableCellElement && el.parentElement instanceof HTMLTableRowElement) {
      const table = el.closest('table') ?? root;
      if (!tables.has(table)) tables.set(table, tables.size + 1);
      return 'table ' + tables.get(table) + ' row ' + (el.parentElement.rowIndex + 1) + ' cell ' + (el.cellIndex + 1) + ' ' + words;
    }
    return words;
  });
  if (!lines.length) return fail('No shareable text found for this view.');
  const text = lines.join('\n');
  const more = n >= 4000 || size >= 9500 || text.length > 11000;
  return { documentToken, text: text.slice(0, 11000) + (more ? '\n[Partial page]' : '') };
}
