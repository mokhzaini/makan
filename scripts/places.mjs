// Works out where a parsed place is: known malls and areas first, then map lookups.
import { expand, norm } from './parse.mjs';

export const km = (a, b) => {
  const r = Math.PI / 180, x = (b[1] - a[1]) * r * Math.cos((a[0] + b[0]) / 2 * r), y = (b[0] - a[0]) * r;
  return Math.hypot(x, y) * 6371;
};

// name, centre, radius in km that covers the state
const STATES = [
  ['Perlis', 6.49, 100.25, 40], ['Kedah', 5.95, 100.6, 110], ['Penang', 5.35, 100.4, 45], ['Pulau Pinang', 5.35, 100.4, 45],
  ['Perak', 4.7, 101.05, 150], ['Selangor', 3.2, 101.5, 90], ['Kuala Lumpur', 3.14, 101.69, 25], ['Putrajaya', 2.93, 101.69, 12],
  ['Negeri Sembilan', 2.75, 102.2, 75], ['Melaka', 2.27, 102.28, 45], ['Malacca', 2.27, 102.28, 45], ['Johor', 2.0, 103.4, 150],
  ['Pahang', 3.7, 102.5, 190], ['Terengganu', 4.9, 103.0, 130], ['Kelantan', 5.3, 102.0, 130],
  ['Sabah', 5.4, 117.0, 290], ['Sarawak', 2.6, 113.4, 480], ['Labuan', 5.3, 115.2, 20], ['Singapore', 1.35, 103.82, 30],
].map(([n, la, lo, r]) => ({ name: n, at: [la, lo], r, key: ` ${norm(n)} ` }));

const RANK = { mall: 3, suburb: 2, city: 1 };
const MAX_KM = { mall: 3, suburb: 8, city: 25 };

export function indexAreas(areas) {
  return areas.flatMap(a => [a.name, ...(a.alias || [])].map(n => ({ a, key: ` ${norm(n)} ` }))).sort((x, y) => y.key.length - x.key.length);
}

/** Finds the most specific known area in a piece of text. */
export function findArea(text, index) {
  const t = ` ${norm(text)} `;
  const hits = [];
  for (const { a, key } of index) {
    for (let i = t.indexOf(key); i >= 0; i = t.indexOf(key, i + 1)) {
      // "Jalan Ipoh" is a street, not the city of Ipoh.
      if (a.kind !== 'mall' && !key.startsWith(' jalan') && /(?:jalan|lorong|lebuh|persiaran|jambatan)$/.test(t.slice(0, i))) continue;
      hits.push(a); break;
    }
  }
  const state = STATES.find(s => t.includes(s.key)) || null;
  const city = hits.find(h => h.kind === 'city') || null;
  const ok = hits.filter(h => (!state || km(h.at, state.at) <= state.r + 15) && (h === city || !city || km(h.at, city.at) < 60));
  ok.sort((x, y) => RANK[y.kind] - RANK[x.kind]);
  return { area: ok[0] || null, city: city && ok.includes(city) ? city : null, state };
}

const STREET = /\b(?:jalan|lorong|persiaran|lebuh|lebuhraya|lengkok)\b.*/i;
const RELATIVE = /^(?:opposite|opp|near|nearby|behind|beside|next to|berdekatan|depan|sebelah|belakang)(?: of| to| dengan)?\b\s*/i;
const UNIT = /^(?:level|lot|unit|no\b|floor|ground|\d+(?:st|nd|rd|th) floor|[a-z]{0,2}[\d.\-/ ]+[a-z]?$)/i;

/** Lookups worth trying for a place, best first. A place in a known mall needs none. */
export function lookups(place, ctx, index) {
  if (ctx.area?.kind === 'mall' || place.vague && !place.name) return [];
  const near = ctx.city?.name || ctx.area?.name || ctx.state?.name || '';
  const add = s => near && !norm(s).includes(norm(near)) ? `${s}, ${near}` : s;
  const out = [];
  const name = expand(place.name).replace(/\s+(?:Kuala Lumpur|Petaling Jaya|Johor Bahru)$/, '').trim();
  if (name) out.push({ q: add(name), want: name, kind: 'exact' });
  const pieces = expand(place.address).split(/\s*,\s*/).map(s => s.trim()).filter(Boolean);
  let street = pieces.map(p => p.match(STREET)?.[0]).find(Boolean);
  if (street) {
    // "Jalan Temerloh Titiwangsa": the area is stuck on the end of the street
    for (const n of [ctx.area?.name, ctx.city?.name]) if (n && norm(street).endsWith(' ' + norm(n)) && norm(street).split(' ').length > norm(n).split(' ').length + 1) street = street.slice(0, -n.length).trim();
    out.push({ q: ctx.area && ctx.area !== ctx.city && !near.includes(ctx.area.name) ? `${street}, ${ctx.area.name}` : add(street), want: street, kind: 'street' });
    if (near && ctx.area && near !== ctx.area.name) out.push({ q: add(street), want: street, kind: 'street' });
  }
  for (const p of pieces) {
    const s = p.replace(RELATIVE, '').replace(/^\d{5}\s*/, '');
    if (STREET.test(p) || UNIT.test(s) || s.length < 5) continue;
    const n = norm(s);
    // Skip pieces that only repeat areas, cities or states.
    let rest = ` ${n} `;
    for (const { key } of index) if (rest.includes(key)) rest = rest.replaceAll(key, ' ');
    for (const x of STATES) rest = rest.replaceAll(x.key, ' ');
    if (rest.trim().length < 4 || /\bdarul\b/.test(rest)) continue;
    // "Opposite X" says more than the street does, so it goes first.
    if (RELATIVE.test(p)) { const i = out.findIndex(o => o.kind === 'street'); if (i >= 0) { out.splice(i, 0, { q: add(s), want: s, kind: 'near' }); continue; } }
    out.push({ q: add(s), want: s, kind: 'near' });
  }
  const seen = new Set();
  return out.filter(o => !seen.has(o.q.toLowerCase()) && seen.add(o.q.toLowerCase())).slice(0, 4);
}

