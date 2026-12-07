import test from 'node:test';
import assert from 'node:assert/strict';
import { kendallW, stabilitySummary } from '../../packages/test/lecture_rl/src/benchmark-stability.js';

const rising = [3, 1, 2];
const falling = [1, 3, 2];
const constant = [1, 1, 1];

function approximate(actual, expected) {
  assert.equal(typeof actual, 'number');
  assert.ok(Math.abs(actual - expected) < 1e-12, 'Expected ' + actual + ' to approximate ' + expected);
}

test('Kendall W is one for identical rankings and decreases with a reversed round', () => {
  const ratings = Object.freeze([Object.freeze(rising), Object.freeze([40, 10, 12]), Object.freeze([0, -5, -1])]);
  assert.equal(kendallW(ratings), 1);
  approximate(kendallW([rising, rising, falling]), 1 / 9);
  assert.equal(kendallW([rising, falling]), 0);
});

test('Kendall W uses mean ranks and corrects for identical and different tie groups', () => {
  assert.equal(kendallW([[1, 1, 2, 3], [4, 4, 5, 8], [3, 3, 5, 6]]), 1);
  approximate(kendallW([[1, 1, 2, 3], [2, 1, 2, 3], [3, 4, 5, 6]]), 73 / 84);
});

test('Kendall W rejects invalid ratings and allows a constant round only when the denominator is nonzero', () => {
  for (const ratings of [[], [rising], [[1, 2], [2, 1]], [rising, [1, 2, 3, 4]], [rising, [1, NaN, 3]],
    [rising, [1, Infinity, 3]], [rising, [1, , 3]], [constant, constant, [2, 2, 2]]]) {
    assert.equal(kendallW(ratings), null);
  }
  approximate(kendallW([rising, rising, constant]), 2 / 3);
});

const scored = total => ({ total });

function study() {
  return {
    candidates: [{ id: 'a-model', label: 'A batch' }, { id: 'b-model', label: 'B batch' }],
    samples: [
      { outputs: [{ id: 'a1', candidateId: 'a-model' }, { id: 'b1', candidateId: 'b-model' }] },
      { outputs: [{ id: 'a2', candidateId: 'a-model' }, { id: 'b2', candidateId: 'b-model' }] },
      { outputs: [{ id: 'a3', candidateId: 'a-model' }, { id: 'b3', candidateId: 'b-model' }] },
    ],
  };
}

function judge(groups, results) {
  return { id: 'j', label: 'Judge', provider: 'p', model: 'm', results,
    stability: { schema: 'stability-v2', startedAt: 42, groups } };
}

test('Round one is the existing ordinary score; each candidate keeps its own ranking', () => {
  const j = judge({
    'a-model': { rounds: [
      { a1: scored(1), a2: scored(2), a3: scored(3) },
      { a1: scored(10), a2: scored(20), a3: scored(30) },
    ] },
    'b-model': { rounds: [
      { b1: scored(3), b2: scored(2), b3: scored(1) },
      { b1: scored(-30), b2: scored(-20), b3: scored(-10) },
    ] },
  }, { a1: scored(1), a2: scored(2), a3: scored(3), b1: scored(30), b2: scored(20), b3: scored(10) });
  const rows = stabilitySummary(study(), { j });
  assert.equal(rows.length, 2);
  assert.deepEqual(rows.map(row => [row.candidateId, row.candidateLabel, row.n, row.total, row.w]), [
    ['a-model', 'A batch', 3, 3, 1], ['b-model', 'B batch', 3, 3, 1 / 9],
  ]);
  assert.deepEqual(rows[0].tau.map(x => x.value), [1, 1, 1]);
  assert.deepEqual(rows[1].tau.map(x => x.value), [1, -1, -1]);
  assert.deepEqual(rows[0].rounds.map(r => [r.round, r.scored]), [[1, 3], [2, 3], [3, 3]]);
});

test('Candidates are never pooled and only complete triples enter coefficients', () => {
  const j = judge({
    'a-model': { rounds: [{ a1: scored(9), a2: scored(9), a3: scored(9), b1: scored(999) },
      { a1: scored(1), a2: scored(2), a3: { error: 'JUDGE_CALL' } }] },
  }, { a1: scored(9), a2: scored(9), a3: scored(9), b1: scored(500) });
  const [row] = stabilitySummary(study(), { j });
  assert.equal(row.candidateId, 'a-model');
  assert.equal(row.n, 2);
  assert.equal(row.total, 3);
  assert.equal(row.w, null);
  assert.deepEqual(row.tau.map(x => x.value), [null, null, null]);
  assert.deepEqual(row.rounds.map(r => [r.scored, r.errors]), [[3, 0], [3, 0], [2, 1]]);
});

test('Old pooled v1 stability is ignored and ties or constant rounds remain honest', () => {
  const legacy = { id: 'legacy', label: 'Legacy', provider: 'p', model: 'm', results: {},
    stability: { startedAt: 1, rounds: [{ a1: scored(1) }] } };
  const stable = judge({ 'a-model': { rounds: [
    { a1: scored(1), a2: scored(1), a3: scored(1) },
    { a1: scored(1), a2: scored(2), a3: scored(3) },
  ] } }, { a1: scored(1), a2: scored(1), a3: scored(1) });
  const rows = stabilitySummary(study(), { legacy, stable });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].n, 3);
  approximate(rows[0].w, 1 / 3);
  assert.deepEqual(rows[0].tau.map(x => x.value), [null, null, null]);
});

test('Inherited results and unknown outputs cannot inflate counts', () => {
  const inherited = Object.assign(Object.create({ a1: scored(9) }), { a2: scored(2) });
  const j = judge({ 'a-model': { rounds: [inherited, inherited] } }, { a1: scored(9), a2: scored(2), a3: scored(3) });
  const [row] = stabilitySummary(study(), { j });
  assert.equal(row.n, 1);
  assert.deepEqual(row.rounds.map(r => r.scored), [3, 1, 1]);
});
