const assert = require('node:assert/strict');
const path = require('node:path');

require(path.join(__dirname, '..', 'solver.js'));
const { solve, parse } = globalThis.PlannerSolver;

let total = 0;
let failed = 0;
function test(name, fn) {
  total++;
  try {
    fn();
    console.log('ok - ' + name);
  } catch (error) {
    failed++;
    console.error('not ok - ' + name);
    console.error(error && error.stack ? error.stack : error);
  }
}
function close(actual, expected, epsilon, message) {
  assert.ok(Number.isFinite(actual), (message || 'value') + ' 应为有限数值');
  assert.ok(Math.abs(actual - expected) <= (epsilon || 1e-9), (message || 'value') + ': ' + actual + ' != ' + expected);
}
function section(xkkh, sksj, xxq, score, missing) {
  return {
    xkkh,
    jsxm: '教师',
    sksj,
    xxq,
    skdd: '教室',
    score_avg_trusted: score === undefined ? null : score,
    trusted_missing: missing === undefined ? 0 : missing
  };
}
function course(code, credit, selected, locks, sections) {
  return {
    code,
    name: code,
    credit,
    selected,
    locks,
    sections
  };
}
function slotCount(a, b) {
  const set = new Set(a);
  let n = 0;
  for (const s of b) if (set.has(s)) n++;
  return n;
}

test('parse: 春夏 full semester, early flags and default weeks', () => {
  const p = parse({ xkkh: 'p1', sksj: '周一第1,2节', xxq: '春夏' }, 16);
  assert.equal(p.slots.length, 32);
  assert.equal(p.slots[0], '1:1:1');
  assert.equal(p.slots[p.slots.length - 1], '16:1:2');
  assert.equal(p.early8, 1);
  assert.equal(p.early10, 0);
  const d = parse({ xkkh: 'p1', sksj: '周一第1,2节', xxq: '春夏' });
  assert.equal(d.slots.length, 32);
});

test('parse: 春夏秋冬 halves use ceil(weeks/2)', () => {
  const spring = parse({ xkkh: 's', sksj: '周一第1,2节', xxq: '春' }, 16);
  const summer = parse({ xkkh: 's', sksj: '周一第1,2节', xxq: '夏' }, 16);
  const autumn = parse({ xkkh: 's', sksj: '周一第1,2节', xxq: '秋' }, 16);
  const winter = parse({ xkkh: 's', sksj: '周一第1,2节', xxq: '冬' }, 16);
  assert.equal(spring.slots.length, 16);
  assert.equal(spring.slots[0], '1:1:1');
  assert.equal(spring.slots[spring.slots.length - 1], '8:1:2');
  assert.equal(summer.slots[0], '9:1:1');
  assert.equal(summer.slots[summer.slots.length - 1], '16:1:2');
  assert.equal(autumn.slots[0], '1:1:1');
  assert.equal(winter.slots[0], '9:1:1');
  assert.equal(parse({ xkkh: 's', sksj: '周一第1,2节', xxq: '春夏' }, 16).slots.length, 32);
  assert.equal(parse({ xkkh: 's', sksj: '周一第1,2节', xxq: '秋冬' }, 16).slots.length, 32);
  const oddSpring = parse({ xkkh: 's', sksj: '周一第1,2节', xxq: '春' }, 15);
  const oddSummer = parse({ xkkh: 's', sksj: '周一第1,2节', xxq: '夏' }, 15);
  assert.equal(oddSpring.slots.length, 16);
  assert.equal(oddSummer.slots.length, 14);
  assert.equal(oddSummer.slots[0], '9:1:1');
});

test('parse: odd/even weeks', () => {
  const odd = parse({ xkkh: 'o', sksj: '周一第1,2节{单周}', xxq: '春夏' }, 16);
  const even = parse({ xkkh: 'e', sksj: '周一第1,2节{双周}', xxq: '春夏' }, 16);
  assert.equal(odd.slots.length, 16);
  assert.equal(odd.slots[0], '1:1:1');
  assert.equal(odd.slots[odd.slots.length - 1], '15:1:2');
  assert.equal(even.slots.length, 16);
  assert.equal(even.slots[0], '2:1:1');
  assert.equal(even.slots[even.slots.length - 1], '16:1:2');
  const oddRange = parse({ xkkh: 'or', sksj: '周一第1,2节{第1-4周}{单周}', xxq: '春夏' }, 16);
  const evenRange = parse({ xkkh: 'er', sksj: '周一第1,2节{第1-4周}{双周}', xxq: '春夏' }, 16);
  assert.deepEqual(oddRange.slots, ['1:1:1', '1:1:2', '3:1:1', '3:1:2']);
  assert.deepEqual(evenRange.slots, ['2:1:1', '2:1:2', '4:1:1', '4:1:2']);
});

