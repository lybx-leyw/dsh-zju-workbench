import React, { useEffect, useId, useRef, useState } from 'react';
import css from './benchmark.css';

export { css as benchmarkCss };

const STAGES = [
  ['faithful', '课件转写'], ['mix', '逐块清洗'], ['merge', '正式语言组织'],
  ['outline', '知识树大纲'], ['lecture', '知识点撰写'], ['polish', '讲义终审'],
];
const CHUNK_SIZE = 8;
const STABILITY_ROUNDS = [1, 2, 3];
const STABILITY_PAIRS = [[1, 2], [1, 3], [2, 3]];
const IMAGE_TYPES = 'image/png,image/jpeg,image/webp';
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const findJudge = (report, provider, model) => report.judges.find(item => item.provider === provider && item.model === model);
const supportsStability = report => Array.isArray(report?.stability);
const findStabilityJudge = (report, provider, model) => supportsStability(report) ?
  report.stability.find(item => item.provider === provider && item.model === model) : undefined;
const roundPending = ({ total, scored, errors }) => Math.max(0, total - scored - errors);
const stabilityRounds = (judge, total) => STABILITY_ROUNDS.map(round =>
  judge?.rounds.find(item => item.round === round) ?? { round, scored: 0, errors: 0, total });
const sumPending = rounds => rounds.reduce((count, round) => count + roundPending(round), 0);
const isImage = value => typeof value === 'string' && /^data:image\/(png|jpeg|webp);base64,[\da-z+/]+=*$/i.test(value);
const isText = value => typeof value === 'string' && value.trim().length > 0;
const format = value => Number.isFinite(value) ? value.toLocaleString('zh-CN', { maximumFractionDigits: 3 }) : '—';
const dateFormat = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' });

function DateStamp({ value }) {
  const date = value == null ? null : new Date(value);
  if (!date || !Number.isFinite(date.getTime())) return <span>—</span>;
  return <time dateTime={date.toISOString()}>{dateFormat.format(date)}</time>;
}

function readImage(file) {
  if (!IMAGE_TYPES.split(',').includes(file.type)) throw new Error('请选择 PNG、JPEG 或 WebP 图片。');
  if (file.size > MAX_IMAGE_BYTES) throw new Error('图片不得超过 2 MiB。');
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => isImage(reader.result) ? resolve(reader.result) : reject(new Error('图片内容为空或格式不支持。'));
    reader.onerror = reader.onabort = () => reject(new Error('无法读取图片，请重新选择。'));
    reader.readAsDataURL(file);
  });
}

function parseSamples(text) {
  try { return JSON.parse(text); } catch { throw new Error('无法解析 JSON。请粘贴一个样本数组。'); }
}

function validateSamples(samples, stage) {
  if (!Array.isArray(samples) || !samples.length || samples.length > 200) throw new Error('JSON 必须包含 1–200 个样本。');
  let expectedLabels;
  return samples.map((sample, index) => {
    const prefix = '第 ' + (index + 1) + ' 个样本：';
    const input = sample?.input ?? '';
    if (typeof input !== 'string' || input.length > 40000 || (stage !== 'faithful' && !isText(input))) {
      throw new Error(prefix + 'input 必须为不超过 40,000 字符的文本；仅课件转写允许留空。');
    }
    if (stage === 'faithful' && !isImage(sample?.image)) {
      throw new Error(prefix + 'image 必须是 PNG、JPEG 或 WebP 的 Base64 data URL。');
    }
    if (!Array.isArray(sample?.candidates) || sample.candidates.length < 2 || sample.candidates.length > 8 ||
        sample.candidates.some(item => !isText(item?.label) || item.label.trim().length > 100 || !isText(item?.output) || item.output.length > 40000)) {
      throw new Error(prefix + '请提供 2–8 个候选，标签最多 100 字符，输出最多 40,000 字符。');
    }
    const candidates = sample.candidates.map(({ label, output }) => ({ label: label.trim(), output }));
    const labels = new Set(candidates.map(item => item.label));
    if (labels.size !== candidates.length) throw new Error(prefix + '同一样本内的候选标签不能重复。');
    if (!expectedLabels) expectedLabels = labels;
    if (labels.size !== expectedLabels.size || [...labels].some(label => !expectedLabels.has(label))) {
      throw new Error(prefix + '各样本必须使用同一组候选标签。');
    }
    return { input, ...(stage === 'faithful' ? { image: sample.image } : {}), candidates };
  });
}

