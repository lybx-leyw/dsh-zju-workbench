import { createHash, randomInt, randomUUID } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { BENCHMARK_RUBRICS } from './benchmark-rubrics.js';

const MAX_SAMPLES = 200;
const MAX_CANDIDATES = 8;
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const MAX_STUDY_BYTES = 12 * 1024 * 1024;
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

export function benchmarkError(message, code = 'INPUT') {
  return Object.assign(new Error(message), { code });
}

export function benchmarkRubric(stage) {
  if (!Object.hasOwn(BENCHMARK_RUBRICS, stage)) throw benchmarkError('未知评测阶段');
  return BENCHMARK_RUBRICS[stage];
}

export function isStudyId(id) {
  return typeof id === 'string' && UUID.test(id);
}

const sha = value => createHash('sha256').update(value).digest('hex');
const owns = (run, account) => typeof run?.key === 'string' && run.key.startsWith(account + ':');
const hasText = value => typeof value === 'string' && Boolean(value.trim());
const canCompare = run => run.ok === true && !run.error && hasText(run.input) && hasText(run.output)
  && (run.truncated === false || (run.truncated == null && run.input.length < 20000 && run.output.length < 20000));
const submitTime = run => Date.parse(run.at) - run.ms;
const identity = run => JSON.stringify([run.key, run.stage, run.page ?? null, run.chapter ?? null, run.topic ?? null, sha(run.input)]);

export function groupReplayRuns(runs, stage) {
  const explicit = new Map();
  const legacy = new Map();
  for (const run of runs) {
    if (run.stage !== stage || typeof run.runId !== 'string') continue;
    if (isStudyId(run.batchId) && Number.isFinite(Date.parse(run.batchStartedAt))) {
      if (!explicit.has(run.batchId)) explicit.set(run.batchId, { id: run.batchId, model: run.model, startedAt: run.batchStartedAt, legacy: false, rows: [] });
      explicit.get(run.batchId).rows.push(run);
    } else if (Number.isFinite(run.ms) && run.ms >= 0 && Number.isFinite(submitTime(run))) {
      const lane = JSON.stringify([run.model ?? null, run.workers ?? null]);
      if (!legacy.has(lane)) legacy.set(lane, []);
      legacy.get(lane).push(run);
    }
  }
  const batches = [...explicit.values()];
  for (const [lane, rows] of legacy) {
    let batch = null;
    for (const run of rows.sort((a, b) => submitTime(a) - submitTime(b) || a.runId.localeCompare(b.runId))) {
      const t = submitTime(run);
      if (!batch || t - batch.first > 500) {
        batch = { id: 'legacy-' + sha(JSON.stringify([stage, lane, t])), model: run.model, startedAt: new Date(t).toISOString(), legacy: true, first: t, rows: [] };
        batches.push(batch);
      }
      batch.rows.push(run);
    }
  }
  return batches.map(batch => ({ ...batch, model: batch.model ?? '未记录模型', count: batch.rows.length }))
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt) || a.id.localeCompare(b.id));
}

