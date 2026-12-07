import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createBenchmark } from '../../packages/test/lecture_rl/src/benchmark.js';
import { BENCHMARK_RUBRICS } from '../../packages/test/lecture_rl/src/benchmark-rubrics.js';
import { groupReplayRuns, importBenchmarkStudy, readBenchmarkBatches, studyFromBatches } from '../../packages/test/lecture_rl/src/benchmark-studies.js';
import { appendRun, readRuns } from '../../packages/test/lecture_rl/src/runs.js';
import { apply, ROUTE_PATH } from '../../packages/test/lecture_rl/src/index.js';

const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR9kAAAAASUVORK5CYII=';
const candidates = ['alpha', 'beta', 'gamma'].map((label, i) => ({ label, output: 'candidate text ' + i }));
const answer = (stage, score) => JSON.stringify({ criteria: BENCHMARK_RUBRICS[stage].criteria.map(({ id }) => ({ id, score, reason: 'Synthetic controlled score' })), summary: 'Test' });

async function temp(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'zw-lecture-benchmark-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

function replay({ key = 'acct:course:lesson', at = '2026-12-05T13:00:08.000Z', page = 1, scope = {}, ...extra } = {}) {
  return { key, stage: 'mix', model: 'test/generator', runId: randomUUID(), page, at, ms: 8000, ok: true,
    input: 'exact input', output: 'result', ...scope, ...extra };
}

test('same-key parallel replay appends are not lost', async t => {
  const root = await temp(t);
  const rows = Array.from({ length: 24 }, (_, i) => replay({ page: i + 1 }));
  await Promise.all(rows.map(run => appendRun({ root, run })));
  const saved = await readRuns({ root, key: rows[0].key });
  assert.deepEqual(new Set(saved.map(r => r.runId)), new Set(rows.map(r => r.runId)));
});

test('history isolates the account and groups explicit and legacy batches', async t => {
  const root = await temp(t);
  const a = replay(), b = replay({ page: 2, at: '2026-12-05T13:00:10.001Z', ms: 10000 });
  const c = replay({ at: '2026-12-05T13:00:12.000Z' });
  const batchId = randomUUID();
  const d = replay({ batchId, batchStartedAt: '2026-12-05T13:00:00.000Z' });
  const e = replay({ key: 'acct-other:course:lesson' });
  await Promise.all([a,b,c,d,e].map(run => appendRun({ root, run })));
  const groups = await readBenchmarkBatches(root, 'acct', 'mix');
  assert.deepEqual(groups.map(g => [g.legacy, g.count]).sort(), [[false, 1], [true, 1], [true, 2]]);
  assert.ok(groups.some(g => g.id === batchId));
  assert.ok(!groups.flatMap(g => g.rows).some(r => r.runId === e.runId));
});

test('benchmark pairs only matching stage units and exact untruncated input', () => {
  const a = '2026-12-05T13:01:00.000Z', b = '2026-12-05T13:01:02.000Z';
  const x = randomUUID(), y = randomUUID();
  const rows = [replay({ batchId: x, batchStartedAt: a }), replay({ batchId: x, batchStartedAt: a, page: 2 }),
    replay({ batchId: x, batchStartedAt: a, page: 3 }), replay({ batchId: y, batchStartedAt: b }),
    replay({ batchId: y, batchStartedAt: b, page: 2, input: 'rewritten evidence' }),
    replay({ batchId: y, batchStartedAt: b, page: 3, truncated: true })];
  const study = studyFromBatches({ stage: 'mix', batchIds: [x, y] }, groupReplayRuns(rows, 'mix'));
  assert.equal(study.samples.length, 1);
  assert.equal(study.pairs.length, 1);
  assert.equal(study.samples[0].input, 'exact input');
  const retainedIds = study.samples[0].outputs.map(o => o.runId);
  assert.deepEqual(retainedIds, [rows[0].runId, rows[3].runId]);
});

test('faithful original image is mandatory and import panel cannot vary candidates across samples', () => {
  assert.throws(() => importBenchmarkStudy({ stage: 'faithful', samples: [{ candidates }] }), /原图/);
  assert.throws(() => importBenchmarkStudy({ stage: 'faithful', samples: [{ image: png.replace('png', 'jpeg'), candidates }] }), /格式/);
  const study = importBenchmarkStudy({ stage: 'faithful', samples: [{ image: png, candidates }] });
  assert.equal(study.samples[0].image, png);
  assert.equal(study.pairs.length, 3);
  assert.throws(() => importBenchmarkStudy({ stage: 'mix', samples: [{ input: 'x', candidates },
    { input: 'y', candidates: candidates.map(c => ({ ...c, label: c.label + 'x' })) }] }), /同一组/);
});

test('blind responses omit identities; votes and judge scores reload in account scope', async t => {
  const root = await temp(t);
  let account = 'acct';
  let called = 0;
  const service = () => createBenchmark({ root, accountId: async () => account,
    catalog: async () => [{ id: 'provider', models: [{ id: 'judge' }] }],
    createJudge: async () => ({ call: async ({ variable }) => { called++; return answer('mix', +JSON.parse(variable).output.at(-1)); } }) });
  const invoke = service();
  const runKey = 'acct:course:lesson';
  await appendRun({ root, run: replay({ key: runKey }) });
  const before = await readFile(path.join(root, 'runs', encodeURIComponent(runKey) + '.jsonl'));
  const { study } = await invoke('benchmark-import', { stage: 'mix', name: 'study', samples: [{ input: 'original', candidates }] });
  const id = study.id, key = { id, provider: 'provider', model: 'judge' };
  const first = await invoke('benchmark-pair', { id });
  assert.deepEqual(Object.keys(first.pair).sort(), ['id','image','input','left','right']);
  assert.equal(first.pair.input, 'original');
  assert.ok(!JSON.stringify(first).includes('alpha'));
  assert.ok(!Object.hasOwn(first, 'scoreCorrelations'));
  assert.equal(called, 0);
  await invoke('benchmark-score', { ...key, limit: 2 });
  await invoke('benchmark-score', key);
  assert.equal((await invoke('benchmark-score', key)).processed, 0);
  assert.equal(called, 3);
  let review = first;
  for (let i = 0; i < 3; i++) {
    const pairId = review.pair.id;
    const choice = +review.pair.left.at(-1) > +review.pair.right.at(-1) ? 'left' : 'right';
    review = await invoke('benchmark-vote', { id, pairId, choice });
    if (!i) assert.deepEqual((await invoke('benchmark-vote', { id, pairId, choice })).progress, review.progress);
  }
  assert.equal(review.pair, null);
  assert.equal(review.agreement[0].rho, 1);
  assert.equal(review.agreement[0].tau, 1);
  assert.equal(review.agreement[0].matchedPairs, 3);
  assert.equal(review.agreement[0].agreement, 1);
  const { report } = await service()('benchmark-report', { id });
  assert.equal(report.voted, 3);
  assert.equal(report.ranking[0].label, 'gamma');
  const data = await readFile(path.join(root, 'benchmark-v1', createHash('sha256').update(account).digest('hex'), id, 'state.json'), 'utf8');
  assert.ok(Object.values(JSON.parse(data).judges)[0].results);
  assert.deepEqual(await readFile(path.join(root, 'runs', encodeURIComponent(runKey) + '.jsonl')), before);
  account = 'other';
  await assert.rejects(invoke('benchmark-report', { id }), { code: 'NOT_FOUND' });
  assert.deepEqual((await invoke('benchmark-overview', { stage: 'mix' })).studies, []);
  account = '';
  await assert.rejects(invoke('benchmark-pair', { id }), { code: 'AUTH' });
});

test('stability reuses one candidate ordinary score and adds only two rounds', async t => {
  const root = await temp(t);
  let effort = 'none', calls = [], rejectOne = false;
  const service = () => createBenchmark({ root, accountId: async () => 'acct',
    catalog: async () => [{ id: 'p', models: [{ id: 'judge' }] }],
    createJudge: async () => ({ config: { provider: 'p', model: 'judge', reasoningEffort: effort }, call: async request => {
      const { input, output } = JSON.parse(request.variable);
      calls.push(request);
      if (rejectOne) { rejectOne = false; return 'malformed'; }
      return answer('mix', Number(input) * 2 + Number(output.at(-1)));
    } }) });
  let api = service();
  const { study: { id } } = await api('benchmark-import', { stage: 'mix', name: 'v2',
    samples: ['0', '1'].map(input => ({ input, candidates: candidates.slice(0, 2) })) });
  const key = { id, provider: 'p', model: 'judge' };
  const single = await api('benchmark-score', key);
  assert.equal(single.report.judges[0].scored, 4);
  assert.equal(single.report.stability.length, 0);
  const ordinary = calls;
  calls = [];
  const alphaId = single.report.ranking[0].id;
  const repeat = { ...key, mode: 'stability', candidateId: alphaId };
  await assert.rejects(api('benchmark-score', { ...key, mode: 'stability' }), /批次/);
  rejectOne = false;
  const secondRound = await api('benchmark-score', repeat);
  assert.equal(secondRound.processed, 2);
  rejectOne = true;
  const thirdRound = await api('benchmark-score', repeat);
  assert.equal(thirdRound.processed, 2);
  assert.equal(thirdRound.report.stability[0].rounds[2].errors, 1);
  assert.equal(calls.length, 4);
  assert.ok(calls.every(call => JSON.parse(call.variable).output.includes('candidate text 0')));
  api = service();
  effort = 'high';
  await assert.rejects(api('benchmark-score', repeat), { code: 'CONFLICT' });
  effort = 'none';
  const retry = await api('benchmark-score', { ...repeat, retry: true });
  assert.equal(retry.processed, 1);
  const row = retry.report.stability[0];
  assert.equal(retry.report.stability.length, 1);
  assert.equal(row.candidateId, alphaId);
  assert.equal(row.n, 2);
  assert.equal(row.total, 2);
  assert.equal(row.w, null);
  assert.deepEqual(row.rounds.map(r => [r.round, r.scored, r.errors]), [[1, 2, 0], [2, 2, 0], [3, 2, 0]]);
  assert.deepEqual(retry.report.judges, single.report.judges);
  assert.deepEqual(retry.report.scoreCorrelations, single.report.scoreCorrelations);
  assert.equal((await api('benchmark-score', repeat)).processed, 0);
  assert.ok(!Object.hasOwn(await api('benchmark-pair', { id }), 'stability'));
});

test('registered lab HTTP route scores and votes without touching production services', async t => {
  const root = await temp(t);
  let handle, removed = false, activeUser = 'acct', modelCalls = 0;
  let resolveInitialized;
  const initialized = new Promise(resolve => { resolveInitialized = resolve; });
  const dispose = apply({ profileContext: { dir: root },
    logger: { info: resolveInitialized, warn: resolveInitialized },
    zwKnowledge: { listByAccount: async () => [] },
    zwStudy: { user: async () => activeUser ? { id: activeUser } : null,
      invoke: async action => { assert.equal(action, 'models'); return { catalog: [{ id: 'p', models: [{ id: 'judge', inputModalities: ['text'] }] }] }; } },
    zwParser: { llm: { llm: { resolveModelInfo: async () => ({ inputModalities: ['text'] }) },
      resolve: async (_, { selection }) => ({ text: selection }),
      call: async request => { assert.equal(request.stage, 'benchmark'); assert.equal(request.route.model, 'judge'); modelCalls++; return { text: answer('mix', 4) }; } } },
    connection: { fetch: { register: registration => {
      assert.equal(registration.path, ROUTE_PATH); handle = registration.fetch;
      return async () => { removed = true; };
    } } },
  });
  await initialized;
  t.after(dispose);
  const req = (action, payload) => handle(new Request('http://localhost' + ROUTE_PATH + '?action=' + action,
    payload === undefined ? {} : { method: 'POST', body: JSON.stringify(payload) }));
  assert.equal((await req('benchmark-overview')).status, 405);
  let response = await req('benchmark-import', { stage: 'mix', samples: [{ input: 'synthetic', candidates }] });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const { study } = await response.json();
  const data = { id: study.id };
  response = await req('benchmark-score', { ...data, provider: 'p', model: 'judge' });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).report.judges[0].scored, 3);
  assert.equal(modelCalls, 3);
  const firstReport = (await (await req('benchmark-report', data)).json()).report;
  const alphaId = firstReport.ranking[0].id;
  const repeat = { ...data, provider: 'p', model: 'judge', mode: 'stability', candidateId: alphaId };
  for (let i = 0; i < 2; i++) {
    response = await req('benchmark-score', repeat);
    assert.equal(response.status, 200);
    const { report, processed } = await response.json();
    assert.equal(processed, 1);
    assert.equal(report.stability.length, 1);
    assert.equal(report.stability[0].candidateId, alphaId);
    assert.deepEqual(report.stability[0].rounds.map(r => r.scored), [1, i + 1 >= 1 ? 1 : 0, i + 1 >= 2 ? 1 : 0]);
    assert.equal(report.judges[0].scored, 3);
  }
  assert.equal(modelCalls, 5);
  response = await req('benchmark-pair', data);
  const blind = await response.json();
  assert.ok(!Object.hasOwn(blind, 'stability'));
  const { pair } = blind;
  assert.deepEqual(Object.keys(pair).sort(), ['id','image','input','left','right']);
  response = await req('benchmark-vote', { ...data, pairId: pair.id, choice: 'tie' });
  assert.equal((await response.json()).progress.voted, 1);
  activeUser = '';
  assert.equal((await req('benchmark-report', data)).status, 401);
  await dispose();
  assert.ok(removed);
});

