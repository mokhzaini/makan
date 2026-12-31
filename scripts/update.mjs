// Builds site/data/places.json. Run: node scripts/update.mjs [--lookups N]
//   YOUTUBE_API_KEY  reads the whole channel (free key). Without it, the starter videos are used.
//   SITE_URL         the app's own address, so lookups from earlier nights are kept.
//   GEOAPIFY_KEY     optional, faster address lookups (free key, no card). Without it, OpenStreetMap is used.
import fs from 'node:fs';
import { parseVideo, norm, expand } from './parse.mjs';
import { indexAreas, locate, findArea, km } from './places.mjs';

const CHANNEL = process.env.CHANNEL_ID || 'UC7YpksnmGpEsjNzvDaLBNAQ'; // Best Food Malaysia
const YT = process.env.YOUTUBE_API_KEY || '';
const GEOAPIFY = process.env.GEOAPIFY_KEY || '';
const arg = process.argv.indexOf('--lookups');
const BUDGET = arg > 0 ? +process.argv[arg + 1] : GEOAPIFY ? 2500 : 230;
// OpenStreetMap asks scripts that run on a schedule to stay at 4 lookups a minute.
const GAP = GEOAPIFY ? 260 : 15000;
// Cloudflare stops a build at 20 minutes, so leave time to publish.
const STOP_AT = Date.now() + (process.env.WORKERS_CI ? 14 : 80) * 60000;
const SITE = (process.env.SITE_URL || '').trim().replace(/\/+$/, '').replace(/^(?!https?:)(?=.)/, 'https://');
const AGENT = `makan-map/1.0 (${SITE || 'personal food map'})`;

const root = new URL('..', import.meta.url);
const read = (p, d) => { try { return JSON.parse(fs.readFileSync(new URL(p, root), 'utf8')); } catch (e) { if (d !== undefined && e.code === 'ENOENT') return d; throw e; } };
const write = (p, s) => fs.writeFileSync(new URL(p, root), s);
const wait = ms => new Promise(r => setTimeout(r, ms));

async function channelVideos() {
  const out = []; let page = '';
  do {
    const u = new URL('https://www.googleapis.com/youtube/v3/playlistItems');
    // A channel's uploads playlist has the channel's id with UU in place of UC.
    Object.entries({ part: 'snippet,contentDetails', maxResults: 50, playlistId: 'UU' + CHANNEL.slice(2), key: YT, ...(page && { pageToken: page }) }).forEach(([k, v]) => u.searchParams.set(k, v));
    const r = await fetch(u), j = await r.json();
    if (!r.ok) throw new Error(`YouTube said no (${r.status}): ${j.error?.message || 'unknown reason'}`);
    for (const { snippet: s, contentDetails: c } of j.items || []) {
      if (/^(Private|Deleted) video$/.test(s.title)) continue;
      out.push({ id: c.videoId, title: s.title, description: s.description, publishedAt: (c.videoPublishedAt || s.publishedAt || '').slice(0, 10) });
    }
    page = j.nextPageToken || '';
  } while (page);
  return out;
}

async function lookup(q) {
  if (GEOAPIFY) {
    const r = await fetch('https://api.geoapify.com/v1/geocode/search?' + new URLSearchParams({ text: q, filter: 'countrycode:my,sg', limit: 3, format: 'json', apiKey: GEOAPIFY }));
    if (!r.ok) throw new Error('Geoapify ' + r.status);
    return ((await r.json()).results || []).map(x => [x.lat, x.lon, x.result_type || '', x.name || x.street || x.suburb || '']);
  }
  const r = await fetch('https://nominatim.openstreetmap.org/search?' + new URLSearchParams({ q, format: 'jsonv2', limit: 3, countrycodes: 'my,sg' }), { headers: { 'User-Agent': AGENT } });
  if (!r.ok) throw new Error('OpenStreetMap ' + r.status);
  return (await r.json()).map(x => [+x.lat, +x.lon, x.type, x.name || '']);
}

const areas = read('site/data/areas.json');
const index = indexAreas(areas);
const cache = read('data/lookups.json', {});
if (SITE) {
  // Each build starts from a clean copy, so pick up what the live site already knows.
  const r = await fetch(SITE + '/data/lookups.json', { cache: 'no-store' });
  if (r.ok) Object.assign(cache, await r.json());
  else if (r.status !== 404) throw new Error(`Could not read ${SITE}/data/lookups.json (${r.status}). Stopping so earlier lookups are not lost.`);
  console.log(`${Object.keys(cache).length} address lookups known so far`);
}
const fixes = read('data/fixes.json', {});
const videos = YT ? await channelVideos() : read('data/seed-videos.json');
console.log(`${videos.length} videos ${YT ? 'from YouTube' : '(starter set: no YouTube key yet)'}`);

