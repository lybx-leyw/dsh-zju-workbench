import path from 'node:path';
import { ClassroomError } from './errors.js';
import { ClassroomSource } from './source.js';
import { STREAM_ROUTE_PREFIX, createStreamHandler } from './stream.js';
import { SLIDE_ROUTE_PREFIX, SlideCache, createSlideHandler } from './slide-store.js';
// 「只在还没有凭据时回填」走共享层，不再自己实现一遍"读—判断—写"。
// 跨包依赖走 package.json 的 dependencies + 包名（本仓惯例，见
// @lybx-leyw/dsh-zju-core-study → lecture/quiz/notes），不用相对路径。
import { savedAccountConnection } from './connection.js';
import { classroomNetwork } from './network.js';
import { readCard, fillCardIfEmpty } from '@lybx-leyw/dsh-zju-source-login';
export const name = 'zw-classroom';

/**
 * 只读数据路由。
 *
 * 前缀与其他 source 包一致（`/api/zhiyun-<name>`）。**action 名就是方法名**：
 * `searchResources` / `check` / `setupPlan` / `transcribeAudio` / `liveStart` /
 * `liveStatus` / `liveStop` / `liveText` / `liveCandidates`。
 *
 * ⚠️ `liveStart` / `liveStop` / `transcribeAudio` / `setupPlan` 在这条路由上
 * **存在但不给 agent 工具用**：它们是「能力在服务面、不在工具面」的那一类
 * （起停采集、分钟级本地计算、安装动作）。工具面只有 `campus_classroom_read`
 * 的读 action，见 `tool/classroom/src/reads.js` 的边界说明。
 */