const GENERIC = new Set('restaurant restoran cafe kedai makan the and by warung gerai kuala lumpur petaling jaya johor bahru shop co taman kampung'.split(' '));
const words = s => norm(s).split(' ').filter(w => w && !GENERIC.has(w));
function similar(want, got, ctx) {
  // The area's own name proves nothing: ignore it when both sides have other words.
  const drop = new Set(ctx.area ? words(ctx.area.name) : []), own = words(want).filter(w => !drop.has(w)), other = words(got).filter(w => !drop.has(w));
  const a = own.length ? own : words(want), b = new Set(own.length ? other : words(got));
  if (!a.length || !b.size) return 0;
  const hit = a.filter(w => b.has(w)).length;
  return hit / Math.max(a.length, Math.min(b.size, a.length + 2));
}

/** Picks a lookup result only if its name matches and it is in the right part of the country. */
export function accept(look, results, ctx) {
  const good = [];
  for (const r of results) {
    const at = [r[0], r[1]], name = r[3] || '';
    if (ctx.area && km(at, ctx.area.at) > MAX_KM[ctx.area.kind]) continue;
    if (!ctx.area && ctx.state && km(at, ctx.state.at) > ctx.state.r) continue;
    const s = similar(look.want, name, ctx);
    if (look.kind === 'street' ? norm(name) !== norm(look.want) && s < 0.99 : s < (ctx.area || ctx.state ? 0.6 : 0.99)) continue;
    if (!ctx.area && !ctx.state && words(look.want).length < 2) continue; // one common word, anywhere in the country
    // A long main road only narrows it down.
    const how = look.kind === 'street' && /^(?:trunk|primary|motorway)/.test(r[2]) ? 'road' : look.kind;
    good.push({ at: at.map(n => +n.toFixed(5)), how });
  }
  if (!good.length) return null;
  if (look.kind !== 'street') {
    // A chain with several branches, and nothing says which one: don't guess.
    if (ctx.area?.kind !== 'suburb' && good.some(g => km(g.at, good[0].at) > 2)) return null;
    return good[0];
  }
  // A street comes back in several stretches: take the most central one.
  const sum = g => good.reduce((t, o) => t + km(g.at, o.at), 0);
  return good.sort((x, y) => sum(x) - sum(y))[0];
}

/** Resolves a place from the lookups known so far, and lists the ones still worth making. */
export function locate(place, extraText, index, cache) {
  let ctx = findArea(`${place.name}, ${place.address}`, index);
  if (!ctx.area) { const more = findArea(extraText, index); ctx = { area: more.area?.kind === 'mall' ? null : more.area, city: more.city, state: ctx.state || more.state }; }
  const label = ctx.area?.name || ctx.state?.name || '';
  if (ctx.area?.kind === 'mall') return { at: ctx.area.at, how: 'mall', label, missing: [] };
  const looks = lookups(place, ctx, index), known = l => cache[l.q.toLowerCase()];
  const missing = looks.filter(l => !known(l)).map(l => ({ q: l.q, kind: l.kind, loose: !ctx.area && !ctx.state }));
  for (const l of looks) {
    const got = known(l) && accept(l, known(l).r, ctx);
    if (!got) continue;
    if (got.how === 'exact') {
      // Same shop name, different branch? The street in the address decides.
      for (const x of looks.filter(o => o.kind === 'street' && known(o))) {
        const road = accept(x, known(x).r, ctx);
        if (!road) continue;
        if (road.how === 'street' && Math.min(...known(x).r.map(r => km(got.at, r))) > 1.2) return { ...road, label, missing };
        break;
      }
    }
    return { ...got, label, missing };
  }
  return { at: ctx.area?.at || null, how: ctx.area ? (ctx.area.kind === 'city' ? 'city' : 'area') : null, label, missing };
}
