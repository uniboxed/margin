// Anyone may read all of it but the demo's own frame, which is part of the homepage.
export const GET = ({ site }) => new Response(`User-agent: *\nAllow: /\nDisallow: /window/\n\nSitemap: ${new URL('/sitemap.xml', site)}\n`, { headers: { 'content-type': 'text/plain' } });
