/**
 * 重跑记录：一个原始记录可以对应多次重跑结果。
 *
 * # 为什么单独存
 *
 * 重跑**不能**写回知识库：那会把「已生成的讲义」覆盖掉，用户就再也看不到
 * 原始那次的结果。所以实验数据单独一个目录，键是 `原记录键 + runId`，
 * 与知识库只做单向引用（记录键 -> 多次 run）。
 */
import { appendFile, mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

const pendingAppends = new Map();

/** 一次重跑的最小记录。 */
export function makeRun({ key, stage, model, input, output, ok, error, ms }) {
  return {
    runId: randomUUID(),
    key,
    stage,
    model: model ?? null,
    input: String(input ?? '').slice(0, 20000),
    output: String(output ?? '').slice(0, 20000),
    truncated: String(input ?? '').length > 20000 || String(output ?? '').length > 20000,
    ok: Boolean(ok),
    error: error ? String(error).slice(0, 2000) : null,
    ms: Number.isFinite(ms) ? ms : null,
    at: new Date().toISOString(),
  };
}

/**
 * 判定一次重放的结果档位。
 *
 * 三档的含义：
 * - `failed`：调用异常或没有输出 —— 这一条没有结果可用；
 * - `partial`：有输出，但输出里带着真实链路也会记的降级信号（不确定纠错、
 *   知识点没返回、产出残缺等），或者格式不过关（outline 不是合法 JSON）；
 * - `success`：有输出且没有上述信号。
 *
 * 这是从**输出文本**判定，不是从抽样时输入所处的档位判定 —— 用户要看的是重放
 * 这次跑得怎么样，不是当初那条历史样本属于哪档。判据写在下面，便于复核。
 */
const ISSUE_MARKERS = [
  '没有返回', '产出残缺', '不完整', '未成功', '调用失败', '无法执行',
  '没有可供', '被截断', '格式无效', '无法解析',
];

/** 「## 识别可能有误」后面是不是真列了疑点（「（无）」不算）。 */
function hasRealIssueSection(output, title) {
  const at = output.indexOf(title);
  if (at < 0) return false;
  const tail = output.slice(at + title.length).trim();
  return tail.length > 0 && !/^[（(]?\s*无\s*[）)]?/.test(tail);
}

export function classifyRun(run) {
  if (!run || run.ok === false || run.error) return 'failed';
  const output = String(run.output ?? '').trim();
  if (!output) return 'failed';
  if (ISSUE_MARKERS.some(marker => output.includes(marker))) return 'partial';
  if (hasRealIssueSection(output, '识别可能有误')) return 'partial';
  // outline 的契约是只输出一个合法 JSON 对象；不是 JSON 说明格式没达标。
  if (run.stage === 'outline' && output[0] !== '{' && output[0] !== '[') return 'partial';
  return 'success';
}

/** 一批结果的三档计数。 */
export function outcomeCounts(runs) {
  const counts = { success: 0, partial: 0, failed: 0, total: 0 };
  for (const run of runs ?? []) {
    counts[classifyRun(run)] += 1;
    counts.total += 1;
  }
  return counts;
}

/**
 * 用时的四个矩：均值、方差、偏度、峰度。
 *
 * 只用成功拿到输出的那些 run（`ms` 非空）。失败请求时长常常是超时上限，
 * 混进去会把均值拉到一个不代表任何一次真实生成的值。
 *
 * 口径固定为**中心矩**：
 * - 方差用样本方差（n-1），n<2 记 0；
 * - 偏度 g1 = m3 / m2^1.5，正表示右尾长（少数特别慢）；
 * - 峰度用超额峰度 g2 = m4 / m2² - 3，正表示尖尾厚（极端值更多）。
 *   样本不足或方差为 0 时返回 null —— 这时候算出来的数没有意义，
 *   宁可空着也不要给一个看着精确、实际是噪声的数字。
 */
export function timingStats(runs) {
  const values = (runs ?? [])
    .map(run => Number(run?.ms))
    .filter(value => Number.isFinite(value) && value >= 0);
  const n = values.length;
  const out = { n, mean: null, variance: null, sd: null, skewness: null, kurtosis: null };
  if (!n) return out;
  const mean = values.reduce((sum, value) => sum + value, 0) / n;
  out.mean = mean;
  if (n < 2) return out;
  let m2 = 0, m3 = 0, m4 = 0;
  for (const value of values) {
    const d = value - mean;
    m2 += d * d; m3 += d * d * d; m4 += d * d * d * d;
  }
  m2 /= n; m3 /= n; m4 /= n;
  const variance = n > 1 ? (m2 * n) / (n - 1) : 0;
  out.variance = variance;
  out.sd = Math.sqrt(variance);
  if (m2 > 0) {
    if (n >= 3) out.skewness = m3 / Math.pow(m2, 1.5);
    if (n >= 4) out.kurtosis = m4 / (m2 * m2) - 3;
  }
  return out;
}

/**
 * 用时的分组分布（频率多边形的数据）。
 *
 * x 轴按用时等距分组，y 轴是落在该组的次数；三组折线分别是成功 / 部分完成 / 失败。
 * 频率多边形比直方图更适合叠三条线 —— 柱子会互相挡住，折线不会。
 *
 * 取数仍只取有 `ms` 的 run；失败但没记时长的不进图，否则会把横轴拉到超时上限。
 */
export function timePolygon(runs, options = {}) {
  const bins = Math.max(3, Math.min(20, Number(options.bins) || 8));
  const usable = (runs ?? []).filter(run => Number.isFinite(Number(run?.ms)) && Number(run.ms) >= 0);
  if (!usable.length) return { bins: [], max: 0, binWidth: 0, mean: null };
  const values = usable.map(run => Number(run.ms));
  const rawMax = Math.max(...values);
  // 上界取整到一个「好看」的数：多边形末端不会出现半截空组。
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawMax || 1)));
  const max = Math.ceil(rawMax / magnitude * 1.05) * magnitude;
  const binWidth = max / bins;
  const rows = Array.from({ length: bins }, (_, index) => ({
    from: index * binWidth, to: (index + 1) * binWidth, mid: (index + 0.5) * binWidth,
    success: 0, partial: 0, failed: 0,
  }));
  for (const run of usable) {
    const index = Math.min(bins - 1, Math.floor(Number(run.ms) / binWidth));
    rows[index][classifyRun(run)] += 1;
  }
  return { bins: rows, max, binWidth, mean: values.reduce((sum, value) => sum + value, 0) / values.length };
}