function useRequest(call, action, key) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null);
  useEffect(() => {
    let current = true;
    const body = action === 'benchmark-overview' ? { stage: key } : action === 'benchmark-report' ? { id: key } : undefined;
    async function load() {
      try {
        const data = await call(action, body);
        if (current) setResult({ attempt, data });
      } catch (error) {
        if (current) setResult({ attempt, error: error?.message || '请求失败，请重试。' });
      }
    }
    void load();
    return () => { current = false; };
  }, [call, action, key, attempt]);
  return { ...(result?.attempt === attempt ? result : {}), reload: () => setAttempt(value => value + 1) };
}

function PanelHead({ index, title, children }) {
  return <header className="zwbm-panel-head">
    <span className="zwbm-index" aria-hidden="true">{index}</span><h3>{title}</h3>{children}
  </header>;
}

function Status({ error, pending, onRetry }) {
  if (error) return <div className="zwbm-alert">
    <p role="alert">{error}</p>
    {onRetry && <button type="button" onClick={onRetry}>重试</button>}
  </div>;
  return pending ? <p className="zwbm-empty" role="status">正在加载…</p> : null;
}

function Rubric({ rubric }) {
  if (!rubric?.criteria?.length) return null;
  return <details className="zwbm-rubric">
    <summary>评分量表 <span className="zwbm-tag">{rubric.version}</span></summary>
    <dl>{rubric.criteria.map(item => <div key={item.id}>
      <dt>{item.label}<span>权重 {format(item.weight)}</span></dt><dd>{item.description}</dd>
    </div>)}</dl>
  </details>;
}

