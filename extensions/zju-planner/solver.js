(function (root) {
  'use strict';

  const DEFAULT_WEEKS = 16;
  const DEFAULT_LIMIT = 50;
  const DEFAULT_ORDER = ['early8', 'total', 'chance', 'score', 'missing', 'early10', 'changes'];

  function weight(course) {
    const w = course.expectation;
    if (Number.isFinite(w) && w > 0) return w;
    const credit = Number(course.credit);
    return Number.isFinite(credit) && credit > 0 ? credit : 1;
  }

  function estimate(section, alreadyApplied = false) {
    const override = section.override;
    if (Number.isFinite(override) && override >= 0 && override <= 100) {
      const value = override / 100;
      return {value, heat: heatOf(value), note: '手动设置', manual: true};
    }
    const unknown = note => ({value: null, heat: null, note});
    if (section.masked) return unknown('教务隐藏了待定人数');
    if (section.split) return unknown('存在分类名额，无法确定适用名额池');
    const quota = /^(-?\d+)\s*[／/]\s*(\d+)$/.exec(String(section.rs ?? '').trim());
    const pending = /^(\d*)\s*~\s*(\d+)$/.exec(String(section.yxrs ?? '').trim());
    if (!quota || +quota[2] <= 0 || +quota[1] > +quota[2]) return unknown('缺少有效余量 / 容量');
    if (!pending || +pending[1] > +pending[2]) return unknown('待定人数缺失或矛盾');
    const seats = +quota[1], applicants = +pending[2];
    if (![seats, +quota[2], applicants].every(Number.isSafeInteger)) return unknown('人数超出范围');
    const pool = Math.max(1, applicants + (alreadyApplied ? 0 : 1));
    const note = `余量 ${seats} · 全部待定 ${applicants}${pending[1] ? '（本专业 ' + +pending[1] + '）' : ''} · ${alreadyApplied ? '已报志愿，不重复计入' : '拟报名 +1'}`;
    if (alreadyApplied && !applicants) return unknown('已选但没有待定人数，请核实是否已落实');
    const value = Math.min(1, Math.max(seats, 0) / pool);
    return {value, heat: heatOf(value), note, seats, pool};
  }

  function heatOf(value) {
    if (value <= 1 / 3) return 'hot';
    if (value >= 2 / 3) return 'cold';
    return 'normal';
  }

  function chanceShare(value) {
    return Number.isFinite(value) ? Math.max(0, Math.min(100, value)) / 100 : 0.5;
  }

  function mix(score, chance, share) {
    if (chance === null) return score === null ? null : score * 10;
    if (score === null) return chance * 100;
    return (1 - share) * score * 10 + share * chance * 100;
  }
  const EPS = 1e-7;
  const DAY_NUMBER = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 7, 天: 7 };
  const WEEK_SPEC = '(?:第\\s*)?(\\d+(?:\\s*[-~～至]\\s*\\d+)?(?:\\s*[,，、]\\s*\\d+(?:\\s*[-~～至]\\s*\\d+)?)*)\\s*周';
  const DAY_SPEC = '(?:周|星期)\\s*([一二三四五六日天])\\s*第?\\s*(\\d+(?:\\s*[,，、\\-~～至]\\s*\\d+)*)\\s*节';
  const DAY_SPEC_LOOSE = '(?:周|星期)\\s*([一二三四五六日天])\\s*第?\\s*(\\d+(?:\\s*[,，、\\-~～至]\\s*\\d+)*)';

  function range(from, to) {
    const result = [];
    if (!Number.isInteger(from) || !Number.isInteger(to) || from > to) return result;
    for (let i = from; i <= to; i++) result.push(i);
    return result;
  }

  function normalizeWeeks(value) {
    const n = Number(value);
    return Number.isFinite(n) && n >= 1 ? Math.floor(n) : DEFAULT_WEEKS;
  }

  function normalizeLimit(value) {
    if (value === Infinity) return Infinity;
    const n = Number(value);
    return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : DEFAULT_LIMIT;
  }

  function normalizeOrder(order) {
    if (!Array.isArray(order)) return DEFAULT_ORDER.slice();
    return order.filter(key => DEFAULT_ORDER.indexOf(key) >= 0);
  }

  function seasonWeeks(xxq, weeks) {
    const text = String(xxq == null ? '' : xxq).replace(/\s+/g, '');
    const has = ch => text.indexOf(ch) >= 0;
    const mid = Math.ceil(weeks / 2);
    if ((has('春') && has('夏')) || (has('秋') && has('冬'))) return range(1, weeks);
    if (has('春') || has('秋')) return range(1, mid);
    if (has('夏') || has('冬')) return range(mid + 1, weeks);
    return range(1, weeks);
  }

  function parseWeekList(spec) {
    const result = [];
    for (const raw of String(spec).split(/[,，、]/)) {
      const token = raw.trim();
      if (!token) continue;
      const parts = token.split(/[-~～至]/).map(x => x.trim());
      if (parts.length === 2) {
        const start = Number(parts[0]);
        const end = Number(parts[1]);
        if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end < start || end > 100) {
          throw new Error('周次范围无效：' + token);
        }
        for (let w = start; w <= end; w++) result.push(w);
      } else if (parts.length === 1) {
        const w = Number(parts[0]);
        if (!Number.isInteger(w) || w < 1) throw new Error('周次无效：' + token);
        result.push(w);
      } else {
        throw new Error('周次范围无效：' + token);
      }
    }
    if (!result.length) throw new Error('周次为空');
    return result;
  }

  function parsePeriodList(spec) {
    const result = [];
    for (const raw of String(spec).split(/[,，、]/)) {
      const token = raw.trim();
      if (!token) continue;
      const parts = token.split(/[-~～至]/).map(x => x.trim());
      if (parts.length === 2) {
        const start = Number(parts[0]);
        const end = Number(parts[1]);
        if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end < start || end > 100) {
          throw new Error('节次范围无效：' + token);
        }
        for (let p = start; p <= end; p++) result.push(p);
      } else if (parts.length === 1) {
        const p = Number(parts[0]);
        if (!Number.isInteger(p) || p < 1 || p > 100) throw new Error('节次无效：' + token);
        result.push(p);
      } else {
        throw new Error('节次范围无效：' + token);
      }
    }
    if (!result.length) throw new Error('节次为空');
    return result;
  }

  function extractWeekSpecs(text) {
    const re = new RegExp(WEEK_SPEC, 'g');
    const weeks = new Set();
    let found = false;
    let match;
    while ((match = re.exec(text))) {
      found = true;
      for (const w of parseWeekList(match[1])) weeks.add(w);
    }
    return { found, weeks };
  }

  function extractDaySessions(text) {
    const sessions = [];
    let re = new RegExp(DAY_SPEC, 'g');
    let match;
    while ((match = re.exec(text))) {
      const day = DAY_NUMBER[match[1]];
      if (!day) continue;
      sessions.push({ day, periods: parsePeriodList(match[2]) });
    }
    if (!sessions.length) {
      re = new RegExp(DAY_SPEC_LOOSE, 'g');
      while ((match = re.exec(text))) {
        const day = DAY_NUMBER[match[1]];
        if (!day) continue;
        sessions.push({ day, periods: parsePeriodList(match[2]) });
      }
    }
    return sessions;
  }

  function parseSection(section, weeksValue) {
    if (!section || typeof section !== 'object') throw new Error('缺少教学班信息');
    if (section.sksj == null || String(section.sksj).trim() === '') throw new Error('缺少 sksj');
    const weeks = normalizeWeeks(weeksValue);
    const season = new Set(seasonWeeks(section.xxq, weeks));
    const text = String(section.sksj).replace(/&nbsp;/gi, ' ');
    const segments = text.split(/<br\s*\/?>|<\/br\s*>|;|；|\r|\n/i).map(seg => seg.replace(/<[^>]*>/g, ' ').trim()).filter(Boolean);
    if (!segments.length) throw new Error('没有可解析的时间段');

    const metas = segments.map(segment => {
      const weekSpec = extractWeekSpecs(segment);
      const cleaned = segment.replace(new RegExp(WEEK_SPEC, 'g'), ' ');
      return {
        segment,
        weekSpec,
        sessions: extractDaySessions(cleaned)
      };
    });

    const globalWeeks = new Set();
    let globalFound = false;
    let globalSingle = false;
    let globalDouble = false;
    for (const meta of metas) {
      if (!meta.sessions.length && meta.weekSpec.found) {
        globalFound = true;
        for (const w of meta.weekSpec.weeks) globalWeeks.add(w);
        if (/单周/.test(meta.segment)) globalSingle = true;
        if (/双周/.test(meta.segment)) globalDouble = true;
      }
    }

    if (!metas.some(meta => meta.sessions.length)) throw new Error('未找到“周X第N节”格式的上课时间');

    const slots = new Set();
    let early8 = 0;
    let early10 = 0;
    const globalWeeksClipped = new Set([...globalWeeks].filter(w => w >= 1 && w <= weeks));
    if (globalFound && !globalWeeksClipped.size) throw new Error('周次超出本学期范围');

    for (const meta of metas) {
      if (!meta.sessions.length) continue;
      let source;
      if (meta.weekSpec.found) {
        source = new Set([...meta.weekSpec.weeks].filter(w => w >= 1 && w <= weeks));
        if (!source.size) throw new Error('周次超出本学期范围');
      } else if (globalFound) {
        source = new Set(globalWeeksClipped);
      } else {
        source = new Set(season);
      }
      if (!source.size) throw new Error('没有落在本学期内的周次');

      let parityText = meta.segment;
      let single = /单周/.test(parityText);
      let double = /双周/.test(parityText);
      if (!single && !double) {
        single = globalSingle;
        double = globalDouble;
      }
      if (single !== double) {
        for (const w of [...source]) {
          if (single ? w % 2 === 0 : w % 2 === 1) source.delete(w);
        }
      }
      if (!source.size) throw new Error('单双周筛选后没有周次');

      for (const session of meta.sessions) {
        const first = Math.min.apply(null, session.periods);
        if (first === 1) early8 = 1;
        if (first === 3) early10 = 1;
        for (const w of source) {
          for (const p of session.periods) slots.add(w + ':' + session.day + ':' + p);
        }
      }
    }

    if (!slots.size) throw new Error('没有生成任何课时');
    const sorted = [...slots].sort((a, b) => {
      const [aw, ad, ap] = a.split(':').map(Number);
      const [bw, bd, bp] = b.split(':').map(Number);
      return aw - bw || ad - bd || ap - bp;
    });
    return { slots: sorted, early8, early10 };
  }

  function parse(section, weeks) {
    try {
      return parseSection(section, weeks);
    } catch (error) {
      const id = section && section.xkkh ? section.xkkh : '未知教学班';
      const reason = error && error.message ? error.message : String(error);
      throw new Error('无法解析教学班 ' + id + ' 的上课时间：' + reason);
    }
  }

  function gcdInt(a, b) {
    a = Math.abs(a);
    b = Math.abs(b);
    while (b) {
      const t = a % b;
      a = b;
      b = t;
    }
    return a || 1;
  }

  function gcdBig(a, b) {
    a = a < 0n ? -a : a;
    b = b < 0n ? -b : b;
    while (b) {
      const t = a % b;
      a = b;
      b = t;
    }
    return a;
  }

  function addFraction(n, d, p, q) {
    if (p === 0n) return [n, d];
    if (n === 0n) return [p, q];
    const g = gcdBig(d, q);
    const d1 = d / g;
    const q1 = q / g;
    const nextN = n * q1 + p * d1;
    const nextD = d1 * q;
    const reduce = gcdBig(nextN, nextD);
    return [nextN / reduce, nextD / reduce];
  }

  function compareFraction(aN, aD, bN, bD) {
    const left = aN * bD;
    const right = bN * aD;
    return left < right ? -1 : left > right ? 1 : 0;
  }

  function makePairInfo(a, b) {
    let inter = 0;
    const small = a.slotSet.size <= b.slotSet.size ? a.slotSet : b.slotSet;
    const large = a.slotSet.size <= b.slotSet.size ? b.slotSet : a.slotSet;
    for (const slot of small) if (large.has(slot)) inter++;
    const union = a.slotSet.size + b.slotSet.size - inter;
    const divisor = union || 1;
    const g = gcdInt(inter, divisor);
    return {
      inter,
      union,
      iou: union ? inter / union : 0,
      n: BigInt(inter / g),
      d: BigInt(divisor / g)
    };
  }

  function slotLess(a, b) {
    const [aw, ad, ap] = a.split(':').map(Number);
    const [bw, bd, bp] = b.split(':').map(Number);
    return aw - bw || ad - bd || ap - bp;
  }

  function intersectSlots(a, b) {
    const result = [];
    let i = 0;
    let j = 0;
    while (i < a.slots.length && j < b.slots.length) {
      const x = a.slots[i];
      const y = b.slots[j];
      if (x === y) {
        result.push(x);
        i++;
        j++;
      } else if (slotLess(x, y) < 0) {
        i++;
      } else {
        j++;
      }
    }
    return result;
  }

  function compareScore(a, b) {
    const aOk = Number.isFinite(a);
    const bOk = Number.isFinite(b);
    if (!aOk && !bOk) return 0;
    if (!aOk) return 1;
    if (!bOk) return -1;
    return b - a;
  }

  function comparePlans(a, b, order) {
    for (const key of order) {
      let delta = 0;
      if (key === 'early8') delta = a.early8 - b.early8;
      else if (key === 'score' || key === 'total' || key === 'chance') delta = compareScore(a[key], b[key]);
      else if (key === 'missing') delta = a.missing - b.missing;
      else if (key === 'early10') delta = a.early10 - b.early10;
      else if (key === 'changes') delta = a.changes - b.changes;
      if (delta) return delta;
    }
    for (let i = 0; i < a.ids.length; i++) {
      if (a.ids[i] !== b.ids[i]) return a.ids[i] < b.ids[i] ? -1 : 1;
    }
    return 0;
  }

  function cleanPlan(plan) {
    return {
      ids: plan.ids.slice(),
      iou: plan.iou,
      early8: plan.early8,
      early10: plan.early10,
      score: plan.score,
      total: plan.total,
      chance: plan.chance,
      chanceWeight: plan.chanceWeight,
      missing: plan.missing,
      changes: plan.changes,
      conflicts: plan.conflicts.map(c => ({ a: c.a, b: c.b, slots: c.slots.slice() }))
    };
  }

  function prepare(courses, weeks) {
    const prepared = [];
    for (let i = 0; i < courses.length; i++) {
      const course = courses[i];
      if (!course || typeof course !== 'object') throw new Error('课程 #' + i + ' 信息无效');
      const rawSections = Array.isArray(course.sections) ? course.sections : [];
      const sectionMap = new Map();
      for (const section of rawSections) {
        if (!section || typeof section !== 'object' || !section.xkkh) continue;
        if (!sectionMap.has(section.xkkh)) sectionMap.set(section.xkkh, section);
      }
      const locks = Array.isArray(course.locks) ? [...new Set(course.locks)] : [];
      const selected = new Set(Array.isArray(course.selected) ? course.selected : []);
      let rawDomain;
      if (locks.length) {
        const missing = locks.filter(id => !sectionMap.has(id));
        if (missing.length) {
          throw new Error('课程 ' + (course.code || ('#' + i)) + ' 的锁定教学班不存在：' + missing.join('、'));
        }
        rawDomain = locks.map(id => sectionMap.get(id));
      } else {
        rawDomain = [...sectionMap.values()];
      }
      const importance = weight(course);
      const chances = rawDomain.map(raw => estimate(raw, selected.has(raw.xkkh)).value);
      const comparable = chances.every(Number.isFinite);
      const domain = rawDomain.map((raw, index) => {
        const parsed = parse(raw, weeks);
        return {
          id: 0,
          xkkh: raw.xkkh,
          inputIndex: i,
          slots: parsed.slots,
          slotSet: new Set(parsed.slots),
          slotCount: parsed.slots.length,
          early8: parsed.early8,
          early10: parsed.early10,
          score: Number.isFinite(raw.score_avg_trusted) ? Number(raw.score_avg_trusted) : null,
          missing: Number.isFinite(Number(raw.trusted_missing)) ? Math.max(0, Number(raw.trusted_missing)) : 0,
          changes: selected.size > 0 && !selected.has(raw.xkkh) ? 1 : 0,
          weight: importance,
          chance: comparable ? chances[index] : null
        };
      });
      prepared.push({ inputIndex: i, course, domain });
    }
    let id = 0;
    for (const course of prepared) {
      for (const section of course.domain) section.id = id++;
    }
    return prepared;
  }

  function solve(options, progress) {
    const opts = options && typeof options === 'object' ? options : {};
    const courses = opts.courses;
    if (!Array.isArray(courses)) throw new Error('courses 必须是数组');
    const weeks = normalizeWeeks(opts.weeks);
    const limit = normalizeLimit(opts.limit);
    const order = normalizeOrder(opts.order);
    const prepared = prepare(courses, weeks);
    if (prepared.some(course => !course.domain.length)) {
      const result = { plans: [], visited: 0, count: 0 };
      if (typeof progress === 'function') {
        try { progress({ plans: [], visited: 0, count: 0 }); } catch (e) {}
      }
      return result;
    }

    const n = courses.length;
    const domains = prepared.map(course => course.domain);
    const searchOrder = prepared.map(course => course.inputIndex).sort((a, b) => {
      const bySize = domains[a].length - domains[b].length;
      return bySize || a - b;
    });
    const chosen = new Array(n);
    const chosenInOrder = [];
    const pairCache = new Map();

    let visited = 0;
    let bestN = null;
    let bestD = null;
    let bestFloat = 0;
    let count = 0;
    const bestPlans = [];
    let lastProgress = 0;

    function pairInfo(a, b) {
      const lo = a.id < b.id ? a : b;
      const hi = a.id < b.id ? b : a;
      const key = lo.id + ':' + hi.id;
      let info = pairCache.get(key);
      if (!info) {
        info = makePairInfo(lo, hi);
        pairCache.set(key, info);
      }
      return info;
    }

    function snapshot() {
      return {
        plans: bestPlans.map(record => cleanPlan(record.plan)),
        visited,
        count: bestN === null ? 0 : count
      };
    }

    function maybeProgress(force) {
      if (typeof progress !== 'function') return;
      const now = Date.now();
      if (!force && now - lastProgress < 80) return;
      lastProgress = now;
      try { progress(snapshot()); } catch (e) {}
    }

    function makePlan() {
      const ids = new Array(n);
      let early8 = 0;
      let early10 = 0;
      let missing = 0;
      let changes = 0;
      let weighted = 0;
      let weightSum = 0;
      let chanceSum = 0;
      let chanceWeight = 0;
      for (let i = 0; i < n; i++) {
        const section = chosen[i];
        ids[i] = section.xkkh;
        early8 += section.early8;
        early10 += section.early10;
        missing += section.missing;
        changes += section.changes;
        if (section.score !== null) {
          weighted += section.score * section.weight;
          weightSum += section.weight;
        }
        if (section.chance !== null) {
          chanceSum += section.chance * section.weight;
          chanceWeight += section.weight;
        }
      }
      const score = weightSum > 0 ? weighted / weightSum : null;
      const chance = chanceWeight > 0 ? chanceSum / chanceWeight : null;
      const total = mix(score, chance, chanceShare(opts.share));
      const conflicts = [];
      const plan = {ids, iou: bestFloat, early8, early10, score, total, chance, chanceWeight, missing, changes, conflicts};
      if (bestPlans.length >= limit && comparePlans(plan, bestPlans[bestPlans.length-1].plan, order) >= 0) return null;
      if (bestN === 0n) return plan;
      for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) {
          const info = pairInfo(chosen[i], chosen[j]);
          if (info.inter > 0) {
            conflicts.push({ a: i, b: j, slots: intersectSlots(chosen[i], chosen[j]) });
          }
        }
      }
      return plan;
    }

    function insertPlan(plan) {
      if (!plan) return;
      let lo = 0, hi = bestPlans.length;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (comparePlans(plan, bestPlans[mid].plan, order) < 0) hi = mid;
        else lo = mid + 1;
      }
      bestPlans.splice(lo, 0, {plan});
      if (bestPlans.length > limit) bestPlans.pop();
    }

    function evaluate(cost) {
      if (bestN !== null && cost > bestFloat + EPS) return;
      let nValue = 0n;
      let dValue = 1n;
      if (cost !== 0) {
        for (let i = 0; i < n; i++) {
          for (let j = i + 1; j < n; j++) {
            const info = pairInfo(chosen[i], chosen[j]);
            if (info.n !== 0n) {
              const next = addFraction(nValue, dValue, info.n, info.d);
              nValue = next[0];
              dValue = next[1];
            }
          }
        }
      }
      if (bestN !== null) {
        const cmp = compareFraction(nValue, dValue, bestN, bestD);
        if (cmp > 0) return;
        if (cmp === 0) {
          count++;
          if (limit > 0) insertPlan(makePlan());
          return;
        }
      }
      bestN = nValue;
      bestD = dValue;
      bestFloat = Number(bestN) / Number(bestD);
      count = 1;
      bestPlans.length = 0;
      if (limit > 0) insertPlan(makePlan());
    }

    function dfs(level, cost) {
      visited++;
      if (bestN !== null && cost > bestFloat + EPS) return;
      if ((visited & 4095) === 0) maybeProgress(false);
      if (level === searchOrder.length) {
        evaluate(cost);
        return;
      }
      const courseIndex = searchOrder[level];
      const candidates = [];
      for (const section of domains[courseIndex]) {
        let increment = 0;
        for (const previous of chosenInOrder) increment += pairInfo(previous, section).iou;
        const nextCost = cost + increment;
        if (bestN === null || nextCost <= bestFloat + EPS) {
          candidates.push({ section, increment, cost: nextCost });
        }
      }
      candidates.sort((a, b) => a.increment - b.increment || a.section.id - b.section.id);
      for (const candidate of candidates) {
        if (bestN !== null && candidate.cost > bestFloat + EPS) continue;
        chosen[courseIndex] = candidate.section;
        chosenInOrder.push(candidate.section);
        dfs(level + 1, candidate.cost);
        chosenInOrder.pop();
        chosen[courseIndex] = undefined;
      }
    }

    maybeProgress(true);
    dfs(0, 0);
    maybeProgress(true);
    return snapshot();
  }

  root.PlannerSolver = { solve, parse, weight, estimate };
})(typeof globalThis !== 'undefined' ? globalThis : this);
