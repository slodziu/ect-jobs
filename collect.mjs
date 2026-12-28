// Builds site/jobs.json from two government sources: the Teaching Vacancies feed and Ofsted's monthly file.
// Run: node collect.mjs            (needs Node 20+, nothing to install)
// Set FIXTURES=<folder> to read saved copies instead of the internet (used by test.mjs).
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FEED = 'https://teaching-vacancies.service.gov.uk/api/v1/jobs.json';
const SITEMAP = 'https://teaching-vacancies.service.gov.uk/sitemap.xml';
const OFSTED_PAGE = 'https://www.gov.uk/api/content/government/statistical-data-sets/monthly-management-information-ofsteds-school-inspections-outcomes';
const POSTCODES = 'https://api.postcodes.io/postcodes';

// ---------- reading the advert ----------
export const plain = s => String(s ?? '')
  .replace(/<\s*(br|\/p|\/li|\/h\d|\/div)[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;|\u00a0/g, ' ').replace(/&amp;/g, '&').replace(/&(rsquo|lsquo|#39|apos);/g, "'").replace(/&(quot|ldquo|rdquo);/g, '"')
  .replace(/&(ndash|mdash);/g, '-').replace(/&pound;/g, '£').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
  .replace(/[ \t\r]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{2,}/g, '\n').trim();

// Order matters only for display. Each pattern is tried on the job title first.
export const SUBJECTS = {
  'Art and design': /\bart\b(?! of)(?<!the[- ]art)|\bfine art|photography|\btextiles\b/i,
  'Biology': /\bbiolog/i,
  'Business': /\bbusiness\b/i,
  'Chemistry': /\bchemis/i,
  'Citizenship': /\bcitizenship\b/i,
  'Classics': /\bclassics\b|\bclassical civ|\blatin\b/i,
  'Computing': /\bcomput(?:ing|er science)|\bICT\b|information technology|\bdigital technolog/i,
  'Dance': /\bdance\b/i,
  'Design and technology': /\bdesign (?:(?:and|&|\+) )?tech|\bteacher of technology|\bD ?& ?T\b|\bDT\b|product design|\bengineering\b|resistant materials/i,
  'Drama': /\bdrama\b|performing arts|theatre studies/i,
  'Economics': /\beconomics\b(?<!home economics)/i,
  'English': /\benglish\b(?! as| language support)|\bliteracy\b/i,
  'Food technology': /\bfood\b|home economics|hospitality/i,
  'Geography': /\bgeograph|\bhumanities\b/i,
  'Health and social care': /health (?:and|&) social|child development/i,
  'History': /\bhistory\b(?<!art history)|\bhumanities\b/i,
  'Languages': /\bMFL\b|modern (?:foreign )?languages?|\bfrench\b|\bgerman\b|\bspanish\b|\bmandarin\b|\bitalian\b|\blanguages\b/i,
  'Maths': /\bmaths?\b|\bmathematics\b|\bnumeracy\b/i,
  'Media studies': /\bmedia\b|\bfilm studies/i,
  'Music': /\bmusic\b/i,
  'Physical education': /\bPE\b|physical education|\bsports?\b/i,
  'Physics': /\bphysics\b/i,
  'Psychology': /\bpsycholog(?!ist)/i,
  'Religious education': /\bR\.?E\.?\b(?!-)|\bRS\b|[Rr]eligious ([Ee]ducation|[Ss]tudies)|\b[Pp]hilosophy\b|\b[Tt]heology\b/,
  'Science': /\bsciences?\b(?<!computer sciences?)(?<!social sciences?)(?<!sports? sciences?)/i,
  'SEND': /\bSEND?\b|\bSEMH\b|special (?:educational )?needs|\bautis|\bASC\b|\bSLD\b/,
  'Sociology': /\bsociolog|social sciences?/i,
};
const PRIMARY = /\bprimary\b|\bEYFS\b|\bearly years\b|\breception\b|\bnursery\b|\bKS ?[12]\b|key stage (?:1|2|one|two)\b|\byear (?:[1-6]|one|two|three|four|five|six)\b(?! ?0)/i;
export const subjectsOf = (title, text) => {
  const t = title.replace(/\bEnglish as an additional.*/i, '');
  const found = Object.entries(SUBJECTS).filter(([, r]) => r.test(t)).map(([k]) => k);
  if (found.length) return { subjects: found, from: 'title' };
  // Fall back to phrases that name the post itself, never to a passing mention.
  const m = [...text.matchAll(/\b(?:teacher|lecturer|teach)\s+(?:of\s+)?([^.\n]{3,60})/gi)].slice(0, 6).map(x => x[1].split(/\b(?:to|who|with|for|at|from|in)\b/)[0]).join(' | ');
  return { subjects: Object.entries(SUBJECTS).filter(([, r]) => r.test(m)).map(([k]) => k), from: 'text' };
};

const sentence = (text, i) => {
  const a = Math.max(text.lastIndexOf('\n', i - 1), text.lastIndexOf('. ', i - 1) + 1, text.lastIndexOf('! ', i - 1) + 1, 0);
  const ends = ['\n', '. ', '! '].map(e => text.indexOf(e, i)).filter(x => x >= 0);
  const s = text.slice(a, ends.length ? Math.min(...ends) + 1 : undefined).trim();
  return s.length > 220 ? '…' + text.slice(Math.max(a, i - 90), i + 110).trim() + '…' : s;
};
const ECT = /\bECTs?\b|\bNQTs?\b|\bearly careers? teachers?|\bnewly[- ]qualified/gi;
export const ectOf = (title, text) => {
  const all = title + '\n' + text, hits = [...all.matchAll(ECT)].map(m => sentence(all, m.index));
  const no = hits.find(s => /unable to (?:offer|support|accept|provide|consider)|completed (?:their|your|an?)? ?ECT/i.test(s) || !/\b(?:if|whether) you/i.test(s) && /\b(?:not|isn't|unsuitable|unable|cannot|can't)\b[^.]{0,40}(?:suitable|appropriate|open|accept|consider|ECT|NQT|early career|newly)/i.test(s) && !/not (?:only|just|essential|limited)/i.test(s));
  if (no) return { ect: 'no', ectQuote: no };
  const either = /experienced[^.]{0,60}\b(?:or|and)\b[^.]{0,40}(?:early career|newly|ECT|NQT)|(?:early career|newly[- ]qualified|ECT|NQT)[^.]{0,40}\b(?:or|and)\b[^.]{0,40}experienced/i;
  const good = /welcom|suitable|suit\b|consider|encourag|open to|appl(?:y|ications)|ideal|whether|opportunit|invite|\bor\b|looking for|seek/i;
  const support = /mentor|induction|programme|support|training|lead\b|responsib/i;
  const yes = hits.find(s => either.test(s) || good.test(s) && !(support.test(s) && !/welcom|suitable|encourag|whether|open to|consider|appl/i.test(s)));
  if (yes || /\bECTs?\b/.test(title)) return { ect: 'yes', ectQuote: yes || title };
  if (hits.length) return { ect: 'mentions', ectQuote: hits[0] };
  const exp = /\b(?:must be|only) (?:an? )?experienced teacher|\bat least (?:two|three|2|3) years'? (?:of )?(?:teaching )?experience/i.exec(all);
  return exp ? { ect: 'no', ectQuote: sentence(all, exp.index) } : { ect: '', ectQuote: '' };
};

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const MON = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
export const startOf = (title, text, posted) => {
  const all = title + '\n' + text, year = +posted.slice(0, 4), month = +posted.slice(5, 7);
  const out = (m, y) => {
    y = y ? (y < 100 ? 2000 + y : y) : (m + 1 >= month ? year : year + 1);
    return y < year || y > year + 2 || y === year && m + 1 < month ? null : `${y}-${String(m + 1).padStart(2, '0')}`;
  };
  const cue = '(?:start(?:ing|s)?(?: date)?|commenc(?:ing|es?)(?: date)?|required(?: from| for)?|to begin|beginning|with effect from|join us(?: in| from)?|(?:available|needed) from|effective)';
  const r = new RegExp(`${cue}[^\\n.]{0,35}?\\b${MON}\\b,?\\s*(20\\d\\d|\\d\\d\\b)?`, 'i').exec(all) || new RegExp(`\\b(?:from|for|in)\\s+(?:a\\s+)?(?:\\d{1,2}(?:st|nd|rd|th)?\\s+)?(sept(?:ember)?|january|april)\\b,?\\s*(20\\d\\d)`, 'i').exec(all) || new RegExp(`${MON}\\s+(20\\d\\d)`, 'i').exec(title);
  if (r) { const m = MONTHS.findIndex(x => x.startsWith(r[1].toLowerCase().slice(0, 3))); const v = out(m, r[2] ? +r[2] : 0); if (v) return v; }
  const n = new RegExp(`${cue}[^\\n.]{0,35}?\\b(\\d{1,2})[/.](\\d{1,2})[/.](20\\d\\d|\\d\\d)\\b`, 'i').exec(all);
  if (n && +n[2] >= 1 && +n[2] <= 12) { const v = out(+n[2] - 1, +n[3]); if (v) return v; }
  const e = new RegExp(`${cue}[^\\n.]{0,25}?\\b(easter|summer term|spring term|autumn term)`, 'i').exec(all);
  if (e) { const v = out({ easter: 3, 'summer term': 3, 'spring term': 0, 'autumn term': 8 }[e[1].toLowerCase()], 0); if (v) return v; }
  return /\b(?:start|required)[^\n.]{0,25}(?:a\.?s\.?a\.?p|immediate|as soon as possible)|immediate start/i.test(all) ? 'asap' : '';
};
const alevelOf = text => /\bA[- ]?levels?\b|\bKS ?5\b|key stage (?:5|five)|\bpost[- ]?16\b|\bsixth[- ]form teaching/i.test(text);

// ---------- Ofsted ----------
export const csv = text => {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell.replace(/\r$/, '')); rows.push(row); }
  return rows;
};
const AREAS = ['Inclusion', 'Curriculum and teaching', 'Achievement', 'Attendance and behaviour', 'Personal development and wellbeing', 'Post-16 provision', 'Leadership and governance'];
const OLD = { 'Quality of education': 'Latest OEIF quality of education', 'Behaviour and attitudes': 'Latest OEIF behaviour and attitudes', 'Personal development': 'Latest OEIF personal development', 'Leadership': 'Latest OEIF effectiveness of leadership and management', 'Sixth form': 'Latest OEIF sixth form provision' };
const WORD = { 1: 'Outstanding', 2: 'Good', 3: 'Requires improvement', 4: 'Inadequate' };
const iso = s => { const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : /^\d{4}-\d\d-\d\d/.test(s) ? s.slice(0, 10) : ''; };
export const ofsted = text => {
  const rows = csv(text.replace(/^\uFEFF/, '')), hi = rows.findIndex(r => r.includes('URN')), head = rows[hi].map(h => h.trim());
  const at = n => { const i = head.indexOf(n); return i >= 0 ? i : head.findIndex(h => h.toLowerCase().startsWith(n.toLowerCase())); };
  const need = ['URN', 'School name', 'Sixth form', 'Postcode', 'Statutory highest age', 'Curriculum and teaching', 'Latest OEIF quality of education'];
  const lost = need.filter(n => at(n) < 0); if (lost.length) throw Error('Ofsted file has changed. Missing: ' + lost.join(', '));
  const m = new Map();
  for (const r of rows.slice(hi + 1)) {
    const g = n => { const v = (r[at(n)] ?? '').trim(); return /^(null|not applicable|does not apply|not judged|)$/i.test(v) ? '' : v; };
    if (!g('URN')) continue;
    const o = { name: g('School name'), pc: g('Postcode'), phase: g('Ofsted phase'), type: g('Type of education'), sixth: /^has a/i.test(g('Sixth form')) ? 'yes' : /does not have/i.test(g('Sixth form')) ? 'no' : '', low: +g('Statutory lowest age') || 0, high: +g('Statutory highest age') || 0, pupils: +g('Total number of pupils') || 0, trust: g('Multi-academy trust name'), faith: /^(none|unknown|)$/i.test(g('Designated religious character')) ? '' : g('Designated religious character'), region: g('Region'), la: g('Local authority'), link: `https://reports.ofsted.gov.uk/provider/ELS/${g('URN')}` }; // the file's own links go to an old address that browsers block
    let grades = AREAS.map(a => [a, g(a)]).filter(x => x[1]);
    if (grades.length) Object.assign(o, { grades, kind: 'card', date: iso(g('Inspection start date')) });
    else {
      grades = Object.entries(OLD).map(([k, n]) => [k, WORD[g(n)] || '']).filter(x => x[1]);
      if (grades.length) Object.assign(o, { grades, kind: 'old', date: iso(g('Inspection start date of latest OEIF graded inspection')) });
    }
    o.visit = iso(g('Date of latest ungraded inspection')); if (o.visit && o.date && o.visit < o.date) o.visit = '';
    o.concern = !!g('Most recent category of concern');
    m.set(g('URN'), o);
  }
  return m;
};

// ---------- one job ----------
const TEACHER = /teacher|teaching|\blecturer|\bECTs?\b|\btutor\b/i;
const NOT = /\bassistant\b(?!.*\bteacher of\b)|technician|\bHLTA\b|cover supervisor|instructor|\btutor\b|\bcoach\b|\bassessor\b|head ?teacher|\bprincipal\b|\bhead of\b|\bteacher in charge\b|\bdirector\b|subject lead(?:er)?\b|\bperi(?:patetic)?\b|driver|manager|co-?ordinator|therapist|\bintern\b|support worker|\bmentor\b|speculative|talent (?:pool|bank)|\bSENDCo\b|\blead\b(?!.*\bteacher of\b)|unqualified|\bsupply\b|\b(?:drum|guitar|piano|violin|vocal|brass|woodwind|strings?)\b/i;
export const wanted = v => {
  const t = plain(v.title), of = /\bteacher of\b/i.test(t) && !/head ?teacher|\bhead of\b|assistant head|\bsupply\b|speculative/i.test(t);
  if (v.occupationalCategory && v.occupationalCategory !== 'teacher') return false;
  return of || !NOT.test(t) && (TEACHER.test(t) || !!v.occupationalCategory && subjectsOf(t, '').subjects.length > 0);
};
// The advert's own page lists a few facts the feed leaves out. Its subject names are the government's, so match them to ours.
const OFFICIAL = { 'Art and design': 'Art and design', 'Business studies': 'Business', 'Economics and Business Studies': ['Business', 'Economics'], 'Computing': 'Computing', 'ICT': 'Computing', 'Design and technology': 'Design and technology', 'Engineering': 'Design and technology', 'Food technology': 'Food technology', 'Mathematics': 'Maths', 'Media studies': 'Media studies', 'Physical education': 'Physical education', 'Religious education': 'Religious education', 'Humanities': ['Geography', 'History'], 'Social sciences': 'Sociology', 'Social science': 'Sociology', 'French': 'Languages', 'German': 'Languages', 'Spanish': 'Languages', 'Mandarin': 'Languages', 'Languages': 'Languages', 'Philosophy': 'Religious education', 'Statistics': 'Maths' };
export const official = text => [...new Set((text || '').split(/,\s*/).flatMap(x => OFFICIAL[x] || (SUBJECTS[x] ? [x] : [])))];
export const facts = html => Object.fromEntries([...html.matchAll(/<dt[^>]*>([\s\S]*?)<\/dt>\s*<dd[^>]*>([\s\S]*?)<\/dd>/g)].map(m => [plain(m[1]).replace(/\s+/g, ' '), plain(m[2]).replace(/\s+/g, ' ')]).filter(x => /subject|key stage|visa|contract|start|early career|ECT/i.test(x[0])).map(([k, v]) => [k, v.slice(0, 200)]));
export const shape = (v, schools, page = {}) => {
  const org = v.hiringOrganization || {}, adr = v.jobLocation?.address || {}, title = plain(v.title).replace(/\s+/g, ' '), text = plain(v.description);
  const urn = String(org.identifier ?? ''), s = schools.get(urn), worked = subjectsOf(title, text), posted = String(v.datePosted || '').slice(0, 10);
  const primary = s && (s.high && s.high <= 13) || (!s || s.high > 13) && PRIMARY.test(title) || !s && /\b(?:primary|infant|junior|nursery)\b/i.test(org.name || '');
  const college = !primary && (/\blecturer\b/i.test(title) || !s && /\bcollege\b/i.test(org.name || '') && !/sixth form/i.test(org.name || ''));
  const special = /special|pupil referral|alternative/i.test(`${s?.phase} ${s?.type}`), named = official(page.Subject || page.Subjects);
  // Trust a subject in the title first, then the advert's own subject list, then the wording of the advert.
  let subjects = worked.from === 'title' ? worked.subjects : named.length ? named : primary ? [] : worked.subjects, guess = worked.from === 'text' && !named.length && subjects.length > 0;
  if (worked.from === 'title' && subjects.includes('Science')) subjects = [...new Set([...subjects, ...named.filter(x => ['Biology', 'Chemistry', 'Physics'].includes(x))])];
  if (!subjects.length && special) subjects = ['SEND'];
  const contract = page['Contract type'] || '', stages = page['Key stage'] || page['Key stages'] || '', visa = page['Visa sponsorship'] || '';
  const said = Object.entries(page).find(([k]) => /start/i.test(k))?.[1] || '';
  const types = [].concat(v.employmentType || []), url = String(v.url || '');
  const pay = plain(v.baseSalary?.value?.value).replace(/\s+/g, ' ');
  return {
    id: url.split('/').pop(), url, title, school: plain(org.name), urn, pc: String(adr.postalCode || s?.pc || '').toUpperCase().trim(), town: plain(adr.addressLocality),
    posted, closes: String(v.validThrough || ''), pay: pay.length > 140 ? pay.slice(0, 137) + '…' : pay,
    part: types.includes('PART_TIME') && !types.includes('FULL_TIME'), temp: types.includes('TEMPORARY') || /fixed|casual|temporary|maternity/i.test(contract) || /\bmaternity\b|fixed[- ]term|\btemporary\b/i.test(title),
    subjects, guess, contract, stages, visa: /can be sponsored/i.test(visa) ? 'yes' : /cannot/i.test(visa) ? 'no' : '',
    phase: primary ? 'primary' : college ? 'college' : 'secondary',
    ...ectOf(title, text), start: (said && startOf('', 'Start date: ' + said, posted)) || startOf(title, text, posted), alevel: alevelOf(title + '\n' + text) || /key stage 5/i.test(stages),
    about: text.length > 420 ? text.slice(0, 420).replace(/\s+\S*$/, '') + '…' : text,
  };
};

// ---------- fetching ----------
const FIX = process.env.FIXTURES;
const get = async (url, as = 'json', init) => {
  for (let n = 0; ; n++) {
    try {
      const r = await fetch(url, { ...init, headers: { accept: as === 'json' ? 'application/json' : '*/*', 'user-agent': 'ect-job-search/1.0', ...init?.headers }, signal: AbortSignal.timeout(90000) });
      if (!r.ok) throw Object.assign(Error(`${r.status} from ${url}`), { final: r.status === 404 || r.status === 410 });
      return await r[as]();
    } catch (e) { if (n >= 3 || e.final) throw e; await new Promise(q => setTimeout(q, 2000 * 2 ** n)); }
  }
};
const feed = async () => {
  if (FIX) return JSON.parse(await readFile(path.join(FIX, 'feed.json'), 'utf8')).data;
  // Jobs posted on the same day come back in a random order, so reading every page still misses about one in six.
  // The site's own sitemap lists every live job, so read the pages once, then fetch the missing jobs one by one.
  const all = new Map(), add = d => { for (const v of d.data) all.set(v.url, v); return d; };
  const each = (list, f) => Promise.all([1, 2, 3, 4].map(async () => { for (let x; (x = list.shift());) await f(x); }));
  const { meta } = add(await get(`${FEED}?page=1`));
  await each(Array.from({ length: meta.totalPages - 1 }, (_, i) => i + 2), async p => add(await get(`${FEED}?page=${p}`)));
  const listed = [...new Set((await get(SITEMAP, 'text')).match(/https:\/\/teaching-vacancies\.service\.gov\.uk\/jobs\/[\w-]+/g) || [])];
  const missing = listed.filter(u => !all.has(u)); console.log(`Feed ${all.size} of ${meta.count}, fetching ${missing.length} more`);
  await each(missing, async u => { try { const v = await get(FEED.replace('.json', '/') + u.split('/').pop() + '.json'); if (v.url) all.set(v.url, v); } catch (e) { if (!/^40[34]|^410/.test(e.message)) throw e; } });
  if (all.size < meta.count * .98) throw Error(`Only read ${all.size} of ${meta.count} jobs`);
  return [...all.values()];
};
const inspections = async () => {
  if (FIX) return { text: await readFile(path.join(FIX, 'ofsted.csv'), 'utf8'), asAt: '30 November 2026' };
  const page = JSON.stringify(await get(OFSTED_PAGE));
  const links = [...new Set(page.match(/https:\/\/assets\.publishing\.service\.gov\.uk\/[^"\\\s]+?latest_inspections_as_at_[^"\\\s]+?\.csv/gi) || [])];
  const dated = links.map(u => ({ u, d: /as_at_(\d{1,2}_[A-Za-z]+_\d{4})/.exec(u)?.[1].replace(/_/g, ' ') })).filter(x => x.d).sort((a, b) => Date.parse(b.d) - Date.parse(a.d));
  if (!dated.length) throw Error('No Ofsted file found on GOV.UK');
  const buf = Buffer.from(await get(dated[0].u, 'arrayBuffer')); let text = buf.toString('utf8'); if (text.includes('\uFFFD')) text = buf.toString('latin1');
  return { text, asAt: dated[0].d };
};
const locate = async codes => {
  const file = path.join(HERE, 'postcode-cache.json'); let cache = {}; try { cache = JSON.parse(await readFile(file, 'utf8')); } catch { }
  if (FIX) return JSON.parse(await readFile(path.join(FIX, 'postcodes.json'), 'utf8'));
  const todo = [...new Set(codes)].filter(c => c && !(c in cache));
  for (let i = 0; i < todo.length; i += 100) {
    const r = await get(POSTCODES, 'json', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ postcodes: todo.slice(i, i + 100) }) });
    for (const x of r.result) cache[x.query] = x.result && x.result.latitude != null ? [+x.result.latitude.toFixed(4), +x.result.longitude.toFixed(4)] : null;
  }
  // Remember only places that were found, so a new postcode is tried again next time.
  await writeFile(file, JSON.stringify(Object.fromEntries(Object.entries(cache).filter(x => x[1]))));
  return cache;
};

