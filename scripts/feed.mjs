const SOURCE = 'https://imabazu.com/food/';
const X_EMBED = 'https://publish.x.com/oembed';
const MAX_POST_AGE = 7 * 86_400_000;
const MAX_CHECKS = 10;
const JST_SHIFT = 9 * 3_600_000;
const X_EPOCH = 1288834974657n;
const aliases = {
  'cafe-de-buly-kobe': ['ビュリーのカフェ'],
  'enokitei': ['えの木てい'],
  'umisato-shibuya': ['ウミサト'],
  'orielle-akihabara': ['オリエル'],
};

function tokyoDay(now) {
  return new Date(now + JST_SHIFT).toISOString().slice(0, 10);
}

function postID(link) {
  return /^https:\/\/(?:www\.)?(?:x|twitter)\.com\/(?:[A-Za-z0-9_]+\/status|i\/web\/status)\/(\d{15,22})\/?$/.exec(link ?? '')?.[1];
}

function postTimestamp(id) {
  return Number((BigInt(id) >> 22n) + X_EPOCH);
}

function extractText(html) {
  const named = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' };
  return html.replace(/<[^>]*>/g, ' ').replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (_, entity) => {
    if (entity[0] !== '#') return named[entity.toLowerCase()] ?? '';
    const n = entity[1].toLowerCase() === 'x' ? parseInt(entity.slice(2), 16) : Number(entity.slice(1));
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
  });
}

function normalized(value) {
  return value.normalize('NFKC').toLowerCase().replace(/[\s'’“”・.]/g, '');
}

function matchVenue(venues, message) {
  const text = normalized(message);
  const matching = venues.filter(venue => {
    const names = [venue.name, ...(aliases[venue.id] ?? [])].map(normalized);
    const locations = venue.area.split(/[・／]/).map(normalized).filter(piece => piece.length >= 2);
    return names.some(name => name.length > 2 && text.includes(name))
      && locations.some(location => text.includes(location));
  });
  return matching.length === 1 ? matching[0] : null;
}

function parseRankedPosts(html) {
  return html.split(/<li class="card(?: [^"]*)?"/).slice(1, 51).map(chunk => {
    const header = chunk.split('>', 1)[0];
    const find = name => new RegExp('(?:^|\\s)data-' + name + '="([^"]*)"').exec(header)?.[1];
    const url = find('url');
    const id = postID(url);
    const likes = Number(find('likes'));
    const snippet = /<div class="xr-text">([\s\S]*?)<\/div>/.exec(chunk)?.[1] ?? '';
    return id && Number.isSafeInteger(likes) && likes >= 300 ? { url, id, candidateText: extractText(snippet) } : null;
  }).filter(Boolean);
}

async function responseBody(url, fetcher, isJSON = false) {
  const response = await fetcher(url, { signal: AbortSignal.timeout(10_000), redirect: 'manual' });
  if (!response.ok) throw new Error('Upstream status: ' + response.status);
  return isJSON ? response.json() : response.text();
}

export async function updateFeed(feed, now, fetcher = fetch) {
  const rankedHTML = await responseBody(SOURCE, fetcher);
  if (!rankedHTML.includes('グルメのバズランキング') || !rankedHTML.includes('data-url=')) {
    throw new Error('Ranking structure has changed');
  }
  const seen = new Set(feed.venues.flatMap(venue => venue.posts.map(post => postID(post.url))));
  const checked = new Set();
  const ranked = parseRankedPosts(rankedHTML);
  const candidates = ranked.flatMap(post => {
    const published = postTimestamp(post.id);
    if (seen.has(post.id) || checked.has(post.id) || published > now || now - published > MAX_POST_AGE) return [];
    checked.add(post.id);
    const venue = matchVenue(feed.venues, post.candidateText);
    return venue ? [{ ...post, venueID: venue.id, published }] : [];
  }).slice(0, MAX_CHECKS);
  const verified = await Promise.allSettled(candidates.map(async candidate => {
    const url = new URL(X_EMBED);
    url.searchParams.set('url', candidate.url);
    url.searchParams.set('omit_script', 'true');
    url.searchParams.set('dnt', 'true');
    const embed = await responseBody(url, fetcher, true);
    if (postID(embed.url) !== candidate.id || typeof embed.html !== 'string') return null;
    const officialText = extractText(/<p(?:\s[^>]*)?>([\s\S]*?)<\/p>/i.exec(embed.html)?.[1] ?? '');
    if (/(?:[#＃]\s*(?:pr\b|広告|提供)|提供いただ|招待いただ|新発売のお知らせ)/i.test(officialText)) return null;
    if (matchVenue(feed.venues, officialText)?.id !== candidate.venueID) return null;
    return candidate;
  }));
  const confirmed = verified.flatMap(result => result.status === 'fulfilled' && result.value ? [result.value] : []);
  const errors = verified.filter(result => result.status === 'rejected').length;
  if (errors && !confirmed.length) throw new Error('X original post verification failed');
  for (const post of confirmed) {
    const venue = feed.venues.find(item => item.id === post.venueID);
    venue.posts.unshift({
      url: post.url, date: tokyoDay(post.published), likes: null, reposts: null,
      impressions: null, checkedAt: null, metricsSource: null,
    });
    venue.posts.sort((a, b) => b.date.localeCompare(a.date));
    const reviewed = venue.posts.find(item => item.foodPhoto === true);
    const recent = venue.posts.slice(0, 30);
    if (reviewed && !recent.includes(reviewed)) recent[recent.length - 1] = reviewed;
    venue.posts = recent;
  }
  if (confirmed.length) {
    feed.updatedAt = tokyoDay(now);
    feed.venues.sort((a, b) => b.posts[0].date.localeCompare(a.posts[0].date) || a.id.localeCompare(b.id));
  }
  return { feed, scanned: ranked.length, matched: candidates.length, added: confirmed.length, errors };
}

