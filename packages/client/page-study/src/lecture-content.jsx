import React from 'react';
import { MarkdownText } from '@deepseek-ai/dsh-client-ui-primitives';
import { upgradeBareMath } from './formula-text.js';

const labels={code:{copyLabel:'复制',copiedLabel:'已复制'},footnotes:'注释'};
export const kinds={elaboration:['讲解','explain'],definition:['定义','definition'],procedure:['步骤','procedure'],example:['例题','example'],note:['说明','note']};
export const blocksOf=topic=>topic.blocks?.length?topic.blocks:(topic.passages??[]).map(p=>({text:p.text,kind:Object.keys(kinds).find(k=>kinds[k][0]===p.label)??'elaboration'}));
export const kindOf=block=>block.kind?.wire??block.kind??'elaboration';

/** Reading and PDF output share the exact markdown and formula renderer. */
export function LectureBlockBody({block,expanded=false}) {
  // 正文里的裸上下标（`a^1`、`W^q`）在交给 Markdown 之前先包成行内公式，
  // 否则它们会原样渲染成带尖号的纯文本 —— 这是「公式不友好」的主要来源。
  const md = text => <MarkdownText text={upgradeBareMath(text)} labels={labels}/>;
  if(kindOf(block)!=='example')return md(block.text??block.displayText??'');
  return <><div className="zws-example-label">题干</div>{md(block.stem??'')}{block.solution?.trim()
    ?expanded?<><div className="zws-example-label">解答</div>{md(block.solution)}</>
      :<details className="zws-example-solution"><summary>查看解答</summary>{md(block.solution)}</details>
    :<small className="zws-muted">课堂未提供解答</small>}</>;
}