export const ROUTE_PATH = '/api/zw-classroom';
// `webServer` 不进 inject：它是**可选**的宿主服务，只有直播播放需要它。
// 写进 inject 会让「宿主没起 HTTP 面」时整个课堂数据源一起 pending ——
// 回放、解析、课表全都用不了，只为了一条直播通路。
//
// `credentials` 同样**不进 inject**：没装凭据存储时课堂必须照常可用，
// 只是别的包读不到这份账号（见 host-credentials.js）。
export const inject = ['profileContext'];
export async function apply(ctx, config = {}) {
  // 本地兜底出口：只有 undici dispatcher（绕开全局代理），**不含 WebVPN**。
  // 在没有 campus 的情况下仍有意义 —— 智云的主机都在公网。
  const localNet = config.fetch ? null : classroomNetwork();

  /**
   * 本包的 `fetch`。
   *
   * 优先用**共享出口** `zwEgress`（由 `source-http` 提供）：它比这里的本地兜底多了
   * 「校园网判定 + 校外绕 WebVPN」，而且 undici 连接池与 WebVPN 会话全省一份 ——
   * 各包各自登录 WebVPN 会互相踢掉（与 CAS 双登录同一类事故）。
   *
   * 惰性解析：每次请求才查服务。campus 在 profile 里排在 classroom 之后，
   * apply 阶段取一定拿不到，缓存成 null 就永久退化成直连了。
   */
  const fetcher = typeof config.fetch === 'function'
    ? config.fetch
    : (url, init) => {
      try {
        const egress = ctx.get?.('zwEgress');
        if (egress && typeof egress.fetch === 'function') return egress.fetch(url, init);
      } catch {
        // 服务解析失败不该让请求变成异常
      }
      return localNet.fetch(url, init);
    };

  // profileContext is owned by DSH, not a guessed global home/cwd.
  const source = new ClassroomSource({
    fetch: fetcher,
    protect: config.protect,
    sessionFile: path.join(ctx.profileContext.dir, 'data', 'zw-classroom', 'session.dpapi'),
    /**
     * 诊断用的数据目录：`check('media')` 要能说出「托管 FFmpeg 应该在哪」。
     * 与下面的 `cacheDir` 同根，不另立一份。
     */
    dataDirectory: path.join(ctx.profileContext.dir, 'data', 'zw-classroom'),
    /** 语音模型的 DSH home（`check('asr')` 用它定位模型目录）；不传则由 `DSH_HOME` 兜底。 */
    asrHome: config.asrHome ?? null,
    /**
     * 本地转写的识别内核 —— **默认没有**。
     *
     * 本包不含 `sherpa-onnx-node` 与 SenseVoice 模型（见 `asr.js` 文件头）。
     * 宿主若已具备，可通过 `config.transcriber` 注入；没注入时
     * `transcribeAudio` 报 `DEPENDENCY_MISSING`，**不**伪造成功。
     */
    transcriber: config.transcriber ?? null,
    /**
     * 登录成功后把账号回填进宿主凭据服务。
     *
     * ⚠️ **只在还没有已存凭据时才写。**
     *
     * 凭据的权威来源现在是「设置 → 浙大一卡通」。如果每次登录都无条件回写，
     * 会出现这种覆盖：用户在设置里填了账号 A，某次代码路径用 B 登录成功，
     * 于是设置里那份被悄悄改成 B —— 用户下次看待办用的就不是自己配的账号了。
     *
     * 所以这里做的是"**补空缺**"而不是"**以我为准**"：`fillCardIfEmpty` 在宿主
     * `modifyRecord` 的**同一个锁内**完成判空与写入 —— 判空不能放在这里先做一遍。
     * 放在外面就是"读一次、再写一次"两步，中间那个窗口里用户在设置里点保存，
     * 回填照样会把它盖掉。两套口径也迟早会漂。
     *
     * 另外：现在**没有任何 UI** 会走到这条路上（个人页的登录表单已改为占位），
     * 保留它是为了 `controller.authenticate()` 这个公开 API 的语义完整。
     */
    onLogin: async ({ credentials }) => {
      const saved = await fillCardIfEmpty(ctx, credentials);
      if (saved) {
        ctx.logger?.info?.('zw: 已把浙大一卡通账号存入宿主凭据（其他插件可复用）');
      } else {
        ctx.logger?.debug?.('zw: 已有浙大一卡通凭据（或在保存时被抢先写入），这次不回填');
      }
    },
  });
  await source.ready;
  const getUser = source.getCurrentUser.bind(source);
  const connection = savedAccountConnection({ source, readAccount: () => readCard(ctx), getUser });
  source.ensureAuthenticated = () => connection.ensure();
  // Backend-only SSO sharing. Verify the authoritative account before exposing
  // its ticket; no ticket or credential is returned to an HTTP client.
  source.acquireSso = async (account) => {
    const own = await readCard(ctx);
    if (!own || own.username !== account.username || own.password !== account.password) return [];
    let failure;
    try { await connection.ensure(); } catch (error) { failure = error; }
    const cookies = (await source.transport.session.jar.getCookies('https://zjuam.zju.edu.cn/cas/login'))
      .filter(cookie => cookie.key === 'iPlanetDirectoryPro');
    // A classroom business API can fail after CAS has already issued a valid
    // ticket. Campus authorization can use that ticket independently.
    if (failure && !cookies.length) throw failure;
    return cookies;
  };
  source.getCurrentUser = async ({ connect = true } = {}) => {
    if (connect && !await connection.ensure()) return null;
    return getUser();
  };
  const logout = source.logout.bind(source);
  source.logout = async () => { await connection.suspend(); return logout(); };
  ctx.provide('zwClassroom', source);

  /**
   * 课件图片缓存。
   *
   * 解决的是用户报的「翻页经常卡顿」—— 每翻一页都是一次带签名 URL 的网络往返。
   * 缓存到本地后，翻页变成磁盘读取。
   *
   * 三个刻意的取舍：
   *
   *   - **只缓存 PPT，不缓存视频**。视频是 HLS 分片长连接，要落几个 GB 还要处理
   *     Range 与分片失效；PPT 是几百 KB 的 jpg，收益立竿见影。投入产出差一个数量级。
   *   - **默认开启**。用户要的正是"不卡"，把它做成需要先点开关才能生效，
   *     等于让默认体验保持卡顿。上限 2 GB，回收按最近使用，看得最勤的课留得最久。
   *   - **失败一律降级**。索引读不出、目录建不了、某页下失败 —— 全都只是"这次
   *     没缓存到"，绝不阻塞读课件。
   */
  const cacheDir = path.join(ctx.profileContext.dir, 'data', 'zw-classroom', 'slides');
  const slideCache = config.slideCache === false
    ? null
    : new SlideCache({
      directory: config.cacheDirectory ? path.resolve(config.cacheDirectory) : cacheDir,
      // 复用 transport 的下载器：断点续传、ETag、原子落盘都已经在里面，
      // 这里再写一遍只会得到一套更差的实现。
      download: options => source.downloadResource(options),
      quotaBytes: config.cacheQuotaBytes,
      log: message => ctx.logger?.debug?.(message),
    });
  if (slideCache) source.attachSlideCache(slideCache);

  // 直播流必须经过本机转发：浏览器直接吃智云 CDN 会同时撞上三件事 ——
  // CDN 校验 Referer、m3u8 里的分片是相对地址且带鉴权参数、以及跨域。
  // 这一层只做「拉取 + 改写 + 转发」，不碰登录态（凭据留在 transport 里）。
  //
  // ⚠ 这一层是**可选的**：没有 webServer（或测试里的最小 ctx）时课堂数据源
  //   仍然必须能用。回放/解析/课表不依赖转发端点，把它们绑在一起会让
  //   「直播装不上」升级成「整个课堂页打不开」—— 降级而不是连带失败。
  let removeRoutes = null;
  let removeSlideRoute = null;
  let removeDataRoute = null;
  if (typeof ctx.inject === 'function') {
    removeRoutes = ctx.inject(['webServer'], (scope) => scope.effect(() => {
      const handler = createStreamHandler({ replayFetch: fetcher, replayIdentity: async () => ({ userId: String((await source.getCurrentUser({ connect: false }))?.id ?? ''), tenantId: '112' }), log: event => ctx.logger?.debug?.(`zw: live ${JSON.stringify(event)}`) });
      const dispose = scope.webServer.register({ kind: 'prefix', path: STREAM_ROUTE_PREFIX, handler });
      ctx.logger?.info?.(`zw: 直播流转发 ${STREAM_ROUTE_PREFIX}`);
      return dispose;
    }, 'zw: live stream relay'));
    // 数据路由：**action 名 = 方法名**，一个不多一个不少（本仓 source 包的统一形状）。
    // 只挂新增的七个只读能力，老的读法（courses / lessons / slides …）历史上走服务
    // 对象而不是 HTTP，这里不去改它们的形状。
    removeDataRoute = ctx.inject(['webServer'], (scope) => scope.effect(() => {
      const dispose = scope.webServer.register({
        kind: 'exact',
        path: ROUTE_PATH,
        handler: async (req, res) => {
          res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
          try {
            const body = await new Promise((done, fail) => {
              const chunks = [];
              req.on('data', (chunk) => chunks.push(chunk));
              req.on('end', () => done(Buffer.concat(chunks).toString('utf8')));
              req.on('error', fail);
            });
            const input = body ? JSON.parse(body) : {};
            const action = input?.action;
            const handlers = {
              searchResources: () => {
                const value = input.input ?? {};
                return source.searchResources(value.courseId, value.subId, value);
              },
              searchCaptions: () => source.searchCaptions(input.input ?? {}),
              check: () => source.check(input.input?.component ?? 'all', input.input ?? {}),
              // 只给计划，不执行：见 `source.js` 的 `setupPlan()` 注释与 N-3。
              setupPlan: () => source.setupPlan(input.input?.component ?? 'all'),
              transcribeAudio: () => source.transcribeAudio(input.input ?? {}),
              liveStart: () => source.liveStart(input.input ?? {}),
              liveStatus: () => source.liveStatus(input.input ?? {}),
              liveStop: () => source.liveStop(input.input ?? {}),
              liveText: () => source.liveText(input.input ?? {}),
              // 今天还值得起采集的直播课次 —— `liveStart` 的入参来源，本身是读。
              liveCandidates: () => source.live.remaining(input.input?.date, input.input ?? {}),
            };
            const handler = handlers[action];
            if (!handler) {
              throw new ClassroomError('INVALID_INPUT', `不认识的操作：${action ?? '(空)'}。可选 ${Object.keys(handlers).join(' / ')}`);
            }
            res.end(JSON.stringify({ ok: true, value: await handler() }));
          } catch (error) {
            res.end(JSON.stringify({ ok: false, error: { code: error?.code ?? 'FAILED', message: String(error?.message ?? error) } }));
          }
        },
      });
      ctx.logger?.info?.(`zw: 数据路由 ${ROUTE_PATH}`);
      return dispose;
    }, 'zw: classroom data route'));
    // 课件图单独一个前缀：它的威胁模型是"只发磁盘上已有的字节"，
    // 和直播转发的"代你去白名单域名取任意 URL"完全不同，不能混在一个前缀里。
    if (slideCache) {
      removeSlideRoute = ctx.inject(['webServer'], (scope) => scope.effect(() => {
        const handler = createSlideHandler(slideCache, { log: event => ctx.logger?.debug?.(`zw: slide ${JSON.stringify(event)}`) });
        const dispose = scope.webServer.register({ kind: 'prefix', path: SLIDE_ROUTE_PREFIX, handler });
        ctx.logger?.info?.(`zw: 课件缓存 ${SLIDE_ROUTE_PREFIX}`);
        return dispose;
      }, 'zw: slide cache route'));
    }
  } else {
    ctx.logger?.debug?.('zw: 没有 ctx.inject，跳过直播流转发端点');
  }
  // Mounting is offline. The first state request restores the saved account.
  return async () => {
    try {
      await removeSlideRoute?.();
      await removeDataRoute?.();
      await removeRoutes?.();
    } finally {
      await source.dispose();
      await localNet?.close();
    }
  };
}