export async function readBenchmarkBatches(root, account, stage) {
  if (stage === 'faithful') return [];
  const dir = path.join(root, 'runs');
  const files = await readdir(dir, { withFileTypes: true }).catch(error => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  const prefix = encodeURIComponent(account + ':');
  const runs = [];
  const seen = new Set();
  for (const file of files) {
    if (!file.isFile() || !file.name.startsWith(prefix) || !file.name.endsWith('.jsonl')) continue;
    const body = await readFile(path.join(dir, file.name), 'utf8');
    for (const line of body.split(/\r?\n/)) {
      if (!line.trim()) continue;
      let run;
      try { run = JSON.parse(line); } catch { continue; }
      if (!owns(run, account) || run.stage !== stage || seen.has(run.runId)) continue;
      seen.add(run.runId);
      runs.push(run);
    }
  }
  return groupReplayRuns(runs, stage);
}

function shuffled(list) {
  const result = [...list];
  for (let i = result.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function makePairs(samples) {
  const perSample = shuffled(samples).map(sample => {
    const pairs = [];
    for (let a = 0; a < sample.outputs.length; a++) {
      for (let b = a + 1; b < sample.outputs.length; b++) {
        const [left, right] = randomInt(2) ? [a, b] : [b, a];
        pairs.push({ id: randomUUID(), sampleId: sample.id, left: sample.outputs[left].id, right: sample.outputs[right].id });
      }
    }
    return shuffled(pairs);
  });
  return Array.from({ length: Math.max(...perSample.map(pairs => pairs.length)) }, (_, i) =>
    shuffled(perSample.flatMap(pairs => pairs[i] ? [pairs[i]] : []))).flat();
}

function makeStudy({ stage, name, candidates, samples, source }) {
  if (!samples.length) throw benchmarkError('所选批次没有共同且可读的输入和输出');
  if (samples.length > MAX_SAMPLES) throw benchmarkError('每个评测集最多 ' + MAX_SAMPLES + ' 条样本，请先缩小选集');
  const title = hasText(name) ? name.trim() : stage + ' 评测';
  if (title.length > 100) throw benchmarkError('评测名称不能超过 100 字符');
  const study = { id: randomUUID(), name: title, stage, createdAt: new Date().toISOString(), rubric: benchmarkRubric(stage), candidates, samples, pairs: makePairs(samples), source };
  if (Buffer.byteLength(JSON.stringify(study)) > MAX_STUDY_BYTES) throw benchmarkError('评测集超过 12 MiB，请拆分后导入');
  return study;
}

export function studyFromBatches({ stage, name, batchIds }, batches) {
  benchmarkRubric(stage);
  if (stage === 'faithful') throw benchmarkError('课件转写评测需要导入课件原图');
  if (!Array.isArray(batchIds) || batchIds.length < 2 || batchIds.length > MAX_CANDIDATES || new Set(batchIds).size !== batchIds.length) {
    throw benchmarkError('请选择 2–8 个不同的重放批次');
  }
  const selected = batchIds.map(id => batches.find(batch => batch.id === id));
  if (selected.some(batch => !batch)) throw benchmarkError('重放批次不存在，请刷新后重试', 'NOT_FOUND');
  const indexes = selected.map(batch => {
    const map = new Map();
    const ordered = [...batch.rows].sort((a, b) => (a.batchIndex ?? Infinity) - (b.batchIndex ?? Infinity) || a.at.localeCompare(b.at) || a.runId.localeCompare(b.runId));
    for (const run of ordered) if (canCompare(run) && !map.has(identity(run))) map.set(identity(run), run);
    return map;
  });
  const candidates = selected.map(batch => ({ id: randomUUID(), label: batch.model + ' · ' + batch.startedAt, batchId: batch.id }));
  const samples = [];
  for (const [key, first] of indexes[0]) {
    const rows = indexes.map(map => map.get(key));
    if (rows.some(run => !run || run.input !== first.input)) continue;
    samples.push({ id: randomUUID(), input: first.input, image: null,
      outputs: rows.map((r, i) => ({ id: randomUUID(), candidateId: candidates[i].id, output: r.output, runId: r.runId })) });
  }
  return makeStudy({ stage, name, candidates, samples, source: { kind: 'replay', batches: selected.map((batch, i) => ({ id: batch.id, count: batch.count, usableUnique: indexes[i].size, legacy: batch.legacy })) } });
}

export function decodeBenchmarkImage(value) {
  if (typeof value !== 'string' || value.length > Math.ceil(MAX_IMAGE_BYTES / 3) * 4 + 32) throw benchmarkError('课件原图不得超过 2 MiB');
  const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!match) throw benchmarkError('请提供 PNG、JPEG 或 WebP 的 base64 原图');
  const [, mediaType, base64] = match;
  const bytes = Buffer.from(base64, 'base64');
  const magic = bytes.subarray(0, 12).toString('hex');
  const valid = mediaType === 'image/png' ? magic.startsWith('89504e470d0a1a0a') : mediaType === 'image/jpeg' ? magic.startsWith('ffd8ff') : magic.startsWith('52494646') && magic.endsWith('57454250');
  if (!valid || bytes.length > MAX_IMAGE_BYTES || bytes.toString('base64') !== base64) throw benchmarkError('原图的格式或编码无效');
  return { bytes, mediaType };
}

export function importBenchmarkStudy({ stage, name, samples: rows }) {
  benchmarkRubric(stage);
  if (!Array.isArray(rows) || !rows.length || rows.length > MAX_SAMPLES) throw benchmarkError('请导入 1–200 条样本');
  const labels = new Map();
  const samples = rows.map((row, i) => {
    const prefix = '样本 ' + (i + 1) + '：';
    const input = typeof row?.input === 'string' ? row.input : '';
    if (input.length > 40000 || (stage !== 'faithful' && !hasText(input))) throw benchmarkError(prefix + '参考输入不能为空，且不超过 40,000 字符');
    const image = stage === 'faithful' ? row?.image : null;
    if (stage === 'faithful') decodeBenchmarkImage(image);
    if (!Array.isArray(row?.candidates) || row.candidates.length < 2 || row.candidates.length > MAX_CANDIDATES) throw benchmarkError(prefix + '需要 2–8 个候选');
    const seen = new Set();
    const outputs = row.candidates.map(candidate => {
      if (!hasText(candidate?.label) || !hasText(candidate?.output) || candidate.label.trim().length > 100 || candidate.output.length > 40000) throw benchmarkError(prefix + '候选名称或正文不合法');
      const label = candidate.label.trim();
      if (seen.has(label)) throw benchmarkError(prefix + '候选名称重复');
      seen.add(label);
      if (!labels.has(label)) labels.set(label, { id: randomUUID(), label });
      return { id: randomUUID(), candidateId: labels.get(label).id, output: candidate.output };
    });
    if (seen.size !== labels.size || (i > 0 && seen.size !== rows[0].candidates.length)) throw benchmarkError(prefix + '各样本必须使用同一组候选名称');
    return { id: randomUUID(), input, image, outputs };
  });
  return makeStudy({ stage, name, candidates: [...labels.values()], samples, source: { kind: 'import' } });
}

export function studySummary(study) {
  return { id: study.id, name: study.name, stage: study.stage, samples: study.samples.length, candidates: study.candidates.length, createdAt: study.createdAt };
}
