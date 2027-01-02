// Runs by itself in the tagged tab's top frame when the person agrees to let Ask read this page.
// No HTML, link destinations, editors, form values, page scripts or background collection.
export function chatExcerpt(address: string) {
  if (location.href !== address || document.visibilityState !== 'visible' || !document.body) return null;
  const root = document.querySelector('main, article, [role="main"]') ?? document.body;
  const skip = 'script,style,noscript,template,form,input,textarea,select,button,[hidden],[inert],[aria-hidden="true"],[aria-disabled="true"],[autocomplete],[data-private],[type="password"],[contenteditable],[role="textbox"],[role="searchbox"],[role="combobox"]';
  let excerpt = '';
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = 0; n < 4000 && excerpt.length < 1800; n++) {
    const node = walker.nextNode();
    if (!node) break;
    const el = node.parentElement;
    if (!el || el.closest(skip) || !el.getClientRects().length) continue;
    const style = getComputedStyle(el);
    if (style.visibility !== 'visible' || style.getPropertyValue('-webkit-text-security').match(/disc|circle|square/)) continue;
    const part = (node.nodeValue || '').slice(0, 1800).replace(/\s+/g, ' ').trim();
    if (part) excerpt += (excerpt ? ' ' : '') + part;
  }
  return excerpt.slice(0, 1800) || null;
}
