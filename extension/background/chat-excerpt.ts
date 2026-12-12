// Runs by itself in the tagged tab's top frame only, after the user asks to attach text.
// No HTML, link destinations, form values, page scripts or background collection.
// Comparing an editor is a separate native action. Ordinary page excerpts still omit editors.
export function chatExcerpt(address: string, page: boolean, compare: 'page' | 'editor' | null = null, expected: string | null = null) {
  if (location.href !== address || document.visibilityState !== 'visible' || !document.body) return null;
  const editor = compare === 'editor' ? document.activeElement : null;
  const sensitive = 'form,input,textarea,select,button,[hidden],[inert],[aria-hidden="true"],[aria-disabled="true"],[autocomplete],[data-private],[type="password"]';
  if (compare === 'editor' && (!(editor instanceof HTMLElement) || !editor.isContentEditable ||
      editor.closest(sensitive) || editor.getAttribute('aria-multiline') === 'false' ||
      editor.getAttribute('role') === 'searchbox' || editor.getAttribute('role') === 'combobox' ||
      !editor.getClientRects().length || getComputedStyle(editor).visibility !== 'visible' ||
      getComputedStyle(editor).getPropertyValue('-webkit-text-security').match(/disc|circle|square/))) return null;
  const selection = page ? null : window.getSelection();
  if (!page && (!selection || selection.isCollapsed || selection.rangeCount !== 1)) return null;
  const range = selection?.getRangeAt(0);
  const root = editor ?? range?.commonAncestorContainer ?? document.querySelector('main, article, [role="main"]') ?? document.body;
  const skip = 'script,style,noscript,template,' + sensitive;
  let identity: string | null = null;
  if (compare) {
    // This isolated-world map retains no text and does not mark up the page. A different root,
    // reload or navigation must not silently become the second half of an existing comparison.
    const world = globalThis as typeof globalThis & { __marginExcerptIds?: WeakMap<Node, { id: string, address: string }> };
    const ids = world.__marginExcerptIds ??= new WeakMap();
    const previous = ids.get(root);
    if (expected !== null && (previous?.id !== expected || previous.address !== address)) return null;
    identity = expected ?? Array.from(crypto.getRandomValues(new Uint32Array(4)), n => n.toString(16).padStart(8, '0')).join('');
    if (expected === null) ids.set(root, { id: identity, address });
  }
  let excerpt = '';
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node: Node | null = root;
  for (let n = 0; node && n < 4000 && excerpt.length < 1800; n++, node = walker.nextNode()) {
    if (node.nodeType !== Node.TEXT_NODE || (range && !range.intersectsNode(node))) continue;
    const el = node.parentElement;
    if (!el || el.closest(skip) || !el.getClientRects().length || getComputedStyle(el).visibility !== 'visible') continue;
    const editable = el.closest('[contenteditable],[role="textbox"]');
    if (editable !== editor || getComputedStyle(el).getPropertyValue('-webkit-text-security').match(/disc|circle|square/)) continue;
    const start = range?.startContainer === node ? range.startOffset : 0;
    const end = range?.endContainer === node ? range.endOffset : start + 1800;
    const part = (node.nodeValue || '').slice(start, Math.min(end, start + 1800)).replace(/\s+/g, ' ').trim();
    if (part) excerpt += (excerpt ? ' ' : '') + part;
  }
  const text = excerpt.slice(0, 1800);
  return identity ? { identity, text } : text || null;
}
