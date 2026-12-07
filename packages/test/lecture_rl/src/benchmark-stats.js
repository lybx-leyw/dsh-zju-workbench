const method = Object.freeze({
  humanRanking: 'Wins divided by comparisons across all non-skip human votes; a tie adds half a win to each candidate.',
  judgeScores: 'Arithmetic means of all available successful rubric totals for each candidate, for display only.',
  correlation: 'For each judge, use only non-skip human votes with finite scores for both exact outputs of the same pair. Rank candidates by win fraction on those identical comparisons for human and judge (higher judge total wins; exact ties count half). Spearman uses average ranks for ties and Kendall uses tau-b. Both are null unless the matched comparison graph connects all study candidates, n (the number of matched candidates) is at least three, and neither ranking is constant.',
  agreement: 'Fraction of matched pairs on which the human and judge both pick left, both pick right, or both tie; null with no matched pairs.',
  scoreCorrelations: 'Within one judge, compare score ranks across samples for each pair of candidate batches, using only shared samples with successful scores on both sides. No human votes are used. n counts samples, not candidates.',
});

function comparable(xs, ys) {
  if (!xs || !ys || xs.length < 3 || xs.length !== ys.length) return false;
  for (let i = 0; i < xs.length; i++) {
    if (!Number.isFinite(xs[i]) || !Number.isFinite(ys[i])) return false;
  }
  return true;
}

function averageRanks(values) {
  const order = Array.from(values, (value, index) => ({ value, index }));
  order.sort((a, b) => a.value - b.value);
  const ranks = new Array(order.length);
  for (let start = 0; start < order.length;) {
    let end = start + 1;
    while (end < order.length && order[end].value === order[start].value) end++;
    const rank = (start + end - 1) / 2;
    for (let i = start; i < end; i++) ranks[order[i].index] = rank;
    start = end;
  }
  return ranks;
}

export function spearman(xs, ys) {
  if (!comparable(xs, ys)) return null;
  const xRanks = averageRanks(xs);
  const yRanks = averageRanks(ys);
  const mean = (xs.length - 1) / 2;
  let covariance = 0;
  let xSquares = 0;
  let ySquares = 0;
  for (let i = 0; i < xs.length; i++) {
    const x = xRanks[i] - mean;
    const y = yRanks[i] - mean;
    covariance += x * y;
    xSquares += x * x;
    ySquares += y * y;
  }
  return xSquares && ySquares ? covariance / Math.sqrt(xSquares * ySquares) : null;
}

export function kendallTauB(xs, ys) {
  if (!comparable(xs, ys)) return null;
  let concordance = 0;
  let xUntied = 0;
  let yUntied = 0;
  for (let i = 0; i < xs.length; i++) {
    for (let j = i + 1; j < xs.length; j++) {
      const x = Math.sign(xs[i] - xs[j]);
      const y = Math.sign(ys[i] - ys[j]);
      if (x) xUntied++;
      if (y) yUntied++;
      concordance += x * y;
    }
  }
  return xUntied && yUntied ? concordance / Math.sqrt(xUntied * yUntied) : null;
}

const winPoints = { left: 1, right: 0, tie: 0.5 };
const getOwn = (record, id) => Object.hasOwn(record, id) ? record[id] : undefined;

function tallyVote(left, right, points) {
  left.wins += points;
  right.wins += 1 - points;
  left.comparisons++;
  right.comparisons++;
}

function matchedCandidate(graph, id) {
  if (!graph.has(id)) graph.set(id, { wins: 0, judgeWins: 0, comparisons: 0, opponents: new Set() });
  return graph.get(id);
}

function isConnected(graph) {
  const first = graph.keys().next().value;
  const seen = new Set([first]);
  const pending = [first];
  while (pending.length) {
    for (const opponent of graph.get(pending.pop()).opponents) {
      if (seen.has(opponent)) continue;
      seen.add(opponent);
      pending.push(opponent);
    }
  }
  return seen.size === graph.size;
}

