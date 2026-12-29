// A small, deliberately flat Markdown. No HTML, images, nested syntax or load from a page. A link shows its address
// before it can open. While the words come, only the unfinished paragraph is touched.
import { button, el } from './elements.ts';

function inline(p: HTMLElement, line: string, open: (url: string) => void) {
  let from = 0;
  for (const m of line.matchAll(/\*\*([^*\n]+)\*\*|`([^`\n]+)`|\[([^\]\n]{1,300})\]\((https?:\/\/[^\s()]{1,2048})\)/gi)) {
    p.append(line.slice(from, m.index));
    if (m[1]) p.append(el('strong', '', m[1]));
    else if (m[2]) p.append(el('code', '', m[2]));
    else {
      let url: URL | undefined;
      try { url = new URL(m[4]); } catch { /* keep it as words */ }
      if (!url || url.username || url.password) p.append(m[0]);
      else {
        const address = url.href;
        const link = button(m[3], () => open(address), 'link');
        link.title = address;
        link.setAttribute('aria-label', `${m[3]} (${url.host})`);
        p.append(link);
      }
    }
    from = m.index + m[0].length;
  }
  p.append(line.slice(from));
}

export function renderText(box: HTMLElement, text: string, open: (url: string) => void) {
  box.replaceChildren();
  let code: HTMLElement | null = null, ul: HTMLElement | null = null;
  for (const line of text.split('\n')) {
    if (line.startsWith('```')) {
      if (code) code = null;
      else { code = el('pre'); box.append(code); }
      ul = null;
    } else if (code) code.append(line + '\n');
    else if (/^[-*] /.test(line)) {
      if (!ul) { ul = el('ul'); box.append(ul); }
      const li = el('li');
      inline(li, line.slice(2), open);
      ul.append(li);
    } else {
      ul = null;
      if (!line.trim()) continue;
      const p = el(/^#{1,4} /.test(line) ? 'h3' : 'p');
      inline(p, line.replace(/^#{1,4} /, ''), open);
      box.append(p);
    }
  }
}

export function appendWords(box: HTMLElement, added: string) {
  if (!added) return;
  const lines = added.split('\n');
  let p = box.lastElementChild;
  for (const [i, line] of lines.entries()) {
    if (!p || i) { p = el('p'); box.append(p); }
    if (line) p.append(line);
  }
}
