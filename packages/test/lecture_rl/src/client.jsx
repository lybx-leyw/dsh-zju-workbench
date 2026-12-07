// 「讲义实验室」客户端半边。
//
// 主视图是**课程 + 完成度占比**，采样可以跨课程：训练集本来就该跨课抽，
// 只在单门课里抽会把课与课之间的差异当成样本噪声。
import React, { useCallback, useEffect, useState } from 'react';
import { registerPage, mountStyle } from '@lybx-leyw/dsh-zju-ui-shared';
import css from './style.css';
import { Benchmark, benchmarkCss } from './benchmark-client.jsx';

export const name = 'zw-lecture-rl-client';
export const inject = ['slots'];

const ROUTE = '/api/zw-lecture-rl';

async function call(action, body) {
  const response = await fetch(ROUTE + (action ? '?action=' + action : ''), {
    method: body ? 'POST' : 'GET',
    headers: body ? { 'content-type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.ok === false) throw new Error(payload?.error?.message ?? response.status);
  return payload;
}

/** 模型配置：供应商 / 模型 / 并发，保存进实验台自己的 models.json。 */
function ModelSettings({ catalog, rows, busy, onChange, onSave, onClose }) {
  const modelsOf = id => catalog.find(item => item.id === id)?.models ?? [];
  const patch = (index, next) => onChange(rows.map((row, at) => at === index ? { ...row, ...next } : row));
  const total = rows.reduce((sum, row) => sum + (Number(row.workers) || 0), 0);
  const used = new Set(rows.map(row => row.provider));
  return <div className="zwrl-settings">
    <div className="zwrl-settings-head">
      <strong>模型与并发</strong><span>合计 {total} 路</span>
      <button type="button" onClick={onClose}>收起</button>
    </div>
    {rows.map((row, index) => <div className="zwrl-settings-row" key={row.provider}>
      <select value={row.provider} onChange={event => {
        const provider = event.target.value;
        patch(index, { provider, model: modelsOf(provider)[0]?.id ?? '' });
      }}>
        {catalog.map(provider => <option key={provider.id} value={provider.id} disabled={used.has(provider.id) && provider.id !== row.provider}>{provider.name}</option>)}
      </select>
      <select value={row.model} onChange={event => patch(index, { model: event.target.value })}>
        {modelsOf(row.provider).map(model => <option key={model.id} value={model.id}>{model.name}</option>)}
      </select>
      <input type="number" min="1" max="32" value={row.workers}
        onChange={event => patch(index, { workers: Number(event.target.value) })} />
      <button type="button" onClick={() => onChange(rows.filter((_, at) => at !== index))}>移除</button>
    </div>)}
    <div className="zwrl-settings-actions">
      <button type="button" disabled={rows.length >= catalog.length}
        onClick={() => {
          const next = catalog.find(provider => !used.has(provider.id));
          if (next) onChange([...rows, { provider: next.id, model: next.models?.[0]?.id ?? '', workers: 4 }]);
        }}>加一个供应商</button>
      <button type="button" className="zwrl-primary" onClick={onSave} disabled={busy || !rows.length}>保存配置</button>
    </div>
  </div>;
}

const pct = (part, whole) => whole > 0 ? Math.round(part / whole * 100) : 0;

/**
 * 频率多边形：三条折线叠在一张 SVG 上。
 *
 * 用 x 轴为组中值、y 轴为次数，三条线各给一种颜色。
 * 不用直方图是因为三组叠在一起时柱子会互相遮挡；折线可以直接对比。
 */
function TimePolygon({ data }) {
  if (!data?.bins?.length) return null;
  const W = 320, H = 130, pad = { l: 28, r: 8, t: 10, b: 22 };
  const rows = data.bins;
  const maxCount = Math.max(1, ...rows.flatMap(row => [row.success, row.partial, row.failed]));
  const x = value => pad.l + (value / (data.max || 1)) * (W - pad.l - pad.r);
  const y = value => H - pad.b - (value / maxCount) * (H - pad.t - pad.b);
  const path = key => rows.map((row, i) => (i ? 'L' : 'M') + x(row.mid).toFixed(1) + ' ' + y(row[key]).toFixed(1)).join(' ');
  return <div className="zwrl-poly">
    <div className="zwrl-poly-legend">
      <span className="ok">成功</span><span className="partial">部分完成</span><span className="failed">失败</span>
    </div>
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="平均用时分组分布多边形">
      <line x1={pad.l} y1={H - pad.b} x2={W - pad.r} y2={H - pad.b} className="axis" />
      <line x1={pad.l} y1={pad.t} x2={pad.l} y2={H - pad.b} className="axis" />
      {[0, Math.floor(maxCount / 2), maxCount].map((tick, i) => <g key={i}>
        <line x1={pad.l} y1={y(tick)} x2={W - pad.r} y2={y(tick)} className="grid" />
        <text x={pad.l - 4} y={y(tick) + 3} textAnchor="end" className="tick">{tick}</text>
      </g>)}
      {[0, data.max / 2, data.max].map((tick, i) => <text key={i} x={x(tick)} y={H - 6} textAnchor="middle" className="tick">
        {Math.round(tick / 1000) + 's'}
      </text>)}
      <path d={path('success')} className="line success" />
      <path d={path('partial')} className="line partial" />
      <path d={path('failed')} className="line failed" />
    </svg>
  </div>;
}

const fmt = (value, digits = 2) => value == null ? '—' : (Math.round(value * 10 ** digits) / 10 ** digits).toLocaleString();
const KIND_LABEL = { ok: '正常', partial: '部分完成', failed: '失败' };
const MODE_HINT = {
  quota: '每档指定条数，跨课程按档抽。',
  stratified: '按库存比例分配总数，适合做基准集。',
  bootstrap: '有放回抽样，同一条可能被抽多次 —— 用来估方差。',
  dirichlet: '每轮随机配比，适合做配比消融。',
};

function Console() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [exporter, setExporter] = useState(null);
  const [catalog, setCatalog] = useState([]);
  const [rows, setRows] = useState([]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [pickedCourses, setPickedCourses] = useState([]);
  const [stage, setStage] = useState('mix');
  const [mode, setMode] = useState('quota');
  const [quota, setQuota] = useState({ ok: 20, partial: 10, failed: 10 });
  const [size, setSize] = useState('100');
  const [by, setBy] = useState('course-kind');
  const [alpha, setAlpha] = useState('1');
  const [seed, setSeed] = useState('1');
  const [items, setItems] = useState([]);
  const [plan, setPlan] = useState([]);
  const [runs, setRuns] = useState([]);
  const [summary, setSummary] = useState(null);
  const [polygon, setPolygon] = useState(null);

  const load = useCallback(async () => {
    setBusy(true); setError(null);
    try {
      const [overview, models] = await Promise.all([call('overview'), call('models')]);
      setData(overview); setCatalog(models.catalog ?? []); setRows(models.workers ?? []);
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const courses = data?.courses ?? [];
  const totals = data?.totals ?? { ok: 0, partial: 0, failed: 0, pages: 0, lessons: 0 };
  const stages = data?.stages ?? {};
  const stageInfo = stages[stage] ?? null;
  const concurrency = rows.reduce((sum, row) => sum + (Number(row.workers) || 0), 0);
  const planned = (quota.ok || 0) + (quota.partial || 0) + (quota.failed || 0);
  const poolCounts = pickedCourses.length
    ? courses.filter(row => pickedCourses.includes(row.courseId)).reduce((sum, row) => {
      for (const kind of ['ok', 'partial', 'failed']) sum[kind] += row.counts[kind];
      return sum;
    }, { ok: 0, partial: 0, failed: 0 })
    : totals;
  const scopeText = pickedCourses.length ? pickedCourses.length + ' 门课' : '全部课程';

  const toggleCourse = id => setPickedCourses(current => current.includes(id)
    ? current.filter(at => at !== id)
    : [...current, id]);

  const saveModels = async () => {
    setBusy(true); setError(null);
    try {
      const saved = await call('models-save', { workers: rows });
      setRows(saved.workers); setSettingsOpen(false); await load();
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  const draw = async () => {
    setBusy(true); setError(null);
    try {
      const result = await call('sample', {
        stage, courseIds: pickedCourses, quota, mode, by,
        size: Number(size) || 0, alpha: Number(alpha) || 1, seed: Number(seed) || 1,
      });
      setItems(result.items ?? []);
      setPlan(result.plan ?? []);
      setRuns([]);
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  const run = async () => {
    if (!items.length) return;
    setBusy(true); setError(null);
    try {
      const result = await call('rerun', { stage, items, concurrency: 'saved' });
      setRuns(result.runs ?? []);
      setSummary(result.summary ?? null);
      setPolygon(result.polygon ?? null);
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  const exportNow = async () => {
    setBusy(true);
    try { setExporter(await call('export')); } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  return <div className="zwrl">
    <header className="zwrl-head">
      <div>
        <span className="zwrl-eyebrow">讲义实验室 · 训练资料采样</span>
        <h1>讲义实验室</h1>
        <p>跨课程抽样历史请求单元，用实验台自己的模型与并发配置重放。结果只追加，原讲义不动。</p>
      </div>
      <div className="zwrl-actions">
        <button type="button" onClick={load} disabled={busy}>刷新</button>
        <button type="button" onClick={exportNow} disabled={busy}>导出 jsonl</button>
        <button type="button" onClick={() => setSettingsOpen(open => !open)} aria-expanded={settingsOpen}>模型配置</button>
      </div>
    </header>
    {error && <p className="zwrl-error" role="alert">{error}</p>}
    {exporter && <p className="zwrl-note">已写入 {exporter.files} 个文件、{exporter.lines} 行。</p>}
    {settingsOpen && <ModelSettings catalog={catalog} rows={rows} busy={busy} onChange={setRows} onSave={saveModels} onClose={() => setSettingsOpen(false)} />}

    <section className="zwrl-models" aria-label="当前模型配置">
      <span className="zwrl-models-label">当前实验配置</span>
      {rows.length ? <ul>{rows.map(row => {
        const provider = catalog.find(item => item.id === row.provider);
        const model = provider?.models?.find(item => item.id === row.model);
        return <li key={row.provider}>{(provider?.name ?? row.provider) + ' · ' + (model?.name ?? row.model)}<em>{row.workers} 路</em></li>;
      })}</ul> : <p className="zwrl-note">还没有配置。点右上角「模型配置」。</p>}
      {rows.length > 0 && <span className="zwrl-models-total">合计 {concurrency} 路并发</span>}
    </section>

    <div className="zwrl-grid">
      <section className="zwrl-list" aria-label="课程">
        <div className="zwrl-list-head">
          <span>课程（不勾即跨全部课程）</span>
          <button type="button" className="zwrl-list-action" onClick={() => setPickedCourses([])}>清空选择</button>
        </div>
        {courses.map(row => <button type="button" key={row.courseId} className="zwrl-row"
          aria-pressed={pickedCourses.includes(row.courseId)}
          onClick={() => { toggleCourse(row.courseId); setItems([]); setPlan([]); setRuns([]); }}>
          <span className="zwrl-row-main">
            <strong>{row.courseTitle || ('课程 ' + row.courseId)}</strong>
            <small>{row.lessons.length} 节 · 正常 {pct(row.counts.ok, row.pages)}% · 部分完成 {pct(row.counts.partial, row.pages)}% · 失败 {pct(row.counts.failed, row.pages)}%</small>
            <span className="zwrl-bar" aria-hidden="true">
              <i data-kind="ok" style={{ width: pct(row.counts.ok, row.pages) + '%' }} />
              <i data-kind="partial" style={{ width: pct(row.counts.partial, row.pages) + '%' }} />
              <i data-kind="failed" style={{ width: pct(row.counts.failed, row.pages) + '%' }} />
            </span>
          </span>
          <span className="zwrl-row-runs">{row.pages}</span>
        </button>)}
        {!courses.length && !busy && <p className="zwrl-note">没有记录。先在工作台里解析一节课，或检查是否已登录。</p>}
      </section>

      <section className="zwrl-panel" aria-label="采样设置">
        <h2>{scopeText}</h2>
        <dl className="zwrl-meta">
          <div><dt>节次</dt><dd>{totals.lessons}</dd></div>
          <div><dt>候选</dt><dd>{poolCounts.ok + poolCounts.partial + poolCounts.failed}</dd></div>
          <div><dt>正常</dt><dd>{poolCounts.ok}</dd></div>
          <div><dt>部分完成</dt><dd>{poolCounts.partial}</dd></div>
          <div><dt>失败</dt><dd>{poolCounts.failed}</dd></div>
        </dl>
        <div className="zwrl-form">
          <label>阶段<select value={stage} onChange={event => { setStage(event.target.value); setItems([]); setPlan([]); }}>
            {Object.entries(stages).map(([id, meta]) => <option key={id} value={id} disabled={meta.replayable === false}>
              {meta.label}{meta.replayable === false ? '（不可重放）' : ''}
            </option>)}
          </select></label>
          {stageInfo?.replayable === false && <p className="zwrl-note">这个阶段重放不了：{stageInfo.reason}。</p>}
          <label>抽样方式<select value={mode} onChange={event => { setMode(event.target.value); setItems([]); setPlan([]); }}>
            <option value="quota">按配额</option>
            <option value="stratified">分层抽样</option>
            <option value="bootstrap">自助法</option>
            <option value="dirichlet">狄利克雷</option>
          </select></label>
          <p className="zwrl-note">{MODE_HINT[mode]}</p>
          {mode === 'quota' ? <fieldset className="zwrl-quota">
            <legend>配额（按 {stageInfo?.unit ?? '页'} 计）</legend>
            {['ok', 'partial', 'failed'].map(kind => <label key={kind} data-kind={kind}>
              <span>{KIND_LABEL[kind]}</span>
              <input type="number" min="0" value={quota[kind]}
                onChange={event => setQuota({ ...quota, [kind]: Number(event.target.value) })} />
              <small>共 {poolCounts[kind]} 可用</small>
            </label>)}
          </fieldset> : <>
            <label>目标条数<input type="number" min="1" value={size} onChange={event => setSize(event.target.value)} /></label>
            <label>分层维度<select value={by} onChange={event => setBy(event.target.value)}>
              <option value="kind">完成度</option>
              <option value="course">课程</option>
              <option value="course-kind">课程 × 完成度</option>
            </select></label>
            {mode === 'dirichlet' && <label>浓度 α<span className="zwrl-hint">越大越均匀；小于 1 更容易抽出极端配比</span>
              <input type="number" step="0.1" min="0.1" value={alpha} onChange={event => setAlpha(event.target.value)} /></label>}
          </>}
          <label>随机种子<input value={seed} onChange={event => setSeed(event.target.value)} /></label>
          <div className="zwrl-form-row">
            <button type="button" onClick={draw} disabled={busy || stageInfo?.replayable === false || (mode === 'quota' && planned === 0)}>
              {mode === 'quota' ? '抽 ' + planned + ' 条' : '抽 ' + Math.max(0, Number(size) || 0) + ' 条'}
            </button>
            <button type="button" className="zwrl-primary" onClick={run} disabled={busy || !items.length}>
              重放 {items.length} 条
            </button>
          </div>
          {items.length > 0 && <p className="zwrl-note">已抽 {items.length} 条：正常 {items.filter(item => item.kind === 'ok').length}、部分完成 {items.filter(item => item.kind === 'partial').length}、失败 {items.filter(item => item.kind === 'failed').length}。</p>}
          {plan.length > 0 && <ul className="zwrl-plan">{plan.map(row => <li key={row.key}>
            <span>{row.key}</span><em>{row.taken} / {row.available}</em>
          </li>)}</ul>}
        </div>
        <h3>重放结果（{runs.length}）</h3>
        {summary && <div className="zwrl-summary">
          <div className="zwrl-outcomes">
            <div data-kind="success"><strong>{summary.counts.success}</strong><span>成功</span></div>
            <div data-kind="partial"><strong>{summary.counts.partial}</strong><span>部分完成</span></div>
            <div data-kind="failed"><strong>{summary.counts.failed}</strong><span>失败</span></div>
          </div>
          {summary.timing.n > 0 && <div className="zwrl-moments">
            <span>样本 {summary.timing.n}</span>
            <span>均值 {fmt(summary.timing.mean)} ms</span>
            <span>方差 {fmt(summary.timing.variance)}</span>
            <span>标准差 {fmt(summary.timing.sd)}</span>
            <span>偏度 {fmt(summary.timing.skewness, 3)}</span>
            <span>峰度 {fmt(summary.timing.kurtosis, 3)}</span>
          </div>}
        </div>}
        <TimePolygon data={polygon} />
        <ul className="zwrl-runs">
          {runs.map(runItem => <li key={runItem.runId} data-ok={runItem.ok}>
            <strong>{runItem.stage} · {runItem.ok ? '成功' : '失败'}{runItem.page != null ? ' · 第 ' + runItem.page + ' 页' : ''}</strong>
            <small>{runItem.model ?? '—'}{runItem.ms != null ? ' · ' + runItem.ms + ' ms' : ''}</small>
            {runItem.error && <p>{runItem.error}</p>}
            {runItem.output && <pre>{runItem.output.slice(0, 400)}</pre>}
          </li>)}
        </ul>
      </section>
    </div>
  </div>;
}

function Laboratory() {
  const [view, setView] = useState('replay');
  const [blind, setBlind] = useState(false);
  return <>
    <nav className="zwrl-local-nav" aria-label="讲义实验室功能">
      <button type="button" aria-pressed={view === 'replay'} disabled={blind} onClick={() => setView('replay')}>抽样与重放</button>
      <button type="button" aria-pressed={view === 'benchmark'} onClick={() => setView('benchmark')}>基准评测与盲评</button>
    </nav>
    <div hidden={view !== 'replay'}><Console /></div>
    <Benchmark active={view === 'benchmark'} call={call} onBlindChange={setBlind} />
  </>;
}

export function apply(ctx) {
  mountStyle(ctx, { attribute: 'zwLectureRlStyle', css, label: 'zw: lecture lab styles' });
  mountStyle(ctx, { attribute: 'zwLectureBenchmarkStyle', css: benchmarkCss, label: 'zw: lecture benchmark styles' });
  registerPage(ctx, { id: 'lecture-rl', workbench: true, order: 95, label: '讲义实验室', render: () => <Laboratory /> });
}