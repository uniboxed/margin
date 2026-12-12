// Runs by itself in the tagged tab's top frame only, after the user asks to attach text.
// No HTML, link destinations, form values, page scripts or background collection.
export function chatExcerpt(address: string, page: boolean): string | null {
  if (location.href !== address || document.visibilityState !== 'visible' || !document.body) return null;
  const selection = page ? null : window.getSelection();
  if (!page && (!selection || selection.isCollapsed || selection.rangeCount !== 1)) return null;
  const range = selection?.getRangeAt(0);
  const root = range?.commonAncestorContainer ?? document.querySelector('main, article, [role="main"]') ?? document.body;
  const skip = 'script,style,noscript,template,form,input,textarea,select,button,[contenteditable],[role="textbox"],[hidden],[inert],[aria-hidden="true"]';
  let excerpt = '';
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node: Node | null = root;
  for (let n = 0; node && n < 4000 && excerpt.length < 1800; n++, node = walker.nextNode()) {
    if (node.nodeType !== Node.TEXT_NODE || (range && !range.intersectsNode(node))) continue;
    const el = node.parentElement;
    if (!el || el.closest(skip) || !el.getClientRects().length || getComputedStyle(el).visibility !== 'visible') continue;
    const start = range?.startContainer === node ? range.startOffset : 0;
    const end = range?.endContainer === node ? range.endOffset : start + 1800;
    const part = (node.nodeValue || '').slice(start, Math.min(end, start + 1800)).replace(/\s+/g, ' ').trim();
    if (part) excerpt += (excerpt ? ' ' : '') + part;
  }
  return excerpt.slice(0, 1800) || null;
}
