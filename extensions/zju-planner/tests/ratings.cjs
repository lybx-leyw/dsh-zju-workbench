const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const RATINGS_PATH = path.join(__dirname, '..', 'ratings.js');

function response(status, body, headers = {}) {
  const lower = Object.fromEntries(Object.entries(headers).map(([key, value]) => [key.toLowerCase(), value]));
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: key => lower[String(key).toLowerCase()] ?? null },
    text: async () => body,
    json: async () => JSON.parse(body),
  };
}

function teacherPage(name, score, count, college) {
  return `<!doctype html><html><head><title>${name}老师 ${score}分 ${count}人打分 - 查老师</title></head>
    <body><h3>${name}</h3><p>浙江大学</p><p>${college}</p><p>${count}人参与评分</p><h2>${score}</h2></body></html>`;
}

function searchPage(entries) {
  return entries.map(({ id, name, college, score }) =>
    `<a href="/t/${id}/"><h3>${name}</h3><p>${college}</p><h2>${score}</h2></a>`).join('\n');
}

function loadRatings(fetchImpl) {
  const code = fs.readFileSync(RATINGS_PATH, 'utf8');
  const store = new Map();
  const listeners = [];
  const chrome = {
    runtime: {
      onMessage: {
        addListener(fn) { listeners.push(fn); },
      },
    },
    storage: {
      local: {
        get(key, callback) {
          const keys = Array.isArray(key) ? key : [key];
          const result = {};
          for (const item of keys) {
            if (store.has(item)) result[item] = store.get(item);
          }
          callback(result);
        },
        set(values, callback) {
          for (const [key, value] of Object.entries(values)) store.set(key, value);
          if (callback) callback();
        },
      },
    },
  };
  const context = { chrome, fetch: fetchImpl, setTimeout, clearTimeout, console, Date };
  vm.createContext(context);
  context.self = context;
  vm.runInContext(code, context, { filename: 'ratings.js' });
  const api = context.__zjuPlannerRatings;
  api._test.config.minIntervalMs = 0;
  return { api, listener: listeners[0], listeners, store, context };
}

function ask(listener, message) {
  return new Promise(resolve => {
    const ret = listener(message, {}, value => resolve(structuredClone(value)));
    if (ret === false) {
      setImmediate(() => resolve(undefined));
    }
  });
}

function makeFetch(handler) {
  const calls = [];
  let active = 0;
  let maxActive = 0;
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    active += 1;
    maxActive = Math.max(maxActive, active);
    try {
      return await handler(url, options);
    } finally {
      active -= 1;
    }
  };
  return { fetchImpl, calls, stats: () => ({ maxActive }) };
}

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

test('查老师 HTML：精确同名、评分、人数、链接，不查评论', async () => {
  const entries = [
    { id: '3951', name: '陈辉', college: '心理与行为科学系', score: '8.97' },
    { id: '2152', name: '陈辉', college: '人文学院', score: '9.53' },
    { id: '2909', name: '陈辉明', college: '电气工程学院', score: '8.79' },
  ];
  const { fetchImpl, calls } = makeFetch(async url => {
    if (url.includes('/search?q=')) return response(200, searchPage(entries));
    if (url.endsWith('/t/3951/')) return response(200, teacherPage('陈辉', '8.97', 100, '心理与行为科学系'));
    if (url.endsWith('/t/2152/')) return response(200, teacherPage('陈辉', '9.53', 42, '人文学院'));
    throw new Error('unexpected URL ' + url);
  });
  const { listener } = loadRatings(fetchImpl);
  const result = await ask(listener, { type: 'rating', name: '陈辉' });

  assert.equal(result.items.length, 2);
  assert.deepEqual(result.items.map(item => item.id).sort(), ['2152', '3951']);
  for (const item of result.items) {
    assert.equal(item.name, '陈辉');
    assert.equal(item.url, `https://chalaoshi.de/t/${item.id}/`);
    assert.equal(item.score, item.id === '3951' ? 8.97 : 9.53);
    assert.equal(item.count, item.id === '3951' ? 100 : 42);
    assert.ok(item.college);
  }
  assert.equal(calls.length, 3);
  assert.ok(calls.every(call => call.url.includes('/search?q=') || call.url.includes('/t/')));
  assert.ok(calls.every(call => !call.url.includes('/comment')));
  assert.ok(calls.every(call => call.options.credentials === 'omit'));
  assert.ok(calls.every(call => !call.options.headers.Authorization));
});

