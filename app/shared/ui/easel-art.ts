// Drawing coordinates stay independent of the viewport, including for export and fit-to-content.
export type Point = { x: number, y: number };
export type Card = Point & { color: number, key?: string } & (
  { kind: 'note' | 'link', text: string } | { kind: 'ink', points: number[] } | { kind: 'image', src: string, w: number, h: number }
);
export type Drawing = { title: string, cards: Card[] };
export const PAPER = ['#ffe59a', '#fab9bf', '#bce8ce', '#badaff', '#dbccff'];
export const PEN = ['#d0820e', '#e04763', '#20966c', '#3381db', '#8964de'];
export type Tool = 'draw' | 'arrow' | 'box' | 'oval';

export function shape(tool: Exclude<Tool, 'draw'>, x: number, y: number) {
  if (tool === 'box') return [0, 0, x, 0, x, y, 0, y, 0, 0];
  if (tool === 'oval') {
    const points = [];
    for (let i = 0; i <= 64; i++) {
      const a = i * Math.PI / 32;
      points.push(Math.round(x * (1 + Math.cos(a)) / 2), Math.round(y * (1 + Math.sin(a)) / 2));
    }
    return points;
  }
  const a = Math.atan2(y, x), head = Math.min(22, Math.hypot(x, y) / 3);
  const wing = (r: number) => [Math.round(x - head * Math.cos(r)), Math.round(y - head * Math.sin(r))];
  return [0, 0, x, y, ...wing(a - .52), x, y, ...wing(a + .52)];
}

export function extent(cards: Card[]) {
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
  const include = (x: number, y: number) => {
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  };
  for (const c of cards) {
    if (c.kind === 'ink') {
      for (let i = 0; i < c.points.length; i += 2) include(c.x + c.points[i], c.y + c.points[i + 1]);
    } else {
      include(c.x, c.y);
      include(c.x + (c.kind === 'image' ? c.w : 228), c.y + (c.kind === 'image' ? c.h : 162));
    }
  }
  return { left, right, top, bottom };
}

// Re-encode raster pictures locally. The saved board never needs the original file or its metadata.
export async function picture(doc: Document, file: File | string) {
  const image = doc.createElement('img');
  const url = typeof file === 'string' ? file : URL.createObjectURL(file);
  try {
    image.src = url;
    await image.decode();
    const w = image.naturalWidth, h = image.naturalHeight;
    if (!w || !h || w * h > 48_000_000) throw new Error('Invalid picture size');
    const ratio = Math.min(1, 1280 / Math.max(w, h));
    const canvas = doc.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w * ratio));
    canvas.height = Math.max(1, Math.round(h * ratio));
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    const scale = Math.min(1, 320 / w, 260 / h);
    return { src: canvas.toDataURL('image/jpeg', .82), w: Math.max(1, Math.round(w * scale)), h: Math.max(1, Math.round(h * scale)) };
  } finally { if (typeof file !== 'string') URL.revokeObjectURL(url); }
}

// The URL passed here is the normalized HTTP(S) result of easelLink.
export function markdownLink(title: string, url: string) {
  const label = title.replace(/\s+/g, ' ').replace(/[\\[\]_*~`<>]/g, ch => '\\' + ch);
  return '[' + label + '](' + url.replace(/\(/g, '%28').replace(/\)/g, '%29') + ')';
}

export function easelLink(text: string) {
  try {
    const url = new URL(text.trim());
    if (/^https?:$/.test(url.protocol) && !url.username && !url.password && url.href.length <= 2048) return url.href;
  } catch { /* Keep an unfinished address editable. */ }
  return null;
}

// Render the entire board. The web version also carries a selectable transcript with live links,
// including the text below the fold of scrollable notes. No script or external resource is needed.
export async function renderBoard(doc: Document, board: Drawing, format: 'png' | 'html') {
  const { left, top, right, bottom } = extent(board.cards);
  const width = right - left + 72, height = bottom - top + 72;
  if (!Number.isFinite(width + height)) throw new Error('Empty board');
  const scale = Math.min(2, 4096 / width, 4096 / height, Math.sqrt(12_000_000 / (width * height)));
  const canvas = doc.createElement('canvas');
  canvas.width = Math.ceil(width * scale);
  canvas.height = Math.ceil(height * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#f6f6fa';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.scale(scale, scale);
  ctx.translate(36 - left, 36 - top);
  const page = doc.implementation.createHTMLDocument(board.title || 'Untitled Easel');
  const style = page.createElement('style');
  style.textContent = 'body{max-width:1100px;margin:3em auto;padding:0 4%;font:16px/1.5 system-ui;color:#24242e}img{width:100%;border-radius:16px}p{white-space:pre-wrap;overflow-wrap:anywhere}a{color:#4741b5}';
  page.head.append(style);
  const heading = page.createElement('h1'), art = page.createElement('img');
  heading.textContent = art.alt = page.title;
  page.body.append(heading, art);
  for (const c of board.cards) {
    ctx.save();
    ctx.translate(c.x, c.y);
    if (c.kind === 'image') {
      const img = doc.createElement('img');
      img.src = c.src;
      await img.decode();
      ctx.drawImage(img, 0, 0, c.w, c.h);
    } else if (c.kind === 'ink') {
      ctx.strokeStyle = PEN[c.color];
      ctx.lineCap = ctx.lineJoin = 'round';
      ctx.lineWidth = 4;
      ctx.beginPath();
      for (let i = 0; i < c.points.length; i += 2) ctx.lineTo(c.points[i], c.points[i + 1]);
      ctx.stroke();
    } else {
      ctx.fillStyle = c.kind === 'note' ? PAPER[c.color] : '#fff';
      ctx.beginPath();
      ctx.roundRect(0, 0, 228, 162, 13);
      ctx.fill();
      const url = c.kind === 'link' && easelLink(c.text);
      ctx.fillStyle = url ? '#4540aa' : '#22232d';
      ctx.font = '15px system-ui';
      let row = 0, line = '';
      for (const ch of c.text + '\n') {
        if (ch === '\n' || ctx.measureText(line + ch).width > 195) {
          ctx.fillText(line + (row === 5 && c.text.length > 0 && ch !== '\n' ? '…' : ''), 15, 28 + row * 22, 200);
          if (++row === 6) break;
          line = '';
        }
        if (ch !== '\n') line += ch;
      }
      const text = page.createElement('p');
      if (url) {
        const a = page.createElement('a');
        a.href = url;
        a.textContent = c.text;
        text.append(a);
      } else text.textContent = c.text;
      page.body.append(text);
    }
    ctx.restore();
  }
  const png = canvas.toDataURL('image/png');
  if (!png.startsWith('data:image/png;base64,')) throw new Error('Export failed');
  if (format === 'png') return png.split(',')[1];
  art.src = png;
  const charset = page.createElement('meta');
  charset.setAttribute('charset', 'utf-8');
  page.head.prepend(charset);
  return '<!doctype html>' + page.documentElement.outerHTML;
}