test('parse: explicit weeks, global week range and clipping', () => {
  const local = parse({ xkkh: 'l', sksj: '周一第1,2节{第1-4周}', xxq: '春夏' }, 16);
  assert.equal(local.slots.length, 8);
  assert.equal(local.slots[local.slots.length - 1], '4:1:2');
  const global = parse({ xkkh: 'g', sksj: '第1-4周<br>周一第1,2节<br>周三第3,4节', xxq: '春夏' }, 16);
  assert.equal(global.slots.length, 16);
  assert.equal(global.early8, 1);
  assert.equal(global.early10, 1);
  assert.ok(global.slots.includes('4:3:4'));
  const multi = parse({ xkkh: 'm', sksj: '周一第1,2节{第1-2,5-6周}', xxq: '春夏' }, 16);
  assert.equal(multi.slots.length, 8);
  assert.ok(multi.slots.includes('5:1:1'));
  assert.ok(!multi.slots.includes('3:1:1'));
  const clipped = parse({ xkkh: 'c', sksj: '周一第1,2节{第1-20周}', xxq: '春夏' }, 16);
  assert.equal(clipped.slots.length, 32);
  assert.equal(clipped.slots[clipped.slots.length - 1], '16:1:2');
});

test('parse: early8/early10 are per-section flags based on start period', () => {
  const both = parse({ xkkh: 'b', sksj: '周一第1,2节<br>周三第3,4节', xxq: '春夏' }, 16);
  assert.equal(both.early8, 1);
  assert.equal(both.early10, 1);
  const ten = parse({ xkkh: 't', sksj: '周一第3,4节', xxq: '春夏' }, 16);
  assert.equal(ten.early8, 0);
  assert.equal(ten.early10, 1);
  const twoEarly8 = parse({ xkkh: 'x', sksj: '周一第1,2节<br>周三第1,2节', xxq: '春夏' }, 16);
  assert.equal(twoEarly8.early8, 1);
  const startsTwo = parse({ xkkh: 'y', sksj: '周一第2,3节', xxq: '春夏' }, 16);
  assert.equal(startsTwo.early8, 0);
  assert.equal(startsTwo.early10, 0);
});

test('parse: unparseable sections throw with the section id', () => {
  assert.throws(() => parse({ xkkh: 'BAD-1', sksj: '待定', xxq: '春夏' }, 16), /BAD-1/);
  assert.throws(() => parse({ xkkh: 'BAD-2', sksj: '第1-4周', xxq: '春夏' }, 16), /BAD-2/);
  assert.throws(() => parse({ xkkh: 'BAD-3', sksj: '周一第1,2节{第99-100周}', xxq: '春夏' }, 16), /BAD-3/);
  assert.throws(() => parse({ xkkh: 'BAD-4' }, 16), /BAD-4/);
});

const a1 = section('a1', '周一第1,2节', '春夏', 10, 1);
const a2 = section('a2', '周一第3,4节', '春夏', 5, 0);
const b1 = section('b1', '周一第1,2节', '春夏', 1, 2);
const b2 = section('b2', '周二第1,2节', '春夏', 9, 0);
const courseA = course('A', 3, ['a1'], [], [a1, a2]);
const courseB = course('B', 2, ['b1'], [], [b1, b2]);

test('solve: exact minimal IoU, count, topK order, score/missing/changes', () => {
  const result = solve({ courses: [courseA, courseB], limit: 2, weeks: 2 });
  assert.equal(result.count, 3);
  assert.equal(result.plans.length, 2);
  assert.deepEqual(result.plans[0].ids, ['a2', 'b2']);
  assert.deepEqual(result.plans[1].ids, ['a2', 'b1']);
  const p0 = result.plans[0];
  assert.equal(p0.iou, 0);
  assert.equal(p0.early8, 1);
  assert.equal(p0.early10, 1);
  close(p0.score, 6.6, 1e-12);
  assert.equal(p0.missing, 0);
  assert.equal(p0.changes, 2);
  assert.deepEqual(p0.conflicts, []);
  const p1 = result.plans[1];
  close(p1.score, 3.4, 1e-12);
  assert.equal(p1.missing, 2);
  assert.equal(p1.changes, 1);

  const byScore = solve({ courses: [courseA, courseB], order: ['score', 'early8', 'missing', 'early10', 'changes'], limit: 3, weeks: 2 });
  assert.equal(byScore.count, 3);
  assert.deepEqual(byScore.plans.map(p => p.ids), [['a1', 'b2'], ['a2', 'b2'], ['a2', 'b1']]);
  close(byScore.plans[0].score, 9.6, 1e-12);
  close(byScore.plans[1].score, 6.6, 1e-12);
  close(byScore.plans[2].score, 3.4, 1e-12);
  assert.equal(byScore.plans[0].early8, 2);
});

test('solve: limit only trims output, not count', () => {
  const result = solve({ courses: [courseA, courseB], limit: 1, weeks: 2 });
  assert.equal(result.count, 3);
  assert.equal(result.plans.length, 1);
  assert.deepEqual(result.plans[0].ids, ['a2', 'b2']);
  const zero = solve({ courses: [courseA, courseB], limit: 0, weeks: 2 });
  assert.equal(zero.count, 3);
  assert.equal(zero.plans.length, 0);
});