test('faithful scoring requires image input and retries only failed judgments', async t => {
  const root = await temp(t);
  let attaches = 0, calls = 0;
  const invoke = createBenchmark({ root, accountId: async () => 'acct', catalog: async () => [{ id: 'p', models: [{ id: 'text', inputModalities: ['text'] }, { id: 'vision', inputModalities: ['text','image'] }] }],
    createJudge: async ({ vision }) => ({ image: async (bytes, type) => { assert.ok(vision); assert.ok(Buffer.isBuffer(bytes)); assert.equal(type, 'image/png'); attaches++; return 'image-ref'; },
      call: async req => { assert.equal(req.image, 'image-ref'); calls++; return calls === 1 ? 'invalid' : answer('faithful', 4); } }) });
  const { study: { id } } = await invoke('benchmark-import', { stage: 'faithful', samples: [{ image: png, candidates: candidates.slice(0,2) }] });
  await assert.rejects(invoke('benchmark-score', { id, provider: 'p', model: 'text' }), /图片/);
  const key = { id, provider: 'p', model: 'vision' };
  const first = await invoke('benchmark-score', key);
  assert.equal(first.report.judges[0].errors, 1);
  assert.equal((await invoke('benchmark-score', key)).processed, 0);
  assert.equal(attaches, 1);
  const retry = await invoke('benchmark-score', { ...key, retry: true });
  assert.equal(retry.report.judges[0].scored, 2);
  assert.equal(retry.report.judges[0].errors, 0);
  await invoke('benchmark-vote', { id, pairId: (await invoke('benchmark-pair', { id })).pair.id, choice: 'skip' });
  const { report } = await invoke('benchmark-report', { id });
  assert.equal(report.skipped, 1);
  assert.equal(report.voted, 0);
  assert.equal(report.judges[0].rho, null);
});