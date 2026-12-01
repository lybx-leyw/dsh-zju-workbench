import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyNotes, noteKind, readiness } from '../../../packages/client/page-study/src/lecture-readiness.js';
import { courseOverview, lectureState, statusText } from '../../../packages/client/page-study/src/course-overview.js';

const lesson = (subId, extra = {}) => ({ subId, title: '第 ' + subId + ' 讲', startAt: '2026-10-20 18:50', videoUrl: 'https://resource.cmc.zju.edu.cn/x.mp4', ...extra });
const lecture = { failures: [], polishFailures: [], warnings: [], polishComplete: true };

test('noteKind separates adopted notes from real blocks', () => {
  assert.equal(noteKind('第 3 章知识点 1/2 比原文短 18%（已采纳，供参考）'), 'advisory');
  assert.equal(noteKind('返回了不属于本卷的知识点 c1t9，已忽略'), 'advisory');
  assert.equal(noteKind('知识点 1/2 重复出现，采用了第一条'), 'advisory');
  assert.equal(noteKind('知识点 1/2 产出残缺（保持老师原话）'), 'blocked');
  assert.equal(noteKind('有 3 个知识点没有返回（c1t2），这些知识点保持老师原话'), 'blocked');
});

test('classifyNotes keeps advisory notes out of the blocked bucket', () => {
  const notes = classifyNotes({ failures: ['A（保持老师原话）'], polishFailures: ['B（已采纳，供参考）'], warnings: [], polishComplete: true });
  assert.deepEqual(notes.blocked, ['A（保持老师原话）']);
  assert.deepEqual(notes.advisory, ['B（已采纳，供参考）']);
  assert.equal(notes.total, 2);
});

test('readiness reads a finished lecture as readable even with adopted notes', () => {
  const section = { parsed: true, resultStatus: 'partial', hasLecture: true, lectureNotes: { failures: [], polishFailures: ['B（已采纳，供参考）'], warnings: [], polishComplete: true } };
  const state = readiness(section, lesson(1));
  assert.equal(state.tone, 'noted');
  assert.equal(state.noteCount, 1);
  assert.equal(readiness({ parsed: true, hasLecture: true, lectureNotes: lecture }, lesson(1)).tone, 'ready');
});

test('readiness keeps parsing and generation states honest', () => {
  assert.equal(readiness({ job: { state: 'running' } }, lesson(1)).label, '生成中');
  assert.equal(readiness({ job: { state: 'queued' } }, lesson(1)).label, '排队中');
  assert.equal(readiness({ parsed: true, hasLecture: false, lectureNotes: lecture }, lesson(1)).tone, 'pending');
  assert.equal(readiness(undefined, { subId: 2, title: '空讲' }).tone, 'missing');
});

test('overview counts readable lectures separately from notes', () => {
  const overview = courseOverview({
    course: { id: 42 },
    lessons: [lesson(1), lesson(2), lesson(3), { subId: 4, title: '空讲' }],
    sectionStates: {
      '42:1': { parsed: true, hasLecture: true, lectureNotes: lecture },
      '42:2': { parsed: true, hasLecture: true, lectureNotes: { failures: [], polishFailures: ['x（已采纳，供参考）'], warnings: [], polishComplete: true } },
      '42:3': { job: { state: 'running' } },
    },
  });
  assert.deepEqual(overview.counts, { total: 4, ready: 1, noted: 1, pending: 1, missing: 1, hidden: 0 });
  assert.equal(statusText({ status: 'noted', noteCount: 3 }), '可读 · 3 处保留原话');
});
