// YONKIK 侦察凭据的设置分区（客户端半边）。
// 外观完全走 ui-shared 的 settings-kit 原语 + SETTINGS_CSS（照宿主官方 Models 设置页，
// 用原生 --dsw-alias token，亮/暗主题自动跟随，与其它设置项同源）。
// 凭据只在宿主那边读写（加密、不回显）；本组件只把用户填的表 POST 过去。
// 密码框永远从空开始（不预填打码值，避免追加污染），留空提交 = 沿用已存值。
import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  PageTitle, Intro, Card, Field, TextInput, TextArea, Actions, StatusLine, Rows,
  SETTINGS_CSS, mountStyle, registerPage,
} from '@lybx-leyw/dsh-zju-ui-shared'
import { MarkdownText } from '@deepseek-ai/dsh-client-ui-primitives'
import { MASK, ROUTE_PATH, WRITE_HEADER, errorText } from './shared.js'
import wikiCss from './wiki.css'

export const name = 'zw-yonkik-client'
export const inject = ['slots']

async function api(action = '', body) {
  const method = body ? 'POST' : 'GET'
  const response = await fetch(`${ROUTE_PATH}${action ? `?action=${action}` : ''}`, {
    method,
    headers: body ? { 'content-type': 'application/json', [WRITE_HEADER]: '1' } : {},
    body: body ? JSON.stringify(body) : undefined,
  })
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(errorText(payload.error, response.status))
  return payload
}

export function apply(ctx) {
  mountStyle(ctx, { attribute: 'zwYonkikSettingsStyle', css: SETTINGS_CSS, label: 'zw: yonkik settings styles' })
  mountStyle(ctx, { attribute: 'zwYonkikWikiStyle', css: wikiCss, label: 'zw: yonkik wiki styles' })
  ctx.slots.inject('settings.section', () => ctx.slots.register({
    name: 'settings.section',
    id: 'zw-yonkik',
    order: 80,
    label: () => 'YONKIK 侦察凭据',
  }, () => <SettingsSection />))
  // 成对注册到 DSH 原生槽：导轨图标（sidebar.panellist）+ 中央面板（main）。
  registerPage(ctx, {
    id: 'yonkik-wiki',
    workbench: true,
    order: 90,
    label: 'YONKIK 知识库',
    render: () => <WikiPage />,
  })
}

const emptyRow = () => ({ key: '', 描述: '', n1: '键一', n2: '键二', v1: '', v2: '', has1: false, has2: false })

/** 导轨图标：与本仓其它页同一套 24 网格描边风格。 */
function BookGlyph({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H19v18H6.5A2.5 2.5 0 0 1 4 18.5z"/>
      <path d="M8 3v18"/>
    </svg>
  );
}

