/**
 * `@lybx-leyw/dsh-zju-test-lecture-rl` —— 讲义实验室。
 *
 * 为 agentic RL 采样训练资料：按**课程**抽样历史讲义里的请求单元（页/块/知识点），
 * 用实验台自己的模型与并发配置重放，结果只追加、不改已生成的讲义。
 *
 * # 能重放哪些阶段
 *
 * 判据只有一个：**这个阶段的输入能不能从已存记录里原样重建**。
 *
 * | 阶段 | 输入 | 可重放 |
 * | --- | --- | --- |
 * | faithful | 课件页的**图片** | 否 —— 记录里没有图，只有图被转写后的文字 |
 * | mix | 该页字幕 + 该页转写稿 | 是 |
 * | merge | 该页的块正文 | 是 |
 * | outline | 整节所有块 | 是 |
 * | lecture | 一个知识点（树 + 块 + 课件线索） | 是 |
 * | polish | 已生成讲义的整章正文 | 是 |
 *
 * faithful 不可重放这条不隐藏：它在界面上标成「需要课件图片」，不参与抽样。
 * 硬造一个没有图的输入只会产出无法归因的结果。
 *
 * # 为什么按课程采样
 *
 * 训练资料要的是**分布**，不是某一节的流水账。同一门课里的页共享课件风格与讲者口音，
 * 把整节列出再让人逐页勾选，既看不出分布，也做不出「正常/失败各采多少」这种可控配额。
 * 所以主视图是课程 + 完成度占比，采样按配额抽。
 */
import path from 'node:path';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { WorkerPoolLlm, normalizeWorkers } from '@lybx-leyw/dsh-zju-core-parser/worker-pool';
import { exportSnapshots } from './jsonl.js';
import { appendRun, readRuns, makeRun, summarizeRuns, timePolygon } from './runs.js';
import { pageKind, stageLabels, buildVariable } from './stages.js';
import { sampleUnits } from './sampler.js';
import { randomUUID } from 'node:crypto';
import { createBenchmark } from './benchmark.js';

export const name = 'zw-lecture-rl';
export const inject = ['zwKnowledge', 'zwParser', 'zwStudy', 'connection', 'profileContext'];

export const ROUTE_PATH = '/api/zw-lecture-rl';

const PACKAGE_ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const PARSER_ROOT = path.resolve(PACKAGE_ROOT, '../../core/parser');
const LECTURE_ROOT = path.resolve(PACKAGE_ROOT, '../../core/lecture');

/** 读阶段对应的系统提示词 —— 现读，避免和上游漂开。 */
async function stagePrompt(stage) {
  const grab = async (file, name) => {
    const source = await readFile(path.join(file), 'utf8');
    const marker = name + ' = ';
    const at = source.indexOf(marker);
    if (at < 0) throw new Error('找不到 ' + name);
    const from = at + marker.length;
    const quote = source[from] === '\'' ? '\'' : '`';
    return source.slice(from + 1, source.indexOf(quote, from + 1));
  };
  if (stage === 'merge') return grab(path.join(PARSER_ROOT, 'src/organize.js'), 'ORGANIZE_PROMPT');
  if (stage === 'lecture') return grab(path.join(LECTURE_ROOT, 'src/polish.js'), 'kLectureWrittenSystemPrompt');
  if (stage === 'polish') return grab(path.join(LECTURE_ROOT, 'src/polish.js'), 'kLecturePolishSystemPrompt');
  const templates = JSON.parse(await readFile(path.join(PARSER_ROOT, 'assets/prompts.json'), 'utf8'));
  if (stage === 'outline') return templates.outline;
  return templates[stage] ?? '';
}

/** 统一响应：宿主 HTTP 通道要一个真正的 Response，不能用 Node 的 res.end。 */
function reply(status, payload) {
  return Response.json(payload, { status, headers: { 'cache-control': 'no-store' } });
}

