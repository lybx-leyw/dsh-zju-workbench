import test from 'node:test';
import assert from 'node:assert/strict';
import { upgradeBareMath } from '../../../packages/client/page-study/src/formula-text.js';

test('bare superscripts and subscripts become inline math', () => {
  assert.equal(upgradeBareMath('设输入为 a^1 至 a^4 四个位置'), '设输入为 $a^1$ 至 $a^4$ 四个位置');
  assert.equal(upgradeBareMath('矩阵 $W^q$ 与 W^q 不同'), '矩阵 $W^q$ 与 $W^q$ 不同');
  assert.equal(upgradeBareMath('权重 b_{i} 与 c_{k-1}'), '权重 $b_{i}$ 与 $c_{k-1}$');
  // 主体只允许字母：`2^32` 这类数字底的写法不自动升级（可能与进制、版本号混淆）。
  assert.equal(upgradeBareMath('复杂度 2^32 与 n^2'), '复杂度 2^32 与 $n^2$');
});

test('code, existing math and long bodies are left alone', () => {
  assert.equal(upgradeBareMath('用 `a^1` 表示'), '用 `a^1` 表示');
  assert.equal(upgradeBareMath('```\na^1\n```'), '```\na^1\n```');
  assert.equal(upgradeBareMath('已有 $a^1$ 公式'), '已有 $a^1$ 公式');
  assert.equal(upgradeBareMath('变量 abcd^1 太长'), '变量 abcd^1 太长');
  // `x^2y` 里的 `2y` 按指数整体处理：渲染成 x²y，与作者意图一致。
  assert.equal(upgradeBareMath('见 x^2y 连写'), '见 $x^2y$ 连写');
});

test('plain prose without math is returned unchanged', () => {
  const text = '序列模型处理的是排成一排的向量。';
  assert.equal(upgradeBareMath(text), text);
  assert.equal(upgradeBareMath(''), '');
  assert.equal(upgradeBareMath(null), '');
});