function SettingsSection() {
  const [rows, setRows] = useState([])
  const [sites, setSites] = useState('')
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try {
      const d = await api()
      setRows((d.credentials ?? []).map(c => {
        const ks = c.keys ?? []
        return {
          key: c.key, 描述: c.描述 ?? '',
          n1: ks[0]?.name ?? '键一', n2: ks[1]?.name ?? '键二',
          v1: '', v2: '',
          has1: !!ks[0]?.hasValue, has2: !!ks[1]?.hasValue,
          fromWorkbench: !!c.fromWorkbench,
        }
      }))
      setSites((d.sites ?? []).join('\n'))
    } catch (e) { setMsg({ err: e.message }) }
  }, [])

  useEffect(() => { load() }, [load])

  const setRow = (i, patch) => setRows(rs => rs.map((r, j) => j === i ? { ...r, ...patch } : r))
  const addRow = () => setRows(rs => [...rs, emptyRow()])
  const removeRow = (i) => setRows(rs => rs.filter((_, j) => j !== i))

  const save = async () => {
    setBusy(true); setMsg(null)
    try {
      const credentials = {}
      for (const r of rows) {
        if (r.fromWorkbench) continue
        const key = r.key.trim()
        if (!key) continue
        const entry = { 描述: r.描述 }
        // 留空 = 沿用已存值（翻译成打码值）；有新值则覆盖
        entry[r.n1] = r.v1 === '' && r.has1 ? MASK : r.v1
        if (r.n2) entry[r.n2] = r.v2 === '' && r.has2 ? MASK : r.v2
        credentials[key] = entry
      }
      const siteList = sites.split('\n').map(s => s.trim()).filter(Boolean)
      await api('save', { credentials, sites: siteList })
      setMsg({ ok: '已保存（凭据加密存储，不回显）' })
      await load()
    } catch (e) { setMsg({ err: e.message }) }
    finally { setBusy(false) }
  }

  const clear = async () => {
    setBusy(true); setMsg(null)
    try { await api('clear', {}); setMsg({ ok: '已清除' }); await load() }
    catch (e) { setMsg({ err: e.message }) }
    finally { setBusy(false) }
  }

  return (
    <div className="zju-setting-section">
      <PageTitle>YONKIK 侦察凭据</PageTitle>
      <Intro>只读侦察用的凭据与站点。凭据经宿主加密服务存储、不回显；密码留空表示沿用已存值。每套凭据一张卡片，键名自定（如账号/密码，或单个 API key），在描述里说明每个键是什么。</Intro>
      <StatusLine label="已配置凭据" value={rows.length ? `${rows.length} 套` : '无'} />
      <Rows>
        {rows.map((r, i) => r.fromWorkbench ? (
          <Card key={i} title={r.key} detail={r.描述} defaultOpen={false}>
            <Intro>由工作台管理，YONKIK 自动复用（凭据键：{r.key}）。请在工作台设置中修改，此处只读。</Intro>
          </Card>
        ) : (
          <Card key={i} title={`凭据 ${i + 1}`} detail={r.描述 || '未命名'} defaultOpen>
            <Field label="键名"><TextInput value={r.key} placeholder="如 cc98" onChange={v => setRow(i, { key: v })} /></Field>
            <Field label="描述"><TextInput value={r.描述} placeholder="账号+密码 / API key…" onChange={v => setRow(i, { 描述: v })} /></Field>
            <Field label={r.n1}><TextInput value={r.v1} placeholder={r.has1 ? '已存（留空沿用）' : ''} onChange={v => setRow(i, { v1: v })} /></Field>
            <Field label={r.n2}><TextInput value={r.v2} placeholder={r.has2 ? '已存（留空沿用）' : ''} onChange={v => setRow(i, { v2: v })} /></Field>
            <Actions><button type="button" onClick={() => removeRow(i)}>删除这套</button></Actions>
          </Card>
        ))}
      </Rows>
      <Actions><button type="button" onClick={addRow}>+ 加一套凭据</button></Actions>
      <Field label="站点清单（每行一个 URL）">
        <TextArea value={sites} placeholder={'https://www.cc98.org\nhttps://…'} rows={4} onChange={setSites} />
      </Field>
      <Actions>
        <button type="button" data-primary="" disabled={busy} onClick={save}>保存</button>
        <button type="button" disabled={busy} onClick={clear}>清除</button>
      </Actions>
      {msg && <Intro>{msg.err ?? msg.ok}</Intro>}
    </div>
  )
}

async function wikiApi(site) {
  const url = `${ROUTE_PATH}/wiki${site ? `?site=${encodeURIComponent(site)}` : ''}`
  const r = await fetch(url)
  const p = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(errorText(p.error, r.status))
  return p
}

const WIKI_TABS = [['sites', '站点'], ['playbook', 'Playbook'], ['sso', '登录方式'], ['scripts', '脚本'], ['memory', '参考笔记']]

const MARKDOWN_LABELS = { code: { copyLabel: '复制', copiedLabel: '已复制' }, footnotes: '注释' }

// Markdown 渲染包一层错误边界：宿主 MarkdownText 需要 labels，且万一抛错也不整页白屏，
// 而是显示错误 + 原文兜底（知识浏览页应当永远能看到内容）。
class MarkdownSafe extends React.Component {
  constructor(p) { super(p); this.state = { err: null } }
  static getDerivedStateFromError(err) { return { err: String(err?.message ?? err) } }
  render() {
    if (this.state.err) {
      return (
        <div className="zw-ykw-md">
          <Intro>Markdown 渲染出错：{this.state.err}（以下为原文）</Intro>
          <pre style={{ whiteSpace: 'pre-wrap', fontSize: 'var(--zw-fs-sm)' }}>{this.props.text}</pre>
        </div>
      )
    }
    return <MarkdownText text={this.props.text} labels={MARKDOWN_LABELS} />
  }
}

const SITE_NAMES = new Map([
  ['courses.zju.edu.cn', '学在浙大'], ['zdbk.zju.edu.cn', '本科教务网'],
  ['chat.zju.edu.cn', '苏迪'], ['booking.lib.zju.edu.cn', '图书馆预约'],
  ['classroom.zju.edu.cn', '智云课堂'], ['yjsy.zju.edu.cn', '研究生院'],
  ['pintia.cn', 'PTA 拼题 A'], ['sztz.zju.edu.cn', '素质拓展平台'],
])