function judgeReport({ id, label, provider, model, results = {} }, outputs, votedPairs, candidateCount, means) {
  const scores = new Map();
  const byCandidate = new Map();
  let errors = 0;
  for (const output of outputs) {
    const result = getOwn(results, output.id);
    if (result?.error != null) {
      errors++;
    } else if (Number.isFinite(result?.total)) {
      scores.set(output.id, result.total);
      if (!byCandidate.has(output.candidateId)) byCandidate.set(output.candidateId, { sum: 0, count: 0 });
      const aggregate = byCandidate.get(output.candidateId);
      aggregate.sum += result.total;
      aggregate.count++;
    }
  }
  means.set(id, new Map(Array.from(byCandidate, ([candidateId, { sum, count }]) => [candidateId, sum / count])));

  const graph = new Map();
  const samples = new Set();
  let matchedPairs = 0;
  let agreements = 0;
  for (const { pair, left, right, points } of votedPairs) {
    if (!scores.has(left.id) || !scores.has(right.id)) continue;
    const leftScore = scores.get(left.id);
    const rightScore = scores.get(right.id);
    const judgePoints = leftScore > rightScore ? 1 : leftScore < rightScore ? 0 : 0.5;
    const a = matchedCandidate(graph, left.candidateId);
    const b = matchedCandidate(graph, right.candidateId);
    tallyVote(a, b, points);
    a.judgeWins += judgePoints;
    b.judgeWins += 1 - judgePoints;
    a.opponents.add(right.candidateId);
    b.opponents.add(left.candidateId);
    samples.add(pair.sampleId);
    matchedPairs++;
    if (judgePoints === points) agreements++;
  }

  const n = graph.size;
  let rho = null;
  let tau = null;
  if (n >= 3 && n === candidateCount && isConnected(graph)) {
    const matched = [...graph.values()];
    const human = matched.map(row => row.wins / row.comparisons);
    const judge = matched.map(row => row.judgeWins / row.comparisons);
    rho = spearman(human, judge);
    tau = kendallTauB(human, judge);
  }

  return {
    id, label, provider, model,
    scored: scores.size, total: outputs.length, errors,
    rho, tau, n, matchedPairs, matchedSamples: samples.size,
    agreement: matchedPairs ? agreements / matchedPairs : null,
  };
}

function compareScoreRanks(candidates, samples, judges) {
  const outputs = samples.map(sample => new Map(sample.outputs.map(output => [output.candidateId, output.id])));
  return judges.map(({ id, label, results = {} }) => {
    const pairs = [];
    const score = (sample, candidate) => {
      const row = getOwn(results, sample.get(candidate.id));
      return row?.error == null && Number.isFinite(row?.total) ? row.total : null;
    };
    for (let i = 0; i < candidates.length; i++) {
      const a = candidates[i];
      for (const b of candidates.slice(i + 1)) {
        const x = [], y = [];
        for (const sample of outputs) {
          const l = score(sample, a), r = score(sample, b);
          if (l === null || r === null) continue;
          x.push(l);
          y.push(r);
        }
        pairs.push({ a: { id: a.id, label: a.label }, b: { id: b.id, label: b.label },
          n: x.length, rho: spearman(x, y), tau: kendallTauB(x, y) });
      }
    }
    return { id, label, pairs };
  });
}

export function benchmarkReport(study, { votes = {}, judges: stateJudges = {} } = {}, { includeScoreCorrelations = true } = {}) {
  const { id, name, stage, rubric, samples, pairs, candidates } = study;
  const bySample = new Map(samples.map(sample => [sample.id, new Map(sample.outputs.map(output => [output.id, output]))]));
  const outcomes = new Map(candidates.map(({ id }) => [id, { wins: 0, comparisons: 0 }]));
  const votedPairs = [];
  let skipped = 0;
  for (const pair of pairs) {
    const sample = bySample.get(pair.sampleId);
    const left = sample?.get(pair.left);
    const right = sample?.get(pair.right);
    if (!left || !right || left.candidateId === right.candidateId) continue;
    const a = outcomes.get(left.candidateId);
    const b = outcomes.get(right.candidateId);
    if (!a || !b) continue;
    const choice = getOwn(votes, pair.id)?.choice;
    if (choice === 'skip') {
      skipped++;
    } else if (Object.hasOwn(winPoints, choice)) {
      const points = winPoints[choice];
      tallyVote(a, b, points);
      votedPairs.push({ pair, left, right, points });
    }
  }

  const outputs = samples.flatMap(sample => sample.outputs);
  const means = new Map();
  const judges = Object.values(stateJudges).map(judge => judgeReport(judge, outputs, votedPairs, candidates.length, means));
  const ranking = candidates.map(({ id, label }) => {
    const { wins, comparisons } = outcomes.get(id);
    return {
      id, label, human: comparisons ? wins / comparisons : null, wins, comparisons,
      judges: Object.fromEntries([...means].map(([judgeId, scores]) => [judgeId, scores.get(id) ?? null])),
    };
  }).sort((a, b) => (b.human ?? -1) - (a.human ?? -1));

  return {
    id, name, stage, samples: samples.length, candidates: candidates.length, pairs: pairs.length,
    voted: votedPairs.length, skipped, judges, ranking, rubric, method,
    ...(includeScoreCorrelations ? { scoreCorrelations: compareScoreRanks(candidates, samples, Object.values(stateJudges)) } : {}),
  };
}
