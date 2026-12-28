// One-off: works out where each first half of a postcode (such as BS1) is, by averaging the schools in it. Run: node outcodes.mjs
import { readFile, writeFile } from 'node:fs/promises'; import { csv } from './collect.mjs';
const d = JSON.parse(JSON.stringify(await (await fetch('https://www.gov.uk/api/content/government/statistical-data-sets/monthly-management-information-ofsteds-school-inspections-outcomes')).json()));
const link = JSON.stringify(d).match(/https:\/\/assets[^"\\\s]+?latest_inspections_as_at_[^"\\\s]+?\.csv/)[0], rows = csv(await (await fetch(link)).text());
const hi = rows.findIndex(r => r.includes('URN')), k = rows[hi].indexOf('Postcode'), codes = [...new Set(rows.slice(hi + 1).map(r => r[k]).filter(x => /^[A-Z]/.test(x || '') && x !== 'NULL'))], sum = {}, todo = [];
for (let i = 0; i < codes.length; i += 100) todo.push(codes.slice(i, i + 100));
await Promise.all([1, 2, 3, 4].map(async () => { for (let b; (b = todo.shift());) { const r = await (await fetch('https://api.postcodes.io/postcodes?filter=outcode,latitude,longitude', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ postcodes: b }) })).json(); for (const x of r.result) if (x.result?.latitude != null) { const s = sum[x.result.outcode] ??= [0, 0, 0]; s[0] += x.result.longitude; s[1] += x.result.latitude; s[2]++; } } }));
const file = new URL('./site/outcodes.json', import.meta.url), old = JSON.parse(await readFile(file, 'utf8'));
for (const [o, [x, y, n]] of Object.entries(sum)) old[o] = [+(x / n).toFixed(3), +(y / n).toFixed(3)];
// Some city-centre areas have no schools, so ask for those directly.
const gaps = [], areas = {}; for (const o of Object.keys(old)) { const m = /^([A-Z]+)(\d+)/.exec(o); areas[m[1]] = Math.max(areas[m[1]] || 0, +m[2]); }
for (const [a, n] of Object.entries(areas)) for (let i = 1; i <= n + 2; i++) if (!old[a + i]) gaps.push(a + i);
for (const a of ['EC1', 'EC2', 'EC3', 'EC4', 'WC1', 'WC2', 'SW1', 'W1', 'SE1', 'N1', 'E1', 'NW1']) for (const c of 'ABCDEFGHJKLMNPRSTUVWXY') if (!old[a + c]) gaps.push(a + c);
await Promise.all(Array.from({ length: 8 }, async () => { for (let o; (o = gaps.shift());) { const r = await fetch('https://api.postcodes.io/outcodes/' + o); if (r.ok) { const x = (await r.json()).result; if (x?.latitude) old[o] = [+x.longitude.toFixed(3), +x.latitude.toFixed(3)]; } } }));
await writeFile(file, JSON.stringify(old)); console.log(codes.length, 'schools,', Object.keys(old).length, 'areas', old.BS1, old.M1, old.SW1A, old.LS1);