function CreateStudy({ call, stage, batches, onCreated }) {
  const faithful = stage === 'faithful';
  const [mode, setMode] = useState(faithful ? 'image' : 'batch');
  const [name, setName] = useState('');
  const [batchIds, setBatchIds] = useState([]);
  const [json, setJson] = useState('');
  const [file, setFile] = useState(null);
  const [input, setInput] = useState('');
  const [candidates, setCandidates] = useState([{ label: '', output: '' }, { label: '', output: '' }]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const lock = useRef(false);
  const mounted = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const batchHintId = useId();
  const jsonHintId = useId();
  const choices = faithful ? [['image', '单图样本'], ['json', '粘贴 JSON']] : [['batch', '重放批次'], ['json', '粘贴 JSON']];
  const picked = batchIds.filter(id => batches.some(batch => batch.id === id));
  const ready = isText(name) && (mode === 'batch' ? picked.length >= 2 && picked.length <= 8 :
    mode === 'json' ? isText(json) : file && candidates.every(item => isText(item.label) && isText(item.output)));

  async function submit(event) {
    event.preventDefault();
    if (!ready || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      const fields = { stage, name: name.trim() };
      const result = mode === 'batch' ? await call('benchmark-create', { ...fields, batchIds: picked }) :
        await call('benchmark-import', { ...fields, samples: validateSamples(mode === 'json' ? parseSamples(json) :
          [{ input, image: await readImage(file), candidates }], stage) });
      if (!result?.study?.id) throw new Error('服务未返回研究编号。请刷新列表确认是否已建立研究。');
      if (mounted.current) onCreated(result.study.id);
    } catch (failure) {
      if (mounted.current) setError(failure?.message || '无法建立研究，请重试。');
    } finally {
      lock.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  function updateCandidate(index, field, value) {
    setCandidates(items => items.map((item, at) => at === index ? { ...item, [field]: value } : item));
  }

  return <section className="zwbm-panel">
    <PanelHead index="02" title="建立研究" />
    <div className="zwbm-segment" role="group" aria-label="样本来源">
      {choices.map(([value, label]) => <button type="button" key={value} aria-pressed={mode === value} disabled={busy}
        onClick={() => { if (mode !== value) { setMode(value); setError(''); setFile(null); } }}>{label}</button>)}
    </div>
    <form className="zwbm-form" onSubmit={submit} aria-busy={busy}>
      <fieldset disabled={busy}>
        <label className="zwbm-field">研究名称<input value={name} required onChange={event => setName(event.target.value)} /></label>
        {mode === 'batch' && <fieldset className="zwbm-batches" aria-describedby={batchHintId}>
          <legend>选择对照批次</legend>
          <p className="zwbm-note" id={batchHintId}>选择 2–8 个批次；仅比较共享相同输入的输出。已选 {picked.length} / 8。</p>
          {batches.length === 0 ? <p className="zwbm-empty">这个阶段还没有可用的重放批次。</p> :
            <ul>{batches.map(batch => <li key={batch.id}>
              <label className="zwbm-batch">
                <input type="checkbox" checked={picked.includes(batch.id)} disabled={picked.length >= 8 && !picked.includes(batch.id)}
                  onChange={event => { const checked = event.target.checked; setBatchIds(ids => checked ? [...ids, batch.id] : ids.filter(id => id !== batch.id)); }} />
                <span><strong>{batch.model}</strong><small><DateStamp value={batch.startedAt} /> · {batch.count} 条输出{batch.legacy ? ' · 旧批次' : ''}</small></span>
              </label>
            </li>)}</ul>}
        </fieldset>}
        {mode === 'image' && <>
          <label className="zwbm-field">课件原图（PNG / JPEG / WebP，最多 2 MiB）
            <input type="file" accept={IMAGE_TYPES} required onChange={event => setFile(event.target.files?.[0] ?? null)} />
          </label>
          <label className="zwbm-field">补充输入（可选）<textarea rows="2" value={input} onChange={event => setInput(event.target.value)} /></label>
          <div className="zwbm-import-columns">{candidates.map((item, index) => <fieldset key={index} className="zwbm-import-candidate">
            <legend>候选 {index + 1}</legend>
            <label className="zwbm-field">候选标签<input required value={item.label} onChange={event => updateCandidate(index, 'label', event.target.value)} /></label>
            <label className="zwbm-field">候选输出<textarea required rows="4" value={item.output} onChange={event => updateCandidate(index, 'output', event.target.value)} /></label>
          </fieldset>)}</div>
        </>}
        {mode === 'json' && <>
          <label className="zwbm-field">样本 JSON 数组<textarea className="zwbm-json" required rows="6" spellCheck={false}
            aria-describedby={jsonHintId} value={json} onChange={event => setJson(event.target.value)} /></label>
          <p className="zwbm-note" id={jsonHintId}>可导入 1–200 个样本，各样本须使用同一组候选标签。每个样本填写 <code>input</code> 和 <code>candidates</code>；候选包含 <code>label</code>、<code>output</code>。{faithful ? '每条样本还需要 image（不超过 2 MiB 的原图 Base64 data URL），input 可留空。' : ''}</p>
        </>}
      </fieldset>
      <Status error={error} />
      <div className="zwbm-actions">
        <button className="zwbm-primary" disabled={busy || !ready}>{busy ? '正在建立…' : '建立研究'}</button>
      </div>
    </form>
  </section>;
}

function Library({ call, stage, onReport, onBlind }) {
  const { data, error, reload } = useRequest(call, 'benchmark-overview', stage);
  return <>
    <Status error={error} pending={!data} onRetry={reload} />
    {data && <div className="zwbm-library">
      <section className="zwbm-panel">
        <PanelHead index="01" title="研究档案"><button type="button" onClick={reload}>刷新</button></PanelHead>
        {data.studies.length === 0 ? <p className="zwbm-empty">这个阶段还没有研究。可从重放批次或手动导入的样本建立研究。</p> :
          <ul className="zwbm-studies">{data.studies.map(study => <li key={study.id}>
            <div><h4>{study.name}</h4><p>{study.samples} 个样本 · {study.candidates} 个候选 · <DateStamp value={study.createdAt} /></p></div>
            <div className="zwbm-actions">
              <button type="button" aria-label={'查看报告：' + study.name} onClick={() => onReport(study.id)}>查看报告</button>
              <button type="button" className="zwbm-primary" aria-label={'开始盲评：' + study.name} onClick={() => onBlind(study.id, data.rubric)}>开始盲评</button>
            </div>
          </li>)}</ul>}
        <Rubric rubric={data.rubric} />
      </section>
      <CreateStudy call={call} stage={stage} batches={data.batches} onCreated={onReport} />
    </div>}
  </>;
}

function Agreement({ rows, scoring = false }) {
  const hasExactAgreement = rows.some(row => Object.hasOwn(row, 'agreement'));
  return <>
    {rows.length === 0 ? <p className="zwbm-empty">暂无裁判数据。</p> :
      <div className="zwbm-table-wrap" tabIndex="0" role="region" aria-label="裁判与人工的一致性">
        <table>
          <thead><tr><th scope="col">裁判</th>{scoring && <><th scope="col">已评分</th><th scope="col">失败</th></>}
            <th scope="col" title="Spearman 等级相关系数">Spearman ρ</th><th scope="col" title="Kendall 等级相关系数">Kendall τ</th>
            {hasExactAgreement && <th scope="col" title="人工和裁判的偏好结果相同的比例">偏好一致率</th>}
            <th scope="col" title="匹配的候选数">n</th><th scope="col">匹配对</th><th scope="col">匹配样本</th>
          </tr></thead>
          <tbody>{rows.map((row, index) => <tr key={row.id ?? index}>
            <th scope="row">{row.label}</th>{scoring && <><td>{row.scored} / {row.total}</td><td>{row.errors}</td></>}
            <td>{format(row.rho)}</td><td>{format(row.tau)}</td>
            {hasExactAgreement && <td>{Number.isFinite(row.agreement) ? format(100 * row.agreement) + '%' : '—'}</td>}
            <td>{format(row.n)}</td>
            <td>{format(row.matchedPairs)}</td><td>{format(row.matchedSamples)}</td>
          </tr>)}</tbody>
        </table>
      </div>}
    <p className="zwbm-note">相关系数比较同一批匹配对上的人工与裁判排名。— 表示暂无法计算，例如参与比较的候选不足 3 个。</p>
  </>;
}

function Ranking({ report }) {
  return <section className="zwbm-panel">
    <PanelHead index="01" title="候选排名" />
    <p className="zwbm-note">人工得分为胜场比例（平局计半胜）；模型裁判列为均分（0–100）。</p>
    {!report.voted && <p className="zwbm-note">尚无人工偏好票；列表顺序不代表人工排名。</p>}
    <div className="zwbm-table-wrap" tabIndex="0" role="region" aria-label="候选排名">
      <table>
        <thead><tr><th scope="col">候选</th><th scope="col">人工得分</th><th scope="col">胜场 / 比较</th>
          {report.judges.map(judge => <th scope="col" key={judge.id}>{judge.label}</th>)}
        </tr></thead>
        <tbody>{report.ranking.map(row => <tr key={row.id}>
          <th scope="row">{row.label}</th><td>{row.comparisons > 0 ? format(row.human) : '—'}</td>
          <td>{format(row.wins)} / {format(row.comparisons)}</td>
          {report.judges.map(judge => <td key={judge.id}>{format(row.judges?.[judge.id])}</td>)}
        </tr>)}</tbody>
      </table>
    </div>
  </section>;
}

function StabilityControls({ report, provider, model, run, locked, onScore, onStop }) {
  const titleId = useId();
  const cautionId = useId();
  const total = report.samples * report.candidates;
  const judge = findStabilityJudge(report, provider.id, model.id);
  const rounds = stabilityRounds(judge, judge?.total ?? total);
  const remaining = sumPending(rounds);
  const errors = rounds.reduce((count, round) => count + round.errors, 0);
  return <section className="zwbm-rubric zwbm-run" aria-labelledby={titleId}>
    <h4 id={titleId}>三轮稳定性评分</h4>
    <p className="zwbm-note">固定证据、候选输出、裁判和量表，另做三轮评分；不重新生成输出，也不复用或覆盖已有的单轮评分。</p>
    <p className="zwbm-caution" id={cautionId}>仅在获准将输入、课件图片及候选输出发送给 <strong>{provider.name ?? provider.id}</strong> 时运行。完整三轮约需 3 × {format(total)} = {format(STABILITY_ROUNDS.length * total)} 次模型调用（不含重试），可能产生费用。</p>
    <div className="zwbm-actions">
      <button type="button" aria-describedby={cautionId} disabled={locked || remaining === 0}
        onClick={() => onScore(provider.id, model.id, false, 'stability')}>{judge ? '继续三轮稳定性评分' : '运行三轮稳定性评分'}</button>
      {errors > 0 && <button type="button" aria-describedby={cautionId} disabled={locked}
        onClick={() => onScore(provider.id, model.id, true, 'stability')}>重试稳定性评分（最多 {CHUNK_SIZE} 个失败项）</button>}
      {run?.running && <button type="button" disabled={run.stopping} onClick={onStop}>{run.stopping ? '正在停止…' : '本批结束后停止稳定性评分'}</button>}
    </div>
    <p className="zwbm-note">待评分 {format(remaining)} 项，失败 {format(errors)} 项。每批至多 {CHUNK_SIZE} 项，续评只处理尚未尝试的项。</p>
  </section>;
}

function JudgeControls({ call, report, run, locked, onScore, onStop }) {
  const { data, error, reload } = useRequest(call, 'models');
  const [providerId, setProviderId] = useState('');
  const [modelId, setModelId] = useState('');
  const faithful = report.stage === 'faithful';
  const catalog = (data?.catalog ?? [])
    .map(provider => ({ ...provider, models: (provider.models ?? []).filter(model => !faithful || model.inputModalities?.includes('image')) }))
    .filter(provider => provider.models.length);
  const provider = catalog.find(item => item.id === providerId) ?? catalog[0];
  const model = provider?.models.find(item => item.id === modelId) ?? provider?.models[0];
  const judge = provider && model ? findJudge(report, provider.id, model.id) : null;
  const remaining = judge ? Math.max(0, judge.total - judge.scored - judge.errors) : report.samples * report.candidates;
  const stabilityRun = run?.mode === 'stability' ? run : null;
  const singleRun = stabilityRun ? null : run;
  const runJudge = singleRun && findJudge(report, singleRun.provider, singleRun.model);
  const cautionId = useId();
  return <section className="zwbm-panel">
    <PanelHead index="02" title="模型裁判" />
    <Status error={error} pending={!data} onRetry={reload} />
    {data && !catalog.length && <p className="zwbm-empty">{faithful ? '课件转写需要支持图片输入的裁判。当前模型目录没有可用的模型。' : '模型目录没有可用的裁判。请先配置讲义模型。'}</p>}
    {provider && model && <>
      <div className="zwbm-import-columns">
        <label className="zwbm-field">供应商<select value={provider.id} disabled={locked} onChange={event => { setProviderId(event.target.value); setModelId(''); }}>
          {catalog.map(item => <option key={item.id} value={item.id}>{item.name ?? item.id}</option>)}
        </select></label>
        <label className="zwbm-field">裁判模型<select value={model.id} disabled={locked} onChange={event => setModelId(event.target.value)}>
          {provider.models.map(item => <option key={item.id} value={item.id}>{item.name ?? item.id}</option>)}
        </select></label>
      </div>
      <p className="zwbm-caution" id={cautionId}>开始或重试评分会将讲义证据（输入、课件图片及候选输出）发送给所选供应商 <strong>{provider.name ?? provider.id}</strong>，可能产生费用。</p>
      <div className="zwbm-actions">
        <button type="button" className="zwbm-primary" aria-describedby={cautionId} disabled={locked || remaining === 0}
          onClick={() => onScore(provider.id, model.id, false)}>{judge ? '继续评分' : '运行模型裁判'}</button>
        {judge?.errors > 0 && <button type="button" aria-describedby={cautionId} disabled={locked} onClick={() => onScore(provider.id, model.id, true)}>重试最多 {CHUNK_SIZE} 个失败项</button>}
        {singleRun?.running && <button type="button" disabled={singleRun.stopping} onClick={onStop}>{singleRun.stopping ? '正在停止…' : '本批结束后停止'}</button>}
      </div>
      <p className="zwbm-note">{judge ? '待评分 ' + remaining + ' 项，先前失败 ' + judge.errors + ' 项。' : '预计最多 ' + remaining + ' 次模型调用。'} 每批至多 {CHUNK_SIZE} 项，已保存的结果可继续使用。</p>
    </>}
    {singleRun && <div className="zwbm-run" role="status">
      <span>{singleRun.running ? (singleRun.stopping ? '本批结束后停止' : '评分进行中') : singleRun.stopping ? '评分已停止' : singleRun.error ? '评分已中断' : '本轮评分结束'} · 本轮处理 {singleRun.processed} 项</span>
      {runJudge?.total > 0 && <progress aria-label="裁判评分进度" max={runJudge.total} value={runJudge.scored + runJudge.errors} />}
    </div>}
    <Status error={singleRun?.error} />
    <Agreement rows={report.judges} scoring />
    {supportsStability(report) && provider && model && <StabilityControls report={report} provider={provider} model={model}
      run={stabilityRun} locked={locked} onScore={onScore} onStop={onStop} />}
    {stabilityRun && <p className="zwbm-run" role="status">
      {stabilityRun.running ? (stabilityRun.stopping ? '本批结束后停止稳定性评分' : '稳定性评分进行中') :
        stabilityRun.error ? '稳定性评分已中断' : stabilityRun.stopping ? '稳定性评分已停止' : '本次稳定性评分结束'} · 本次处理 {stabilityRun.processed} 项
    </p>}
    <Status error={stabilityRun?.error} />
  </section>;
}

function ScoreCorrelations({ comparisons }) {
  const [selected, setSelected] = useState('');
  if (!comparisons) return null;
  const judge = comparisons.find(row => row.id === selected) ?? comparisons[0];
  const coefficient = value => Number.isFinite(value) ? value.toFixed(3) : '—';
  return <section className="zwbm-panel" aria-label="AI 评分等级相关">
    <PanelHead index="03" title="AI 评分等级相关" />
    <p className="zwbm-note">同一裁判给不同批次打分后，按同一输入配对，比较两轮对这些样本的总分排名。不使用人工票。</p>
    {!judge ? <p className="zwbm-empty">暂无模型裁判评分。</p> : <>
      {comparisons.length > 1 ? <label className="zwbm-field">裁判<select value={judge.id} onChange={event => setSelected(event.target.value)}>
        {comparisons.map(row => <option key={row.id} value={row.id}>{row.label}</option>)}
      </select></label> : <p className="zwbm-note">裁判：{judge.label}</p>}
      <div className="zwbm-table-wrap" tabIndex="0" role="region" aria-label="同一裁判的批次评分相关">
        <table>
          <thead><tr><th scope="col">批次 A</th><th scope="col">批次 B</th><th scope="col">配对样本数</th>
            <th scope="col">Spearman ρ</th><th scope="col">Kendall τ-b</th></tr></thead>
          <tbody>{judge.pairs.map(row => <tr key={row.a.id + ':' + row.b.id}>
            <th scope="row">{row.a.label}</th><td>{row.b.label}</td><td>{row.n}</td>
            <td>{coefficient(row.rho)}</td><td>{coefficient(row.tau)}</td>
          </tr>)}</tbody>
        </table>
      </div>
      <p className="zwbm-note">仅计入两轮都有有效总分的样本。— 表示有效配对少于 3 个，或至少一轮分数全相同。</p>
    </>}
  </section>;
}

function StabilityPanel({ report, run, selection, onSelect }) {
  if (!supportsStability(report)) return null;
  const results = report.stability;
  const judge = results.find(item => item.provider === selection?.provider && item.model === selection?.model) ?? results[0];
  const rounds = judge ? stabilityRounds(judge, judge.total) : [];
  const pending = sumPending(rounds);
  const inProgress = run?.mode === 'stability' && run.running && judge?.provider === run.provider && judge?.model === run.model;
  return <section className="zwbm-panel" aria-label="裁判三轮评分稳定性">
    <PanelHead index="04" title="裁判三轮评分稳定性" />
    <p className="zwbm-note">同一裁判对每条固定的候选输出重复评分，比较这些输出在三轮总分中的排名。这里比较的是评分轮次，不是生成批次；排名一致不等于分数数值一致。</p>
    {!judge ? <p className="zwbm-empty">暂无三轮稳定性评分。请在「模型裁判」中选择裁判并运行。</p> : <>
      {results.length > 1 ? <label className="zwbm-field">查看稳定性裁判<select value={judge.id}
        onChange={event => onSelect(results.find(item => item.id === event.target.value))}>
        {results.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
      </select></label> : <p className="zwbm-note">裁判：{judge.label}</p>}
      <p className="zwbm-note">开始时间：<DateStamp value={judge.startedAt} /></p>
      <div className="zwbm-table-wrap" tabIndex="0" role="region" aria-label="三轮评分进度">
        <table>
          <thead><tr><th scope="col">轮次</th><th scope="col">已评分 / 总项</th><th scope="col">失败</th><th scope="col">待评分</th></tr></thead>
          <tbody>{rounds.map(round => <tr key={round.round}>
            <th scope="row">第 {round.round} 轮</th><td>{format(round.scored)} / {format(round.total)}</td>
            <td>{format(round.errors)}</td><td>{format(roundPending(round))}</td>
          </tr>)}</tbody>
        </table>
      </div>
      <p><strong>完整三轮覆盖（n / 总数）：{format(judge.n)} / {format(judge.total)}</strong></p>
      <p className="zwbm-note">{inProgress || pending > 0 ? '评分尚未完成，下方仅为当前结果。' : judge.n < judge.total ? '没有待评分项，但仍有输出未获三轮有效评分。' : '所有输出均已获得三轮有效评分。'} 仅纳入三轮都有有效总分的输出；覆盖不足时，结果不能代表全部输出。</p>
      <div className="zwbm-table-wrap" tabIndex="0" role="region" aria-label="评分轮次排名一致性">
        <table>
          <thead><tr><th scope="col">比较轮次</th><th scope="col">排名一致性指标</th><th scope="col">系数</th></tr></thead>
          <tbody>
            <tr><th scope="row">全部三轮</th><td>Kendall W</td><td>{format(judge.w)}</td></tr>
            {STABILITY_PAIRS.map(([a, b]) => <tr key={a + ':' + b}>
              <th scope="row">第 {a} 轮与第 {b} 轮</th><td>Kendall τ-b</td>
              <td>{format(judge.tau.find(pair => pair.a === a && pair.b === b)?.value)}</td>
            </tr>)}
          </tbody>
        </table>
      </div>
      <p className="zwbm-note">Kendall W 衡量三轮总体排名一致性，Kendall τ-b 衡量两轮排名相关（考虑并列）。— 表示暂无法计算。</p>
    </>}
  </section>;
}

function Report({ call, id, run, locked, onScore, onStop, onBack, onBlind }) {
  const { data, error, reload } = useRequest(call, 'benchmark-report', id);
  const report = run?.report ?? data?.report;
  const [stabilitySelection, setStabilitySelection] = useState(null);
  const heading = useRef(null);
  function startScore(provider, model, retry, mode) {
    if (mode === 'stability') setStabilitySelection({ provider, model });
    return onScore(provider, model, retry, mode);
  }
  useEffect(() => { heading.current?.focus(); }, []);
  return <>
    <header className="zwbm-heading zwbm-heading-compact">
      <div><p className="zwbm-kicker">结果档案 / REPORT</p><h2 tabIndex="-1" ref={heading}>{report?.name ?? '研究报告'}</h2></div>
      <div className="zwbm-actions">
        <button type="button" disabled={locked} onClick={onBack}>返回研究档案</button>
        {data && report && <button type="button" className="zwbm-primary" disabled={locked || !report.pairs}
          onClick={() => onBlind(id, report.rubric)}>{report.voted + report.skipped > 0 ? '继续盲评' : '开始盲评'}</button>}
      </div>
    </header>
    <Status error={error} pending={!report} onRetry={reload} />
    {report && <>
      <dl className="zwbm-stats">
        {[[report.samples, '样本'], [report.candidates, '候选'], [report.pairs, '比较对'], [report.voted, '已投票'], [report.skipped, '已跳过']].map(([value, label]) =>
          <div key={label}><dt>{label}</dt><dd>{format(value)}</dd></div>)}
      </dl>
      <div className="zwbm-report-grid">
        <Ranking report={report} />
        <JudgeControls call={call} report={report} run={run} locked={locked} onScore={startScore} onStop={onStop} />
      </div>
      <ScoreCorrelations comparisons={report.scoreCorrelations} />
      <StabilityPanel report={report} run={run} selection={stabilitySelection} onSelect={setStabilitySelection} />
      <Rubric rubric={report.rubric} />
    </>}
  </>;
}

function EvidenceText({ text, label }) {
  return <pre tabIndex="0" aria-label={label}>{typeof text === 'string' ? text : ''}</pre>;
}

function BlindReview({ call, id, rubric, onExit }) {
  const [review, setReview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const title = useRef(null);
  const mounted = useRef(false);
  const lock = useRef(false);
  const pair = review?.pair;
  const progress = review?.progress;
  const reviewed = (progress?.voted ?? 0) + (progress?.skipped ?? 0);

  async function advance(choice) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      const next = choice ? await call('benchmark-vote', { id, pairId: pair.id, choice }) : await call('benchmark-pair', { id });
      if (mounted.current) setReview(next);
    } catch {
      if (mounted.current) setError(choice ? '无法确认投票结果。请重新同步当前比较对。' : '无法加载比较对，请重试。');
    } finally {
      lock.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  useEffect(() => {
    mounted.current = true;
    void advance();
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => { title.current?.focus(); }, [pair?.id, review != null]);

  const canVote = !!pair && !busy && !error;
  const image = isImage(pair?.image) ? pair.image : null;
  return <>
    <header className="zwbm-heading zwbm-heading-compact">
      <div><p className="zwbm-kicker">身份隐藏 / BLIND REVIEW</p><h2 tabIndex="-1" ref={title}>{review && !pair ? '盲评已完成' : '人工盲评'}</h2></div>
      <button type="button" disabled={busy && !!review} onClick={onExit}>退出盲评，查看报告</button>
    </header>
    {progress && <div className="zwbm-review-status" role="status">
      <span>{pair ? '比较 ' + (reviewed + 1) + ' / ' + progress.pairs : '已处理 ' + reviewed + ' / ' + progress.pairs}</span>
      {progress.pairs > 0 && <progress aria-label="盲评处理进度" value={reviewed} max={progress.pairs} />}
      <span>已投 {progress.voted} · 跳过 {progress.skipped}</span>
    </div>}
    <Status error={error} pending={!review} onRetry={() => advance()} />
    {review && !pair && <p className="zwbm-empty" role="status">没有待评的比较对。退出盲评后便可查看候选身份和完整排名。</p>}
    {pair && <div className="zwbm-review-grid" key={pair.id}>
      <section className="zwbm-panel zwbm-evidence">
        <PanelHead index="01" title="原始证据" />
        {image && <img src={image} alt="当前比较对的课件原图" />}
        {pair.input && <EvidenceText label="证据文本" text={pair.input} />}
        {!image && !pair.input && <p className="zwbm-empty">此样本没有可展示的原始证据。</p>}
        <Rubric rubric={rubric} />
      </section>
      <section className="zwbm-panel zwbm-comparison" aria-busy={busy}>
        <PanelHead index="02" title="哪份输出更好？" />
        <p className="zwbm-note">结合原始证据与评分量表选择。平局代表两份输出相当；跳过不计入偏好统计。</p>
        <div className="zwbm-outputs">
          {[['A', 'left', pair.left], ['B', 'right', pair.right]].map(([letter, choice, output]) =>
            <article className="zwbm-output" key={choice}>
              <h4><span>{letter}</span>候选 {letter}</h4>
              <EvidenceText label={'候选 ' + letter + ' 的输出'} text={output} />
              <button type="button" disabled={!canVote} onClick={() => advance(choice)}>选择 {letter}</button>
            </article>)}
        </div>
        <div className="zwbm-actions">
          <button type="button" disabled={!canVote} onClick={() => advance('tie')}>平局</button>
          <button type="button" disabled={!canVote} onClick={() => advance('skip')}>跳过此对</button>
          {busy && <span className="zwbm-note" role="status">正在同步…</span>}
        </div>
      </section>
    </div>}
    {review && <details className="zwbm-rubric">
      <summary>实时人机一致性 <span className="zwbm-tag">不显示候选身份</span></summary>
      <Agreement rows={review.agreement ?? []} />
    </details>}
  </>;
}

export function Benchmark({ call, active, onBlindChange }) {
  const [stage, setStage] = useState('mix');
  const [view, setView] = useState({ kind: 'library' });
  const [run, setRun] = useState(null);
  const runLock = useRef(null);
  const blind = view.kind === 'blind';
  useEffect(() => {
    onBlindChange?.(Boolean(active && blind));
  }, [active, blind, onBlindChange]);
  useEffect(() => () => {
    if (runLock.current) runLock.current.stopping = true;
  }, [active]);

  function openReport(id) {
    setRun(null);
    setView({ kind: 'report', id });
  }

  function openBlind(id, rubric) {
    if (runLock.current) return;
    setRun(null);
    setView({ kind: 'blind', id, rubric });
  }

  function stopScore() {
    if (!runLock.current) return;
    runLock.current.stopping = true;
    setRun(previous => ({ ...previous, stopping: true }));
  }

  async function score(provider, model, retry, mode) {
    if (!active || view.kind !== 'report' || runLock.current) return;
    const id = view.id;
    const job = { stopping: false };
    runLock.current = job;
    const stability = mode === 'stability';
    setRun(previous => ({ id, provider, model, mode, report: previous?.report, running: true, processed: 0 }));
    try {
      while (!job.stopping) {
        const next = await call('benchmark-score', { id, provider, model, limit: CHUNK_SIZE,
          ...(stability ? { mode: 'stability' } : {}), ...(retry ? { retry: true } : {}) });
        if (!next?.report || !Number.isInteger(next.processed) || next.processed < 0 || next.processed > CHUNK_SIZE) {
          throw new Error('裁判返回了无法识别的进度。');
        }
        if (stability && !supportsStability(next.report)) throw new Error('服务未返回稳定性评分进度，已停止请求。');
        setRun(previous => ({ ...previous, report: next.report, processed: previous.processed + next.processed }));
        if (retry || next.processed === 0) break;
        if (stability) {
          const judge = findStabilityJudge(next.report, provider, model);
          if (!judge) throw new Error('服务未返回所选裁判的稳定性评分进度，已停止请求。');
          if (sumPending(stabilityRounds(judge, judge.total)) === 0) break;
        } else {
          const judge = findJudge(next.report, provider, model);
          if (judge && judge.scored + judge.errors >= judge.total) break;
        }
      }
    } catch (error) {
      setRun(previous => ({ ...previous, error: error?.message || (stability ? '稳定性评分失败，请重试。' : '评分失败，请重试。') }));
    } finally {
      runLock.current = null;
      setRun(previous => ({ ...previous, running: false, stopping: job.stopping }));
    }
  }

  if (!active) return null;
  const currentRun = run?.id === view.id ? run : null;
  return <section className="zwbm" aria-label="讲义基准评测">
    {view.kind === 'library' && <>
      <header className="zwbm-heading">
        <div><p className="zwbm-kicker">讲义实验室 / BENCHMARK</p><h2>讲义基准评测</h2><p>让同一份讲义材料下的不同输出接受人工盲评和模型裁判，比较两者的一致性。</p></div>
        <span className="zwbm-folio" aria-hidden="true">01 — 06</span>
      </header>
      <div className="zwbm-stages" role="group" aria-label="评测阶段">{STAGES.map(([id, label], index) =>
        <button type="button" key={id} aria-pressed={stage === id} onClick={() => setStage(id)}>
          <span aria-hidden="true">0{index + 1}</span>{label}<small>{id}</small>
        </button>)}</div>
      <Library key={stage} call={call} stage={stage} onReport={openReport} onBlind={openBlind} />
    </>}
    {view.kind === 'report' && <Report key={view.id} call={call} id={view.id} run={currentRun} locked={!!currentRun?.running}
      onScore={score} onStop={stopScore} onBack={() => setView({ kind: 'library' })} onBlind={openBlind} />}
    {blind && <BlindReview key={view.id} call={call} id={view.id} rubric={view.rubric} onExit={() => openReport(view.id)} />}
  </section>;
}
