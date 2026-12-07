import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { benchmarkError, benchmarkRubric, decodeBenchmarkImage, importBenchmarkStudy, isStudyId, readBenchmarkBatches, studyFromBatches, studySummary } from './benchmark-studies.js';
import { buildJudgeRequest, parseJudgeScore } from './benchmark-rubrics.js';
import { benchmarkReport } from './benchmark-stats.js';
import { stabilitySummary } from './benchmark-stability.js';

const emptyState = () => ({ votes: {}, judges: {} });
const hash = value => createHash('sha256').update(value).digest('hex');
const choices = new Set(['left', 'right', 'tie', 'skip']);
const MAX_JUDGES = 12;
const stableJson = value => JSON.stringify(value, (_, entry) => entry && typeof entry === 'object' && !Array.isArray(entry)
  ? Object.fromEntries(Object.keys(entry).sort().map(key => [key, entry[key]])) : entry);
const hasScore = (entries, id) => {
  const row = entries && Object.hasOwn(entries, id) ? entries[id] : undefined;
  return Number.isFinite(row?.total) && row.error == null;
};

function reportWithStability(study, state) {
  return { ...benchmarkReport(study, state), stability: stabilitySummary(study, Object.values(state.judges)) };
}

async function readOptional(file) {
  return readFile(file, 'utf8').then(JSON.parse).catch(error => {
    if (error.code === 'ENOENT') return null;
    throw error;
  });
}

async function saveJson(file, data) {
  const temp = file + '.' + randomUUID() + '.tmp';
  await mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  try {
    await writeFile(temp, JSON.stringify(data) + '\n', { flag: 'wx', encoding: 'utf8', mode: 0o600 });
    await rename(temp, file);
  } catch (error) {
    await rm(temp, { force: true }).catch(() => {});
    throw error;
  }
}

function nextPair(study, state) {
  const current = study.pairs.find(pair => !Object.hasOwn(state.votes, pair.id));
  let pair = null;
  if (current) {
    const sample = study.samples.find(row => row.id === current.sampleId);
    const output = id => sample.outputs.find(row => row.id === id).output;
    pair = { id: current.id, input: sample.input, image: sample.image, left: output(current.left), right: output(current.right) };
  }
  const { pairs, voted, skipped, judges } = benchmarkReport(study, state, { includeScoreCorrelations: false });
  return { pair, progress: { pairs, voted, skipped }, agreement: judges.map(({ label, rho, tau, n, matchedPairs, matchedSamples, agreement: pairAgreement }) =>
    ({ label, rho, tau, n, matchedPairs, matchedSamples, agreement: pairAgreement })) };
}