test('solve: locks restrict to the specified section set', () => {
  const lockedA = course('A', 3, ['a1'], ['a1'], [a1, a2]);
  const lockedB = course('B', 2, ['b1'], ['b1'], [b1, b2]);
  const result = solve({ courses: [lockedA, lockedB], limit: 5, weeks: 2 });
  assert.equal(result.count, 1);
  assert.equal(result.plans.length, 1);
  const plan = result.plans[0];
  assert.deepEqual(plan.ids, ['a1', 'b1']);
  assert.equal(plan.iou, 1);
  assert.equal(plan.early8, 2);
  assert.equal(plan.early10, 0);
  close(plan.score, 6.4, 1e-12);
  assert.equal(plan.missing, 3);
  assert.equal(plan.changes, 0);
  assert.deepEqual(plan.conflicts, [{ a: 0, b: 1, slots: ['1:1:1', '1:1:2', '2:1:1', '2:1:2'] }]);
});

test('solve: changes uses membership in selected, and new courses are not changes', () => {
  const multiA = course('A', 3, ['a1', 'a2'], [], [a1, a2]);
  const result = solve({ courses: [multiA, courseB], limit: 3, weeks: 2 });
  assert.equal(result.count, 3);
  assert.deepEqual(result.plans[0].ids, ['a2', 'b2']);
  assert.equal(result.plans[0].changes, 1);
  const added = course('C', 1, [], [], [section('c1', '周三第1,2节', '春夏', 8, 0)]);
  const addedResult = solve({ courses: [added], limit: 2, weeks: 2 });
  assert.equal(addedResult.plans[0].changes, 0);
  assert.equal(addedResult.plans[0].early8, 1);
});

test('solve: fractional IoU is exact and conflicts list the intersection', () => {
  const f1 = section('f1', '周一第1,2节', '春夏', null, 0);
  const f2 = section('f2', '周一第1,2节<br>周一第3,4节', '春夏', null, 0);
  const result = solve({ courses: [course('F', 1, ['f1'], ['f1'], [f1]), course('G', 1, ['f2'], ['f2'], [f2])], limit: 3, weeks: 2 });
  assert.equal(result.count, 1);
  const plan = result.plans[0];
  assert.equal(plan.iou, 0.5);
  assert.equal(plan.early8, 2);
  assert.equal(plan.early10, 1);
  assert.equal(plan.score, null);
  assert.equal(plan.missing, 0);
  assert.equal(plan.conflicts.length, 1);
  assert.deepEqual(plan.conflicts[0].slots, ['1:1:1', '1:1:2', '2:1:1', '2:1:2']);
});

test('solve: season halves, odd/even weeks and actual weeks reduce conflicts', () => {
  const spring = section('sp', '周一第1,2节', '春', null, 0);
  const summer = section('su', '周一第1,2节', '夏', null, 0);
  const season = solve({ courses: [course('S', 1, [], [], [spring]), course('U', 1, [], [], [summer])], limit: 3, weeks: 4 });
  assert.equal(season.count, 1);
  assert.equal(season.plans[0].iou, 0);
  assert.equal(season.plans[0].early8, 2);

  const odd = section('od', '周一第1,2节{单周}', '春夏', null, 0);
  const even = section('ev', '周一第1,2节{双周}', '春夏', null, 0);
  const parity = solve({ courses: [course('O', 1, [], [], [odd]), course('E', 1, [], [], [even])], limit: 3, weeks: 4 });
  assert.equal(parity.count, 1);
  assert.equal(parity.plans[0].iou, 0);

  const first = section('fi', '周一第1,2节{第1-2周}', '春夏', null, 0);
  const second = section('se', '周一第1,2节{第3-4周}', '春夏', null, 0);
  const actual = solve({ courses: [course('H', 1, [], [], [first]), course('I', 1, [], [], [second])], limit: 3, weeks: 4 });
  assert.equal(actual.count, 1);
  assert.equal(actual.plans[0].iou, 0);
  assert.equal(actual.plans[0].early8, 2);
});

test('solve: no sections yields no plans, while invalid locks throw', () => {
  const empty = solve({ courses: [course('X', 1, [], [], [])], limit: 5, weeks: 16 });
  assert.equal(empty.count, 0);
  assert.equal(empty.plans.length, 0);
  const valid = course('A', 3, [], [], [a1]);
  const invalid = course('A', 3, [], ['missing'], [a1]);
  assert.throws(() => solve({ courses: [invalid], limit: 5, weeks: 2 }), /锁定教学班不存在/);
  assert.equal(solve({ courses: [valid], limit: 5, weeks: 2 }).count, 1);
});

if (failed) {
  console.error('\n' + failed + '/' + total + ' tests failed');
  process.exit(1);
} else {
  console.log('\n' + total + ' tests passed');
}
