// Turns a video's title + description into places. No network, no dependencies.

const PIN = /📍/u;
// Anything that ends a location: opening hours, dates, phone, hashtags, links, sign-offs.
const STOP = /[⏰🕰⏱🕐🕑🕒🕓🕔🕕🕖🕗🕘🕙🕚🕛📅📆🗓📞☎💰💵🎟👉➡🛍📸✅]|#[\p{L}]|https?:\/\/|\b(?:DM|Follow|TikTok|Instagram|IG|FB|Facebook)\b(?=[\s:@])/u;
const CHAIN = /\b(available (?:at|in|now)|participating|selected|nearest|nationwide|all .{0,20}(?:outlets?|stores?|branches))\b/i;
const STREET = /\b(?:jalan|jln|lorong|lrg|persiaran|lebuh|lebuhraya|lengkok|medan|batu \d|km ?\d)\b/i;
const RELATIVE = /^(?:opposite|opp|near|nearby|behind|beside|next to|berdekatan|depan|sebelah|belakang)\b/i;

const ABBR = [
  [/\bPJ\b/g, 'Petaling Jaya'], [/\bKL\b/g, 'Kuala Lumpur'], [/\bJB\b/g, 'Johor Bahru'],
  [/\bKK\b/g, 'Kota Kinabalu'], [/\bTTDI\b/g, 'Taman Tun Dr Ismail'], [/\bJln\b\.?/gi, 'Jalan'],
  [/\bLrg\b\.?/gi, 'Lorong'], [/\bTmn\b\.?/gi, 'Taman'], [/\bKg\b\.?/gi, 'Kampung'],
  [/\bSS ?(\d+)\b(?!\/)/g, 'SS $1'], [/\bSK (?=[A-Z])/g, 'Sekolah Kebangsaan '], [/\bSection (?=\d)/gi, 'Seksyen '], [/\bPresint\b/gi, 'Precinct'],
];
export const expand = s => ABBR.reduce((t, [a, b]) => t.replace(a, b), s);
export const norm = s => expand(s).normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
  .replace(/['’]s\b/g, '').replace(/['’`®™]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

const EMOJI = /[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}\uFE0F\u200D\u20E3]/gu;
export const clean = s => s.replace(EMOJI, ' ').replace(/[\u200B-\u200F\u2060\uFEFF]/g, '').replace(/\s+/g, ' ').trim();
const trimPunct = s => s.replace(/^[\s,;:·|\-–—.@]+|[\s,;:·|\-–—@]+$/g, '').trim();

function pins(text) {
  return text.split(PIN).slice(1).map(seg => {
    const stop = seg.search(STOP);
    if (stop >= 0) seg = seg.slice(0, stop);
    // A pinned address can run over a few lines; a blank line ends it.
    const lines = seg.replace(/^\s+/, '').split(/\n\s*\n/)[0].split('\n').slice(0, 4).map(clean).filter(Boolean);
    return lines.join(', ').replace(/,\s*,/g, ',');
  }).filter(s => s.length > 1 && s.length < 260);
}

export function splitPlace(raw) {
  let s = raw.replace(/\([^)]*\b(?:closed|off|sold out|only|halal)\b[^)]*\)/gi, '')
    .replace(/\[[^\]]*halal[^\]]*\]/gi, '').replace(/^HQ\b:?/i, '');
  s = trimPunct(s);
  let name = '', address = s;
  if (RELATIVE.test(s) || /^\d{5}\b|^(?:level|lot|unit|no\.?|lg|gf|[a-z]?\d+[a-z]?)[ ,.-]/i.test(s) && !/^\d[^,]*\b(?:cafe|kitchen|mall|utama)\b/i.test(s) || /^\d/.test(s) && STREET.test(s.slice(0, 30)) || STREET.test(s.split(/[\s,]/)[0]) || /^batu \d/i.test(s)) {
    // starts with a street or a landmark: there is no shop name
  } else {
    const cuts = [s.indexOf(','), s.search(STREET), s.search(/\s@\s?|@\s/), s.search(/\s[·|]\s/), s.search(/[(\[]/)].filter(i => i > 2);
    const cut = cuts.length ? Math.min(...cuts) : s.length;
    name = trimPunct(s.slice(0, cut));
    if (cut === s.search(STREET)) name = name.replace(/\s+\d+[A-Z]?$/, ''); // house number before a street
    address = trimPunct(s.slice(cut).replace(/^[\s,]*@/, ''));
    if (/[(\[]/.test(name + address)) address = address.replace(/[()[\]]/g, ', ').replace(/(\s*,\s*)+/g, ', ').replace(/^, |, $/g, '');
  }
  return { name, address: address.replace(/\.\s*,/g, ',').replace(/\.$/, '') };
}

const MONTHS = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
const iso = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
export function endDate(text, publishedAt = '') {
  const zh = text.match(/至\s*(20\d\d)年(\d{1,2})月(\d{1,2})日/);
  if (zh) return iso(zh[1], zh[2], zh[3]);
  const line = text.split('\n').join(' ');
  const hit = line.match(/(?:[📅📆🗓]\uFE0F?|\buntil\b|\btill\b|\bnow until\b|\d\s?[-–]\s?\d{1,2}\s?[A-Za-z]{3})[^📍⏰🕰]*/u);
  if (!hit || /\b(?:start\w*|from|opening)\b/i.test(hit[0]) && !/[-–]|until|till/.test(hit[0])) return null;
  const dates = [...line.slice(hit.index).matchAll(/(\d{1,2})(?:st|nd|rd|th)?\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?,?\s*(20\d\d)?/gi)];
  if (!dates.length) return null;
  const [, d, mon, y] = dates.at(-1);
  const m = MONTHS.indexOf(mon.toLowerCase()) + 1;
  if (+d < 1 || +d > 31) return null;
  const pub = new Date(publishedAt || Date.now());
  let year = +y || pub.getUTCFullYear();
  if (!y && m < pub.getUTCMonth() - 1) year++;
  return iso(year, m, +d);
}

const FOOD = /nasi|mee\b|mi goreng|laksa|noodle|ramen|rice|burger|chicken|ayam|beef|steak|lamb|kambing|pork|duck|fish|ikan|seafood|sushi|satay|roti|chapati|naan|kunafa|cake|kek\b|bak(?:ery|es?|ing)|pastr|bun\b|buns|bread|shiopan|donut|donat|gebu|pretzel|croissant|waffle|pancake|cookie|dessert|mochi|cendol|ice ?cream|gelato|froyo|yo-?chi|yogurt|bingsu|chocolate|coffee|kopi|caf[eé]|tea\b|teh\b|boba|milo|matcha|soya|drink|juice|laicikang|buffet|hot ?pot|shabu|izakaya|restaurant|restoran|warung|gerai|kitchen|eat\b|food\b|makan|brunch|breakfast|lunch|dinner|dim ?sum|tauhu|tofu|goreng|keropok|cakoi|corn|potato|cheez|lasagna|pizza|pasta|sandwich|kebab|shawarma|arabic|middle-eastern|gimbap|korean|japanese food|nyonya|halal|oden|curry|kari|briyani|biryani|tomyam|dumpling|pau\b|kuih|koci|quesillo|butod|bistro|brasserie|p[âa]tisserie|wellington|koay teow|菜|餐|饭|面\b|茶|烧卖|鸡|海鲜|火锅|美食/i;
const NOT_FOOD = /museum|librar|book|warehouse sale|sale\b|bowling|karaoke|k房|wedding|skating|drone|exhibition|\bpark\b|bridge|observation|\bzoo\b|popcorn bucket|cosmetic|k-pop|k-beauty|smiski|candle|fireworks|countdown|glamping|football|car gathering|card\b|wonderland|christmas skating|snowfall|photo|pop-?up|厨房用品|亲子|library|luge|observation|capsule/i;
export function isFood(text) {
  const t = clean(text);
  if (NOT_FOOD.test(t) && !/restaurant|restoran|caf[eé]\b|buffet|nasi|warung/i.test(t)) return false;
  return FOOD.test(t) || !NOT_FOOD.test(t);
}

export function headline(title) {
  let t = clean(title.split(/📍|⏰|🕰|📅|📆|🗓|📞/u)[0].replace(/\n/g, ' ')).replace(/#\S+/g, '');
  return trimPunct(t).replace(/\s+([!?,.])/g, '$1');
}

const hoursOf = text => {
  const m = text.match(/[⏰🕰]\uFE0F?\s*([^\n📍📅📆🗓📞#]{3,80})/u);
  return m ? trimPunct(clean(m[1])) : null;
};

/** Returns [{name, address, raw, vague}] plus facts shared by the video. */
export function parseVideo({ title = '', description = '', publishedAt = '' }) {
  title = title.replace(/\r\n?/g, '\n'); description = description.replace(/\r\n?/g, '\n');
  const both = title + '\n\n' + description;
  const found = [];
  for (const [src, text] of [['d', description], ['t', title]]) {
    for (const raw of pins(text)) {
      if (CHAIN.test(raw)) continue;
      const p = { ...splitPlace(raw), raw };
      const key = norm(p.name || p.address);
      if (!key) continue;
      // The description usually repeats the title's pin with a fuller address.
      if (src === 't' && found.length && found.some(f => { const k = norm(f.raw); return k.includes(key) || key.includes(norm(f.name || f.address)); })) continue;
      found.push(p);
    }
  }
  let vague = false;
  if (!found.length && !CHAIN.test(title) && !PIN.test(title)) {
    // "... @ Coffee Bean, Ampang Point!" or "Must-try cafe in JB!"
    const at = clean(title).match(/@\s?([^!?|]{3,60})/);
    const where = clean(title).match(/\b(?:in|at)\s+((?:[A-Z][\w’']*|\d\w*)(?:\s+[A-Z\d][\w’']*){0,4})/);
    if (at) found.push({ ...splitPlace(at[1]), raw: at[1].trim() });
    else if (where) found.push({ name: '', address: where[1], raw: where[1] });
    vague = true;
  }
  const price = both.match(/\bRM ?\d+(?:\.\d{1,2})?/i);
  return {
    places: found.map(p => ({ ...p, vague })),
    title: headline(title) || null,
    food: isFood(title + ' ' + description.slice(0, 200)),
    price: price ? price[0].toUpperCase().replace(' ', '') : null,
    hours: hoursOf(both),
    ends: endDate(both, publishedAt),
    halal: /\bnon[- ]?halal\b/i.test(both) ? 'no' : /\bhalal[- ]?certified\b|\bhalal cert/i.test(both) ? 'yes' : null,
  };
}
