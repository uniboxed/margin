// A bare name can offer a homepage even in a new profile. Curated names first:
// never turn an arbitrary search into a guessed URL, or look it up on the wire.
// Reuse the site-search destinations, including their non-.com domains and aliases.
import { SITES } from './site-search.ts';

const homes = new Map<string, string>();
for (const site of SITES) {
  homes.set(site.id, site.keyword);
  const name = site.name.toLowerCase().replaceAll(' ', '');
  if (!homes.has(name)) homes.set(name, site.keyword);
}

const domains = `
  adobe.com airbnb.com airtable.com aliexpress.com allrecipes.com amd.com
  android.com anthropic.com apple.com archive.org arstechnica.com arxiv.org atlassian.com
  audible.com autodesk.com aws.amazon.com axios.com
  bandcamp.com bbc.com behance.net bestbuy.com bitbucket.org blender.org blogger.com
  bloomberg.com booking.com box.com brave.com britannica.com buffer.com businessinsider.com
  canva.com cbs.com chess.com cloudflare.com cnbc.com cnn.com codepen.io codecademy.com
  codeforces.com codesandbox.io coinbase.com costco.com coursera.org craigslist.org
  crunchyroll.com cursor.com
  dailymotion.com datadoghq.com dell.com dev.to deviantart.com
  digitalocean.com discord.com disneyplus.com docker.com doordash.com dribbble.com duolingo.com
  ebay.com edx.org espn.com etsy.com eventbrite.com evernote.com expedia.com
  facebook.com fast.com fastmail.com fedex.com firefox.com fitbit.com fiverr.com
  flickr.com fly.io forbes.com framer.com freecodecamp.org
  giphy.com gitlab.com godaddy.com goodreads.com grafana.com grammarly.com gumroad.com
  hackerrank.com hashicorp.com heroku.com hulu.com homedepot.com hp.com hubspot.com huggingface.co
  ibm.com icloud.com ikea.com imdb.com imgur.com indeed.com instagram.com intel.com
  jetbrains.com jira.com jstor.org kaggle.com kayak.com khanacademy.org kickstarter.com
  lastpass.com leetcode.com lego.com linear.app linktr.ee loom.com lyft.com
  mailchimp.com mastodon.social medium.com meetup.com messenger.com meta.com microsoft.com
  miro.com mongodb.com mozilla.org
  nasa.gov netflix.com netlify.com nike.com nintendo.com nodejs.org notion.so
  npmjs.com npr.org nvidia.com nytimes.com
  obsidian.md office.com okta.com onedrive.com openai.com openstreetmap.org opentable.com
  oracle.com outlook.com
  patreon.com paypal.com pbs.org pinterest.com pixabay.com playstation.com postman.com
  producthunt.com proton.me pypi.org python.org quora.com
  raspberrypi.com react.dev replit.com reuters.com roblox.com rottentomatoes.com
  salesforce.com samsung.com signal.org slack.com snapchat.com speedtest.net squarespace.com
  stackexchange.com stackoverflow.com stripe.com substack.com supabase.com
  target.com techcrunch.com ted.com telegram.org theguardian.com theverge.com threads.com
  tiktok.com todoist.com trello.com tripadvisor.com tumblr.com twitch.tv
  uber.com udemy.com united.com unsplash.com ups.com usps.com
  vercel.com vimeo.com vscode.dev walmart.com washingtonpost.com wayfair.com weather.com
  webflow.com whatsapp.com wired.com wordpress.com wsj.com xbox.com yelp.com
  zapier.com zendesk.com zillow.com zoom.us
`;
for (const domain of domains.trim().split(/\s+/)) homes.set(domain.split('.')[0], domain);
for (const [name, host] of Object.entries({
  bluesky: 'bsky.app', bsky: 'bsky.app', copilot: 'copilot.microsoft.com', gemini: 'gemini.google.com',
  hackernews: 'news.ycombinator.com', mdn: 'developer.mozilla.org', npm: 'npmjs.com',
  photos: 'photos.google.com', rust: 'rust-lang.org', sheets: 'sheets.google.com',
  slides: 'slides.google.com', steam: 'store.steampowered.com', translate: 'translate.google.com',
})) homes.set(name, host);

// Offer familiar prefixes, never an arbitrary match from the directory.
// Leave out ambiguous starts such as "audi" (Audi or Audible) and "mail".
const complete = [
  'instagram', 'netflix', 'facebook', 'tiktok', 'whatsapp', 'microsoft', 'apple', 'twitch',
  'gitlab', 'stackoverflow', 'notion', 'adobe', 'canva', 'vercel', 'coursera', 'slack',
];

// A Tab hint should lead to the same site before and after the directory
// reply (e.g. "yout" is also the exact label of another site).
function curated(name: string) {
  const exact = homes.get(name);
  if (exact || name.length < 4) return exact;
  for (const site of SITES) if (site.id.startsWith(name)) return site.keyword;
  for (const key of complete) if (key.startsWith(name)) return homes.get(key);
}

// Only the core's immediate reply can supply a site. Match its entire label,
// stripping at most one www. A stale answer cannot follow the next keystroke.
export function indexedHomepage(typed: string, value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > 80) return;
  const name = typed.trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(name) || name.includes('--') || !/[a-z]/.test(name) || curated(name)) return;
  const domain = value.replace(/^www\./, '');
  if (domain.startsWith(name + '.') && /^(?:[a-z]{2,4}|(?:ac|co|com|gov|or|org)\.[a-z]{2})$/.test(domain.slice(name.length + 1))) return value;
}

/** Only inspect the bounded set of results already being shown. A deep link can also
 * supply a less common site's home. Use its actual HTTPS host, never a substring
 * of it, a title, a port, a credentialed address or a search-engine suggestion. */
export function websiteFor<T extends { url?: string }>(typed: string, rows: readonly T[], indexed?: string) {
  if (!/^[a-z0-9][a-z0-9-]{0,62}$/i.test(typed)) return null;
  const name = typed.toLowerCase();
  const known = curated(name) ?? indexedHomepage(name, indexed);
  let host = known;
  if (!host && (name.length < 3 || !/[a-z]/.test(name) || name.startsWith('xn--'))) return null;
  for (const row of rows) {
    const { url } = row;
    if (!url || !/^https?:\/\//i.test(url)) continue;
    let u: URL;
    try { u = new URL(url); } catch { continue; }
    if (u.username || u.password || u.port) continue;
    const domain = u.hostname.replace(/^www\./, '');
    if (!host && u.protocol === 'https:' && domain.startsWith(name + '.') && /^[a-z]{2,63}$/.test(domain.slice(name.length + 1))) {
      host = u.hostname;
    }
    if (host && domain === host.replace(/^www\./, '') && u.pathname === '/' && !u.search) return { host, existing: row, known };
  }
  return host ? { host, existing: undefined, known } : null;
}
