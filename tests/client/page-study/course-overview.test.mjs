import test from 'node:test';
import assert from 'node:assert/strict';
import { courseOverview, lectureState, statusText } from '../../../packages/client/page-study/src/course-overview.js';

const lesson = (subId, extra = {}) => ({ subId, title: '第 ' + subId + ' 讲', startAt: '2026-10-20 18:50', videoUrl: 'https://resource.cmc.zju.edu.cn/x.mp4', ...extra });
const finished = { parsed: true, hasLecture: true, lectureNotes: { failures: [], polishFailures: [], warnings: [], polishComplete: true } };

test('lectureState maps parsing, queued and generated results to readable states', () => {
  assert.deepEqual(lectureState(finished, lesson(1)), { status: 'ready', phase: null, noteCount: 0 });
  assert.deepEqual(lectureState({ job: { state: 'running' } }, lesson(3)), { status: 'pending', phase: 'running', noteCount: 0 });
  assert.deepEqual(lectureState({ job: { state: 'queued' } }, lesson(4)), { status: 'pending', phase: 'queued', noteCount: 0 });
  assert.deepEqual(lectureState({ parsed: true, hasLecture: false }, lesson(5)), { status: 'pending', phase: 'partial', noteCount: 0 });
  assert.deepEqual(lectureState(undefined, lesson(6)), { status: 'pending', phase: null, noteCount: 0 });
  assert.deepEqual(lectureState(undefined, { subId: 7, title: '空讲' }), { status: 'missing', phase: null, noteCount: 0 });
});

test('statusText keeps transient phases and note counts visible', () => {
  assert.equal(statusText({ status: 'ready', phase: null }), '可读');
  assert.equal(statusText({ status: 'pending', phase: 'running' }), '生成中');
  assert.equal(statusText({ status: 'pending', phase: 'queued' }), '排队中');
  assert.equal(statusText({ status: 'pending', phase: 'partial' }), '待整理');
  assert.equal(statusText({ status: 'missing', phase: null }), '暂无资料');
});

test('courseOverview counts readable lectures and keeps the last opened one', () => {
  const overview = courseOverview({
    course: { id: 42, title: '概率论' },
    lessons: [lesson(1), lesson(2), lesson(3), { subId: 4, title: '空讲' }],
    sectionStates: {
      '42:1': finished,
      '42:2': finished,
      '42:3': { job: { state: 'running' } },
    },
    hidden: 2,
    recent: { courseId: '42', subId: '2' },
    meta: { complete: false },
  });
  assert.deepEqual(overview.counts, { total: 4, ready: 2, noted: 0, pending: 1, missing: 1, hidden: 2 });
  assert.equal(overview.resume.title, '第 2 讲');
  assert.equal(overview.next.title, '第 3 讲', '待整理的节次排在可读的之前');
  assert.equal(overview.incomplete, true);
});

test('courseOverview falls back to the first pending lecture and ignores other courses', () => {
  const overview = courseOverview({
    course: { id: 7 },
    lessons: [lesson(1), lesson(2)],
    sectionStates: { '7:1': finished },
    recent: { courseId: '9', subId: '1' },
  });
  assert.equal(overview.resume, null);
  assert.equal(overview.next.title, '第 2 讲');
  assert.equal(overview.incomplete, false);
});
