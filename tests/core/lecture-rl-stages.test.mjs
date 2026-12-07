import test from 'node:test';
import assert from 'node:assert/strict';
import { pageKind, stageLabels, buildVariable } from '../../packages/test/lecture_rl/src/stages.js';

test('页面完成度：失败优先于部分完成', () => {
  assert.equal(pageKind({ failure: 'TIMEOUT', cleanComplete: false }), 'failed');
  assert.equal(pageKind({ cleanComplete: false }), 'partial');
  assert.equal(pageKind({ rejected: [{}] }), 'partial');
  assert.equal(pageKind({ raw: '' }), 'partial');
  assert.equal(pageKind({ raw: 'x', cleanComplete: true }), 'ok');
});

test('faithful 标成不可重放并写明原因', () => {
  const labels = stageLabels();
  assert.equal(labels.faithful.replayable, false);
  assert.match(labels.faithful.reason, /原图/);
  for (const stage of ['mix', 'merge', 'outline', 'lecture', 'polish']) assert.equal(labels[stage].replayable, true);
});

test('mix 输入包含字幕与课件转写稿', () => {
  const record = { title: 't', pages: [{ page: 3, fromMs: 0, sentences: [{ text: '第一句' }, { text: '第二句' }],
    transcription: { raw: '## 页面文字 标题' } }] };
  const variable = buildVariable('mix', record, { page: 3 });
  assert.match(variable, /第一句/);
  assert.match(variable, /这是第 3 页/);
  assert.match(variable, /页面文字/);
});

test('merge 输入只取该页的块', () => {
  const record = { blocks: [{ index: 1, page: 2, text: '甲' }, { index: 2, page: 3, text: '乙' }], pages: [{ page: 2 }] };
  const variable = buildVariable('merge', record, { page: 2 });
  assert.match(variable, /甲/);
  assert.doesNotMatch(variable, /乙/);
});