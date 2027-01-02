import { shown } from '../others/index.js';
// The pages there are, for search engines.
import { since } from '../data/latest.js';
export const GET = ({ site }) => new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${['/', '/features/', '/themes/', '/privacy/', '/changelog/', ...(shown.length ? ['/credits/'] : [])].map(p => `  <url><loc>${new URL(p, site)}</loc>${since ? `<lastmod>${since}</lastmod>` : ''}</url>`).join('\n')}\n</urlset>\n`, { headers: { 'content-type': 'application/xml' } });