export function createBenchmark({ root, accountId, catalog, createJudge }) {
  const locks = new Map();
  const running = new Set();
  const liveBatches = (account, stage) => readBenchmarkBatches(root, account, stage);
  const studyRoot = account => path.join(root, 'benchmark-v1', hash(account));
  const studyDir = (account, id) => path.join(studyRoot(account), id);

  async function mutate(dir, fn) {
    const operation = (locks.get(dir) ?? Promise.resolve()).catch(() => {}).then(async () => {
      const file = path.join(dir, 'state.json');
      const state = await readOptional(file) ?? emptyState();
      const next = await fn(state);
      await saveJson(file, state);
      return next ?? state;
    });
    locks.set(dir, operation);
    try { return await operation; }
    finally { if (locks.get(dir) === operation) locks.delete(dir); }
  }

  async function overview(account, stage) {
    const rubric = benchmarkRubric(stage);
    const base = studyRoot(account);
    const entries = await readdir(base, { withFileTypes: true }).catch(error => {
      if (error.code === 'ENOENT') return [];
      throw error;
    });
    const saved = await Promise.all(entries.filter(e => e.isDirectory() && isStudyId(e.name)).map(async entry => {
      const dir = path.join(base, entry.name);
      return await readOptional(path.join(dir, 'meta.json')) ?? null;
    }));
    const studies = saved.filter(row => row?.stage === stage).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const batches = (await liveBatches(account, stage)).map(({ id, model, startedAt, count, legacy }) => ({ id, model, startedAt, count, legacy }));
    return { stage, rubric, batches, studies };
  }

  async function evaluate(study, dir, data, signal) {
    const { provider, model } = data;
    if (data.mode != null && data.mode !== 'stability') throw benchmarkError('无效的评分模式');
    const stability = data.mode === 'stability';
    if (typeof provider !== 'string' || typeof model !== 'string') throw benchmarkError('请选择有效的打分模型');
    const label = provider + '/' + model;
    const judgeId = hash(JSON.stringify([provider, model]));
    const candidateId = stability ? data.candidateId : null;
    if (stability && (typeof candidateId !== 'string' || !study.candidates.some(row => row.id === candidateId))) {
      throw benchmarkError('请选择要复评的批次');
    }
    const runKey = dir + ':' + judgeId + (candidateId ? ':' + candidateId : '');
    if (running.has(runKey)) throw benchmarkError('此评委正在评分', 'BUSY');
    running.add(runKey);
    try {
      const state = await readOptional(path.join(dir, 'state.json')) ?? emptyState();
      const rubric = benchmarkRubric(study.stage);
      if (JSON.stringify(rubric) !== JSON.stringify(study.rubric)) throw benchmarkError('量表已更新，请重新创建评测集后评分', 'CONFLICT');
      const saved = state.judges[judgeId];
      const found = (await catalog()).find(row => row.id === provider)?.models?.find(row => row.id === model);
      if (!found) throw benchmarkError('此打分模型已经不在当前模型目录中');
      if (study.stage === 'faithful' && !found.inputModalities?.includes('image')) throw benchmarkError('课件转写需要支持图片输入的评委模型');
      const grader = await createJudge({ provider, model, vision: study.stage === 'faithful', signal });
      const signature = stability ? hash(stableJson(['stability-v2', provider, model, grader.config ?? null,
        buildJudgeRequest(study.stage, '', '').constant])) : null;
      if (stability) {
        if (saved?.stability && saved.stability.schema !== 'stability-v2') throw benchmarkError('旧版稳定性数据不能与按批次复评混用；请清除旧数据后重试', 'CONFLICT');
        if (saved?.stability && saved.stability.signature !== signature) throw benchmarkError('评分提示或模型配置已变更，不能混入同一组复评；请恢复原配置', 'CONFLICT');
      }
      const allOutputs = study.samples.flatMap(sample => sample.outputs.map(row => ({ sample, row })));
      const outputs = stability ? allOutputs.filter(({ row }) => row.candidateId === candidateId) : allOutputs;
      if (!outputs.length) throw benchmarkError('该批次没有可评分的输出');
      if (stability) {
        const missing = outputs.filter(({ row }) => !hasScore(saved?.results, row.id)).length;
        if (missing) throw benchmarkError('该批次有 ' + missing + ' 份输出尚无有效单轮评分，请先完成普通评分');
      }
      let roundEntries = [saved?.results ?? {}];
      if (stability) {
        const group = saved?.stability?.schema === 'stability-v2' ? saved.stability.groups?.[candidateId] : null;
        roundEntries = group?.rounds ?? [{}, {}];
      }
      const limit = Number.isInteger(data.limit) ? Math.max(1, Math.min(8, data.limit)) : 8;
      let round = 0;
      let tasks = [];
      for (; round < roundEntries.length; round++) {
        const entries = roundEntries[round];
        tasks = outputs.filter(({ row }) => data.retry === true ? Boolean(entries[row.id]?.error) : !Object.hasOwn(entries, row.id)).slice(0, limit);
        if (tasks.length) break;
      }
      if (!tasks.length) return { processed: 0, report: reportWithStability(study, state) };
      if (!saved && Object.keys(state.judges).length >= MAX_JUDGES) throw benchmarkError('每个评测集最多可使用 12 个评委模型');
      await mutate(dir, latest => {
        if (!latest.judges[judgeId]) {
          if (Object.keys(latest.judges).length >= MAX_JUDGES) throw benchmarkError('每个评测集最多可使用 12 个评委模型');
          latest.judges[judgeId] = { id: judgeId, label, provider, model, results: {} };
        }
        if (!stability) return;
        const judge = latest.judges[judgeId];
        if (judge.stability && judge.stability.schema !== 'stability-v2') {
          throw benchmarkError('旧版稳定性数据不能与按批次复评混用；请清除旧数据后重试', 'CONFLICT');
        }
        if (judge.stability && judge.stability.signature !== signature) {
          throw benchmarkError('评分提示或模型配置已变更，不能混入同一组复评；请恢复原配置', 'CONFLICT');
        }
        judge.stability ??= { schema: 'stability-v2', startedAt: new Date().toISOString(), signature, groups: {} };
        const group = judge.stability.groups[candidateId] ??= { rounds: [{}, {}] };
        while (group.rounds.length < 2) group.rounds.push({});
      });
      const images = new Map();
      const calls = await Promise.all(tasks.map(async ({ sample, row }) => {
        const at = () => new Date().toISOString();
        try {
          signal?.throwIfAborted();
          const request = buildJudgeRequest(study.stage, sample.input, row.output);
          if (sample.image) {
            if (!images.has(sample.id)) {
              const { bytes, mediaType } = decodeBenchmarkImage(sample.image);
              images.set(sample.id, Promise.resolve().then(() => grader.image(bytes, mediaType)));
            }
            request.image = await images.get(sample.id);
          }
          const raw = await grader.call(request);
          let score;
          try { score = parseJudgeScore(study.stage, typeof raw === 'string' ? raw : raw?.text, row.output); }
          catch { return [row.id, { error: 'JUDGE_FORMAT', at: at() }]; }
          return [row.id, { ...score, at: at() }];
        } catch {
          if (signal?.aborted) return null;
          return [row.id, { error: 'JUDGE_CALL', at: at() }];
        }
      }));
      const completed = calls.filter(Boolean);
      const latest = await mutate(dir, current => {
        const judge = current.judges[judgeId];
        const target = stability ? judge.stability.groups[candidateId].rounds[round] : judge.results;
        Object.assign(target, Object.fromEntries(completed));
      });
      return { processed: completed.length, report: reportWithStability(study, latest) };
    } finally { running.delete(runKey); }
  }

  return async function benchmark(action, data = {}, signal) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw benchmarkError('无效的评测请求');
    const account = await accountId();
    if (typeof account !== 'string' || !account) throw benchmarkError('请先登录工作台', 'AUTH');
    if (action === 'benchmark-overview') return overview(account, data.stage ?? 'mix');
    if (action === 'benchmark-create' || action === 'benchmark-import') {
      benchmarkRubric(data.stage);
      const study = action === 'benchmark-import' ? importBenchmarkStudy(data) : studyFromBatches(data, await liveBatches(account, data.stage));
      const dir = studyDir(account, study.id);
      const summary = studySummary(study);
      await saveJson(path.join(dir, 'study.json'), study);
      await saveJson(path.join(dir, 'meta.json'), summary);
      return { study: summary };
    }
    if (!isStudyId(data.id)) throw benchmarkError('评测不存在', 'NOT_FOUND');
    const dir = studyDir(account, data.id);
    const study = await readOptional(path.join(dir, 'study.json'));
    if (!study) throw benchmarkError('评测不存在', 'NOT_FOUND');
    const state = () => readOptional(path.join(dir, 'state.json')).then(result => result ?? emptyState());
    if (action === 'benchmark-report') return { report: reportWithStability(study, await state()) };
    if (action === 'benchmark-pair') return nextPair(study, await state());
    if (action === 'benchmark-score') return evaluate(study, dir, data, signal);
    if (action === 'benchmark-vote') {
      if (!choices.has(data.choice) || !isStudyId(data.pairId)) throw benchmarkError('无效的评审选项');
      const next = await mutate(dir, current => {
        const previous = current.votes[data.pairId];
        if (previous?.choice === data.choice) return;
        const pair = study.pairs.find(row => !Object.hasOwn(current.votes, row.id));
        if (pair?.id !== data.pairId) throw benchmarkError('这一对已处理，请重新加载盲评', 'CONFLICT');
        current.votes[pair.id] = { choice: data.choice, at: new Date().toISOString() };
      });
      return nextPair(study, next);
    }
    throw benchmarkError('未知的评测操作', 'NOT_FOUND');
  };
}
