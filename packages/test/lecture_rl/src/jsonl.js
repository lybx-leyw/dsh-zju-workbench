/**
 * 历史记录导出：把知识库里每一条解析记录写成 jsonl。
 *
 * # 为什么要导出而不是直接读知识库
 *
 * 知识库是宿主域存储里的一份 300+ MB 文档，前端不可能整份拉过去；
 * 而重跑实验要的是「一行一条、可抽样、可 diff」的记录。jsonl 正好是这两件事
 * 的交集：追加一行不影响已有行，单行坏掉也不污染整份文件。
 *
 * # 为什么按账号 + 课程分文件
 *
 * 一个文件装全部记录时，任何一次导出都要重写整份内容；按课程切分后，
 * 导出只追加到对应文件，也能单独删掉某门课的实验数据。
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

/** 一条记录压成 jsonl 的一行；保留判定所需的最小字段。 */
export function toLine(record) {
  return JSON.stringify({
    key: [record.accountId, record.courseId, record.subId].join(':'),
    accountId: record.accountId,
    courseId: record.courseId,
    subId: record.subId,
    courseTitle: record.courseTitle ?? null,
    lessonTitle: record.lessonTitle ?? null,
    title: record.title ?? null,
    status: record.status ?? null,
    fetchedAt: record.fetchedAt ?? null,
    counts: {
      sentences: (record.sentences ?? []).length,
      blocks: (record.blocks ?? []).length,
      pages: (record.pages ?? []).length,
      chapters: (record.lecture?.chapters ?? []).length,
    },
    failures: {
      pages: (record.pages ?? []).filter(page => page.failure).map(page => ({ page: page.page, code: page.failure })),
      merge: (record.mergeFailures ?? []).length,
      tags: (record.tagFailures ?? []).length,
      lecture: (record.lecture?.failures ?? []).length,
    },
    warnings: (record.warnings ?? []).length,
  });
}

/**
 * 把一批记录写进 `<root>/<accountId>/<courseId>.jsonl`。
 *
 * 同一把键再次导出时**覆盖**那一行而不是重复追加：导出的语义是「当前快照」，
 * 重复追加会让同一节出现多行，实验台分不清哪一行是最新状态。
 *
 * @param options.root - 导出根目录。
 * @param options.records - 知识库记录数组。
 * @returns `{ files, lines }`。
 */
export async function exportSnapshots({ root, records }) {
  const byCourse = new Map();
  for (const record of records) {
    const dir = path.join(root, String(record.accountId));
    const file = path.join(dir, String(record.courseId) + '.jsonl');
    if (!byCourse.has(file)) byCourse.set(file, new Map());
    byCourse.get(file).set(String(record.subId), toLine(record));
  }
  let lines = 0;
  for (const [file, rows] of byCourse) {
    await mkdir(path.dirname(file), { recursive: true });
    // 读现有行，按 subId 合并后再整体写回：保持稳定顺序，不产生重复行。
    let existing = [];
    try { existing = (await readFile(file, 'utf8')).split(/\r?\n/).filter(Boolean); } catch { existing = []; }
    const merged = new Map();
    for (const line of existing) {
      try { const parsed = JSON.parse(line); merged.set(String(parsed.subId), line); } catch { /* 坏行丢弃 */ }
    }
    for (const [subId, line] of rows) merged.set(subId, line);
    const body = [...merged.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([, line]) => line).join('\n') + '\n';
    await writeFile(file, body, 'utf8');
    lines += rows.size;
  }
  return { files: byCourse.size, lines };
}
