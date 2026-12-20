(() => {
  'use strict';

  const CACHE_PREFIX = 'zjuPlanner.rating.v1:';
  const COOLDOWN_KEY = 'zjuPlanner.rating.cooldown.v1';
  const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
  const MIN_INTERVAL_MS = 3000;
  const COOLDOWN_429_MS = 5 * 60 * 1000;
  const COOLDOWN_403_MS = 10 * 60 * 1000;
  const SOURCES = [
    { origin: 'https://chalaoshi.de', kind: 'html' },
    { origin: 'https://dahua309.uk', kind: 'html' },
    { origin: 'https://chalaoshi.xhuya.cn', kind: 'api' },
  ];
  const config = {
    minIntervalMs: MIN_INTERVAL_MS,
    cacheTtlMs: CACHE_TTL_MS,
  };

  let nowMs = () => Date.now();
  let sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  let lastRequestAt = 0;
  let queue = Promise.resolve();
  const inflight = new Map();

  class SourceError extends Error {
    constructor(status, message, retryAfterMs) {
      super(message || 'source error');
      this.status = status;
      this.retryAfterMs = retryAfterMs || null;
    }
  }

  function decodeHtml(value) {
    return String(value ?? '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;|&apos;/gi, "'")
      .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
      .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)));
  }

  function stripTags(value) {
    return decodeHtml(String(value ?? '').replace(/<[^>]*>/g, ' '));
  }

  function clean(value) {
    return stripTags(value).replace(/\s+/g, ' ').trim();
  }

  function numberOrNull(value) {
    const text = clean(value);
    if (!text || /^n\/a$/i.test(text) || /暂无/.test(text)) return null;
    const m = text.match(/-?\d+(?:\.\d+)?/);
    return m ? Number(m[0]) : null;
  }

  function parseRetryAfter(value) {
    if (!value) return null;
    const text = String(value).trim();
    if (/^\d+$/.test(text)) return Number(text) * 1000;
    const at = Date.parse(text);
    return Number.isNaN(at) ? null : Math.max(0, at - nowMs());
  }

  function cacheKey(name) {
    return CACHE_PREFIX + encodeURIComponent(name);
  }

  function storageArea() {
    return globalThis.chrome && globalThis.chrome.storage && globalThis.chrome.storage.local;
  }

  function storageGet(key) {
    const area = storageArea();
    if (!area || typeof area.get !== 'function') return Promise.resolve(null);
    return new Promise(resolve => {
      try {
        area.get(key, result => {
          resolve(result && Object.prototype.hasOwnProperty.call(result, key) ? result[key] : null);
        });
      } catch {
        resolve(null);
      }
    });
  }

  function storageSet(key, value) {
    const area = storageArea();
    if (!area || typeof area.set !== 'function') return Promise.resolve();
    return new Promise(resolve => {
      try {
        area.set({ [key]: value }, () => resolve());
      } catch {
        resolve();
      }
    });
  }

  async function readCache(name) {
    const entry = await storageGet(cacheKey(name));
    if (!entry || entry.v !== 1 || !Array.isArray(entry.items)) return null;
    if (!Number.isFinite(entry.expiresAt) || nowMs() >= entry.expiresAt) return null;
    return entry;
  }

  async function writeCache(name, items, source) {
    const t = nowMs();
    await storageSet(cacheKey(name), {
      v: 1,
      name,
      source: source || null,
      savedAt: t,
      expiresAt: t + config.cacheTtlMs,
      items,
    });
  }

  async function readCooldowns() {
    const value = await storageGet(COOLDOWN_KEY);
    return value && typeof value === 'object' ? value : {};
  }

  async function blockSource(origin, status, retryAfterMs) {
    const current = await readCooldowns();
    const fallback = status === 403 ? COOLDOWN_403_MS : COOLDOWN_429_MS;
    const until = nowMs() + (retryAfterMs != null ? retryAfterMs : fallback);
    current[origin] = Math.max(Number(current[origin]) || 0, until);
    await storageSet(COOLDOWN_KEY, current);
  }

  async function fetchOnce(url, accept) {
    const wait = config.minIntervalMs - (nowMs() - lastRequestAt);
    if (wait > 0) await sleep(wait);
    lastRequestAt = nowMs();

    let response;
    try {
      response = await globalThis.fetch(url, {
        method: 'GET',
        credentials: 'omit',
        signal: globalThis.AbortSignal?.timeout(10000),
        referrerPolicy: 'no-referrer',
        cache: 'no-store',
        headers: { Accept: accept },
      });
    } catch (error) {
      throw new SourceError(0, 'network error');
    }

    if (response.status === 429 || response.status === 403) {
      const retryAfter = parseRetryAfter(response.headers && typeof response.headers.get === 'function' ? response.headers.get('retry-after') : null);
      throw new SourceError(response.status, 'blocked', retryAfter);
    }
    if (!response.ok) throw new SourceError(response.status, 'http error');
    return response;
  }

  async function fetchText(url, accept) {
    let response;
    try {
      response = await fetchOnce(url, accept);
    } catch (error) {
      throw error;
    }
    try {
      return await response.text();
    } catch {
      throw new SourceError(0, 'body read error');
    }
  }

  async function fetchJson(url, accept) {
    const text = await fetchText(url, accept);
    try {
      return JSON.parse(text);
    } catch {
      throw new SourceError(0, 'json parse error');
    }
  }

  function firstMatch(html, re) {
    const m = re.exec(html);
    return m ? m[1] : null;
  }

  function parseTeacherHtml(html) {
    const title = clean(firstMatch(html, /<title[^>]*>([\s\S]*?)<\/title>/i) || '');
    const nameRaw = firstMatch(html, /<h3[^>]*>([\s\S]*?)<\/h3>/i);
    const h2s = [...html.matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>/gi)].map(m => m[1]);
    const titleScore = title.match(/(\d+(?:\.\d+)?)\s*分/);
    let score = titleScore ? Number(titleScore[1]) : null;
    if (score === null && h2s.length) score = numberOrNull(h2s[0]);
    const titleCount = title.match(/(\d+)\s*人(?:打分|参与评分)/);
    let count = titleCount ? Number(titleCount[1]) : null;
    if (count === null) {
      const m = clean(html).match(/(\d+)\s*人(?:参与)?(?:评分|打分)/);
      if (m) count = Number(m[1]);
    }
    const paragraphs = [...html.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)].map(m => clean(m[1]));
    const college = paragraphs.find(p => p && p !== '浙江大学' && !p.includes('%') && !p.includes('人参与评分') && !p.includes('人认为') && !p.includes('平均绩点') && !p.includes('尚未收到')) || null;
    return {
      name: nameRaw ? clean(nameRaw) : null,
      college,
      score,
      count,
    };
  }

  function parseSearchCandidates(html) {
    const cards = html.split(/<div\b[^>]*\bclass\s*=\s*["']item["'][^>]*>/i).slice(1);
    if (cards.length) {
      const entries = new Map();
      for (const card of cards) {
        const id = firstMatch(card, /\/t\/(\d+)\//);
        const name = clean(firstMatch(card, /<h3\b[^>]*>([\s\S]*?)<\/h3>/i));
        if (id && name) entries.set(id, {id, name,
          college: clean(firstMatch(card, /<p\b[^>]*>([\s\S]*?)<\/p>/i)),
          score: numberOrNull(firstMatch(card, /<h2\b[^>]*>([\s\S]*?)<\/h2>/i))});
      }
      if (entries.size) return [...entries.values()];
    }
    const h3s = [...html.matchAll(/<h3[^>]*>([\s\S]*?)<\/h3>/gi)];
    const hrefs = [...html.matchAll(/href\s*=\s*["'](?:https?:\/\/[^"']+)?\/(?:t|teacher)\/(\d+)\/?(?:["'?#])/gi)]
      .map(m => ({ id: m[1], index: m.index }));
    const byId = new Map();

    for (let i = 0; i < h3s.length; i++) {
      const h3 = h3s[i];
      let best = null;
      for (const href of hrefs) {
        const distance = Math.abs(href.index - h3.index);
        if (distance > 1500) continue;
        if (!best || distance < best.distance) best = { href, distance };
      }
      if (!best) continue;
      const nextH3 = h3s[i + 1];
      const segment = html.slice(h3.index, nextH3 ? nextH3.index : Math.min(html.length, h3.index + 1500));
      const p = segment.match(/<p[^>]*>([\s\S]*?)<\/p>/i);
      const h2 = segment.match(/<h2[^>]*>([\s\S]*?)<\/h2>/i);
      const candidate = {
        id: best.href.id,
        name: clean(h3[1]),
        college: p ? clean(p[1]) : null,
        score: h2 ? numberOrNull(h2[1]) : null,
      };
      const existing = byId.get(candidate.id);
      if (!existing || (!existing.name && candidate.name) || (existing.score === null && candidate.score !== null)) {
        byId.set(candidate.id, candidate);
      }
    }

    if (byId.size === 0) {
      for (const href of hrefs) {
        if (!byId.has(href.id)) byId.set(href.id, { id: href.id, name: null, college: null, score: null });
      }
    }
    return [...byId.values()];
  }

  function sourceUrl(source, path) {
    return source.origin + path;
  }

  async function lookupHtmlSource(source, name) {
    const html = await fetchText(sourceUrl(source, '/search?q=' + encodeURIComponent(name)), 'text/html,application/xhtml+xml');
    const candidates = parseSearchCandidates(html);
    if (!candidates.length) return { empty: true, items: [], source: source.origin };

    const exact = candidates.filter(c => !c.name || c.name === name);
    if (!exact.length) return { empty: false, items: [], source: source.origin };

    const items = [];
    for (const candidate of exact) {
      let detail = null;
      try {
        const teacherHtml = await fetchText(sourceUrl(source, '/t/' + encodeURIComponent(candidate.id) + '/'), 'text/html,application/xhtml+xml');
        detail = parseTeacherHtml(teacherHtml);
      } catch (error) {
        if (error instanceof SourceError && (error.status === 429 || error.status === 403)) throw error;
      }

      const candidateName = detail && detail.name ? detail.name : candidate.name;
      if (candidateName && candidateName !== name) continue;
      if (!candidateName) continue;

      const score = detail && detail.score !== null ? detail.score : candidate.score;
      const college = (detail && detail.college) || candidate.college || null;
      items.push({
        id: String(candidate.id),
        name: candidateName,
        college,
        score,
        count: detail ? detail.count : null,
        url: 'https://chalaoshi.de/t/' + encodeURIComponent(candidate.id) + '/',
      });
    }
    return { empty: false, items, source: source.origin };
  }

  async function lookupApiSource(source, name) {
    const data = await fetchJson(sourceUrl(source, '/api/search?q=' + encodeURIComponent(name)), 'application/json');
    const teachers = Array.isArray(data && data.teachers) ? data.teachers : [];
    if (!teachers.length) return { empty: true, items: [], source: source.origin };

    const exact = teachers.filter(t => clean(t.name) === name);
    if (!exact.length) return { empty: false, items: [], source: source.origin };

    const items = [];
    for (const teacher of exact) {
      let detail = null;
      try {
        detail = await fetchJson(sourceUrl(source, '/api/teacher/' + encodeURIComponent(String(teacher.tid))), 'application/json');
      } catch (error) {
        if (error instanceof SourceError && (error.status === 429 || error.status === 403)) throw error;
      }
      const itemName = clean(detail && detail.name ? detail.name : teacher.name);
      if (itemName !== name) continue;
      const score = detail && detail.score !== undefined && detail.score !== null
        ? numberOrNull(detail.score)
        : numberOrNull(teacher.score);
      const detailCount = detail && detail.ratingCount !== undefined && detail.ratingCount !== null
        ? numberOrNull(detail.ratingCount)
        : null;
      items.push({
        id: String(teacher.tid),
        name: itemName,
        college: (detail && detail.college) || teacher.college || null,
        score,
        count: detailCount === null ? null : Math.trunc(detailCount),
        url: 'https://chalaoshi.de/t/' + encodeURIComponent(String(teacher.tid)) + '/',
      });
    }
    return { empty: false, items, source: source.origin };
  }

  async function lookupNetwork(name) {
    const cooldowns = await readCooldowns();
    const currentTime = nowMs();
    let sawEmpty = false;
    let lastError = null;
    let attempted = 0;

    for (const source of SOURCES) {
      if ((Number(cooldowns[source.origin]) || 0) > currentTime) continue;
      attempted++;
      try {
        const result = source.kind === 'api'
          ? await lookupApiSource(source, name)
          : await lookupHtmlSource(source, name);
        if (result.items.length > 0) return { items: result.items, source: result.source };
        if (result.empty) {
          sawEmpty = true;
          continue;
        }
        return { items: [], source: result.source };
      } catch (error) {
        if (error instanceof SourceError && (error.status === 429 || error.status === 403)) {
          await blockSource(source.origin, error.status, error.retryAfterMs);
        }
        lastError = error;
      }
    }

    if (attempted === 0) throw new SourceError(429, 'all sources cooling down');
    if (sawEmpty) return { items: [], source: null };
    throw lastError || new SourceError(0, 'lookup failed');
  }

  function enqueueNetwork(name) {
    const run = queue.then(() => lookupNetwork(name));
    queue = run.catch(() => {});
    return run;
  }

  function lookup(name) {
    if (inflight.has(name)) return inflight.get(name);
    const task = (async () => {
      const cached = await readCache(name);
      if (cached) return { items: cached.items };
      const result = await enqueueNetwork(name);
      await writeCache(name, result.items, result.source);
      return { items: result.items };
    })();
    inflight.set(name, task);
    const cleanup = () => {
      if (inflight.get(name) === task) inflight.delete(name);
    };
    task.then(cleanup, cleanup);
    return task;
  }

  function errorText(error) {
    if (error instanceof SourceError) {
      if (error.status === 429 || error.status === 403) return '查老师数据源暂时不可用（被限流或拒绝访问），请稍后再试';
      return '查老师数据源暂时无法连接';
    }
    return '查老师查询失败';
  }

  function safeSend(sendResponse, payload) {
    try {
      sendResponse(payload);
    } catch {
    }
  }

  function onMessage(message, sender, sendResponse) {
    if (!message || message.type !== 'rating') return false;
    const name = typeof message.name === 'string' ? message.name.trim() : '';
    if (!name) {
      safeSend(sendResponse, { items: [], error: '缺少教师姓名' });
      return false;
    }
    lookup(name).then(
      result => safeSend(sendResponse, { items: result.items }),
      error => safeSend(sendResponse, { items: [], error: errorText(error) }),
    );
    return true;
  }

  const registeredFlag = '__zjuPlannerRatingsListenerRegistered';
  if (globalThis.chrome && globalThis.chrome.runtime && globalThis.chrome.runtime.onMessage
      && typeof globalThis.chrome.runtime.onMessage.addListener === 'function' && !globalThis[registeredFlag]) {
    globalThis.chrome.runtime.onMessage.addListener(onMessage);
    globalThis[registeredFlag] = true;
  }

  globalThis.__zjuPlannerRatings = {
    handleMessage: onMessage,
    parseSearchCandidates,
    parseTeacherHtml,
    lookup,
    _test: {
      config,
      sources: SOURCES,
      cacheKey,
      cooldownKey: COOLDOWN_KEY,
      cacheTtlMs: CACHE_TTL_MS,
      setNow(fn) { nowMs = fn; },
      setSleep(fn) { sleep = fn; },
      reset() {
        lastRequestAt = 0;
        queue = Promise.resolve();
        inflight.clear();
      },
    },
  };
})();