function plainPreview(value) {
  return String(value ?? '')
    .replace(/!?\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\*\*|__|~~|\x60/g, '')
    .replace(/\s+/g, ' ').trim()
}

function WikiPage() {
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('')
  const [tab, setTab] = useState('sites')
  const [data, setData] = useState(null)
  const [site, setSite] = useState(null)
  const [returnTab, setReturnTab] = useState('sites')
  const request = useRef(0)
  const [err, setErr] = useState(null)
  const load = useCallback(async () => { try { setData(await wikiApi()) } catch (e) { setErr(e.message) } }, [])
  useEffect(() => { load() }, [load])
  const selectTab = (next) => { request.current++; setTab(next); setSite(null); if (data) setErr(null) }
  const openSite = async (key) => {
    const id = ++request.current
    setErr(null)
    try {
      const record = await wikiApi(key)
      if (id !== request.current) return
      setReturnTab(tab); setSite(record); setTab('site')
    } catch (e) { if (id === request.current) setErr(e.message) }
  }
  const sites = Object.entries(data?.index?.sites ?? {})
  const entries = sites.map(([key, v]) => ({
    key,
    title: plainPreview(v.name || v.title || SITE_NAMES.get(key) || key),
    preview: plainPreview(v.summary || v.signals?.label),
    status: v.status || 'unknown',
  }))
  const statuses = [...new Set(entries.map(entry => entry.status))].sort()
  const term = query.trim().toLowerCase()
  const visible = entries.filter(entry => (!status || entry.status === status) &&
    [entry.key, entry.title, entry.preview].some(value => value.toLowerCase().includes(term)))
  const doneCount = sites.filter(([, v]) => v.status === 'done').length
  return (
    <div className="zw-yonkik-wiki">
      <header className="zw-ykw-header">
        <div>
          <h2>YONKIK 知识库</h2>
          <div className="zw-ykw-root">{data ? `${sites.length} 个站点 · 已探 ${doneCount}` : '校园站点目录'}</div>
        </div>
        {data?.root && <details className="zw-ykw-info">
          <summary>存储信息</summary>
          <div className="zw-ykw-root">记忆根：{data.root}<br />脚本：{data.scripts?.length ?? 0}</div>
        </details>}
      </header>
      {err && <Intro>{err}</Intro>}
      <div className="zw-ykw-tabs">
        {WIKI_TABS.map(([id, label]) => (
          <button key={id} type="button" data-active={tab === id ? '' : undefined} aria-pressed={tab === id} onClick={() => selectTab(id)}>{label}</button>
        ))}
      </div>
      {tab === 'sites' && (
        <section aria-label="站点目录">
          <div className="zw-ykw-tools">
            <input type="search" aria-label="搜索站点" placeholder="搜索站点名称、域名或摘要" value={query} onChange={e => setQuery(e.target.value)} />
            <select aria-label="站点状态" value={status} onChange={e => setStatus(e.target.value)}>
              <option value="">全部状态</option>
              {statuses.map(value => <option key={value} value={value}>{value}</option>)}
            </select>
            <span className="zw-ykw-root" role="status">{data ? `显示 ${visible.length} / ${sites.length} 个站点` : err ? '加载失败' : '正在加载…'}</span>
          </div>
          <div className="zw-ykw-list">
            {visible.map(({ key, title, preview, status }) => (
              <button key={key} type="button" className="zw-ykw-site" onClick={() => openSite(key)} aria-label={title === key ? key : `${title}（${key}）`}>
                <span className="zw-ykw-identity"><strong>{title}</strong>{title !== key && <span>{key}</span>}</span>
                <span className="zw-ykw-site-label">{preview || '—'}</span>
                <span className="zw-ykw-badge" data-status={status}>{status}</span>
              </button>
            ))}
            {data && !visible.length && <p className="zw-ykw-root">{sites.length ? '没有符合条件的站点。' : '暂无站点记录。'}</p>}
          </div>
        </section>
      )}
      {tab === 'site' && site && <SiteDetail site={site} returnTab={returnTab} login={loginForSite(data?.sso, site.key)} onLogin={() => selectTab('sso')} onBack={() => selectTab(returnTab)} />}
      {tab === 'playbook' && <Playbook text={data?.playbook} loaded={!!data} error={err} onNavigate={selectTab} />}
      {tab === 'sso' && <SsoView sso={data?.sso} loaded={!!data} error={err} entries={entries} onOpenSite={openSite} />}
      {tab === 'scripts' && <ScriptsView scripts={data?.scripts} loaded={!!data} error={err} />}
      {tab === 'memory' && <section className="zw-ykw-reader">
        <h2>参考笔记</h2>
        <p className="zw-ykw-root">这里记录 YONKIK 的历史观察，不是个人助手记忆。过去的验证结果不保证现在仍适用。</p>
        <ReferenceDocument text={data?.memory} loaded={!!data} error={err} empty="暂无参考笔记。" />
      </section>}
    </div>
  )
}