export function apply(ctx) {
  const root = path.join(ctx.profileContext.dir, 'data/zw-lecture-rl');
  console.info('[lecture-rl] apply：讲义实验室，实验目录 ' + root);

  const accountId = async () => {
    const user = await ctx.zwStudy.user();
    return user?.id ? String(user.id) : null;
  };

  async function records() {
    const account = await accountId();
    if (!account) return [];
    return ctx.zwKnowledge.listByAccount({ accountId: account });
  }

  /* ── 模型配置：实验台自己的一份 ───────────────────────────────── */
  const modelsFile = path.join(root, 'models.json');
  async function readModels() {
    try {
      const raw = JSON.parse(await readFile(modelsFile, 'utf8'));
      if (Array.isArray(raw.workers) && raw.workers.length) return normalizeWorkers(raw.workers);
    } catch (error) {
      if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error;
    }
    const seed = ctx.zwStudy.effectiveWorkers();
    if (seed.length) {
      const workers = normalizeWorkers(seed);
      await writeFile(modelsFile, JSON.stringify({ schema: 1, workers }, null, 2), 'utf8');
      return workers;
    }
    return [];
  }
  const catalog = async () => (await ctx.zwStudy.invoke('models', { purpose: 'lecture' })).catalog ?? [];

  /* ── 课程与节次名 ─────────────────────────────────────────────── */
  const names = { courses: null, lessons: new Map() };
  async function courseNames() {
    if (names.courses) return names.courses;
    const list = await ctx.zwStudy.invoke('courses');
    const map = new Map();
    for (const course of list.items ?? list ?? []) {
      if (course?.id != null && course?.title) map.set(String(course.id), course.title);
    }
    names.courses = map;
    return map;
  }
  async function lessonNames(courseId) {
    const key = String(courseId);
    if (names.lessons.has(key)) return names.lessons.get(key);
    let map = new Map();
    try {
      const list = await ctx.zwStudy.invoke('lessons', { courseId: key });
      map = new Map((list.items ?? []).map(lesson => [String(lesson.subId ?? lesson.id), lesson.title ?? '']));
    } catch { /* 课程可能已从课表移除 */ }
    names.lessons.set(key, map);
    return map;
  }

  /**
   * 按课程汇总：每门课有多少节、多少页，其中正常/部分完成/失败各多少。
   *
   * 这是实验室的主视图 —— 采样要看的是分布，不是节次清单。
   */
  async function courses() {
    const list = await records();
    const coursesMap = await courseNames();
    const byCourse = new Map();
    for (const record of list) {
      const courseId = String(record.courseId);
      if (!byCourse.has(courseId)) byCourse.set(courseId, { courseId,
        courseTitle: coursesMap.get(courseId) ?? record.courseTitle ?? null,
        lessons: [], counts: { ok: 0, partial: 0, failed: 0 }, pages: 0 });
      const entry = byCourse.get(courseId);
      const lessons = await lessonNames(courseId);
      const pages = record.pages ?? [];
      const counts = { ok: 0, partial: 0, failed: 0 };
      for (const page of pages) counts[pageKind(page)] += 1;
      entry.lessons.push({ key: [record.accountId, record.courseId, record.subId].join(':'),
        subId: String(record.subId), lessonTitle: lessons.get(String(record.subId)) ?? record.lessonTitle ?? null,
        status: record.status, pages: pages.length, counts,
        blocks: (record.blocks ?? []).length, chapters: (record.lecture?.chapters ?? []).length });
      entry.pages += pages.length;
      for (const kind of ['ok', 'partial', 'failed']) entry.counts[kind] += counts[kind];
    }
    const rows = [...byCourse.values()].sort((a, b) => b.pages - a.pages);
    for (const row of rows) row.lessons.sort((a, b) => a.subId.localeCompare(b.subId));
    return rows;
  }

  /**
   * 按阶段抽出可重放的请求单元。
   *
   * `courseIds` 为空表示**跨课程**：整个账号下所有课程一起进候选池。
   * 训练集本来就该跨课程抽 —— 只在单门课里抽，门课之间的差异（讲者、课件风格、
   * 学科难度）会被当成样本噪声。
   *
   * 每个阶段的重放粒度不同：mix/merge 是一页，outline 是一节，lecture 是一个知识点，
   * polish 是一章。粒度定错的话，「采 20 条」在不同阶段意味着完全不同的数据量。
   */
  async function draw({ stage, courseIds, courseId, quota, mode = 'quota', by = 'kind', size = 100, alpha = null, seed }) {
    const wanted = Array.isArray(courseIds) && courseIds.length ? courseIds.map(String)
      : courseId ? [String(courseId)] : null;
    const list = (await records()).filter(record => !wanted || wanted.includes(String(record.courseId)));
    if (!list.length) throw Object.assign(new Error('没有匹配的历史记录'), { code: 'NOT_FOUND' });
    const items = [];
    for (const record of list) {
      const key = [record.accountId, record.courseId, record.subId].join(':');
      const base = { key, courseId: String(record.courseId), subId: String(record.subId) };
      if (stage === 'mix' || stage === 'merge') {
        for (const page of record.pages ?? []) items.push({ ...base, page: page.page, kind: pageKind(page) });
      } else if (stage === 'outline') {
        if ((record.blocks ?? []).length) items.push({ ...base, kind: record.status === 'ready' ? 'ok' : 'partial' });
      } else if (stage === 'lecture') {
        (record.lecture?.chapters ?? []).forEach((chapter, chapterIndex) => {
          (chapter.topics ?? []).forEach((topic, topicIndex) => {
            items.push({ ...base, chapter: chapterIndex, topic: topicIndex, kind: 'ok' });
          });
        });
      } else if (stage === 'polish') {
        (record.lecture?.chapters ?? []).forEach((chapter, chapterIndex) => {
          items.push({ ...base, chapter: chapterIndex, kind: 'ok' });
        });
      }
    }
    return sampleUnits({ items, mode, by, quota, size, alpha, seed: Number(seed) || 1 });
  }

  /** 重放一批请求单元。 */
  const benchmark = createBenchmark({ root, accountId, catalog, createJudge: async ({ provider, model, vision, signal }) => {
    const pool = new WorkerPoolLlm({ base: ctx.zwParser.llm, entries: [{ provider, model, workers: 4 }] });
    const routes = await pool.resolve(signal, { vision });
    return {
      config: vision ? routes.vision : routes.text,
      image: (bytes, mediaType) => pool.image(bytes, mediaType, 'benchmark-page'),
      call: request => pool.call({ ...request, signal, stage: 'benchmark' }),
    };
  } });

  async function rerun({ stage, items, concurrency }) {
    const labels = stageLabels();
    if (!labels[stage]) throw Object.assign(new Error('未知阶段：' + stage), { code: 'INPUT' });
    if (labels[stage].replayable === false) throw Object.assign(new Error(labels[stage].reason), { code: 'NOT_REPLAYABLE' });
    if (!Array.isArray(items) || !items.length) throw Object.assign(new Error('没有要重放的项'), { code: 'INPUT' });
    const base = await readModels();
    if (!base.length) throw Object.assign(new Error('实验台还没有模型配置'), { code: 'CONFIG' });
    const entries = concurrency === 'single' ? base.map(row => ({ ...row, workers: 1 })) : base;
    const pool = new WorkerPoolLlm({ base: ctx.zwParser.llm, entries });
    await pool.prepare();
    const model = pool.snapshot.map(item => item.provider + '/' + item.model).join(', ');
    const lanes = pool.snapshot.map(item => ({ provider: item.provider, model: item.model, workers: item.workers }));
    const constant = await stagePrompt(stage);
    const list = await records();
    const byKey = new Map(list.map(record => [[record.accountId, record.courseId, record.subId].join(':'), record]));

    // 一次请求 = 一个输入单元；多个单元同时提交，由池子按配额排队。
    const batchId = randomUUID();
    const batchStartedAt = new Date().toISOString();
    const results = await Promise.all(items.map(async (item, batchIndex) => {
      const record = byKey.get(item.key);
      const startedAt = Date.now();
      let variable = '';
      try {
        if (!record) throw Object.assign(new Error('找不到记录：' + item.key), { code: 'NOT_FOUND' });
        variable = buildVariable(stage, record, item);
        const result = await pool.call({ stage, constant, variable });
        const output = typeof result === 'string' ? result : (result?.text ?? '');
        const run = makeRun({ key: item.key, stage, model, input: variable, output, ok: true, ms: Date.now() - startedAt });
        Object.assign(run, { batchId, batchStartedAt, batchIndex, page: item.page ?? null, chapter: item.chapter ?? null,
          topic: item.topic ?? null, kind: item.kind ?? null, workers: lanes });
        await appendRun({ root, run });
        return run;
      } catch (error) {
        const run = makeRun({ key: item.key, stage, model, input: variable, output: '', ok: false, error: error?.message ?? error, ms: Date.now() - startedAt });
        Object.assign(run, { batchId, batchStartedAt, batchIndex, page: item.page ?? null, chapter: item.chapter ?? null,
          topic: item.topic ?? null, kind: item.kind ?? null, workers: lanes });
        await appendRun({ root, run });
        return run;
      }
    }));
    const failed = results.filter(run => !run.ok);
    if (failed.length === results.length) throw new Error(failed[0].error ?? '全部失败');
    return results;
  }

  const remove = ctx.connection.fetch.register({
    path: ROUTE_PATH,
    methods: ['GET', 'POST'],
    requestBody: 'buffered',
    fetch: async (request) => {
      const url = new URL(request.url, 'http://localhost');
      const action = url.searchParams.get('action') ?? 'overview';
      if (action.startsWith('benchmark-')) {
        if (request.method !== 'POST') return reply(405, { ok: false, error: { code: 'METHOD', message: '评测操作只接受 POST' } });
        try {
          const text = await request.text();
          if (Buffer.byteLength(text) > 12 * 1024 * 1024) return reply(413, { ok: false, error: { code: 'SIZE', message: '评测导入不得超过 12 MiB' } });
          let data;
          try { data = JSON.parse(text); } catch { return reply(400, { ok: false, error: { code: 'INPUT', message: '无效的评测请求 JSON' } }); }
          return reply(200, { ok: true, ...(await benchmark(action, data, request.signal)) });
        } catch (error) {
          const byCode = new Map([['INPUT', 400], ['AUTH', 401], ['NOT_FOUND', 404], ['CONFLICT', 409], ['BUSY', 409]]);
          const status = byCode.get(error?.code);
          return reply(status ?? 500, { ok: false, error: { code: status ? error.code : 'FAILED', message: status ? error.message : '评测操作失败，请重试并检查模型配置' } });
        }
      }
      try {
        if (action === 'overview') {
          const rows = await courses();
          const totals = rows.reduce((sum, row) => {
            for (const kind of ['ok', 'partial', 'failed']) sum[kind] += row.counts[kind];
            sum.pages += row.pages;
            sum.lessons += row.lessons.length;
            return sum;
          }, { ok: 0, partial: 0, failed: 0, pages: 0, lessons: 0 });
          return reply(200, { ok: true, courses: rows, totals, stages: stageLabels(), workers: await readModels() });
        }
        if (action === 'models') {
          return reply(200, { ok: true, catalog: await catalog(), workers: await readModels() });
        }
        if (action === 'models-save' && request.method === 'POST') {
          const payload = await request.json();
          const workers = normalizeWorkers(payload?.workers ?? []);
          await writeFile(modelsFile, JSON.stringify({ schema: 1, workers }, null, 2), 'utf8');
          return reply(200, { ok: true, workers });
        }
        if (action === 'sample' && request.method === 'POST') {
          const body = await request.json();
          const result = await draw(body);
          return reply(200, { ok: true, items: result.items, plan: result.plan });
        }
        if (action === 'runs') {
          return reply(200, { ok: true, runs: await readRuns({ root, key: url.searchParams.get('key') }) });
        }
        if (action === 'export') {
          const list = await records();
          return reply(200, { ok: true, ...(await exportSnapshots({ root, records: list })) });
        }
        if (action === 'rerun' && request.method === 'POST') {
          const body = await request.json();
          const items = Array.isArray(body?.items) && body.items.length ? body.items
            : (body?.stage ? (await draw(body)).items : []);
          const runs = await rerun({ stage: body.stage, items, concurrency: body.concurrency });
          return reply(200, { ok: true, runs, summary: summarizeRuns(runs), polygon: timePolygon(runs) });
        }
        return reply(404, { ok: false, error: { code: 'NOT_FOUND', message: 'unknown action: ' + action } });
      } catch (error) {
        return reply(400, { ok: false, error: { code: error?.code ?? 'FAILED', message: String(error?.message ?? error) } });
      }
    },
  });

  void (async () => {
    try {
      await mkdir(root, { recursive: true });
      const list = await records();
      if (list.length) await exportSnapshots({ root, records: list });
      ctx.logger?.info?.('zw: 讲义实验室就绪 ' + root);
    } catch (error) {
      ctx.logger?.warn?.('zw: 讲义实验室初始化失败：' + (error?.message ?? error));
    }
  })();

  return async () => { await remove(); };
}