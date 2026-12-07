import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createRandom, dirichlet, sampleUnits, stratify, stratumKey,
} from '../../packages/test/lecture_rl/src/sampler.js';

const makeItems = (n, kind = 'ok', courseId = 'c1') => Array.from({ length: n }, (_, i) => ({
  key: courseId + ':s1', courseId, subId: 's1', page: i, kind,
}));

test('狄利克雷权重和为 1 且非负', () => {
  const random = createRandom(3);
  for (const alphas of [[1, 1, 1], [0.5, 2, 3], [0.2, 0.2, 0.2]]) {
    const weights = dirichlet(random, alphas);
    assert.equal(weights.length, alphas.length);
    const sum = weights.reduce((acc, value) => acc + value, 0);
    assert.ok(Math.abs(sum - 1) < 1e-9, '权重和应为 1，实际 ' + sum);
    for (const weight of weights) assert.ok(weight >= 0);
  }
});

test('狄利克雷：小 α 产生更极端的配比', () => {
  const spread = alpha => {
    const random = createRandom(11);
    let max = 0;
    for (let i = 0; i < 200; i++) {
      const weights = dirichlet(random, [alpha, alpha, alpha]);
      max = Math.max(max, Math.max(...weights));
    }
    return max;
  };
  // α=0.2 会频繁出现「某一层压倒性占多数」，α=10 则集中在 1/3 附近。
  assert.ok(spread(0.2) > spread(10), '小 α 的最大权重应显著更大');
});

test('分层抽样：各层按库存比例分配，总数精确', () => {
  const items = [...makeItems(60, 'ok', 'a'), ...makeItems(30, 'partial', 'b'), ...makeItems(10, 'failed', 'c')];
  const { items: picked, plan } = sampleUnits({ items, mode: 'stratified', by: 'kind', size: 20, seed: 1 });
  assert.equal(picked.length, 20);
  const total = plan.reduce((sum, row) => sum + row.want, 0);
  assert.equal(total, 20, '分配的总和必须等于目标条数（最大余数法）');
  const ok = picked.filter(item => item.kind === 'ok').length;
  const failed = picked.filter(item => item.kind === 'failed').length;
  assert.ok(ok > failed, '库存大的层应分到更多');
});

test('自助法：有放回，小库存也会出现重复', () => {
  const items = makeItems(3, 'ok', 'a');
  const { items: picked } = sampleUnits({ items, mode: 'bootstrap', by: 'kind', size: 12, seed: 7 });
  assert.equal(picked.length, 12);
  const unique = new Set(picked.map(item => item.page)).size;
  assert.ok(unique < 12, '有放回抽样在 3 个候选上抽 12 次必然重复，实际唯一 ' + unique);
  assert.ok(picked.every(item => item.bootstrap === true));
});

test('自助法与分层抽样在同样参数下不同（不会退化成无放回）', () => {
  const items = makeItems(5, 'ok', 'a');
  const stratified = sampleUnits({ items, mode: 'stratified', by: 'kind', size: 15, seed: 2 }).items;
  const bootstrap = sampleUnits({ items, mode: 'bootstrap', by: 'kind', size: 15, seed: 2 }).items;
  assert.equal(stratified.length, 5, '无放回最多取到库存');
  assert.equal(bootstrap.length, 15, '有放回可以超过库存');
});

test('配额模式跨课程：只按完成度分档，不限课程', () => {
  const items = [...makeItems(5, 'ok', 'a'), ...makeItems(5, 'ok', 'b'), ...makeItems(3, 'failed', 'c')];
  const { items: picked, plan } = sampleUnits({ items, mode: 'quota', quota: { ok: 4, failed: 2 }, seed: 1 });
  assert.equal(picked.length, 6);
  assert.ok(new Set(picked.map(item => item.courseId)).size >= 2, '应跨课程抽到');
  assert.deepEqual(plan.map(row => row.key), ['ok', 'failed']);
});

test('配额超过库存时取完即止', () => {
  const items = makeItems(2, 'failed');
  const { items: picked } = sampleUnits({ items, mode: 'quota', quota: { failed: 10 }, seed: 1 });
  assert.equal(picked.length, 2);
});

test('同一个种子抽到同一批（可复现）', () => {
  const items = [...makeItems(40, 'ok', 'a'), ...makeItems(10, 'failed', 'b')];
  const draw = seed => sampleUnits({ items, mode: 'stratified', by: 'kind', size: 9, seed }).items.map(item => item.courseId + item.page);
  assert.deepEqual(draw(42), draw(42));
  assert.notDeepEqual(draw(42), draw(43));
});

test('分层键：课程 / 完成度 / 交叉', () => {
  const item = { courseId: 'c9', kind: 'partial' };
  assert.equal(stratumKey(item, 'course'), 'c9');
  assert.equal(stratumKey(item, 'kind'), 'partial');
  assert.equal(stratumKey(item, 'course-kind'), 'c9/partial');
  assert.equal(stratify([item, { courseId: 'c9', kind: 'ok' }], 'course').length, 1);
});
