import test from 'node:test';
import assert from 'node:assert/strict';
import { benchmarkReport, kendallTauB, spearman } from '../../packages/test/lecture_rl/src/benchmark-stats.js';

function approximate(actual, expected) {
  assert.equal(typeof actual, 'number');
  assert.ok(Math.abs(actual - expected) < 1e-12, 'Expected ' + actual + ' to approximate ' + expected);
}

test('Spearman uses average ranks and tau-b adjusts for one-sided and joint ties', () => {
  const x = [1, 1, 2, 3, 4];
  const y = [1, 2, 2, 3, 3];
  approximate(spearman(x, y), 8.25 / Math.sqrt(9.5 * 9));
  approximate(kendallTauB(x, y), 7 / Math.sqrt(9 * 8));
  approximate(spearman([1, 1, 2, 2], [1, 1, 3, 2]), 4 / Math.sqrt(4 * 4.5));
  approximate(kendallTauB([1, 1, 2, 2], [1, 1, 3, 2]), 4 / Math.sqrt(4 * 5));
});

test('Correlation treats near-equal values as distinct and detects reversed rankings', () => {
  for (const correlate of [spearman, kendallTauB]) {
    assert.equal(correlate([1, 1 + Number.EPSILON, 2], [1, 2, 3]), 1);
    assert.equal(correlate([40, 10, 20, 30], [10, 40, 30, 20]), -1);
  }
});

test('Correlation returns null for fewer than three matched values, constants, or invalid arrays', () => {
  for (const correlate of [spearman, kendallTauB]) {
    assert.equal(correlate([], []), null);
    assert.equal(correlate([1, 2], [2, 1]), null);
    assert.equal(correlate([1, 2, 3], [1, 2, 3, 4]), null);
    assert.equal(correlate([1, 1, 1], [1, 2, 3]), null);
    assert.equal(correlate([1, 2, 3], [2, 2, 2]), null);
    assert.equal(correlate([1, 2, 3], [2, NaN, 4]), null);
  }
});

function fixture(candidateIds, comparisons) {
  const candidates = candidateIds.map(id => ({ id, label: id.toUpperCase() }));
  const samples = new Map();
  const pairs = [];
  const votes = {};
  for (const [sampleId, a, b, choice] of comparisons) {
    if (!samples.has(sampleId)) samples.set(sampleId, { id: sampleId, input: sampleId, image: null, outputs: [] });
    const sample = samples.get(sampleId);
    const [left, right] = [a, b].map(candidateId => {
      const id = sampleId + ':' + candidateId;
      if (!sample.outputs.some(output => output.id === id)) sample.outputs.push({ id, candidateId, output: id });
      return id;
    });
    const id = 'pair-' + pairs.length;
    pairs.push({ id, sampleId, left, right });
    if (choice) votes[id] = { choice, at: 1 };
  }
  const study = { id: 'study', name: 'Matched study', stage: 'lecture', createdAt: 1, rubric: { version: '1.0.0' }, candidates, samples: [...samples.values()], pairs };
  return { study, state: { votes, judges: {} } };
}

function judge(id, totals) {
  const results = Object.fromEntries(Object.entries(totals).map(([outputId, total]) => [outputId, typeof total === 'number'
    ? { total, criteria: [], summary: 'Scored', at: 2 }
    : { error: total, at: 2 },
  ]));
  return { id, label: 'Judge ' + id, provider: 'provider', model: 'model', results };
}