const spots = [];
for (const v of videos) {
  const p = parseVideo(v);
  let places = p.places;
  if (!places.length && p.food && !/📍/u.test(v.title + v.description) && !/\b(outlets?|stores|nationwide|series)\b/i.test(v.title)) {
    const { area } = findArea(v.title, index);
    if (area) places = [{ name: '', address: area.name, raw: area.name, vague: true }];
  }
  for (const pl of places) spots.push({ v, p, pl });
}

// Missing lookups, newest video first, until today's allowance runs out.
const stale = new Date(Date.now() - 150 * 864e5).toISOString().slice(0, 10);
for (const [k, c] of Object.entries(cache)) if (!c.r.length && c.d < stale) delete cache[k];
let used = 0, fails = 0;
const save = () => write('data/lookups.json', '{\n' + Object.keys(cache).sort().map(k => JSON.stringify(k) + ':' + JSON.stringify(cache[k])).join(',\n') + '\n}\n');
// Street addresses first (one lookup, reliable pin), then landmarks, then shop names.
const pinned = how => ['exact', 'street', 'near'].includes(how);
const ROUNDS = [
  g => pinned(g.how) ? null : g.missing.find(m => m.kind === 'street'),
  g => pinned(g.how) ? null : g.missing.find(m => m.kind === 'street'),
  g => pinned(g.how) ? null : g.missing.find(m => m.kind === 'near'),
  g => g.how === 'exact' ? null : g.missing.find(m => m.kind === 'exact' && !m.loose),
  g => pinned(g.how) ? null : g.missing.find(m => m.kind === 'exact'),
];
let slot = 0;
const done = () => used >= BUDGET || fails >= 5 || Date.now() > STOP_AT;
for (const next of ROUNDS) {
  if (done()) break;
  const queue = new Map();
  for (const s of spots) { const m = next(locate(s.pl, s.v.title, index, cache)); if (m && !queue.has(m.q.toLowerCase())) queue.set(m.q.toLowerCase(), m.q); }
  const todo = [...queue.values()];
  const run = async () => {
    while (todo.length && !done()) {
      const q = todo.shift(); used++;
      slot = Math.max(Date.now(), slot + GAP);
      await wait(slot - Date.now());
      try { cache[q.toLowerCase()] = { d: new Date().toISOString().slice(0, 10), r: await lookup(q) }; fails = 0; }
      catch (e) { fails++; console.warn('Lookup failed:', e.message); }
    }
  };
  await Promise.all(Array.from({ length: GEOAPIFY ? 6 : 1 }, run));
  save();
}
if (fails >= 5) console.warn('Stopped looking up addresses: the service refused 5 in a row. The rest will be done next time.');
if (used) save();
write('site/data/lookups.json', JSON.stringify(cache));

// One entry per place, holding every video about it.
const list = []; const byKey = new Map();
let waiting = 0;
for (const { v, p, pl } of spots) {
  const g = locate(pl, v.title, index, cache);
  if (g.missing.length && !pinned(g.how)) waiting++;
  const name = expand(pl.name) === pl.name ? pl.name : pl.name.replace(/\s+(KL|PJ|JB)$/, '');
  const fix = fixes[name] || fixes[v.id];
  if (fix === 'hide') continue;
  if (fix) { g.at = fix; g.how = 'exact'; }
  const vid = { id: v.id, t: p.title || name || g.label, ...(v.publishedAt && { d: v.publishedAt }), ...(p.price && { p: p.price }), ...(p.ends && { e: p.ends }) };
  const key = (norm(name) || norm(pl.address)) + '|' + g.label;
  let e = !pl.vague || name ? byKey.get(key) : null;
  if (e && g.at && e.at && km(e.at, g.at) > 1.5) e = null;
  if (e) {
    e.v.push(vid);
    if (!e.h && p.hours) e.h = p.hours;
    if (pl.address.length > (e.a || '').length) e.a = pl.address;
    if (p.food) e.f = 1;
    continue;
  }
  const item = { n: name, a: pl.address, r: g.label, at: g.at, how: g.how, f: p.food ? 1 : 0, ...(p.hours && { h: p.hours }), ...(p.halal && { hl: p.halal }), ...(pl.vague && { vague: 1 }), v: [vid] };
  list.push(item); byKey.set(key, item);
}
write('site/data/places.json', JSON.stringify({ updated: new Date().toISOString(), full: !!YT, geoapify: !!GEOAPIFY, videos: videos.length, places: list }).replaceAll('{"n":', '\n{"n":'));
const c = list.reduce((o, x) => (o[x.how || 'none'] = (o[x.how || 'none'] || 0) + 1, o), {});
console.log(`${list.length} places`, c, `| ${used} lookups done, ${waiting} places still waiting for one`);
if (process.argv.includes('--show')) {
  for (const x of list) console.log([x.how || '-', x.n || '·', x.a, x.r, x.at?.join(',')].join(' | '));
  const pend = new Set(); for (const s of spots) for (const q of locate(s.pl, s.v.title, index, cache).missing) pend.add(q.q);
  console.log('PENDING', [...pend].join('|'));
}
