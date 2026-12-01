// 公式补全：把「裸写的上下标」升级成行内公式。
//
// # 为什么需要它
//
// 讲义正文里的公式有两种写法：
//
//   · `$B_k$`、`$$P(A)=\\frac{...}{...}$$` —— 带定界符，宿主 Markdown 已经交给 KaTeX，
//     实测块级公式排版正常；
//   · `a^1`、`b_{i}`、`W^q` —— **不带定界符**，于是原样输出成带尖号的纯文本，
//     这正是「公式渲染不友好」的来源（实测一节 710 处）。
//
// 这里只做第二件事：把符合「短标识符 + 上下标」形状的片段包成 `$...$`。
// 判据刻意保守 —— 宁可漏，不可错：
//
//   · 主体只允许 1–3 个字母；`^` 后只允许 1–8 个字母数字，或一对不含空白的花括号；
//   · 前后必须是空白、标点或字符串边界，避免把 `x^2y` 里的 `2y` 吃掉；
//   · 代码（围栏与行内反引号）、已有的 `$...$` 一律跳过。

/** 代码片段：围栏代码块、行内代码、以及已有的行内/块级公式。 */
const PROTECTED = /(```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]*`|\$\$[\s\S]*?\$\$|\$[^$\n]+\$)/g;

/** 裸上下标：短主体 + `^` 或 `_` + 指数/下标。 */
const BARE = /(?<![\w$\\^_{}])([A-Za-z]{1,3})([\^_])(\{[^{}\n]{1,24}\}|[0-9A-Za-z]{1,8})(?![\w])/g;

const isMath = (body, mark) => (mark === '^' ? /^[0-9A-Za-z]{1,8}$|^\{[^{}]{1,24}\}$/.test(body) : /^\{[^{}]{1,24}\}$|^[0-9A-Za-z]{1,8}$/.test(body));

/**
 * 把一段 Markdown 里裸写的上下标包成行内公式。
 *
 * @param markdown - 原始 Markdown 文本。
 * @returns 升级后的 Markdown；没有可升级片段时原样返回。
 */
export function upgradeBareMath(markdown) {
  const text = String(markdown ?? '');
  if (!text) return text;
  const parts = [];
  let last = 0;
  for (const match of text.matchAll(PROTECTED)) {
    parts.push({ prose: false, value: text.slice(last, match.index) });
    parts.push({ prose: true, value: match[0] });
    last = match.index + match[0].length;
  }
  parts.push({ prose: false, value: text.slice(last) });
  return parts.map((part) => {
    if (part.prose) return part.value;
    return part.value.replace(BARE, (whole, base, mark, body) => (isMath(body, mark) ? `$${base}${mark}${body}$` : whole));
  }).join('');
}