function SiteDetail({ site, returnTab, login, onLogin, onBack }) {
  const ep = site.endpoints ?? {}
  const verified = ep.verified ?? []
  const unverified = ep.unverified ?? []
  return (
    <div className="zw-ykw-section">
      <button type="button" className="zw-ykw-back" onClick={onBack}>← {returnTab === 'sso' ? '返回登录方式' : '返回站点列表'}</button>
      <h2>{site.key}</h2>
      {site.site && <div className="zw-ykw-root">origin {site.site.origin} ｜ API {site.site.apiUrl ?? '—'} ｜ 限流 {site.site.rateLimit?.minIntervalMs ?? '?'}ms ｜ 鉴权 {site.site.auth?.type ?? '—'}</div>}
      <div className="zw-ykw-root">登录方式：{login ?? site.site?.auth?.type ?? '暂无记录'}{login && <> · <button type="button" className="zw-ykw-link" onClick={onLogin}>查看登录目录</button></>}</div>
      {site.wiki && <div className="zw-ykw-md"><MarkdownSafe text={site.wiki} /></div>}
      {verified.length > 0 && <>
        <div className="zw-ykw-h3">已验证接口（{verified.length}）</div>
        <table className="zw-ykw-table">
          <thead><tr><th>id</th><th>method</th><th>path</th><th>用途</th></tr></thead>
          <tbody>{verified.map(e => <tr key={e.id}><td>{e.id}</td><td>{e.method}</td><td>{e.path}</td><td>{e.purpose ?? ''}</td></tr>)}</tbody>
        </table>
      </>}
      {unverified.length > 0 && <>
        <div className="zw-ykw-h3">候选 / 疑似写（{unverified.length}，不调用）</div>
        <table className="zw-ykw-table">
          <thead><tr><th>id</th><th>method</th><th>path</th><th>原因</th></tr></thead>
          <tbody>{unverified.map(e => <tr key={e.id}><td>{e.id}</td><td>{e.method}</td><td>{e.path}</td><td>{e.reason ?? e.suspected ?? ''}</td></tr>)}</tbody>
        </table>
      </>}
      {site.reconScripts?.length > 0 && <>
        <div className="zw-ykw-h3">分析脚本（{site.reconScripts.length}）</div>
        <div className="zw-ykw-root">{site.reconScripts.join('、')}</div>
      </>}
      {site.hasCrawler && <div className="zw-ykw-root">crawler.mjs ✓（只读爬虫）</div>}
    </div>
  )
}

function EmptyReference({ loaded, error, children }) {
  return <p className="zw-ykw-empty" role="status">{loaded ? children : error ? '加载失败。' : '正在加载…'}</p>
}

function ReferenceDocument({ text, loaded, error, empty }) {
  const article = useRef(null)
  const [headings, setHeadings] = useState([])
  useEffect(() => {
    setHeadings(Array.from(article.current?.querySelectorAll('h2, h3') ?? [])
      .filter(node => !node.closest('blockquote') && node.textContent.trim()))
  }, [text])
  if (!text?.trim()) return <EmptyReference loaded={loaded} error={error}>{empty}</EmptyReference>
  return <>
    {headings.length > 0 && <details className="zw-ykw-outline">
      <summary>本页目录（{headings.length} 节）</summary>
      <ul>{headings.map((node, i) => <li key={i} data-level={node.tagName}>
        <button type="button" className="zw-ykw-link" onClick={() => {
          node.tabIndex = -1; node.focus({ preventScroll: true }); node.scrollIntoView({ block: 'start' })
        }}>{node.textContent}</button>
      </li>)}</ul>
    </details>}
    <article ref={article} className="zw-ykw-md zw-ykw-document"><MarkdownSafe key={text} text={text} /></article>
  </>
}

