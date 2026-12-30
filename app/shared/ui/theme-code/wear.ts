// A change's one part in the library is drawing.<number>. Its setting is the same answer the page tried,
// small enough to keep and check afresh even after the template, the colors or another change has changed.
import { change, guide, LIMIT, marked, type Piece, type Tree } from './piece.ts';
import { tryDrawing, type Drawing, type Paper } from './try.ts';

export const drawingKeys = (saved?: Record<string, unknown> | null) =>
  Object.keys(saved ?? {}).filter((k) => /^marginDrawing\d{13}$/.test(k)).sort();
export const savedDrawings = (saved?: Record<string, unknown> | null) => drawingKeys(saved).map((k) => saved![k]);

type Test = (base: Drawing, next: Drawing, remove: string[], easy: boolean) => void;
/** `tries`: how many answers for it were sent back. */
export type DrawingRequest = Piece & { wish: string, tries?: number };
export type CheckedDrawing = { guide: string } | { value: string } | { fault: string };
export type Draw = (request: DrawingRequest) => CheckedDrawing;

export function dress(paper: Paper, original: Tree, prepare: (tree: Tree) => DocumentFragment, base: Drawing, saved: unknown[],
  test: Test = (a, b, remove, easy) => tryDrawing(paper, a, b, remove, easy)) {
  let tree = original, worn = base, count = 0;
  const refused: number[] = [];
  const tryOne = (answer: DrawingRequest, easy = true) => {
    if (count >= LIMIT.pieces) throw Error('There are too many drawings on this theme.');
    const { part, html, css, remove, wish } = answer;
    const next = change(tree, { part, html, css, remove }, wish);
    const drawing = { template: prepare(marked(next.tree)), css: worn.css + next.css };
    // (Against the theme without what may go: that's no control missing.)
    const without = remove?.length ? change(tree, { part, remove }, wish).tree : tree;
    test({ template: prepare(marked(without)), css: worn.css }, drawing, remove ?? [], easy);
    return { tree: next.tree, drawing };
  };
  // All of them at once, as they're worn: several changes cost a space's switch one trial, not one each.
  const together = () => {
    let at = original, css = base.css;
    const gone: string[] = [];
    for (const value of saved) {
      if (typeof value !== 'string' || value.length > LIMIT.saved) return false;
      const { part, html, css: own, remove, wish } = JSON.parse(value) as DrawingRequest;
      const next = change(at, { part, html, css: own, remove }, wish);
      at = next.tree;
      css += next.css;
      gone.push(...remove ?? []);
    }
    const drawing = { template: prepare(marked(at)), css }, there = gone.length ? gone.filter((a) => a.includes('.')) : [];
    // (A part taken out has no name in the trial: those are tried one by one.)
    if (there.length !== gone.length) return false;
    test({ template: prepare(marked(original)), css: base.css }, drawing, there, true);
    [tree, worn, count] = [at, drawing, saved.length];
    return true;
  };
  let whole = false;
  if (saved.length > 1 && saved.length <= LIMIT.pieces) try { whole = together(); } catch { /* one of them: which, below */ }
  if (!whole) for (const [i, value] of saved.entries()) {
    try {
      if (typeof value !== 'string' || value.length > LIMIT.saved) throw Error();
      const next = tryOne(JSON.parse(value));
      tree = next.tree;
      worn = next.drawing;
      count++;
    } catch { refused.push(i); } // The row stays, including on a new release where this part no longer fits.
  }
  const draw: Draw = (request) => {
    try {
      const { part, html, css, remove, wish } = request;
      if (!html && !css && !remove?.length) return { guide: guide(tree, worn.css, part, wish) };
      const value = JSON.stringify({ part, html, css, remove, ...(remove?.length && { wish: Array.from(wish).slice(0, 280).join('') }) });
      if (new TextEncoder().encode(value).length > LIMIT.saved) throw Error('This change is too large.');
      tryOne(JSON.parse(value), (request.tries ?? 0) >= 2);
      return { value };
    } catch (e) { return { fault: (e as Error).message.slice(0, 800) }; }
  };
  return { ...worn, draw, refused };
}