/** 一批重放结果的总览：三档计数 + 用时四矩。 */
export function summarizeRuns(runs) {
  return { counts: outcomeCounts(runs), timing: timingStats(runs) };
}

/**
 * 追加一次重跑结果。
 *
 * 追加而不是覆盖：同一把键的重跑历史本身就是实验要看的对象。
 *
 * @param options.root - 实验数据根目录。
 * @param options.run - `makeRun()` 的产物。
 * @returns 写入的文件路径。
 */
export async function appendRun({ root, run }) {
  const file = path.join(root, 'runs', encodeURIComponent(run.key) + '.jsonl');
  await mkdir(path.dirname(file), { recursive: true });
  const previous = pendingAppends.get(file) ?? Promise.resolve();
  const next = previous.catch(() => {}).then(() => appendFile(file, JSON.stringify(run) + '\n', 'utf8'));
  pendingAppends.set(file, next);
  try { await next; }
  finally { if (pendingAppends.get(file) === next) pendingAppends.delete(file); }
  return file;
}

/**
 * 读某个键的重跑历史。
 *
 * @param options.root - 实验数据根目录。
 * @param options.key - 原始记录键。
 * @returns run 数组；没有历史时为空数组。
 */
export async function readRuns({ root, key }) {
  const file = path.join(root, 'runs', encodeURIComponent(key) + '.jsonl');
  let raw = '';
  try { raw = await readFile(file, 'utf8'); } catch { return []; }
  return raw.split(/\r?\n/).filter(Boolean).flatMap(line => {
    try { return [JSON.parse(line)]; } catch { return []; }
  });
}