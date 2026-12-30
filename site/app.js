'use strict';
{
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const norm = s => String(s).normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/['’]s\b/g, '').replace(/['’`]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('makan.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('makan.' + k, JSON.stringify(v)); } catch { /* private mode */ } } };
const km = (a, b) => { const r = Math.PI / 180, x = (b[1] - a[1]) * r * Math.cos((a[0] + b[0]) / 2 * r), y = (b[0] - a[0]) * r; return Math.hypot(x, y) * 6371; };
const now = new Date(), today = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(n => String(n).padStart(2, '0')).join('-');
const day = d => new Date(d + 'T12:00').toLocaleDateString('en-MY', { day: 'numeric', month: 'short', year: 'numeric' });
const RADII = [2, 5, 10, 25, 0], PAGE = 40;

let areas = [], places = [], meta = {}, shown = PAGE, picked = null;
const state = { at: null, name: '', text: '', km: store.get('km', 10), food: store.get('food', true) };

// ---------- map ----------
const map = L.map('map', { zoomControl: false, attributionControl: true }).setView([3.12, 101.65], 11);
map.attributionControl.setPrefix(false);
L.control.zoom({ position: 'bottomright' }).addTo(map);
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(map);
const group = L.markerClusterGroup({ showCoverageOnHover: false, maxClusterRadius: 44, spiderLegPolylineOptions: { weight: 2, color: '#1a1305' },
  iconCreateFunction: c => L.divIcon({ className: '', html: `<span class="group">${c.getChildCount()}</span>`, iconSize: [38, 38] }) }).addTo(map);
const here = L.layerGroup().addTo(map);
const icon = (p, on) => L.divIcon({ className: '', html: `<span class="pin${rough(p) ? ' about' : ''}${on ? ' on' : ''}"></span>`, iconSize: [26, 26], iconAnchor: [13, 31], popupAnchor: [0, -28] });
new ResizeObserver(() => map.invalidateSize()).observe($('map'));

// ---------- words ----------
const title = p => p.n || p.v[0].t;
const where = p => p.a && norm(p.a) !== norm(p.r || '') ? p.a : p.r || '';
const about = p => ({ street: 'Pin shows the street, not the exact stall', road: 'Somewhere along this road', near: 'Pin shows the landmark nearby', mall: `Inside or beside ${p.r}`, area: `Somewhere in ${p.r}. Tap Directions to search for it` })[p.how] || '';
const gmaps = p => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent([p.n, p.a || p.r, p.a && !norm(p.a).includes(norm(p.r)) ? p.r : ''].filter(Boolean).join(', ') || title(p));
const rough = p => p.how === 'area' || p.how === 'road';
const dist = (d, p) => p && rough(p) ? '~' + Math.max(1, Math.round(d)) + ' km' : d < 0.95 ? Math.max(50, Math.round(d * 20) * 50) + ' m' : (d < 10 ? d.toFixed(1) : Math.round(d)) + ' km';

function matches() {
  const want = norm(state.text).split(' ').filter(Boolean);
  return places.filter(p => (!state.food || p.f) && (p.f || !p.over) && want.every(w => p.key.includes(w)));
}

function card(p) {
  const v = p.v[0], d = state.at && p.at && p.how !== 'city' ? km(state.at, p.at) : null;
  const bits = [p.v.find(x => x.p)?.p && `<span class="tag">${esc(p.v.find(x => x.p).p)}</span>`, p.h && esc(p.h)].filter(Boolean).join(' · ');
  const tags = [p.hl === 'yes' && 'Halal-certified, says the video', p.hl === 'no' && 'Non-halal', v.e && (v.e < today ? 'Offer ended ' : 'Until ') + day(v.e), v.d && 'Video from ' + day(v.d)].filter(Boolean).join(' · ');
  return `<li class="place${p === picked ? ' on' : ''}" data-i="${p.i}">
<a class="thumb" href="https://www.youtube.com/shorts/${esc(v.id)}" target="_blank" rel="noopener" tabindex="-1" aria-hidden="true"><img loading="lazy" alt="" src="https://i.ytimg.com/vi/${esc(v.id)}/hqdefault.jpg"></a>
<h3>${p.at && p.how !== 'city' ? `<button type="button" data-go>${esc(title(p))}</button>` : esc(title(p))}</h3>${d == null ? '<span></span>' : `<span class="dist">${dist(d, p)}</span>`}
<div class="info">${p.n ? `<p>${esc(v.t)}</p>` : ''}${bits ? `<p>${bits}</p>` : ''}<p class="dim">${esc(where(p))}</p>${about(p) && p.how !== 'mall' ? `<p class="dim">${esc(about(p))}</p>` : ''}${tags ? `<p class="dim">${esc(tags)}</p>` : ''}</div>
<div class="acts"><a href="${esc(gmaps(p))}" target="_blank" rel="noopener">Directions</a>${p.v.slice(0, 3).map((x, i) => `<a href="https://www.youtube.com/shorts/${esc(x.id)}" target="_blank" rel="noopener">${i ? 'Video ' + (i + 1) : 'Watch video'}</a>`).join('')}</div></li>`;
}

function draw({ fit = false } = {}) {
  const all = matches(), pinned = all.filter(p => p.at && p.how !== 'city');
  let list = pinned, loose = all.filter(p => !p.at || p.how === 'city');
  let head = '', sub = '';
  const what = state.text ? `“${state.text}”` : state.food ? 'food spots' : 'places';
  if (state.at) {
    list = pinned.map(p => [Math.max(km(state.at, p.at), rough(p) ? 1 : 0), p]).sort((a, b) => a[0] - b[0]);
    const inside = state.km ? list.filter(x => x[0] <= state.km) : list;
    // City-only places are useful when you are in that city, but have no distance.
    loose = loose.filter(p => p.at && km(state.at, p.at) < Math.max(state.km || 40, 15));
    head = `${inside.length} ${inside.length === 1 && !state.text ? what.slice(0, -1) : what} ${state.km ? `within ${state.km} km of` : 'near'} ${state.name}`;
    if (!inside.length && list.length) { sub = `Nearest is ${dist(...list[0])} away. <button type="button" data-any>Show it</button>`; }
    list = inside.map(x => x[1]);
  } else if (state.text) { head = `${all.length} ${all.length === 1 ? 'match' : 'matches'} for ${what}`; sub = 'Tap Near me to sort these by distance.'; }
  else { head = 'Newest from the videos'; sub = 'Tap Near me, or type where you are, to see what is close.'; }
  if (state.text) sub += ` <button type="button" data-clear>Clear search</button>`;
  $('status').innerHTML = esc(head) + (sub ? `<small>${sub}</small>` : '');

  const part = list.slice(0, shown);
  const looseHead = state.at ? 'Also around here, exact spot unknown' : 'Exact spot unknown';
  const rest = list.length <= shown ? loose.slice(0, shown) : [];
  $('list').innerHTML = part.map(card).join('') + (rest.length ? `<li><h2>${looseHead}<small>The video names only the city or the shop. Directions searches Google Maps for it.</small></h2></li>` + rest.map(card).join('') : '');
  $('more').hidden = list.length <= shown && loose.length <= shown;

  group.clearLayers();
  group.addLayers(pinned.map(p => p.m || (p.m = L.marker(p.at, { icon: icon(p), title: title(p), alt: title(p) }).on('click', () => pick(p, true)))));
  here.clearLayers();
  if (state.at) {
    if (state.km) L.circle(state.at, { radius: state.km * 1000, color: '#1463d6', weight: 1.5, fillOpacity: .05, interactive: false }).addTo(here);
    L.marker(state.at, { icon: L.divIcon({ className: '', html: '<span class="here"></span>', iconSize: [20, 20] }), interactive: false, zIndexOffset: 900 }).addTo(here);
  }
  if (fit) {
    if (state.at) { const near = list.slice(0, 12).map(p => p.at); map.fitBounds(L.latLngBounds([state.at, ...near]).pad(.12), { maxZoom: 15, animate: false }); if (!near.length) map.setView(state.at, 12); }
    else if (state.text && pinned.length) map.fitBounds(L.latLngBounds(pinned.map(p => p.at)).pad(.15), { maxZoom: 15, animate: false });
  }
}

function pick(p, fromMap) {
  if (picked?.m) picked.m.setIcon(icon(picked));
  document.querySelector('.place.on')?.classList.remove('on');
  picked = p; p.m.setIcon(icon(p, true));
  const li = document.querySelector(`.place[data-i="${p.i}"]`);
  li?.classList.add('on');
  if (fromMap) li?.scrollIntoView({ block: 'nearest' });
  const pop = () => p.m.bindPopup(`<b>${esc(title(p))}</b>${esc(p.n ? p.v[0].t : where(p))}<br><a href="${esc(gmaps(p))}" target="_blank" rel="noopener">Directions</a> · <a href="https://www.youtube.com/shorts/${esc(p.v[0].id)}" target="_blank" rel="noopener">Watch video</a>`, { maxWidth: 240 }).openPopup();
  fromMap ? pop() : group.zoomToShowLayer(p.m, pop);
}

// ---------- where you are ----------
function setPlace(at, name, keepText) {
  state.at = at; state.name = name; if (!keepText) state.text = '';
  shown = PAGE; $('hints').hidden = true; $('results').scrollTop = 0;
  store.set('last', { at, name });
  draw({ fit: true });
}
const say = (msg, small = '') => { $('status').innerHTML = esc(msg) + (small ? `<small>${esc(small)}</small>` : ''); };

$('me').onclick = () => {
  if (!navigator.geolocation) return say('This browser cannot share your location', 'Type your area or a nearby mall instead.');
  $('me').setAttribute('aria-busy', 'true'); say('Finding you…');
  navigator.geolocation.getCurrentPosition(p => {
    $('me').removeAttribute('aria-busy'); $('q').value = '';
    setPlace([p.coords.latitude, p.coords.longitude], 'you');
  }, e => {
    $('me').removeAttribute('aria-busy'); draw();
    say(e.code === 1 ? 'Location is blocked for this site' : 'Could not find your location', e.code === 1 ? 'Allow location in your browser settings, or type your area.' : 'Check that location is on, or type your area.');
  }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 });
};

async function findOnMap(q) {
  say(`Looking up “${q}”…`); $('hints').hidden = true;
  try {
    const r = await fetch('https://nominatim.openstreetmap.org/search?' + new URLSearchParams({ q, format: 'jsonv2', limit: 1, countrycodes: 'my,sg' }));
    if (!r.ok) throw 0;
    const [x] = await r.json();
    if (x) return setPlace([+x.lat, +x.lon], x.name || q);
    draw(); say(`Could not find “${q}”`, 'Try a nearby town, neighbourhood or mall.');
  } catch { draw(); say('Could not reach the map search', 'Check your connection, or pick one of the suggested areas.'); }
}

// ---------- search box ----------
let hints = [], cur = -1;
function areaHits(t) {
  return areas.filter(a => a.keys.some(k => k.startsWith(t) || k.includes(' ' + t)))
    .sort((a, b) => b.keys.some(k => k === t) - a.keys.some(k => k === t) || b.keys.some(k => k.startsWith(t)) - a.keys.some(k => k.startsWith(t)) || a.name.length - b.name.length);
}
function suggest() {
  const raw = $('q').value.trim(), t = norm(raw);
  if (t.length < 2) { $('hints').hidden = true; return; }
  const n = places.filter(p => t.split(' ').every(w => p.key.includes(w)) && (!state.food || p.f)).length;
  hints = [
    ...areaHits(t).slice(0, 5).map(a => ({ label: a.name, note: 'Near here', run: () => { $('q').value = a.name; setPlace(a.at, a.name); } })),
    ...(n ? [{ label: `“${raw}” in food and shop names`, note: String(n), run: () => search(raw) }] : []),
    { label: `Find “${raw}” on the map`, note: 'Address or street', run: () => findOnMap(raw) },
  ];
  cur = -1;
  $('hints').innerHTML = hints.map((h, i) => `<button type="button" data-h="${i}">${esc(h.label)}<span>${esc(h.note)}</span></button>`).join('');
  $('hints').hidden = false;
}
function search(raw) { state.text = raw; shown = PAGE; $('hints').hidden = true; $('results').scrollTop = 0; if (state.at && state.km) setKm(0, true); draw({ fit: true }); }
$('q').oninput = suggest;
$('q').onfocus = suggest;
$('q').onkeydown = e => {
  if (e.key === 'Escape') $('hints').hidden = true;
  if (!/^Arrow(Up|Down)$/.test(e.key) || $('hints').hidden) return;
  e.preventDefault(); cur = (cur + (e.key === 'ArrowDown' ? 1 : -1) + hints.length) % hints.length;
  [...$('hints').children].forEach((b, i) => b.classList.toggle('on', i === cur));
};
$('hints').onclick = e => { const b = e.target.closest('[data-h]'); if (b) { hints[b.dataset.h].run(); $('q').blur(); } };
$('form').onsubmit = e => {
  e.preventDefault();
  const raw = $('q').value.trim(), t = norm(raw); if (!t) return;
  $('q').blur();
  if (cur >= 0 && hints[cur]) return hints[cur].run();
  const exact = areaHits(t).find(a => a.keys.some(k => k === t || k.startsWith(t)));
  if (exact) { $('q').value = exact.name; return setPlace(exact.at, exact.name); }
  if (places.some(p => t.split(' ').every(w => p.key.includes(w)))) return search(raw);
  findOnMap(raw);
};
document.addEventListener('pointerdown', e => { if (!e.target.closest('#form')) $('hints').hidden = true; });

// ---------- controls ----------
function setKm(k, quiet) { state.km = k; if (!quiet) store.set('km', k); [...$('radius').children].forEach(b => b.setAttribute('aria-pressed', +b.dataset.k === k)); }
$('radius').innerHTML = RADII.map(k => `<button type="button" data-k="${k}">${k ? k + ' km' : 'Any'}</button>`).join('');
setKm(state.km);
$('radius').onclick = e => { const b = e.target.closest('button'); if (!b) return; setKm(+b.dataset.k); shown = PAGE; draw({ fit: true }); if (!state.at) say('Where are you?', 'Tap Near me, or type your area, and the distance will apply.'); };
$('food').checked = state.food;
$('food').onchange = e => { state.food = e.target.checked; store.set('food', state.food); draw(); };
$('more').onclick = () => { shown += PAGE; draw(); };
$('grow').onclick = () => { const big = $('app').classList.toggle('big'); $('grow').textContent = big ? 'Show list' : 'Bigger map'; $('grow').setAttribute('aria-pressed', big); };
$('list').onclick = e => { if (e.target.closest('[data-go]')) pick(places[e.target.closest('.place').dataset.i], false); };
$('status').onclick = e => {
  if (e.target.closest('[data-clear]')) { state.text = ''; $('q').value = ''; setKm(store.get('km', 10)); draw({ fit: true }); }
  if (e.target.closest('[data-any]')) { setKm(0, true); draw({ fit: true }); }
};
let prompt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); prompt = e; $('install').hidden = false; });
$('install').onclick = async () => { prompt?.prompt(); $('install').hidden = true; };

// ---------- start ----------
async function start() {
  say('Loading places…');
  try {
    const get = async u => { const r = await fetch(u); if (!r.ok) throw 0; return r.json(); };
    [areas, meta] = await Promise.all([get('data/areas.json'), get('data/places.json')]);
  } catch { return say('Could not load the places', 'Check your connection and reload.'); }
  areas.forEach(a => { a.keys = [a.name, ...(a.alias || [])].map(norm); });
  for (const [k, n] of [['kl', 'Kuala Lumpur'], ['pj', 'Petaling Jaya'], ['jb', 'Johor Bahru'], ['kk', 'Kota Kinabalu'], ['ttdi', 'Taman Tun Dr Ismail'], ['penang', 'George Town'], ['damansara', 'Damansara Uptown']]) areas.find(a => a.name === n)?.keys.push(k);
  places = meta.places;
  places.forEach((p, i) => { p.i = i; p.over = p.v.every(x => x.e && x.e < today); p.key = norm([p.n, p.a, p.r, ...p.v.map(x => x.t)].join(' ')); });
  $('foot').innerHTML = `${meta.full ? `${meta.videos.toLocaleString()} videos read` : 'Starter list from a few recent videos'}, updated ${esc(day(meta.updated.slice(0, 10)))}. Unofficial: places come from <a href="https://www.youtube.com/@bestfoodmy" target="_blank" rel="noopener">Best Food Malaysia</a> on YouTube. Shops move and close, so check before a long drive.${meta.geoapify ? ' Powered by <a href="https://www.geoapify.com/" target="_blank" rel="noopener">Geoapify</a>.' : ''}`;
  const last = store.get('last');
  if (last?.at && last.name !== 'you') { state.at = last.at; state.name = last.name; }
  draw({ fit: true });
}
start();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
}
