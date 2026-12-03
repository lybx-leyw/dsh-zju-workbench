// 课程概览：点开一门课之后，主区先回答「从哪一节开始、哪一节还缺东西」。
// 数据由 `course-overview.js` 的纯函数摊平，这里只负责排列与交互。
import React from 'react';
import { lessonWhen } from './format.js';
import { courseOverview } from './course-overview.js';

/** 上游学期是拼接值（「2026-20271」），这里还原成能读的学年 + 学期。 */
function termLabel(course) {
  const raw = String(course?.termName ?? '').trim();
  const matched = /^(\d{4})-(\d{4})(\d)$/.exec(raw);
  if (matched) {
    const semester = { '1': '第一学期', '2': '第二学期', '3': '暑期' }[matched[3]] ?? `第 ${matched[3]} 学期`;
    return `${matched[1]}–${matched[2]} 学年 · ${semester}`;
  }
  return raw;
}

/**
 * @param state - 控制器状态。
 * @param course - 当前课程。
 * @param onPick - 打开某一讲。
 * @param onGraph - 打开课程知识图谱。
 * @param onGeneratePending - 为本门课所有待整理的节次排队生成。
 * @param onGenerateOne - 只生成某一讲。
 */
export function CourseOverview({ state, course, onPick, onGraph, onGeneratePending, onGenerateOne }) {
  const id = String(course.id);
  const overview = courseOverview({
    course,
    lessons: state.lessonsByCourse[id] ?? [],
    sectionStates: state.sectionStates,
    hidden: state.lessonHiddenByCourse[id] ?? 0,
    recent: state.recent,
    meta: state.lessonMetaByCourse[id],
  });
  const { counts, resume, next, rows, incomplete } = overview;
  const loading = Boolean(state.loadingCourses[id]);
  const batch = state.batch;
  const batchRunning = Boolean(batch?.active);
  // 可批量整理的节次：待整理、且上游确有资料（没有回放也没有课件的生成只会空转）。
  const generatable = rows.filter((row) => row.status === 'pending' && !['running', 'queued'].includes(row.phase)
    && (row.lesson?.videoUrl || row.lesson?.resources?.pptUrl));
  const busyCount = rows.filter((row) => ['running', 'queued'].includes(row.phase)).length;
  return <section className="zws-overview" aria-label={course.title + ' 课程概览'}>
    <header className="zws-overview-head">
      <div>
        <span className="zws-eyebrow">课程</span>
        <h1>{course.title}</h1>
        <p className="zws-overview-meta">{[termLabel(course), course.teacher].filter(Boolean).join(' · ') || '课程概览'}</p>
      </div>
      <div className="zws-overview-actions">
        <button type="button" className="zws-button" onClick={onGraph}>课程知识图谱</button>
        <button
          type="button"
          className="zws-button"
          disabled={batchRunning || !generatable.length}
          title={generatable.length ? `为 ${generatable.length} 个待整理节次排队生成` : '没有待整理的节次'}
          onClick={() => onGeneratePending?.()}
        >{batchRunning ? '正在排队…' : `批量整理待整理（${generatable.length}）`}</button>
      </div>
    </header>
    {(batch || busyCount > 0) && <p className="zws-overview-batch" role="status">
      {batchRunning
        ? `已入队 ${batch.done} / ${batch.total}${batch.failed ? `（失败 ${batch.failed}）` : ''}`
        : busyCount > 0 ? `${busyCount} 节正在生成` : `本轮已提交 ${batch?.total ?? 0} 节${batch?.failed ? `，失败 ${batch.failed}` : ''}`}
    </p>}
    <dl className="zws-overview-counts" data-count="5">
      <div><dt>节次</dt><dd>{counts.total}</dd></div>
      <div data-tone="ready"><dt>可读</dt><dd>{counts.ready}</dd></div>
      <div data-tone="noted"><dt>可读 · 有备注</dt><dd>{counts.noted}</dd></div>
      <div data-tone="pending"><dt>待整理</dt><dd>{counts.pending}</dd></div>
      <div data-tone="missing"><dt>暂无资料</dt><dd>{counts.missing}</dd></div>
    </dl>
    {resume && <div className="zws-overview-resume">
      <div><span className="zws-eyebrow">上次停在这</span><strong>{resume.title}</strong><small>{lessonWhen(resume.when)} · {resume.label}</small></div>
      <button type="button" className="zws-primary" onClick={() => onPick(resume.lesson)}>继续这一讲</button>
    </div>}
    {!resume && next && <div className="zws-overview-resume">
      <div><span className="zws-eyebrow">建议从这里开始</span><strong>{next.title}</strong><small>{lessonWhen(next.when)} · {next.label}</small></div>
      <button type="button" className="zws-primary" onClick={() => onPick(next.lesson)}>{next.status === 'ready' ? '打开讲义' : '打开这一讲'}</button>
    </div>}
    <div className="zws-overview-list">
      <div className="zws-overview-list-head"><span>节次</span><span>整理状态</span></div>
      {loading && !rows.length ? <p className="zws-tree-hint">正在读取节次…</p> : rows.map((row) => {
        const canGenerate = row.status === 'pending' && !['running', 'queued'].includes(row.phase)
          && Boolean(row.lesson?.videoUrl || row.lesson?.resources?.pptUrl);
        return <div className="zws-overview-item" key={row.subId}>
          <button type="button" className="zws-overview-row" data-status={row.status} onClick={() => onPick(row.lesson)}>
            <span className="zws-overview-row-main"><strong>{row.title}</strong><small>{lessonWhen(row.when)}</small></span>
            <span className="zws-overview-row-state" data-tone={row.status}><i aria-hidden="true" />{row.label}</span>
          </button>
          {canGenerate && <button type="button" className="zws-overview-generate" title="生成这一讲的讲义" onClick={() => onGenerateOne?.(row.lesson)}>整理</button>}
        </div>;
      })
      }
    </div>
    {(counts.hidden > 0 || incomplete) && <p className="zws-overview-note">{[counts.hidden > 0 ? '课程表里另有 ' + counts.hidden + ' 个槽位不可回放' : null, incomplete ? '节次列表尚未收全' : null].filter(Boolean).join('；')}</p>}
  </section>;
}
