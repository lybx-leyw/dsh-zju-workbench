import { kendallTauB } from './benchmark-stats.js';

export function kendallW(ratings) {
  if (!Array.isArray(ratings) || ratings.length < 2 || !Array.isArray(ratings[0])) return null;
  const m = ratings.length;
  const n = ratings[0].length;
  if (n < 3) return null;

  const rankSums = new Array(n).fill(0);
  let adjustedRankSpread = 0;
  for (const scores of ratings) {
    if (!Array.isArray(scores) || scores.length !== n) return null;
    const order = Array.from(scores, (score, index) => ({ score, index }));
    if (!order.every(({ score }) => Number.isFinite(score))) return null;
    order.sort((a, b) => a.score - b.score);

    let tieCorrection = 0;
    for (let start = 0; start < n;) {
      let end = start + 1;
      while (end < n && order[end].score === order[start].score) end++;
      const meanRank = (start + end + 1) / 2;
      const size = end - start;
      tieCorrection += size ** 3 - size;
      for (let i = start; i < end; i++) rankSums[order[i].index] += meanRank;
      start = end;
    }
    adjustedRankSpread += n ** 3 - n - tieCorrection;
  }
  if (!adjustedRankSpread) return null;
  const meanRankSum = m * (n + 1) / 2;
  const squaredDeviation = rankSums.reduce((sum, rank) => sum + (rank - meanRankSum) ** 2, 0);
  return 12 * squaredDeviation / (m * adjustedRankSpread);
}

const roundPairs = [[1, 2], [1, 3], [2, 3]];

function resultScore(entries, id) {
  const result = entries && Object.hasOwn(entries, id) ? entries[id] : undefined;
  return result?.error == null && Number.isFinite(result?.total) ? result.total : null;
}

export function stabilitySummary(study, judges = {}) {
  if (!study || !Array.isArray(study.samples) || !Array.isArray(study.candidates)) return [];
  const candidate = new Map(study.candidates.map(row => [row.id, row]));
  const outputsByCandidate = new Map(study.candidates.map(row => [row.id, []]));
  for (const sample of study.samples) {
    for (const output of sample.outputs ?? []) outputsByCandidate.get(output.candidateId)?.push(output);
  }

  const rows = [];
  for (const judge of Object.values(judges)) {
    const groups = judge?.stability?.schema === 'stability-v2' ? judge.stability.groups ?? {} : {};
    for (const [candidateId, group] of Object.entries(groups)) {
      const outputs = outputsByCandidate.get(candidateId);
      if (!candidate.has(candidateId) || !outputs || !Array.isArray(group?.rounds)) continue;
      const total = outputs.length;
      const roundResults = [judge.results ?? {}, group.rounds[0] ?? {}, group.rounds[1] ?? {}];
      const ratings = [[], [], []];
      const rounds = roundResults.map((entries, index) => ({ round: index + 1, scored: 0, errors: 0, total }));
      for (const output of outputs) {
        const result = roundResults.map(entries => entries && Object.hasOwn(entries, output.id) ? entries[output.id] : undefined);
        result.forEach((row, index) => {
          if (row?.error != null) rounds[index].errors++;
          else if (Number.isFinite(row?.total)) rounds[index].scored++;
        });
        const scores = result.map((row, index) => resultScore(roundResults[index], output.id));
        if (scores.every(score => score !== null)) scores.forEach((score, index) => ratings[index].push(score));
      }
      rows.push({
        id: judge.id + ':' + candidateId, judgeId: judge.id, judgeLabel: judge.label,
        provider: judge.provider, model: judge.model, candidateId,
        candidateLabel: candidate.get(candidateId).label, startedAt: judge.stability.startedAt,
        rounds, n: ratings[0].length, total, w: kendallW(ratings),
        tau: roundPairs.map(([a, b]) => ({ a, b, value: kendallTauB(ratings[a - 1], ratings[b - 1]) })),
      });
    }
  }
  return rows;
}
