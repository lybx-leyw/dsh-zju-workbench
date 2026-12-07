/**
 * 阶段定义、采样与输入重建。
 *
 * 这一层刻意不碰 HTTP、不碰会话：给定一份记录和一个抽样单元，就返回**该阶段该发的
 * 用户消息**。能这样做的原因只有一条 —— 该阶段所需材料在记录里存着。
 */

/**
 * 可重放的阶段。
 *
 * `replayable: false` 的阶段照样列出来：藏掉它，用户会以为实验室只覆盖这条链路的一半；
 * 标出来并说清缺什么，才知道该补什么数据。
 */
export function stageLabels() {
  return {
    mix: { label: '逐块清洗（mix）', unit: '页', replayable: true },
    merge: { label: '正式语言组织（merge）', unit: '页', replayable: true },
    outline: { label: '知识树大纲（outline）', unit: '节', replayable: true },
    lecture: { label: '知识点撰写（lecture）', unit: '知识点', replayable: true },
    polish: { label: '讲义终审（polish）', unit: '章', replayable: true },
    faithful: { label: '课件转写（faithful）', unit: '页', replayable: false,
      reason: '需要课件原图；记录里只有转写后的文字，没有图' },
  };
}

/**
 * 一页的完成度。
 *
 * 判据按「这一页最终能不能用」排：failed 整页没产出；partial 有产出但被降级
 * （清洗未完成、有句子退回原文、覆盖或标注校验没过）；ok 都过。
 * 只按 failure 分类会漏掉 partial 那一大批 —— 它们在成品里看起来是正文。
 */
export function pageKind(page) {
  if (page.failure) return 'failed';
  if (page.cleanComplete === false) return 'partial';
  if ((page.rejected ?? []).length) return 'partial';
  if (page.coverage && page.coverage.ok === false) return 'partial';
  if (page.marking && page.marking.ok === false) return 'partial';
  if (!String(page.raw ?? '').trim()) return 'partial';
  return 'ok';
}

/** 把一页的字幕按行拼成 mix 的输入形态。 */
function linesOf(page) {
  return (page?.sentences ?? []).map(sentence => sentence.text);
}

const clean = text => String(text ?? '').replace(/\s+/g, ' ').trim();

/**
 * 组装某阶段的用户消息。
 *
 * 逐段对齐真实链路的构造（`parser/src/prompts.js` 与 `lecture/src/polish.js`），
 * 差别只有一处：这里不重发图片，所以 faithful 不在可重放之列。
 */
export function buildVariable(stage, record, item) {
  const page = stage === 'mix' || stage === 'merge'
    ? (record.pages ?? []).find(entry => entry.page === item.page)
    : null;
  if ((stage === 'mix' || stage === 'merge') && !page) {
    throw Object.assign(new Error('这一页不存在：' + item.page), { code: 'NOT_FOUND' });
  }

  if (stage === 'mix') {
    const faithful = clean(page.transcription?.raw ?? page.transcription?.pageText ?? '');
    const lines = linesOf(page);
    return [
      '这张图来自课件：' + (record.title ?? record.sourceId ?? '本节课件'),
      '这是第 ' + page.page + ' 页。',
      '这一页对应老师从 ' + Math.round((page.fromMs ?? 0) / 60000) + ' 分的讲解。',
      '',
      '──────────────────────────────────────────────',
      '【这一页的如实转述稿（图上写了什么，逐字抄录 —— "正确写法"的唯一来源）】',
      faithful,
      '', '──────────────────────────────────────────────',
      '【老师这段的语音转录（逐条编号；原样，可能有错字）】',
      lines.length ? lines.map((text, index) => (index + 1) + '. ' + text).join('\n') : '（这段没有语音转录）',
    ].join('\n');
  }

  if (stage === 'merge') {
    // 真实链路按「同一页的块」成组发给 merge；这里照同样的成组口径。
    const blocks = (record.blocks ?? []).filter(block => block.page === page.page);
    return blocks.map(block => {
      const body = clean(block.text ?? (block.sentences ?? []).map(sentence => sentence.text).join(''));
      return [block.index + '. ' + (block.tag?.summary ? block.tag.summary : ''), body].filter(Boolean).join('\n');
    }).join('\n\n');
  }

  if (stage === 'outline') {
    const blocks = record.blocks ?? [];
    return ['【这节课】' + (record.title ?? ''), '【每块的概述（共 ' + blocks.length + ' 块，按时间顺序）】',
      ...blocks.map(block => block.index + '. [' + (block.tag?.role ?? '') + '] ' + (block.tag?.summary ?? '（这一块没有概述）'))]
      .join('\n');
  }

  if (stage === 'lecture') {
    // 一个知识点：章标题 + 知识点标题 + 课件线索 + 老师原话（块的正文）。
    const chapters = record.lecture?.chapters ?? [];
    const chapter = chapters[item.chapter ?? 0];
    const topic = chapter?.topics?.[item.topic ?? 0];
    if (!topic) throw Object.assign(new Error('这个知识点不存在'), { code: 'NOT_FOUND' });
    const indexes = new Set(topic.blockIndexes ?? topic.sourceBlockIndexes ?? []);
    const own = (record.blocks ?? []).filter(block => indexes.has(block.index));
    return [
      '讲义标题：' + (record.title ?? ''),
      '',
      '===== 第 ' + ((item.chapter ?? 0) + 1) + ' 章 =====',
      '--- c' + ((item.chapter ?? 0) + 1) + ' t' + ((item.topic ?? 0) + 1) + ' ---',
      '# 知识点：' + (topic.title ?? ''),
      '',
      '## 课件线索（只用来核对术语，不写入正文）：',
      ...(topic.pptLines ?? []).slice(0, 12).map(line => '- ' + line),
      '',
      '## 老师原话：',
      ...own.map(block => clean(block.text ?? (block.sentences ?? []).map(sentence => sentence.text).join(''))),
    ].join('\n');
  }

  // polish：一章的成品正文。真实链路先 exportReorganization 成协议文本再交给终审；
  // 这里用同样的章节/知识点结构，正文取 topic 的 block 正文（lecture 阶段写出来的那份）。
  const chapter = (record.lecture?.chapters ?? [])[item.chapter ?? 0];
  if (!chapter) throw Object.assign(new Error('这一章不存在'), { code: 'NOT_FOUND' });
  const bodyOf = topic => (topic.blocks ?? []).map(block => clean(block.text)).filter(Boolean).join('\n');
  return [
    '讲义标题：' + (record.title ?? ''),
    '',
    '===== 第 ' + chapter.no + ' 章 ' + (chapter.title ?? '') + ' =====',
    ...(chapter.topics ?? []).flatMap(topic => ['', '## ' + (topic.title ?? ''), bodyOf(topic) || clean(topic.passages?.[0]?.text ?? '')]),
  ].join('\n');
}