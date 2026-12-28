// Run: node --test
import test from 'node:test'; import assert from 'node:assert/strict';
import { subjectsOf, ectOf, startOf, ofsted, wanted, shape, plain, facts, official, stamp } from './collect.mjs';
const S = t => subjectsOf(t, '').subjects;
test('subjects come from the title', () => {
  assert.deepEqual(S('Teacher of Science (Physics specialism)'), ['Physics', 'Science']);
  assert.deepEqual(S('Teacher of Computer Science'), ['Computing']);
  assert.deepEqual(S('Maths Teacher'), ['Maths']); assert.deepEqual(S('Teacher of RE'), ['Religious education']);
  assert.deepEqual(S('Teacher of PE'), ['Physical education']); assert.deepEqual(S('Teacher of Humanities'), ['Geography', 'History']);
  assert.deepEqual(S('Teacher of Art'), ['Art and design']); assert.deepEqual(S('Teacher of Business and Economics'), ['Business', 'Economics']);
  assert.deepEqual(S('Class teacher required'), []);
});
test('subject falls back to the post named in the text, not a passing mention', () => {
  assert.deepEqual(subjectsOf('Classroom Teacher', 'We want a teacher of History to join us. Our music hall is great.').subjects, ['History']);
});
test('early career wording', () => {
  assert.equal(ectOf('T', 'Whether you are an experienced teacher or an ambitious Early Career Teacher, apply.').ect, 'yes');
  assert.equal(ectOf('T', 'ECTs are welcome to apply.').ect, 'yes');
  assert.equal(ectOf('T', 'This role is not suitable for ECTs.').ect, 'no');
  assert.equal(ectOf('T', 'This post is suitable for an experienced teacher and not an ECT.').ect, 'no');
  assert.equal(ectOf('T', 'You will mentor ECTs across the trust.').ect, 'mentions');
  assert.equal(ectOf('T', 'Great pupils.').ect, ''); assert.equal(ectOf('T', 'Our project sector.').ect, '');
});
test('trickier early career wording', () => {
  assert.equal(ectOf('T', "If you're not an Early Career Teacher (ECT), you'll also coordinate a subject.").ect, 'mentions');
  assert.equal(ectOf('T', 'We have a preference for Teachers who have completed their ECT induction, as we are unable to offer the support required.').ect, 'no');
  assert.equal(ectOf('T', 'An exciting opportunity for an experienced teacher or an ambitious Early Career Teacher (ECT) to become part of a supportive team.').ect, 'yes');
});
test('advert page facts', () => {
  const f = facts('<dt>Subject</dt> <dd>Science, Physics</dd><dt>Phone number</dt><dd>1</dd><dt>Visa sponsorship</dt><dd>Visas cannot be sponsored</dd>');
  assert.deepEqual(f, { Subject: 'Science, Physics', 'Visa sponsorship': 'Visas cannot be sponsored' }); assert.deepEqual(official('Mathematics, Humanities'), ['Maths', 'Geography', 'History']);
});
test('start dates', () => {
  assert.equal(startOf('T', 'Required for September 2027', '2026-12-24'), '2027-09');
  assert.equal(startOf('T', 'Start date: 1st September', '2026-12-24'), '2027-09');
  assert.equal(startOf('T', 'Required April 2027', '2026-12-24'), '2027-04');
  assert.equal(startOf('T', 'Start date: 19/04/2027', '2026-12-24'), '2027-04');
  assert.equal(startOf('T', 'Start date: A.S.A.P\nInterview date: W/c 18th January 2027', '2026-12-24'), 'asap');
  assert.equal(startOf('T', 'Closing date 5 January 2027', '2026-12-24'), '');
  assert.equal(startOf('T', 'You may start whenever', '2026-12-24'), '');
});
test('only classroom teaching jobs are kept', () => {
  const w = (title, occupationalCategory = 'teacher') => wanted({ title, occupationalCategory });
  assert.ok(w('Teacher of Science')); assert.ok(w('0.8 Part-time SEMH Class teacher')); assert.ok(!w('Animal Management Technician'));
  assert.ok(!w('Teaching Assistant', 'teaching_assistant')); assert.ok(!w('Head of Science')); assert.ok(!w('Assistant Headteacher and Teacher of Maths'));
});
const H = ['Web Link (opens in new window)', 'URN', 'School name', 'Ofsted phase', 'Sixth form', 'Postcode', 'Total number of pupils', 'Statutory lowest age', 'Statutory highest age', 'Inspection start date', 'Curriculum and teaching', 'Achievement', 'Inspection start date of latest OEIF graded inspection', 'Latest OEIF quality of education', 'Latest OEIF sixth form provision (where applicable)'];
test('Ofsted rows, both grading systems', () => {
  const m = ofsted([H.join(','), 'http://x,1,"A, School",Secondary,Has a sixth form,BS1 1AA,900,11,18,10/11/2026,Expected standard,Strong standard,NULL,NULL,NULL', 'http://x,2,B,Secondary,Does not have a sixth form,BS1 1AB,800,11,16,NULL,NULL,NULL,01/02/2023,2,Not applicable'].join('\r\n'));
  assert.deepEqual(m.get('1').grades, [['Curriculum and teaching', 'Expected standard'], ['Achievement', 'Strong standard']]); assert.equal(m.get('1').date, '2026-11-10'); assert.equal(m.get('1').sixth, 'yes'); assert.equal(m.get('1').link, 'https://reports.ofsted.gov.uk/provider/ELS/1');
  assert.deepEqual(m.get('2').grades, [['Quality of education', 'Good']]); assert.equal(m.get('2').sixth, 'no');
  assert.throws(() => ofsted('URN,Name\n1,x'), /changed/);
});
test('a full job', () => {
  const j = shape({ title: 'Teacher of Science', occupationalCategory: 'teacher', employmentType: ['FULL_TIME'], description: '<p>ECTs welcome.</p><p>Teach KS5.</p>', datePosted: '2026-12-24', validThrough: '2027-01-18T23:59:00+00:00', url: 'https://teaching-vacancies.service.gov.uk/jobs/a-b', hiringOrganization: { identifier: '1', name: 'A' }, jobLocation: { address: { postalCode: 'bs1 1aa' } } }, new Map([['1', { high: 18 }]]));
  assert.equal(j.id, 'a-b'); assert.equal(j.phase, 'secondary'); assert.equal(j.ect, 'yes'); assert.equal(j.alevel, true); assert.equal(j.pc, 'BS1 1AA');
  assert.equal(plain('a &amp; b<br>c'), 'a & b\nc');
});
test('each job keeps the time it first appeared', () => {
  const now = '2026-12-29T05:30:00.000Z', job = (id, more) => ({ id, posted: '2026-12-20', ...more }), added = (jobs, before) => { stamp(jobs, before, now); return jobs.map(j => j.added); };
  assert.deepEqual(added([job('a'), job('b'), job('c')], [job('a', { added: '2026-12-28T05:30:00.000Z' }), job('b')]), ['2026-12-28T05:30:00.000Z', '2026-12-20', now]);
  assert.deepEqual(added([job('a')], []), ['2026-12-20']);
});