test('24 小时缓存：第二次命中缓存，不发请求', async () => {
  const { fetchImpl, calls } = makeFetch(async url => {
    if (url.includes('/search?q=')) return response(200, searchPage([{ id: '1', name: '甲', college: '计算机科学与技术学院', score: '8.8' }]));
    if (url.endsWith('/t/1/')) return response(200, teacherPage('甲', '8.8', 12, '计算机科学与技术学院'));
    throw new Error('unexpected URL ' + url);
  });
  const { listener, store } = loadRatings(fetchImpl);
  const first = await ask(listener, { type: 'rating', name: '甲' });
  const second = await ask(listener, { type: 'rating', name: '甲' });

  const key = 'zjuPlanner.rating.v1:' + encodeURIComponent('甲');
  const cached = store.get(key);
  assert.ok(cached);
  assert.equal(cached.expiresAt - cached.savedAt, 24 * 60 * 60 * 1000);
  assert.equal(first.items.length, 1);
  assert.deepEqual(second.items, first.items);
  assert.equal(calls.length, 2);
});

test('相邻网络请求按最小间隔等待', async () => {
  let clock = 10000;
  const sleeps = [];
  const { fetchImpl, calls } = makeFetch(async url => {
    if (url.includes('/search?q=')) return response(200, searchPage([{ id: '1', name: '丁', college: '计算机科学与技术学院', score: '8.8' }]));
    if (url.endsWith('/t/1/')) return response(200, teacherPage('丁', '8.8', 3, '计算机科学与技术学院'));
    throw new Error('unexpected URL ' + url);
  });
  const { api } = loadRatings(fetchImpl);
  api._test.config.minIntervalMs = 1000;
  api._test.setNow(() => clock);
  api._test.setSleep(ms => { sleeps.push(ms); clock += ms; return Promise.resolve(); });
  const result = await api.lookup('丁');
  assert.equal(result.items.length, 1);
  assert.equal(calls.length, 2);
  assert.deepEqual(sleeps, [1000]);
});

test('429 不重试主源，降级到备用站；403 同理', async () => {
  const { fetchImpl, calls } = makeFetch(async url => {
    if (url.startsWith('https://chalaoshi.de/')) return response(429, '', { 'Retry-After': '120' });
    if (url.includes('dahua309.uk/search?q=')) return response(200, searchPage([{ id: '936', name: '翁恺', college: '计算机科学与技术学院', score: '8.9' }]));
    if (url.endsWith('dahua309.uk/t/936/')) return response(200, teacherPage('翁恺', '8.94', 535, '计算机科学与技术学院'));
    if (url.startsWith('https://chalaoshi.xhuya.cn/')) throw new Error('xhuya should not be needed');
    throw new Error('unexpected URL ' + url);
  });
  const { listener, store, api } = loadRatings(fetchImpl);
  const result = await ask(listener, { type: 'rating', name: '翁恺' });
  const mainCalls = calls.filter(call => call.url.startsWith('https://chalaoshi.de/'));
  assert.equal(mainCalls.length, 1);
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].count, 535);
  assert.equal(result.items[0].score, 8.94);
  const cooldown = store.get('zjuPlanner.rating.cooldown.v1');
  assert.ok(cooldown['https://chalaoshi.de'] > Date.now());
  assert.ok(api._test.cacheKey('翁恺').startsWith('zjuPlanner.rating.v1:'));

  const callsBefore = calls.length;
  const second = await ask(listener, { type: 'rating', name: '翁恺' });
  assert.deepEqual(second.items, result.items);
  assert.equal(calls.length, callsBefore);
});

