// A change's one part in the library is drawing.<number>. Its setting is the same answer the page tried,
// small enough to keep and check afresh even after the template, the colors or another change has changed.
import { change, guide, LIMIT, marked, type Piece, type Tree } from './piece.ts';
import { tryDrawing, type Drawing, type Paper } from './try.ts';

export const drawingKeys = (saved?: Record<string, unknown> | null) =>
  Object.keys(saved ?? {}).filter((k) => /^marginDrawing\d{13}$/.test(k)).sort();
export const savedDrawings = (saved?: Record<string, unknown> | null) => drawingKeys(saved).map((k) => saved![k]);

type Test = (base: Drawing, next: Drawing, remove: string[]) => void;
export type DrawingRequest = Piece & { wish: string };
export type CheckedDrawing = { guide: string } | { value: string } | { fault: string };
export type Draw = (request: DrawingRequest) => CheckedDrawing;

export function dress(paper: Paper, original: Tree, prepare: (tree: Tree) => DocumentFragment, base: Drawing, saved: unknown[],
  test: Test = (a, b, remove) => tryDrawing(paper, a, b, remove)) {
  let tree = original, worn = base, count = 0;
  const refused: number[] = [];
  const tryOne = (answer: DrawingRequest) => {
    if (count >= LIMIT.pieces) throw Error('There are too many drawings on this theme.');
    const { part, html, css, remove, wish } = answer;
    const next = change(tree, { part, html, css, remove }, wish);
    const drawing = { template: prepare(marked(next.tree)), css: worn.css + next.css };
    const before = count ? worn : { template: prepare(marked(tree)), css: base.css };
    test(before, drawing, remove ?? []);
    return { tree: next.tree, drawing };
  };
  for (const [i, value] of saved.entries()) {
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
      if (!html && !css) return { guide: guide(tree, worn.css, part, wish) };
      const value = JSON.stringify({ part, html, css, remove, ...(remove?.length && { wish: Array.from(wish).slice(0, 280).join('') }) });
      if (new TextEncoder().encode(value).length > LIMIT.saved) throw Error('This change is too large.');
      tryOne(JSON.parse(value));
      return { value };
    } catch (e) { return { fault: (e as Error).message.slice(0, 800) }; }
  };
  return { ...worn, draw, refused };
}