function Playbook({ text, loaded, error, onNavigate }) {
  return <section className="zw-ykw-reader">
    <h2>从这里开始</h2>
    <p className="zw-ykw-root">按你要解决的问题选择入口，或继续阅读下方的完整手册。</p>
    <div className="zw-ykw-start">
      {[
        ['sites', '找一个站点', '按名称或域名搜索，打开站点档案。'],
        ['sso', '查登录方式', '区分统一身份认证和站点独立账号。'],
        ['memory', '读历史记录', '回顾过去的观察，了解结论的适用范围。'],
      ].map(([tab, title, description]) => <button type="button" key={tab} onClick={() => onNavigate(tab)}>
        <strong>{title} <span aria-hidden="true">↗</span></strong><span>{description}</span>
      </button>)}
    </div>
    <h2>完整手册</h2>
    <ReferenceDocument text={text} loaded={loaded} error={error} empty="暂无 Playbook 文档。" />
  </section>
}

const LOGIN_NAMES = new Map([
  ['zjuam-form', '浙大统一身份认证 · CAS 表单'],
  ['zjuam-cas-oauth2', '浙大统一身份认证 · OAuth 2.0'],
  ['identity-keycloak', '浙大统一身份认证 · Keycloak'],
])
const providerName = (id, family) => LOGIN_NAMES.get(id) || family.name || family.idp || id

function loginForSite(sso, key) {
  const groups = Object.entries(sso?.families ?? {}).filter(([, family]) => family.members?.includes(key))
  if (groups.length) return groups.map(([id, family]) => providerName(id, family)).join(' / ')
  return sso?.independent?.[key]?.auth ? '站点独立账号' : null
}

function SsoView({ sso, loaded, error, entries, onOpenSite }) {
  const families = Object.entries(sso?.families ?? {})
  const independent = Object.entries(sso?.independent ?? {}).filter(([, item]) => item?.auth)
  const names = new Map(entries.map(({ key, title }) => [key, title]))
  const member = (key) => names.has(key)
    ? <button type="button" className="zw-ykw-link" onClick={() => onOpenSite(key)}>{names.get(key)}</button>
    : <span>{SITE_NAMES.get(key) || key}</span>
  return <section className="zw-ykw-reader">
    <h2>站点登录方式</h2>
    <p className="zw-ykw-root">按登录服务查看站点。可点击的站点有对应档案；这里只展示已有记录，不发起登录。</p>
    {!families.length && !independent.length && <EmptyReference loaded={loaded} error={error}>暂无登录记录。</EmptyReference>}
    {families.map(([id, family]) => <div className="zw-ykw-provider" key={id}>
      <h3>{providerName(id, family)}</h3>
      <p className="zw-ykw-root">{[family.idp, (family.members?.length ?? 0) + ' 个站点'].filter(Boolean).join(' · ')}</p>
      <ul>{(family.members ?? []).map(key => <li key={key}>{member(key)}</li>)}</ul>
      <details className="zw-ykw-outline"><summary>技术参考</summary>
        <p className="zw-ykw-root">{id}{family.credentialKey && <> · 凭据键：{family.credentialKey}</>}</p>
        {family.evidence && <p className="zw-ykw-root">{family.evidence}</p>}
      </details>
    </div>)}
    {independent.length > 0 && <div className="zw-ykw-provider">
      <h3>站点独立账号</h3>
      <ul>{independent.map(([key]) => <li key={key}>{member(key)}</li>)}</ul>
    </div>}
  </section>
}

function ScriptsView({ scripts = [], loaded, error }) {
  return <section className="zw-ykw-reader">
    <h2>脚本清单</h2>
    <p className="zw-ykw-root">记忆根下 scripts/ 中的共享脚本。此处只显示清单，不运行脚本。</p>
    {!scripts.length ? <EmptyReference loaded={loaded} error={error}>暂无共享脚本。站点专用脚本可在对应站点档案中查看。</EmptyReference> :
      <table className="zw-ykw-table zw-ykw-inventory">
        <thead><tr><th scope="col">脚本</th><th scope="col">用途</th></tr></thead>
        <tbody>{scripts.map(item => {
          const name = typeof item === 'string' ? item : item.name
          return <tr key={name}><td><code>{name}</code></td><td>{item.purpose || '未记录'}</td></tr>
        })}</tbody>
      </table>}
  </section>
}