test('Each judge correlates matched win fractions, not display means or rankings from all human votes', () => {
  const { study, state } = fixture(['a', 'b', 'c'], [
    ['s1', 'a', 'b', 'left'],
    ['s1', 'a', 'c', 'tie'],
    ['s2', 'c', 'b', 'right'],
    ['s3', 'a', 'b', 'right'],
    ['s4', 'a', 'c', 'skip'],
    ['s5', 'a', 'c'],
  ]);
  state.votes.orphan = { choice: 'left', at: 1 };
  state.judges.full = judge('full', {
    's1:a': 2, 's1:b': 1, 's1:c': 2, 's2:c': 98, 's2:b': 99, 's3:a': 'failed', 's3:b': 0,
    's4:a': 0, 's4:c': 100, 's5:a': 0, 's5:c': 100, orphan: 100,
  });
  state.judges.partial = judge('partial', { 's3:a': 70, 's3:b': 30, 's2:b': 'failed' });

  const { judges, ranking, method, scoreCorrelations, ...counts } = benchmarkReport(study, state);
  assert.deepEqual(counts, {
    id: 'study', name: 'Matched study', stage: 'lecture', samples: 5, candidates: 3, pairs: 6,
    voted: 4, skipped: 1, rubric: study.rubric,
  });
  assert.deepEqual(ranking, [
    { id: 'b', label: 'B', human: 2 / 3, wins: 2, comparisons: 3, judges: { full: 100 / 3, partial: 30 } },
    { id: 'a', label: 'A', human: 0.5, wins: 1.5, comparisons: 3, judges: { full: 2 / 3, partial: 70 } },
    { id: 'c', label: 'C', human: 0.25, wins: 0.5, comparisons: 2, judges: { full: 75, partial: null } },
  ]);
  assert.deepEqual(judges, [
    { id: 'full', label: 'Judge full', provider: 'provider', model: 'model', scored: 10, total: 11, errors: 1, rho: 1, tau: 1, n: 3, matchedPairs: 3, matchedSamples: 2, agreement: 1 },
    { id: 'partial', label: 'Judge partial', provider: 'provider', model: 'model', scored: 2, total: 11, errors: 1, rho: null, tau: null, n: 2, matchedPairs: 1, matchedSamples: 1, agreement: 0 },
  ]);
  assert.equal(scoreCorrelations.length, 2);
  assert.match(method.humanRanking, /all non-skip human votes/);
  assert.match(method.judgeScores, /for display only/);
  assert.match(method.correlation, /both exact outputs.*identical comparisons.*connects all study candidates/);
  assert.match(method.agreement, /both pick left, both pick right, or both tie/);
});

test('Correlation requires one matched component spanning all candidates, not a complete round-robin', () => {
  const { study, state } = fixture(['a', 'b', 'c', 'd'], [
    ['ab', 'a', 'b', 'left'],
    ['bc', 'b', 'c', 'left'],
    ['cd', 'c', 'd', 'left'],
  ]);
  const ab = { 'ab:a': 2, 'ab:b': 1 };
  const bc = { 'bc:b': 2, 'bc:c': 1 };
  const cd = { 'cd:c': 2, 'cd:d': 1 };
  state.judges.disconnected = judge('disconnected', { ...ab, ...cd });
  state.judges.isolated = judge('isolated', { ...ab, ...bc, 'cd:d': 1 });
  state.judges.connected = judge('connected', { ...ab, ...bc, ...cd });
  const coverage = benchmarkReport(study, state).judges.map(({ n, matchedPairs, rho, tau, agreement }) => [n, matchedPairs, rho, tau, agreement]);
  assert.deepEqual(coverage, [
    [4, 2, null, null, 1],
    [3, 2, null, null, 1],
    [4, 3, 1, 1, 1],
  ]);
});

