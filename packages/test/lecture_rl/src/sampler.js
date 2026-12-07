/**
 * 跨课程抽样：分层、自助法、狄利克雷配比。
 *
 * # 为什么需要不止一种抽法
 *
 * 训练资料的采样方式会直接改变模型学到的东西，三种问法对应三个不同的目标：
 *
 * | 方式 | 回答的问题 | 适用 |
 * | --- | --- | --- |
 * | 分层（stratified） | 「按真实分布抽一批」 | 做基准集、估计线上表现 |
 * | 自助法（bootstrap） | 「这批数据重抽一次会怎样」 | 估方差、给指标置信区间 |
 * | 狄利克雷（dirichlet） | 「换一种配比再抽一批」 | 做配比消融、找失败样本的权重 |
 *
 * 只给配额输入的话，后两件事根本做不了 —— 而它们正是「这批数据够不够、配比要不要调」
 * 的判断依据。
 *
 * # 可复现
 *
 * 全部随机数来自种子化的 mulberry32，不用 Math.random。同一份种子必然抽到同一批，
 * 否则「两次实验的差异」永远分不清是模型变了还是抽样变了。
 */

/** 种子化随机数：与 JSON 里记录的 seed 一一对应，换机换次都复现。 */
export function createRandom(seed = 1) {
  let state = (Number(seed) || 1) >>> 0;
  return function random() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Fisher–Yates；用同一个 random 保证与其余抽样共享随机序列。 */
function shuffle(list, random) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Gamma(a, 1) 抽样（Marsaglia–Tsang）。
 *
 * 狄利克雷的构造是 `x_i / Σx`，其中 `x_i ~ Gamma(α_i, 1)`。
 * 直接用均匀分布替代会得到一个「像狄利克雷但不是」的分布 —— 那不如不做。
 */
function gamma(random, alpha) {
  if (alpha < 1) {
    // Boost：Gamma(a) = Gamma(a+1) * U^(1/a)
    return gamma(random, alpha + 1) * Math.pow(random(), 1 / alpha);
  }
  const d = alpha - 1 / 3;
  const c = 1 / Math.sqrt(9 * d);
  for (;;) {
    let x, v;
    do {
      // Box–Muller 取标准正态
      const u1 = Math.max(random(), 1e-12), u2 = random();
      x = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
      v = 1 + c * x;
    } while (v <= 0);
    v = v * v * v;
    const u = random();
    if (u < 1 - 0.0331 * x * x * x * x) return d * v;
    if (Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
  }
}

/**
 * 狄利克雷抽样：返回和为 1 的权重向量。
 *
 * `alphas` 全部取 1 时是「单纯形上的均匀分布」，越大越集中在均值附近。
 * `alphas` 取 0.5 这样的稀疏值时，会抽出「某一层几乎全占」的极端配比 ——
 * 这正是做配比消融想要的那种样本。
 */
export function dirichlet(random, alphas) {
  const draws = alphas.map(alpha => gamma(random, Math.max(Number(alpha) || 1, 1e-3)));
  const total = draws.reduce((sum, value) => sum + value, 0);
  if (!(total > 0)) return alphas.map(() => 1 / alphas.length);
  return draws.map(value => value / total);
}

/** 分层键：按课程、按完成度，或两者交叉。 */
export function stratumKey(item, by) {
  if (by === 'course') return String(item.courseId);
  if (by === 'course-kind') return String(item.courseId) + '/' + item.kind;
  return item.kind ?? 'failed';
}

/** 把 items 按分层键分组，返回 [{ key, items }]，按 key 排序保证顺序稳定。 */
export function stratify(items, by) {
  const map = new Map();
  for (const item of items) {
    const key = stratumKey(item, by);
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(item);
  }
  return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([key, list]) => ({ key, items: list }));
}

/**
 * 把总数按权重分到各层。
 *
 * 用最大余数法（Hamilton）而不是逐个四舍五入：后者总和常常对不上，
 * 而「说好抽 100 条、实际 98 条」会让人怀疑抽样坏了。
 */
function allocate(total, weights) {
  const sum = weights.reduce((acc, value) => acc + value, 0) || 1;
  const exact = weights.map(weight => (weight / sum) * total);
  const base = exact.map(value => Math.floor(value));
  let left = total - base.reduce((acc, value) => acc + value, 0);
  const order = exact
    .map((value, index) => ({ index, rest: value - Math.floor(value) }))
    .sort((a, b) => b.rest - a.rest);
  for (const row of order) {
    if (left <= 0) break;
    base[row.index] += 1;
    left -= 1;
  }
  return base;
}

/**
 * 抽样主入口。
 *
 * @param options.items 候选单元（**可以跨课程**：每项自带 courseId）。
 * @param options.mode `quota` | `stratified` | `bootstrap` | `dirichlet`。
 * @param options.by 分层维度：`kind`（完成度）/ `course` / `course-kind`。
 * @param options.size 目标条数（quota 模式忽略，改用 quota）。
 * @param options.quota `{ ok, partial, failed }`，仅 quota 模式使用。
 * @param options.alpha 狄利克雷浓度；`null` 表示按库存当先验。
 * @param options.seed 随机种子。
 * @returns `{ items, plan }`；plan 记录每层抽了多少，写进实验记录便于复盘。
 *
 * 四种模式的区别只在「每层抽多少、怎么抽」：
 * - quota：每层按指定数量，层内无放回打乱取前 N（超出库存就取完）。
 * - stratified：按库存比例分配总数，层内无放回。
 * - bootstrap：按层库存比例分配总数，**层内有放回**（同一条可能被抽多次），
 *   用于估方差 —— 这正是自助法的定义，不允许换成无放回。
 * - dirichlet：权重从狄利克雷抽，分配给各层，层内无放回。
 */
export function sampleUnits(options) {
  const {
    items = [], mode = 'quota', by = 'kind', quota = null,
    size = 100, alpha = null, seed = 1,
  } = options ?? {};
  const random = createRandom(seed);
  const strata = stratify(items, by);
  const plan = [];

  if (mode === 'quota') {
    // 配额模式跨课程也成立：按完成度分档，每档在整个候选池里抽。
    const buckets = { ok: [], partial: [], failed: [] };
    for (const item of items) (buckets[item.kind] ?? buckets.failed).push(item);
    const picked = [];
    for (const kind of ['ok', 'partial', 'failed']) {
      const want = Number(quota?.[kind]) || 0;
      const available = buckets[kind].length;
      if (want <= 0) continue;
      const taken = shuffle(buckets[kind], random).slice(0, want);
      picked.push(...taken);
      plan.push({ key: kind, want, available, taken: taken.length });
    }
    return { items: picked, plan };
  }

  const total = Math.max(0, Math.floor(Number(size) || 0));
  if (!stratifiedSafe(strata)) return { items: [], plan };

  let weights;
  if (mode === 'dirichlet') {
    // 浓度向量：显式给 α 数组就照它；给一个数就当作统一浓度；
    // 缺省时用库存做先验 —— 库存大的层更容易被分到配额，但仍保留随机性
    // （不是「按库存比例照抄」，那和 stratified 就没区别了）。
    const base = strata.map(row => row.items.length);
    const alphas = Array.isArray(alpha) && alpha.length === strata.length
      ? alpha.map(value => Number(value) || 1)
      : base.map(count => Math.max((Number(alpha) || 1) * count, 1e-3));
    weights = dirichlet(random, alphas);
    // 空层权重归零：否则配额会分给没有货的层，白白少抽。
    weights = weights.map((weight, index) => strata[index].items.length > 0 ? weight : 0);
  } else {
    weights = strata.map(row => row.items.length);
  }

  const counts = allocate(total, weights);
  const picked = [];
  strata.forEach((row, index) => {
    const want = counts[index];
    if (!want) return;
    if (mode === 'bootstrap') {
      // 有放回：每次独立从该层里取一个。抽到重复是**正确行为**，不是 bug。
      for (let i = 0; i < want; i++) {
        picked.push({ ...row.items[Math.floor(random() * row.items.length)], bootstrap: true });
      }
    } else {
      picked.push(...shuffle(row.items, random).slice(0, want));
    }
    plan.push({ key: row.key, want, available: row.items.length, taken: Math.min(want, row.items.length) });
  });
  return { items: picked, plan };
}

/** 分层结果里至少有一层有货才值得继续。 */
function stratifiedSafe(strata) {
  return Array.isArray(strata) && strata.some(row => row.items.length > 0);
}
/** 兼容旧调用点：只要 items。 */
export function sampleItems(items, quota, seed = 1) {
  return sampleUnits({ items, mode: 'quota', quota, seed }).items;
}