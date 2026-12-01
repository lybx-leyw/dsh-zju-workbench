// 讲义可用性：把「已存的这份讲义」翻译成用户能据此行动的一句话。
//
// # 为什么不复用 job.state
//
// 生成任务的 `ready` 要求三件同时成立：解析 ready、终审 complete、失败条目为空。
// 最后一条把**咨询性提示**也算进来了 —— 比如「比原文短 18%，已按改写采用」这类
// 条目，文字里自己写着「已采纳」，意思是正文已经用上了，只是留个痕。
// 但它在 failures 里，于是整节永远到不了 ready。
//
// 这里不改那个判定，只在**呈现层**把既有条目分成两类：
//
//   · 阻塞（blocked）：正文真的没能成稿，这一处保留老师原话。
//   · 咨询（advisory）：已经采纳的改写，或者模型越界但结果被正确处理。
//
// 分完再回答一个不同的问题：**这一节现在能不能读**。正文存在就是能读，
// 备注多少只决定要不要提醒，不决定能不能打开。

/** 四档可用性。`noted` 不是降级，是「能读，但有几句备注」。 */
export const READINESS_LABEL = Object.freeze({
  ready: '可读',
  noted: '可读 · 有备注',
  pending: '待整理',
  missing: '暂无资料',
});

/**
 * 一条备注是阻塞还是咨询，只看它自己的措辞。
 *
 * 判据是**结果有没有被采纳**，不是严重程度：写「已采纳」的条目，正文里已经用上了
 * 那句改写；写「保持老师原话」「没有返回」的，那一处仍是原始转录。
 *
 * @param text - 一条失败或警告的文字。
 * @returns `'advisory'` 或 `'blocked'`。
 */
export function noteKind(text) {
  const value = String(text ?? '');
  if (!value) return 'advisory';
  if (value.includes('已采纳')) return 'advisory';
  if (value.includes('已忽略') || value.includes('采用了第一条')) return 'advisory';
  return 'blocked';
}

/**
 * 把讲义里散落的失败与警告摊成两份。
 *
 * @param notes - `{ failures, polishFailures, warnings, polishComplete }`。
 * @returns `{ advisory, blocked, total }`；空值一律当没有。
 */
export function classifyNotes(notes) {
  const advisory = [];
  const blocked = [];
  const push = (text) => (noteKind(text) === 'advisory' ? advisory : blocked).push(String(text));
  for (const item of notes?.failures ?? []) push(item);
  for (const item of notes?.polishFailures ?? []) push(item);
  for (const item of notes?.warnings ?? []) push(item);
  if (notes?.polishComplete === false && !blocked.length) {
    blocked.push('终审未全部完成，部分知识点保留老师原话');
  }
  return { advisory, blocked, total: advisory.length + blocked.length };
}

/**
 * 这一讲现在能不能读。
 *
 * @param section - 控制器里的 `sectionStates` 条目。
 * @param lesson - 节次对象。
 * @returns `{ tone, label, notes, noteCount }`；`tone` 取 `ready | noted | pending | missing`。
 */
export function readiness(section, lesson) {
  const job = section?.job;
  if (job?.state === 'running') return { tone: 'pending', label: '生成中', notes: { advisory: [], blocked: [] }, noteCount: 0, phase: 'running' };
  if (job?.state === 'queued') return { tone: 'pending', label: '排队中', notes: { advisory: [], blocked: [] }, noteCount: 0, phase: 'queued' };
  const notes = classifyNotes(section?.lectureNotes);
  if (section?.hasLecture) {
    return notes.total
      ? { tone: 'noted', label: READINESS_LABEL.noted, notes, noteCount: notes.total, phase: null }
      : { tone: 'ready', label: READINESS_LABEL.ready, notes, noteCount: 0, phase: null };
  }
  if (section?.parsed) return { tone: 'pending', label: READINESS_LABEL.pending, notes, noteCount: notes.total, phase: 'partial' };
  if (!lesson?.videoUrl && !lesson?.resources?.pptUrl) return { tone: 'missing', label: READINESS_LABEL.missing, notes, noteCount: 0, phase: null };
  return { tone: 'pending', label: READINESS_LABEL.pending, notes, noteCount: 0, phase: null };
}