test('Unequal comparison counts use win fractions instead of total wins', () => {
  const { study, state } = fixture(['a', 'b', 'c'], [
    ['s1', 'a', 'b', 'left'], ['s2', 'a', 'b', 'left'], ['s3', 'a', 'b', 'left'],
    ['s4', 'a', 'b', 'right'], ['s5', 'a', 'c', 'right'],
  ]);
  state.judges.mixed = judge('mixed', {
    's1:a': 2, 's1:b': 1, 's2:a': 2, 's2:b': 1, 's3:a': 1, 's3:b': 2,
    's4:a': 1, 's4:b': 2, 's5:a': 1, 's5:c': 2,
  });
  const { ranking, judges: [{ rho, tau, agreement }] } = benchmarkReport(study, state);
  assert.deepEqual(ranking.map(({ id, human, wins, comparisons }) => [id, human, wins, comparisons]), [
    ['c', 1, 1, 1], ['a', 3 / 5, 3, 5], ['b', 1 / 4, 1, 4],
  ]);
  assert.equal(rho, 0.5);
  assert.equal(tau, 1 / 3);
  assert.equal(agreement, 4 / 5);
});

test('Matched pair agreement remains meaningful with constant candidate win fractions', () => {
  const { study, state } = fixture(['a', 'b', 'c'], [
    ['s', 'a', 'b', 'left'], ['s', 'b', 'c', 'tie'], ['s', 'c', 'a', 'right'],
  ]);
  state.judges.equal = judge('equal', { 's:a': 25, 's:b': 25, 's:c': 25 });
  const [{ rho, tau, matchedPairs, matchedSamples, agreement }] = benchmarkReport(study, state).judges;
  assert.deepEqual({ rho, tau, matchedPairs, matchedSamples, agreement }, {
    rho: null, tau: null, matchedPairs: 3, matchedSamples: 1, agreement: 1 / 3,
  });
});

test('AI score correlations pair the same inputs per judge even when there are no human votes', () => {
  const { study, state } = fixture(['a', 'b', 'c'], [
    ['s1', 'a', 'b'], ['s2', 'b', 'a'], ['s3', 'a', 'b'], ['s4', 'a', 'b'], ['s5', 'b', 'c'],
  ]);
  state.judges.alpha = judge('alpha', { 's1:a': 1, 's1:b': 3, 's2:a': 2, 's2:b': 2, 's3:a': 3, 's3:b': 1,
    's4:a': 'failed', 's4:b': 42, 's5:b': 50, 's5:c': 100 });
  state.judges.beta = judge('beta', { 's1:a': 7, 's1:b': 1, 's2:a': 7, 's2:b': 2, 's3:a': 7, 's3:b': 3,
    's4:a': 99, 's4:b': 'failed' });
  const report = benchmarkReport(study, state);
  assert.equal(report.voted, 0);
  assert.equal(report.judges[0].rho, null);
  const [alpha, beta] = report.scoreCorrelations;
  assert.deepEqual(alpha.pairs.map(p => [p.a.id, p.b.id, p.n, p.rho, p.tau]), [
    ['a', 'b', 3, -1, -1], ['a', 'c', 0, null, null], ['b', 'c', 1, null, null],
  ]);
  assert.deepEqual(beta.pairs.map(p => [p.n, p.rho, p.tau]), [[3, null, null], [0, null, null], [0, null, null]]);
  assert.ok(!Object.hasOwn(benchmarkReport(study, state, { includeScoreCorrelations: false }), 'scoreCorrelations'));
});

test('Without matched pairs, coverage is zero and unavailable scores and agreement are null', () => {
  const { study, state } = fixture(['a', 'b'], [['s', 'a', 'b']]);
  state.judges.pending = judge('pending', {});
  const { judges, ranking, voted, skipped } = benchmarkReport(study, state);
  assert.equal(voted, 0);
  assert.equal(skipped, 0);
  assert.deepEqual(ranking, [
    { id: 'a', label: 'A', human: null, wins: 0, comparisons: 0, judges: { pending: null } },
    { id: 'b', label: 'B', human: null, wins: 0, comparisons: 0, judges: { pending: null } },
  ]);
  assert.deepEqual(judges, [
    { id: 'pending', label: 'Judge pending', provider: 'provider', model: 'model', scored: 0, total: 2, errors: 0, rho: null, tau: null, n: 0, matchedPairs: 0, matchedSamples: 0, agreement: null },
  ]);
});