test('403 不重试同一源；主源冷却后再查不访问主源', async () => {
  const { fetchImpl, calls } = makeFetch(async url => {
    if (url.startsWith('https://chalaoshi.de/')) return response(403, '');
    if (url.includes('dahua309.uk/search?q=')) return response(200, searchPage([{ id: '936', name: '翁恺', college: '计算机科学与技术学院', score: '8.9' }]));
    if (url.endsWith('dahua309.uk/t/936/')) return response(200, teacherPage('翁恺', '8.94', 535, '计算机科学与技术学院'));
    throw new Error('unexpected URL ' + url);
  });
  const { listener, store } = loadRatings(fetchImpl);
  const first = await ask(listener, { type: 'rating', name: '翁恺' });
  assert.equal(first.items.length, 1);
  const cooldown = store.get('zjuPlanner.rating.cooldown.v1');
  assert.ok(cooldown['https://chalaoshi.de'] > Date.now());

  const before = calls.filter(call => call.url.startsWith('https://chalaoshi.de/')).length;
  store.delete('zjuPlanner.rating.v1:' + encodeURIComponent('翁恺'));
  const second = await ask(listener, { type: 'rating', name: '翁恺' });
  assert.equal(second.items.length, 1);
  const after = calls.filter(call => call.url.startsWith('https://chalaoshi.de/')).length;
  assert.equal(after, before);
});

test('5xx 后按顺序降级到 xhuya API，用 detail 的 ratingCount', async () => {
  const { fetchImpl, calls } = makeFetch(async url => {
    if (url.startsWith('https://chalaoshi.de/') || url.startsWith('https://dahua309.uk/')) return response(503, '');
    if (url.includes('/api/search?q=')) return response(200, JSON.stringify({
      teachers: [{ tid: '936', name: '翁恺', college: '计算机科学与技术学院', score: '8.9' }],
    }));
    if (url.endsWith('/api/teacher/936')) return response(200, JSON.stringify({
      name: '翁恺', college: '计算机科学与技术学院', score: '8.94', ratingCount: '535',
    }));
    throw new Error('unexpected URL ' + url);
  });
  const { listener } = loadRatings(fetchImpl);
  const result = await ask(listener, { type: 'rating', name: '翁恺' });

  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].score, 8.94);
  assert.equal(result.items[0].count, 535);
  assert.equal(result.items[0].url, 'https://chalaoshi.de/t/936/');
  assert.equal(calls.length, 4);
  assert.ok(calls.every(call => !call.url.includes('/comment')));
});

test('后台查询串行；不同姓名不会并发 fetch', async () => {
  const names = new Map([['甲', '1'], ['乙', '2']]);
  const { fetchImpl, calls, stats } = makeFetch(async url => {
    await wait(5);
    if (url.includes('/search?q=')) {
      const name = decodeURIComponent(url.split('q=')[1]);
      return response(200, searchPage([{ id: names.get(name), name, college: '计算机科学与技术学院', score: '8.8' }]));
    }
    const id = url.match(/\/t\/(\d+)\//)[1];
    const name = [...names].find(([, value]) => value === id)[0];
    if (url.endsWith(`/t/${id}/`) && id) return response(200, teacherPage(name, '8.8', 1, '计算机科学与技术学院'));
    throw new Error('unexpected URL ' + url);
  });
  const { api } = loadRatings(fetchImpl);
  const results = await Promise.all([api.lookup('甲'), api.lookup('乙')]);
  assert.equal(results.length, 2);
  assert.equal(results[0].items[0].name, '甲');
  assert.equal(results[1].items[0].name, '乙');
  assert.equal(stats().maxActive, 1);
  assert.equal(calls.length, 4);
});

test('全部源 5xx 时返回 error，不缓存、每源只请求一次', async () => {
  const { fetchImpl, calls } = makeFetch(async () => response(503, ''));
  const { listener, store } = loadRatings(fetchImpl);
  const result = await ask(listener, { type: 'rating', name: '丙' });
  assert.equal(result.items.length, 0);
  assert.match(result.error, /无法连接|不可用/);
  assert.equal(calls.length, 3);
  assert.equal(store.size, 0);
});

test('消息契约：只处理 rating；无姓名返回 error；非 rating 不响应', async () => {
  const { fetchImpl, calls } = makeFetch(async () => {
    throw new Error('should not fetch');
  });
  const { listener } = loadRatings(fetchImpl);
  let otherCalled = false;
  assert.equal(listener({ type: 'other' }, {}, () => { otherCalled = true; }), false);
  assert.equal(otherCalled, false);

  const empty = await ask(listener, { type: 'rating', name: '   ' });
  assert.deepEqual(empty, { items: [], error: '缺少教师姓名' });
  assert.equal(calls.length, 0);

  const nonRating = await ask(listener, { type: 'other' });
  assert.equal(nonRating, undefined);
});
