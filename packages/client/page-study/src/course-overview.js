// 课程概览：把「这门课有哪些讲、每讲能不能读」摊平成一份可断言的结构。
// 纯函数，不碰 React 与网络，输入全部来自控制器已经拿到的状态。
import { readiness } from './lecture-readiness.js';

/** 四档状态的中文说法。 */
export const OVERVIEW_LABEL = Object.freeze({ ready: '可读', noted: '可读 · 有备注', pending: '待整理', missing: '暂无资料' });

/**
 * 单个节次的状态。
 *
 * 生成中与排队中仍归到「待整理」，但 phase 保留，界面因此能写「生成中」而不是
 * 假装它已经就绪。已经产出讲义但带备注的写「可读 · 有备注」—— 备注不降级。
 *
 * @param section - `{ parsed, resultStatus, hasLecture, lectureNotes, job }`。
 * @param lesson - 节次对象。
 * @returns `{ status, phase, noteCount }`。
 */
export function lectureState(section, lesson) {
  const state = readiness(section, lesson);
  return { status: state.tone, phase: state.phase, noteCount: state.noteCount };
}

/** 状态与 phase 合成界面上那一小行字。 */
export function statusText(state) {
  if (state?.phase === 'running') return '生成中';
  if (state?.phase === 'queued') return '排队中';
  if (state?.status === 'noted') return `可读 · ${state.noteCount ?? 0} 处保留原话`;
  return OVERVIEW_LABEL[state?.status] ?? '待整理';
}

/**
 * 课程概览数据。
 *
 * @param options.course - 课程对象。
 * @param options.lessons - 可回放节次（已过滤）。
 * @param options.sectionStates - `courseId:subId` 到整理状态的映射。
 * @param options.hidden - 课程表里不可回放的槽位数。
 * @param options.recent - 上次打开的位置。
 * @param options.meta - 节次列表的完整度元信息。
 * @returns `{ rows, counts, resume, next, incomplete }`。
 */
export function courseOverview({ course, lessons = [], sectionStates = {}, hidden = 0, recent = null, meta = null } = {}) {
  const courseId = String(course?.id ?? '');
  const rows = lessons.map((lesson) => {
    const section = sectionStates[courseId + ':' + lesson.subId];
    const state = lectureState(section, lesson);
    return {
      subId: String(lesson.subId),
      lesson,
      title: lesson.title ?? '未命名节次',
      when: lesson.startAt ?? null,
      status: state.status,
      phase: state.phase,
      noteCount: state.noteCount,
      label: statusText(state),
      last: Boolean(recent && String(recent.courseId) === courseId && String(recent.subId) === String(lesson.subId)),
    };
  });
  const counts = { total: rows.length, ready: 0, noted: 0, pending: 0, missing: 0 };
  for (const row of rows) counts[row.status] += 1;
  counts.hidden = Math.max(0, Number(hidden) || 0);
  // 先给「上次停在这」；没有就退到第一讲待整理，再退到第一讲可读的。
  const resume = rows.find((row) => row.last) ?? null;
  const next = rows.find((row) => row.status === 'pending') ?? rows.find((row) => row.status === 'ready') ?? rows.find((row) => row.status === 'noted') ?? null;
  return { rows, counts, resume, next, incomplete: meta?.complete === false };
}