// Read each advert's page once, gently, and remember it. Only new adverts are read on later runs.
const pages = async list => {
  if (FIX) return {};
  const file = path.join(HERE, 'advert-cache.json'); let old = {}; try { old = JSON.parse(await readFile(file, 'utf8')); } catch { }
  const seen = {}, todo = []; for (const v of list) { const id = v.url.split('/').pop(); if (old[id]) seen[id] = old[id]; else todo.push([id, v.url]); }
  const end = Date.now() + (+process.env.MINUTES || 8) * 60000; let bad = 0;
  await Promise.all([1, 2, 3, 4].map(async () => { for (let x; Date.now() < end && bad < 20 && (x = todo.shift());) { try { seen[x[0]] = facts(await get(x[1], 'text')); } catch { bad++; } } }));
  await writeFile(file, JSON.stringify(seen)); console.log(`Advert pages read: ${Object.keys(seen).length} of ${list.length}`);
  return seen;
};
// Note when each job first appeared here, so the page can show what's new since someone's last visit.
export const stamp = (jobs, before, now) => {
  const old = new Map(before.map(j => [j.id, j]));
  for (const j of jobs) j.added = old.has(j.id) ? old.get(j.id).added || j.posted : before.length ? now : j.posted;
};
export const run = async (out = path.join(HERE, 'site')) => {
  const [raw, ins] = [await feed(), await inspections()], schools = ofsted(ins.text), now = new Date();
  const list = raw.filter(v => wanted(v) && /^https:\/\/teaching-vacancies\.service\.gov\.uk\//.test(v.url) && new Date(v.validThrough) > now);
  const extra = await pages(list), jobs = list.map(v => shape(v, schools, extra[v.url.split('/').pop()]));
  const outs = JSON.parse(await readFile(path.join(HERE, 'site', 'outcodes.json'), 'utf8')), at = await locate(jobs.map(j => j.pc)); const used = {};
  for (const j of jobs) { const c = at[j.pc], o = outs[j.pc.split(' ')[0]]; if (c) [j.lat, j.lng] = c; else if (o) { [j.lng, j.lat] = o; j.rough = true; } const s = schools.get(j.urn); if (s) { const { name, pc, ...r } = s; used[j.urn] = r; } }
  if (!jobs.length) throw Error('No jobs found, so the old list was kept');
  let before = []; try { before = JSON.parse(await readFile(path.join(out, 'jobs.json'), 'utf8')).jobs; } catch { }
  stamp(jobs, before, now.toISOString());
  await mkdir(out, { recursive: true });
  const line = a => '[\n' + a.map(x => JSON.stringify(x)).join(',\n') + '\n]';
  await writeFile(path.join(out, 'jobs.json'), `{"checked":${JSON.stringify(now.toISOString())},"ofsted":${JSON.stringify(ins.asAt)},"total":${raw.length},\n"schools":${JSON.stringify(used)},\n"jobs":${line(jobs)}}\n`);
  const n = f => jobs.filter(f).length;
  if (process.env.KEEP) { await writeFile(process.env.KEEP + '/feed.json', JSON.stringify({ data: raw })); await writeFile(process.env.KEEP + '/ofsted.csv', ins.text); }
  console.log(JSON.stringify({ feed: raw.length, jobs: jobs.length, secondary: n(j => j.phase === 'secondary'), placed: n(j => j.lat), withOfsted: n(j => used[j.urn]), noSubject: n(j => j.phase === 'secondary' && !j.subjects.length), ectYes: n(j => j.ect === 'yes'), ectNo: n(j => j.ect === 'no'), start: n(j => j.start) }));
};
if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) run(process.argv[2]).catch(e => { console.error('Failed:', e.message, e.cause?.message || ''); process.exit(1); });
