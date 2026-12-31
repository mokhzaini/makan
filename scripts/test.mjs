// node scripts/test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseVideo, endDate } from './parse.mjs';
import { indexAreas, findArea, locate } from './places.mjs';
const index = indexAreas(JSON.parse(fs.readFileSync(new URL('../site/data/areas.json', import.meta.url))));
const p = (title, description = '') => parseVideo({ title, description, publishedAt: '2026-12-20' });
const first = (t, d) => { const { name, address } = p(t, d).places[0]; return [name, address]; };

assert.deepEqual(first('RM10 Nasi!📍 Nasi Kandar Captain, 66, Jalan SS 2/66, Petaling Jaya ⏰ Open 24/7'), ['Nasi Kandar Captain', '66, Jalan SS 2/66, Petaling Jaya']);
assert.deepEqual(first('Milo!📍 15, Jalan Pjs 2/3, PJ⏰ 1PM – 7PM'), ['', '15, Jalan Pjs 2/3, PJ']);
assert.deepEqual(first('Must-try Korean Cafe in JB!', '(Halal Certified)\n📍Yeon Cafe\n12, Jalan Perang, Taman Pelangi, 80400 Johor Bahru'), ['Yeon Cafe', '12, Jalan Perang, Taman Pelangi, 80400 Johor Bahru']);
assert.equal(p('Curry Rice 📍1 Utama📍The Gardens Mall').places.length, 2);
assert.equal(p('KFC Nasi Jimat‼️📍Available at all KFC outlets').places.length, 0);
assert.equal(p('RM6 Rice📍Jalan PJS 2c/22⏰10.45pm - 2.30pm (Mon off)').hours, '10.45pm - 2.30pm (Mon off)');
assert.equal(p('RM54 cendol 📍X').price, 'RM54');
assert.equal(p('x 📍Foods Punch, The Starling, PJ [non halal]').halal, 'no');
assert.equal(p('Must-try cafe', '(Halal Certified)').halal, 'yes');
assert.equal(endDate('🗓️ 29 Dec – 7 Jan 2027', '2026-12-29'), '2027-01-07');
assert.equal(endDate('📅 优惠至 2027年1月3日'), '2027-01-03');
assert.equal(endDate('🗓️ starting from 25 Dec 2026'), null);
assert.equal(p('4 Million Books From RM3! 📍 Sunway Pyramid').food, false);
assert.equal(p('RM1 Nasi Lemak 📍Shah Alam').food, true);

assert.equal(findArea('Jalan Klang Lama, Kuala Lumpur', index).area.name, 'Kuala Lumpur');      // a street, not the city
assert.equal(findArea('Taman Pelangi, 80400 Johor Bahru', index).area.name, 'Taman Pelangi');
assert.equal(findArea('The Exchange TRX (L2.62.0)', index).area.kind, 'mall');
const at = (place, cache) => locate({ vague: false, ...place }, '', index, cache);
const lk = r => ({ d: '2026-01-01', r });
// Right name, wrong side of town: the street wins.
assert.equal(at({ name: 'Mamam Place', address: 'Lorong Raja Bot, Chow Kit, KL' }, { 'mamam place, kuala lumpur': lk([[3.14556, 101.70961, 'restaurant', 'Mamam Place']]), 'lorong raja bot, chow kit': lk([[3.16468, 101.70057, 'unclassified', 'Lorong Raja Bot']]) }).how, 'street');
// A namesake in another state is refused.
assert.equal(at({ name: 'Ding Dang', address: 'Kepong Kuala Lumpur' }, { 'ding dang, kuala lumpur': lk([[5.4, 100.3, 'shop', 'Ding Dang']]) }).how, 'area');
// A chain with branches everywhere is not pinned to a random one.
const scoops = lk([[3.13, 101.67, 'amenity', 'Inside Scoop'], [5.41, 100.33, 'amenity', 'Inside Scoop']]);
assert.equal(at({ name: 'Inside Scoop', address: '' }, { 'inside scoop': scoops }).how, null);
assert.equal(at({ name: 'Xiamen University Malaysia', address: '' }, { 'xiamen university malaysia': lk([[2.83, 101.7, 'amenity', 'Xiamen University Malaysia']]) }).how, 'exact');
// A known street is used even while the shop's name is still waiting for its lookup.
assert.equal(at({ name: 'Kedai X', address: 'Jalan SS 2/66, Petaling Jaya' }, { 'jalan ss 2/66, petaling jaya': lk([[3.1197, 101.6204, 'street', 'Jalan SS 2/66']]) }).how, 'street');
console.log('All checks passed');
