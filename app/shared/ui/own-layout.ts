// How a built-in theme arranges one of Margin's own surfaces: `<template m-part="own-<name>">` with an `<m-piece of="…">`
// where each part of it goes (ui/own-surfaces.ts OWN_SURFACES lists each surface's). The parts are Margin's, made and worked
// by it; the theme's elements round them hold no words (ui/sanitize.ts GUARDED_PARTS), only shapes and boxes. A part the
// theme leaves out still shows, after the rest: nothing a surface does can go missing.
import type { OwnName, OwnStyle } from './own-surfaces.ts';

/** The arrangements a theme's template carries, taken out of it. */
export function takeLayouts(template: ParentNode): ReadonlyMap<string, DocumentFragment> {
  const out = new Map<string, DocumentFragment>();
  for (const t of template.querySelectorAll('template[m-part^="own-"]')) {
    // (The template's children are its own nodes here, built one by one: ui/render.ts buildTemplate.)
    const held = t.ownerDocument.createDocumentFragment();
    held.append(...t.childNodes);
    // (Never bound: a hole would show as it's written. What it says is Margin's parts'.)
    const words = t.ownerDocument.createTreeWalker(held, 4 /* text */), gone: Node[] = [];
    while (words.nextNode()) gone.push(words.currentNode);
    for (const n of gone) (n as Text).remove();
    out.set(t.getAttribute('m-part')!.slice(4), held);
    t.remove();
  }
  return out;
}

/** A title bar for a surface that has none of its own, for a theme that draws one (hidden until it does: `.ui-bar`): its
 *  name, and what closes it. Null for a theme that says nothing of the surface. */
export function ownBar(own: OwnStyle | null | undefined, name: OwnName, doc: Document, title: string, icon: Node, close: () => void): HTMLElement | null {
  if (!own?.says(name)) return null;
  const bar = doc.createElement('header'), words = doc.createElement('b'), x = doc.createElement('button');
  bar.className = 'own-bar';
  words.textContent = title;
  x.type = 'button';
  x.setAttribute('aria-label', 'Close');
  x.append(icon);
  x.addEventListener('click', close);
  bar.append(words, x);
  return bar;
}

type Part = Node | readonly Node[] | null | undefined | false;
/** A surface's parts in the theme's arrangement, else as `plain` puts them (by default one after another). */
export function arranged(own: OwnStyle | null | undefined, name: OwnName, doc: Document, parts: Readonly<Record<string, Part>>, plain?: () => readonly Node[]): Node[] {
  const nodes = (p: Part): Node[] => (!p ? [] : Array.isArray(p) ? [...p] : [p as Node]);
  const given = own?.layout(name);
  if (!given) return plain ? [...plain()] : Object.values(parts).flatMap(nodes);
  const layout = doc.importNode(given, true), left = new Set(Object.keys(parts));
  for (const place of layout.querySelectorAll('m-piece')) {
    const key = place.getAttribute('of') ?? '';
    if (left.delete(key)) place.replaceWith(...nodes(parts[key])); else place.remove();
  }
  return [...layout.childNodes, ...[...left].flatMap((key) => nodes(parts[key]))];
}
