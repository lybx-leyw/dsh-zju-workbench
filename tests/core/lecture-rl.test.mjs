import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { exportSnapshots, toLine } from '../../packages/test/lecture_rl/src/jsonl.js';
import { appendRun, makeRun, readRuns } from '../../packages/test/lecture_rl/src/runs.js';

const record = { accountId: '1', courseId: '2', subId: '3', title: 't', status: 'partial',
  sentences: [{ text: 'a' }], blocks: [{ index: 1, text: 'b' }], pages: [{ page: 1, failure: 'TIMEOUT' }],
  lecture: { chapters: [{}, {}], failures: [] }, warnings: [], mergeFailures: [], tagFailures: [] };

test('toLine 保留判定所需字段', () => {
  const line = JSON.parse(toLine(record));
  assert.equal(line.key, '1:2:3');
  assert.equal(line.counts.pages, 1);
  assert.deepEqual(line.failures.pages, [{ page: 1, code: 'TIMEOUT' }]);
});

test('exportSnapshots 按课程分文件且同一节不重复', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'rl-'));
  const first = await exportSnapshots({ root, records: [record] });
  const second = await exportSnapshots({ root, records: [{ ...record, status: 'ready' }] });
  assert.deepEqual(first, { files: 1, lines: 1 });
  assert.equal(second.lines, 1);
  const text = await readFile(path.join(root, '1', '2.jsonl'), 'utf8');
  assert.equal(text.trim().split('\n').length, 1);
  assert.equal(JSON.parse(text.trim()).status, 'ready');
});

test('重跑记录追加而不是覆盖', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'rl-'));
  const run = makeRun({ key: '1:2:3', stage: 'mix', model: 'p/m', input: 'i', output: 'o', ok: true, ms: 5 });
  await appendRun({ root, run });
  await appendRun({ root, run: { ...run, runId: 'second', ok: false, error: 'boom' } });
  const runs = await readRuns({ root, key: '1:2:3' });
  assert.equal(runs.length, 2);
  assert.equal(runs[1].error, 'boom');
});