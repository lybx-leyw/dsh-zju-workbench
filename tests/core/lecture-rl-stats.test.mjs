import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyRun, outcomeCounts, timingStats, summarizeRuns, timePolygon } from '../../packages/test/lecture_rl/src/runs.js';

test('结果三档：失败 / 部分完成 / 成功', () => {
  assert.equal(classifyRun({ ok: false, error: 'boom', output: '' }), 'failed');
  assert.equal(classifyRun({ ok: true, output: '' }), 'failed');
  assert.equal(classifyRun({ ok: true, output: '有 1 个知识点没有返回，保持原话' }), 'partial');
  assert.equal(classifyRun({ ok: true, output: '## 识别可能有误\n- 第3句疑为“考试卷面”' }), 'partial');
  assert.equal(classifyRun({ ok: true, output: '## 识别可能有误\n（无）\n正文一切正常' }), 'success');
  assert.equal(classifyRun({ ok: true, stage: 'outline', output: '一段解释而非 JSON' }), 'partial');
  assert.equal(classifyRun({ ok: true, stage: 'outline', output: '{"spine":"x"}' }), 'success');
});

test('三档计数', () => {
  const runs = [
    { ok: true, output: 'ok' },
    { ok: true, output: '产出残缺' },
    { ok: false, error: 'x', output: '' },
  ];
  assert.deepEqual(outcomeCounts(runs), { success: 1, partial: 1, failed: 1, total: 3 });
});

test('用时四矩：样本方差与中心矩', () => {
  // 关于均值 5 严格对称：离均差 -4,-2,-1,0,0,1,2,4。
  const stats = timingStats([{ ms: 1 }, { ms: 3 }, { ms: 4 }, { ms: 5 }, { ms: 5 }, { ms: 6 }, { ms: 7 }, { ms: 9 }]);
  assert.equal(stats.n, 8);
  assert.equal(stats.mean, 5);
  // 离均差平方和 = 42，样本方差 42/7 = 6
  assert.ok(Math.abs(stats.variance - 6) < 1e-9, '方差应为样本方差 42/7');
  assert.ok(Math.abs(stats.sd - Math.sqrt(6)) < 1e-9);
  assert.equal(stats.skewness, 0, '该组数据对称，偏度为 0');
  assert.ok(stats.kurtosis < 0, '该组数据峰度低于正态（超额峰度为负）');
});

test('用时四矩：样本不足给 null 而不是编造的数', () => {
  assert.deepEqual(timingStats([]), { n: 0, mean: null, variance: null, sd: null, skewness: null, kurtosis: null });
  const one = timingStats([{ ms: 100 }]);
  assert.equal(one.mean, 100);
  assert.equal(one.variance, null);
  const two = timingStats([{ ms: 1 }, { ms: 1 }]);
  assert.equal(two.variance, 0);
  assert.equal(two.skewness, null, '方差为 0 时偏度无意义');
});

test('偏度方向：右尾长 -> 正', () => {
  const stats = timingStats([{ ms: 1 }, { ms: 1 }, { ms: 1 }, { ms: 1 }, { ms: 100 }]);
  assert.ok(stats.skewness > 0, '单个极慢样本应产生正偏度');
});

test('汇总总览包含计数与四矩', () => {
  const out = summarizeRuns([{ ok: true, output: 'ok', ms: 10 }, { ok: false, output: '', error: 'x', ms: 50 }]);
  assert.equal(out.counts.success, 1);
  assert.equal(out.counts.failed, 1);
  assert.equal(out.timing.n, 2, '含 ms 的失败也计入时长统计口径；前端只展示有输出的场景');
});

test('频率多边形：三档分到各组，总数守恒', () => {
  const runs = [
    { ok: true, output: 'a', ms: 100 }, { ok: true, output: 'b', ms: 300 },
    { ok: true, output: '残缺', ms: 500 }, { ok: false, output: '', error: 'x', ms: 700 },
  ];
  const polygon = timePolygon(runs, { bins: 4 });
  assert.equal(polygon.bins.length, 4);
  const total = polygon.bins.reduce((sum, row) => sum + row.success + row.partial + row.failed, 0);
  assert.equal(total, 4);
  assert.ok(Math.abs((polygon.bins[1].mid - polygon.bins[0].mid) - polygon.binWidth) < 1e-9, '组中值等距');
});
