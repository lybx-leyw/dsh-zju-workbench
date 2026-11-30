window.__ModuleLoader__.load({id:"@lybx-leyw/dsh-zju-yonkik-tool",factory:(require)=>{var module={exports:{}};var exports=module.exports;
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name2 in all)
    __defProp(target, name2, { get: all[name2], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// packages/yonkik/yonkik-tool/src/client.jsx
var client_exports = {};
__export(client_exports, {
  apply: () => apply,
  inject: () => inject,
  name: () => name
});
module.exports = __toCommonJS(client_exports);
var import_react = __toESM(require("react"), 1);
var import_dsh_zju_ui_shared = require("@lybx-leyw/dsh-zju-ui-shared");
var import_dsh_client_ui_primitives = require("@deepseek-ai/dsh-client-ui-primitives");

// packages/yonkik/yonkik-tool/src/shared.js
var ROUTE_PATH = "/_dsh/yonkik";
var WRITE_HEADER = "x-zw-yonkik";
var MASK = "********";
function errorText(error, status) {
  if (typeof error === "string" && error) return error;
  if (error && typeof error === "object") {
    const message = typeof error.message === "string" ? error.message.trim() : "";
    if (message) return message;
    if (typeof error.code === "string" && error.code) return error.code;
  }
  return `\u8BBE\u7F6E\u63A5\u53E3\u8FD4\u56DE ${status}`;
}

// packages/yonkik/yonkik-tool/src/wiki.css
var wiki_default = 'body[data-zw] .zw-yonkik-wiki { display:flex; flex-direction:column; gap:16px; padding:24px clamp(16px, 3vw, 42px); color:var(--zw-text); font-size:var(--zw-fs-base); }\nbody[data-zw] .zw-yonkik-wiki h2 { margin:0; font-size:var(--zw-fs-lg); font-weight:600; }\nbody[data-zw] .zw-ykw-header { display:flex; justify-content:space-between; align-items:start; gap:12px; }\nbody[data-zw] .zw-ykw-header h2 { font-size:clamp(22px, 2.4vw, 30px); line-height:1.2; margin-bottom:6px; }\nbody[data-zw] .zw-ykw-root { color:var(--zw-secondary); font-size:var(--zw-fs-sm); line-height:1.6; }\nbody[data-zw] .zw-ykw-info { position:relative; flex:none; color:var(--zw-secondary); font-size:var(--zw-fs-sm); }\nbody[data-zw] .zw-ykw-info summary { cursor:pointer; padding:6px 0; }\nbody[data-zw] .zw-ykw-info > div { position:absolute; z-index:1; right:0; width:max-content; max-width:min(270px, 55vw); overflow-wrap:anywhere; padding:10px 12px; background:var(--zw-surface); border:1px solid var(--zw-line); border-radius:6px; }\nbody[data-zw] .zw-ykw-tabs { display:flex; gap:12px; flex-wrap:wrap; border-bottom:1px solid var(--zw-line); }\nbody[data-zw] .zw-ykw-tabs button { padding:8px 4px; border:0; border-bottom:2px solid transparent; background:transparent; color:var(--zw-secondary); font-size:var(--zw-fs-sm); cursor:pointer; }\nbody[data-zw] .zw-ykw-tabs button[data-active] { color:var(--zw-text); border-color:var(--zw-accent); font-weight:600; }\nbody[data-zw] .zw-ykw-tools { display:flex; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:14px; }\nbody[data-zw] .zw-ykw-tools input, body[data-zw] .zw-ykw-tools select { min-height:34px; padding:5px 10px; border:1px solid var(--zw-line); border-radius:6px; background:var(--zw-surface); color:var(--zw-text); font:inherit; }\nbody[data-zw] .zw-ykw-tools input { flex:1 1 220px; min-width:0; max-width:340px; }\nbody[data-zw] .zw-ykw-list { border-top:1px solid var(--zw-line); }\nbody[data-zw] .zw-ykw-site { display:grid; grid-template-columns:minmax(130px, 22%) minmax(0, 1fr) 72px; align-items:center; gap:14px; width:100%; min-height:48px; padding:7px 8px; border:0; border-bottom:1px solid var(--zw-line); background:transparent; color:inherit; font:inherit; text-align:left; cursor:pointer; }\nbody[data-zw] .zw-ykw-site:hover { background:var(--zw-soft); }\nbody[data-zw] .zw-ykw-site:focus-visible { outline:2px solid var(--zw-accent); outline-offset:-2px; }\nbody[data-zw] .zw-ykw-identity { display:grid; gap:2px; min-width:0; overflow-wrap:anywhere; }\nbody[data-zw] .zw-ykw-identity > span { color:var(--zw-secondary); font-size:var(--zw-fs-meta); }\nbody[data-zw] .zw-ykw-badge { justify-self:start; max-width:100%; overflow-wrap:anywhere; font-size:var(--zw-fs-meta); padding:2px 7px; border-radius:999px; background:var(--zw-soft); color:var(--zw-secondary); }\nbody[data-zw] .zw-ykw-badge[data-status="blocked"] { color:var(--zw-danger,#b91c1c); background:color-mix(in srgb, currentColor 9%, transparent); }\nbody[data-zw] .zw-ykw-site-label { display:-webkit-box; -webkit-box-orient:vertical; -webkit-line-clamp:2; overflow:hidden; overflow-wrap:anywhere; color:var(--zw-secondary); font-size:var(--zw-fs-sm); line-height:1.45; }\n@media (max-width:760px) {\n  body[data-zw] .zw-ykw-site { grid-template-columns:minmax(0, 1fr) auto; gap:5px 10px; }\n  body[data-zw] .zw-ykw-site-label { grid-row:2; grid-column:1 / -1; }\n  body[data-zw] .zw-ykw-badge { grid-row:1; grid-column:2; }\n}\nbody[data-zw] .zw-ykw-md { line-height:1.7; }\nbody[data-zw] .zw-ykw-table { width:100%; border-collapse:collapse; font-size:var(--zw-fs-sm); }\nbody[data-zw] .zw-ykw-table th, body[data-zw] .zw-ykw-table td { text-align:left; padding:5px 8px; border-bottom:1px solid var(--zw-line); vertical-align:top; }\nbody[data-zw] .zw-ykw-table th { color:var(--zw-secondary); font-weight:600; }\nbody[data-zw] .zw-ykw-back { align-self:flex-start; padding:4px 10px; border:1px solid var(--zw-line); border-radius:7px; background:var(--zw-surface); color:var(--zw-text); cursor:pointer; font-size:var(--zw-fs-sm); }\nbody[data-zw] .zw-ykw-section { display:flex; flex-direction:column; gap:10px; }\nbody[data-zw] .zw-ykw-h3 { font-size:var(--zw-fs-md); font-weight:600; margin:8px 0 0; }\nbody[data-zw] .zw-ykw-reader { display:grid; gap:12px; width:min(100%, 860px); min-width:0; }\nbody[data-zw] .zw-ykw-reader > p, body[data-zw] .zw-ykw-provider > p { margin:0; }\nbody[data-zw] .zw-ykw-start { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%, 200px),1fr)); gap:8px; margin:4px 0 18px; }\nbody[data-zw] .zw-ykw-start button { display:grid; gap:6px; align-content:start; padding:12px; border:1px solid var(--zw-line); border-radius:6px; background:var(--zw-surface); color:var(--zw-text); text-align:left; font:inherit; cursor:pointer; }\nbody[data-zw] .zw-ykw-start button:hover { background:var(--zw-soft); }\nbody[data-zw] .zw-ykw-start button > span { color:var(--zw-secondary); font-size:var(--zw-fs-sm); }\nbody[data-zw] .zw-ykw-start strong span { color:var(--zw-accent); }\nbody[data-zw] .zw-ykw-outline { border-top:1px solid var(--zw-line); padding:8px 0; }\nbody[data-zw] .zw-ykw-outline summary { cursor:pointer; color:var(--zw-secondary); }\nbody[data-zw] .zw-ykw-outline ul { padding-inline-start:20px; margin:8px 0 0; }\nbody[data-zw] .zw-ykw-outline li[data-level="H3"] { margin-inline-start:14px; }\nbody[data-zw] .zw-ykw-link { border:0; background:transparent; padding:3px 0; text-align:left; font:inherit; color:var(--zw-accent); text-decoration:underline; text-underline-offset:3px; cursor:pointer; }\nbody[data-zw] .zw-ykw-document { overflow-wrap:anywhere; min-width:0; }\nbody[data-zw] .zw-ykw-document :is(pre, table) { max-width:100%; overflow:auto; }\nbody[data-zw] .zw-ykw-provider { display:grid; gap:6px; border-top:1px solid var(--zw-line); padding:12px 0 0; }\nbody[data-zw] .zw-ykw-provider h3 { margin:0; font-size:var(--zw-fs-md); }\nbody[data-zw] .zw-ykw-provider > ul { display:flex; flex-wrap:wrap; gap:4px 16px; list-style:none; padding:0; margin:0; overflow-wrap:anywhere; }\nbody[data-zw] .zw-ykw-inventory td { overflow-wrap:anywhere; }\nbody[data-zw] .zw-ykw-empty { padding:14px 0; border-top:1px solid var(--zw-line); color:var(--zw-secondary); }\n';

// packages/yonkik/yonkik-tool/src/client.jsx
var import_jsx_runtime = require("react/jsx-runtime");
var name = "zw-yonkik-client";
var inject = ["slots"];
async function api(action = "", body) {
  const method = body ? "POST" : "GET";
  const response = await fetch(`${ROUTE_PATH}${action ? `?action=${action}` : ""}`, {
    method,
    headers: body ? { "content-type": "application/json", [WRITE_HEADER]: "1" } : {},
    body: body ? JSON.stringify(body) : void 0
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(errorText(payload.error, response.status));
  return payload;
}
function apply(ctx) {
  (0, import_dsh_zju_ui_shared.mountStyle)(ctx, { attribute: "zwYonkikSettingsStyle", css: import_dsh_zju_ui_shared.SETTINGS_CSS, label: "zw: yonkik settings styles" });
  (0, import_dsh_zju_ui_shared.mountStyle)(ctx, { attribute: "zwYonkikWikiStyle", css: wiki_default, label: "zw: yonkik wiki styles" });
  ctx.slots.inject("settings.section", () => ctx.slots.register({
    name: "settings.section",
    id: "zw-yonkik",
    order: 80,
    label: () => "YONKIK \u4FA6\u5BDF\u51ED\u636E"
  }, () => /* @__PURE__ */ (0, import_jsx_runtime.jsx)(SettingsSection, {})));
  (0, import_dsh_zju_ui_shared.registerPage)(ctx, {
    id: "yonkik-wiki",
    workbench: true,
    order: 90,
    label: "YONKIK \u77E5\u8BC6\u5E93",
    render: () => /* @__PURE__ */ (0, import_jsx_runtime.jsx)(WikiPage, {})
  });
}
var emptyRow = () => ({ key: "", \u63CF\u8FF0: "", n1: "\u952E\u4E00", n2: "\u952E\u4E8C", v1: "", v2: "", has1: false, has2: false });
function SettingsSection() {
  const [rows, setRows] = (0, import_react.useState)([]);
  const [sites, setSites] = (0, import_react.useState)("");
  const [msg, setMsg] = (0, import_react.useState)(null);
  const [busy, setBusy] = (0, import_react.useState)(false);
  const load = (0, import_react.useCallback)(async () => {
    try {
      const d = await api();
      setRows((d.credentials ?? []).map((c) => {
        const ks = c.keys ?? [];
        return {
          key: c.key,
          \u63CF\u8FF0: c.\u63CF\u8FF0 ?? "",
          n1: ks[0]?.name ?? "\u952E\u4E00",
          n2: ks[1]?.name ?? "\u952E\u4E8C",
          v1: "",
          v2: "",
          has1: !!ks[0]?.hasValue,
          has2: !!ks[1]?.hasValue,
          fromWorkbench: !!c.fromWorkbench
        };
      }));
      setSites((d.sites ?? []).join("\n"));
    } catch (e) {
      setMsg({ err: e.message });
    }
  }, []);
  (0, import_react.useEffect)(() => {
    load();
  }, [load]);
  const setRow = (i, patch) => setRows((rs) => rs.map((r, j) => j === i ? { ...r, ...patch } : r));
  const addRow = () => setRows((rs) => [...rs, emptyRow()]);
  const removeRow = (i) => setRows((rs) => rs.filter((_, j) => j !== i));
  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const credentials = {};
      for (const r of rows) {
        if (r.fromWorkbench) continue;
        const key = r.key.trim();
        if (!key) continue;
        const entry = { \u63CF\u8FF0: r.\u63CF\u8FF0 };
        entry[r.n1] = r.v1 === "" && r.has1 ? MASK : r.v1;
        if (r.n2) entry[r.n2] = r.v2 === "" && r.has2 ? MASK : r.v2;
        credentials[key] = entry;
      }
      const siteList = sites.split("\n").map((s) => s.trim()).filter(Boolean);
      await api("save", { credentials, sites: siteList });
      setMsg({ ok: "\u5DF2\u4FDD\u5B58\uFF08\u51ED\u636E\u52A0\u5BC6\u5B58\u50A8\uFF0C\u4E0D\u56DE\u663E\uFF09" });
      await load();
    } catch (e) {
      setMsg({ err: e.message });
    } finally {
      setBusy(false);
    }
  };
  const clear = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await api("clear", {});
      setMsg({ ok: "\u5DF2\u6E05\u9664" });
      await load();
    } catch (e) {
      setMsg({ err: e.message });
    } finally {
      setBusy(false);
    }
  };
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "zju-setting-section", children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_dsh_zju_ui_shared.PageTitle, { children: "YONKIK \u4FA6\u5BDF\u51ED\u636E" }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_dsh_zju_ui_shared.Intro, { children: "\u53EA\u8BFB\u4FA6\u5BDF\u7528\u7684\u51ED\u636E\u4E0E\u7AD9\u70B9\u3002\u51ED\u636E\u7ECF\u5BBF\u4E3B\u52A0\u5BC6\u670D\u52A1\u5B58\u50A8\u3001\u4E0D\u56DE\u663E\uFF1B\u5BC6\u7801\u7559\u7A7A\u8868\u793A\u6CBF\u7528\u5DF2\u5B58\u503C\u3002\u6BCF\u5957\u51ED\u636E\u4E00\u5F20\u5361\u7247\uFF0C\u952E\u540D\u81EA\u5B9A\uFF08\u5982\u8D26\u53F7/\u5BC6\u7801\uFF0C\u6216\u5355\u4E2A API key\uFF09\uFF0C\u5728\u63CF\u8FF0\u91CC\u8BF4\u660E\u6BCF\u4E2A\u952E\u662F\u4EC0\u4E48\u3002" }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_dsh_zju_ui_shared.StatusLine, { label: "\u5DF2\u914D\u7F6E\u51ED\u636E", value: rows.length ? `${rows.length} \u5957` : "\u65E0" }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_dsh_zju_ui_shared.Rows, { children: rows.map((r, i) => r.fromWorkbench ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_dsh_zju_ui_shared.Card, { title: r.key, detail: r.\u63CF\u8FF0, defaultOpen: false, children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_dsh_zju_ui_shared.Intro, { children: [
      "\u7531\u5DE5\u4F5C\u53F0\u7BA1\u7406\uFF0CYONKIK \u81EA\u52A8\u590D\u7528\uFF08\u51ED\u636E\u952E\uFF1A",
      r.key,
      "\uFF09\u3002\u8BF7\u5728\u5DE5\u4F5C\u53F0\u8BBE\u7F6E\u4E2D\u4FEE\u6539\uFF0C\u6B64\u5904\u53EA\u8BFB\u3002"
    ] }) }, i) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_dsh_zju_ui_shared.Card, { title: `\u51ED\u636E ${i + 1}`, detail: r.\u63CF\u8FF0 || "\u672A\u547D\u540D", defaultOpen: true, children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_dsh_zju_ui_shared.Field, { label: "\u952E\u540D", children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_dsh_zju_ui_shared.TextInput, { value: r.key, placeholder: "\u5982 cc98", onChange: (v) => setRow(i, { key: v }) }) }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_dsh_zju_ui_shared.Field, { label: "\u63CF\u8FF0", children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_dsh_zju_ui_shared.TextInput, { value: r.\u63CF\u8FF0, placeholder: "\u8D26\u53F7+\u5BC6\u7801 / API key\u2026", onChange: (v) => setRow(i, { \u63CF\u8FF0: v }) }) }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_dsh_zju_ui_shared.Field, { label: r.n1, children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_dsh_zju_ui_shared.TextInput, { value: r.v1, placeholder: r.has1 ? "\u5DF2\u5B58\uFF08\u7559\u7A7A\u6CBF\u7528\uFF09" : "", onChange: (v) => setRow(i, { v1: v }) }) }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_dsh_zju_ui_shared.Field, { label: r.n2, children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_dsh_zju_ui_shared.TextInput, { value: r.v2, placeholder: r.has2 ? "\u5DF2\u5B58\uFF08\u7559\u7A7A\u6CBF\u7528\uFF09" : "", onChange: (v) => setRow(i, { v2: v }) }) }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_dsh_zju_ui_shared.Actions, { children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { type: "button", onClick: () => removeRow(i), children: "\u5220\u9664\u8FD9\u5957" }) })
    ] }, i)) }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_dsh_zju_ui_shared.Actions, { children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { type: "button", onClick: addRow, children: "+ \u52A0\u4E00\u5957\u51ED\u636E" }) }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_dsh_zju_ui_shared.Field, { label: "\u7AD9\u70B9\u6E05\u5355\uFF08\u6BCF\u884C\u4E00\u4E2A URL\uFF09", children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_dsh_zju_ui_shared.TextArea, { value: sites, placeholder: "https://www.cc98.org\nhttps://\u2026", rows: 4, onChange: setSites }) }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_dsh_zju_ui_shared.Actions, { children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { type: "button", "data-primary": "", disabled: busy, onClick: save, children: "\u4FDD\u5B58" }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { type: "button", disabled: busy, onClick: clear, children: "\u6E05\u9664" })
    ] }),
    msg && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_dsh_zju_ui_shared.Intro, { children: msg.err ?? msg.ok })
  ] });
}
async function wikiApi(site) {
  const url = `${ROUTE_PATH}/wiki${site ? `?site=${encodeURIComponent(site)}` : ""}`;
  const r = await fetch(url);
  const p = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(errorText(p.error, r.status));
  return p;
}
var WIKI_TABS = [["sites", "\u7AD9\u70B9"], ["playbook", "Playbook"], ["sso", "\u767B\u5F55\u65B9\u5F0F"], ["scripts", "\u811A\u672C"], ["memory", "\u53C2\u8003\u7B14\u8BB0"]];
var MARKDOWN_LABELS = { code: { copyLabel: "\u590D\u5236", copiedLabel: "\u5DF2\u590D\u5236" }, footnotes: "\u6CE8\u91CA" };
var MarkdownSafe = class extends import_react.default.Component {
  constructor(p) {
    super(p);
    this.state = { err: null };
  }
  static getDerivedStateFromError(err) {
    return { err: String(err?.message ?? err) };
  }
  render() {
    if (this.state.err) {
      return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "zw-ykw-md", children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_dsh_zju_ui_shared.Intro, { children: [
          "Markdown \u6E32\u67D3\u51FA\u9519\uFF1A",
          this.state.err,
          "\uFF08\u4EE5\u4E0B\u4E3A\u539F\u6587\uFF09"
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("pre", { style: { whiteSpace: "pre-wrap", fontSize: "var(--zw-fs-sm)" }, children: this.props.text })
      ] });
    }
    return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_dsh_client_ui_primitives.MarkdownText, { text: this.props.text, labels: MARKDOWN_LABELS });
  }
};
var SITE_NAMES = /* @__PURE__ */ new Map([
  ["courses.zju.edu.cn", "\u5B66\u5728\u6D59\u5927"],
  ["zdbk.zju.edu.cn", "\u672C\u79D1\u6559\u52A1\u7F51"],
  ["chat.zju.edu.cn", "\u82CF\u8FEA"],
  ["booking.lib.zju.edu.cn", "\u56FE\u4E66\u9986\u9884\u7EA6"],
  ["classroom.zju.edu.cn", "\u667A\u4E91\u8BFE\u5802"],
  ["yjsy.zju.edu.cn", "\u7814\u7A76\u751F\u9662"],
  ["pintia.cn", "PTA \u62FC\u9898 A"],
  ["sztz.zju.edu.cn", "\u7D20\u8D28\u62D3\u5C55\u5E73\u53F0"]
]);
function plainPreview(value) {
  return String(value ?? "").replace(/!?\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/\*\*|__|~~|\x60/g, "").replace(/\s+/g, " ").trim();
}
function WikiPage() {
  const [query, setQuery] = (0, import_react.useState)("");
  const [status, setStatus] = (0, import_react.useState)("");
  const [tab, setTab] = (0, import_react.useState)("sites");
  const [data, setData] = (0, import_react.useState)(null);
  const [site, setSite] = (0, import_react.useState)(null);
  const [returnTab, setReturnTab] = (0, import_react.useState)("sites");
  const request = (0, import_react.useRef)(0);
  const [err, setErr] = (0, import_react.useState)(null);
  const load = (0, import_react.useCallback)(async () => {
    try {
      setData(await wikiApi());
    } catch (e) {
      setErr(e.message);
    }
  }, []);
  (0, import_react.useEffect)(() => {
    load();
  }, [load]);
  const selectTab = (next) => {
    request.current++;
    setTab(next);
    setSite(null);
    if (data) setErr(null);
  };
  const openSite = async (key) => {
    const id = ++request.current;
    setErr(null);
    try {
      const record = await wikiApi(key);
      if (id !== request.current) return;
      setReturnTab(tab);
      setSite(record);
      setTab("site");
    } catch (e) {
      if (id === request.current) setErr(e.message);
    }
  };
  const sites = Object.entries(data?.index?.sites ?? {});
  const entries = sites.map(([key, v]) => ({
    key,
    title: plainPreview(v.name || v.title || SITE_NAMES.get(key) || key),
    preview: plainPreview(v.summary || v.signals?.label),
    status: v.status || "unknown"
  }));
  const statuses = [...new Set(entries.map((entry) => entry.status))].sort();
  const term = query.trim().toLowerCase();
  const visible = entries.filter((entry) => (!status || entry.status === status) && [entry.key, entry.title, entry.preview].some((value) => value.toLowerCase().includes(term)));
  const doneCount = sites.filter(([, v]) => v.status === "done").length;
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "zw-yonkik-wiki", children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("header", { className: "zw-ykw-header", children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", { children: "YONKIK \u77E5\u8BC6\u5E93" }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "zw-ykw-root", children: data ? `${sites.length} \u4E2A\u7AD9\u70B9 \xB7 \u5DF2\u63A2 ${doneCount}` : "\u6821\u56ED\u7AD9\u70B9\u76EE\u5F55" })
      ] }),
      data?.root && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("details", { className: "zw-ykw-info", children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("summary", { children: "\u5B58\u50A8\u4FE1\u606F" }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "zw-ykw-root", children: [
          "\u8BB0\u5FC6\u6839\uFF1A",
          data.root,
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("br", {}),
          "\u811A\u672C\uFF1A",
          data.scripts?.length ?? 0
        ] })
      ] })
    ] }),
    err && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_dsh_zju_ui_shared.Intro, { children: err }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "zw-ykw-tabs", children: WIKI_TABS.map(([id, label]) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { type: "button", "data-active": tab === id ? "" : void 0, "aria-pressed": tab === id, onClick: () => selectTab(id), children: label }, id)) }),
    tab === "sites" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", { "aria-label": "\u7AD9\u70B9\u76EE\u5F55", children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "zw-ykw-tools", children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", { type: "search", "aria-label": "\u641C\u7D22\u7AD9\u70B9", placeholder: "\u641C\u7D22\u7AD9\u70B9\u540D\u79F0\u3001\u57DF\u540D\u6216\u6458\u8981", value: query, onChange: (e) => setQuery(e.target.value) }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("select", { "aria-label": "\u7AD9\u70B9\u72B6\u6001", value: status, onChange: (e) => setStatus(e.target.value), children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", { value: "", children: "\u5168\u90E8\u72B6\u6001" }),
          statuses.map((value) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", { value, children: value }, value))
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "zw-ykw-root", role: "status", children: data ? `\u663E\u793A ${visible.length} / ${sites.length} \u4E2A\u7AD9\u70B9` : err ? "\u52A0\u8F7D\u5931\u8D25" : "\u6B63\u5728\u52A0\u8F7D\u2026" })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "zw-ykw-list", children: [
        visible.map(({ key, title, preview, status: status2 }) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", { type: "button", className: "zw-ykw-site", onClick: () => openSite(key), "aria-label": title === key ? key : `${title}\uFF08${key}\uFF09`, children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { className: "zw-ykw-identity", children: [
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", { children: title }),
            title !== key && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: key })
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "zw-ykw-site-label", children: preview || "\u2014" }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "zw-ykw-badge", "data-status": status2, children: status2 })
        ] }, key)),
        data && !visible.length && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: "zw-ykw-root", children: sites.length ? "\u6CA1\u6709\u7B26\u5408\u6761\u4EF6\u7684\u7AD9\u70B9\u3002" : "\u6682\u65E0\u7AD9\u70B9\u8BB0\u5F55\u3002" })
      ] })
    ] }),
    tab === "site" && site && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(SiteDetail, { site, returnTab, login: loginForSite(data?.sso, site.key), onLogin: () => selectTab("sso"), onBack: () => selectTab(returnTab) }),
    tab === "playbook" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Playbook, { text: data?.playbook, loaded: !!data, error: err, onNavigate: selectTab }),
    tab === "sso" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(SsoView, { sso: data?.sso, loaded: !!data, error: err, entries, onOpenSite: openSite }),
    tab === "scripts" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ScriptsView, { scripts: data?.scripts, loaded: !!data, error: err }),
    tab === "memory" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", { className: "zw-ykw-reader", children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", { children: "\u53C2\u8003\u7B14\u8BB0" }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: "zw-ykw-root", children: "\u8FD9\u91CC\u8BB0\u5F55 YONKIK \u7684\u5386\u53F2\u89C2\u5BDF\uFF0C\u4E0D\u662F\u4E2A\u4EBA\u52A9\u624B\u8BB0\u5FC6\u3002\u8FC7\u53BB\u7684\u9A8C\u8BC1\u7ED3\u679C\u4E0D\u4FDD\u8BC1\u73B0\u5728\u4ECD\u9002\u7528\u3002" }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ReferenceDocument, { text: data?.memory, loaded: !!data, error: err, empty: "\u6682\u65E0\u53C2\u8003\u7B14\u8BB0\u3002" })
    ] })
  ] });
}
function SiteDetail({ site, returnTab, login, onLogin, onBack }) {
  const ep = site.endpoints ?? {};
  const verified = ep.verified ?? [];
  const unverified = ep.unverified ?? [];
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "zw-ykw-section", children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", { type: "button", className: "zw-ykw-back", onClick: onBack, children: [
      "\u2190 ",
      returnTab === "sso" ? "\u8FD4\u56DE\u767B\u5F55\u65B9\u5F0F" : "\u8FD4\u56DE\u7AD9\u70B9\u5217\u8868"
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", { children: site.key }),
    site.site && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "zw-ykw-root", children: [
      "origin ",
      site.site.origin,
      " \uFF5C API ",
      site.site.apiUrl ?? "\u2014",
      " \uFF5C \u9650\u6D41 ",
      site.site.rateLimit?.minIntervalMs ?? "?",
      "ms \uFF5C \u9274\u6743 ",
      site.site.auth?.type ?? "\u2014"
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "zw-ykw-root", children: [
      "\u767B\u5F55\u65B9\u5F0F\uFF1A",
      login ?? site.site?.auth?.type ?? "\u6682\u65E0\u8BB0\u5F55",
      login && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
        " \xB7 ",
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { type: "button", className: "zw-ykw-link", onClick: onLogin, children: "\u67E5\u770B\u767B\u5F55\u76EE\u5F55" })
      ] })
    ] }),
    site.wiki && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "zw-ykw-md", children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(MarkdownSafe, { text: site.wiki }) }),
    verified.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "zw-ykw-h3", children: [
        "\u5DF2\u9A8C\u8BC1\u63A5\u53E3\uFF08",
        verified.length,
        "\uFF09"
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("table", { className: "zw-ykw-table", children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("thead", { children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", { children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", { children: "id" }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", { children: "method" }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", { children: "path" }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", { children: "\u7528\u9014" })
        ] }) }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("tbody", { children: verified.map((e) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", { children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", { children: e.id }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", { children: e.method }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", { children: e.path }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", { children: e.purpose ?? "" })
        ] }, e.id)) })
      ] })
    ] }),
    unverified.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "zw-ykw-h3", children: [
        "\u5019\u9009 / \u7591\u4F3C\u5199\uFF08",
        unverified.length,
        "\uFF0C\u4E0D\u8C03\u7528\uFF09"
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("table", { className: "zw-ykw-table", children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("thead", { children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", { children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", { children: "id" }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", { children: "method" }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", { children: "path" }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", { children: "\u539F\u56E0" })
        ] }) }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("tbody", { children: unverified.map((e) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", { children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", { children: e.id }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", { children: e.method }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", { children: e.path }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", { children: e.reason ?? e.suspected ?? "" })
        ] }, e.id)) })
      ] })
    ] }),
    site.reconScripts?.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "zw-ykw-h3", children: [
        "\u5206\u6790\u811A\u672C\uFF08",
        site.reconScripts.length,
        "\uFF09"
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "zw-ykw-root", children: site.reconScripts.join("\u3001") })
    ] }),
    site.hasCrawler && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "zw-ykw-root", children: "crawler.mjs \u2713\uFF08\u53EA\u8BFB\u722C\u866B\uFF09" })
  ] });
}
function EmptyReference({ loaded, error, children }) {
  return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: "zw-ykw-empty", role: "status", children: loaded ? children : error ? "\u52A0\u8F7D\u5931\u8D25\u3002" : "\u6B63\u5728\u52A0\u8F7D\u2026" });
}
function ReferenceDocument({ text, loaded, error, empty }) {
  const article = (0, import_react.useRef)(null);
  const [headings, setHeadings] = (0, import_react.useState)([]);
  (0, import_react.useEffect)(() => {
    setHeadings(Array.from(article.current?.querySelectorAll("h2, h3") ?? []).filter((node) => !node.closest("blockquote") && node.textContent.trim()));
  }, [text]);
  if (!text?.trim()) return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(EmptyReference, { loaded, error, children: empty });
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
    headings.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("details", { className: "zw-ykw-outline", children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("summary", { children: [
        "\u672C\u9875\u76EE\u5F55\uFF08",
        headings.length,
        " \u8282\uFF09"
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("ul", { children: headings.map((node, i) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { "data-level": node.tagName, children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { type: "button", className: "zw-ykw-link", onClick: () => {
        node.tabIndex = -1;
        node.focus({ preventScroll: true });
        node.scrollIntoView({ block: "start" });
      }, children: node.textContent }) }, i)) })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("article", { ref: article, className: "zw-ykw-md zw-ykw-document", children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(MarkdownSafe, { text }, text) })
  ] });
}
function Playbook({ text, loaded, error, onNavigate }) {
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", { className: "zw-ykw-reader", children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", { children: "\u4ECE\u8FD9\u91CC\u5F00\u59CB" }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: "zw-ykw-root", children: "\u6309\u4F60\u8981\u89E3\u51B3\u7684\u95EE\u9898\u9009\u62E9\u5165\u53E3\uFF0C\u6216\u7EE7\u7EED\u9605\u8BFB\u4E0B\u65B9\u7684\u5B8C\u6574\u624B\u518C\u3002" }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "zw-ykw-start", children: [
      ["sites", "\u627E\u4E00\u4E2A\u7AD9\u70B9", "\u6309\u540D\u79F0\u6216\u57DF\u540D\u641C\u7D22\uFF0C\u6253\u5F00\u7AD9\u70B9\u6863\u6848\u3002"],
      ["sso", "\u67E5\u767B\u5F55\u65B9\u5F0F", "\u533A\u5206\u7EDF\u4E00\u8EAB\u4EFD\u8BA4\u8BC1\u548C\u7AD9\u70B9\u72EC\u7ACB\u8D26\u53F7\u3002"],
      ["memory", "\u8BFB\u5386\u53F2\u8BB0\u5F55", "\u56DE\u987E\u8FC7\u53BB\u7684\u89C2\u5BDF\uFF0C\u4E86\u89E3\u7ED3\u8BBA\u7684\u9002\u7528\u8303\u56F4\u3002"]
    ].map(([tab, title, description]) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", { type: "button", onClick: () => onNavigate(tab), children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("strong", { children: [
        title,
        " ",
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { "aria-hidden": "true", children: "\u2197" })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: description })
    ] }, tab)) }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", { children: "\u5B8C\u6574\u624B\u518C" }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ReferenceDocument, { text, loaded, error, empty: "\u6682\u65E0 Playbook \u6587\u6863\u3002" })
  ] });
}
var LOGIN_NAMES = /* @__PURE__ */ new Map([
  ["zjuam-form", "\u6D59\u5927\u7EDF\u4E00\u8EAB\u4EFD\u8BA4\u8BC1 \xB7 CAS \u8868\u5355"],
  ["zjuam-cas-oauth2", "\u6D59\u5927\u7EDF\u4E00\u8EAB\u4EFD\u8BA4\u8BC1 \xB7 OAuth 2.0"],
  ["identity-keycloak", "\u6D59\u5927\u7EDF\u4E00\u8EAB\u4EFD\u8BA4\u8BC1 \xB7 Keycloak"]
]);
var providerName = (id, family) => LOGIN_NAMES.get(id) || family.name || family.idp || id;
function loginForSite(sso, key) {
  const groups = Object.entries(sso?.families ?? {}).filter(([, family]) => family.members?.includes(key));
  if (groups.length) return groups.map(([id, family]) => providerName(id, family)).join(" / ");
  return sso?.independent?.[key]?.auth ? "\u7AD9\u70B9\u72EC\u7ACB\u8D26\u53F7" : null;
}
function SsoView({ sso, loaded, error, entries, onOpenSite }) {
  const families = Object.entries(sso?.families ?? {});
  const independent = Object.entries(sso?.independent ?? {}).filter(([, item]) => item?.auth);
  const names = new Map(entries.map(({ key, title }) => [key, title]));
  const member = (key) => names.has(key) ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { type: "button", className: "zw-ykw-link", onClick: () => onOpenSite(key), children: names.get(key) }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: SITE_NAMES.get(key) || key });
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", { className: "zw-ykw-reader", children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", { children: "\u7AD9\u70B9\u767B\u5F55\u65B9\u5F0F" }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: "zw-ykw-root", children: "\u6309\u767B\u5F55\u670D\u52A1\u67E5\u770B\u7AD9\u70B9\u3002\u53EF\u70B9\u51FB\u7684\u7AD9\u70B9\u6709\u5BF9\u5E94\u6863\u6848\uFF1B\u8FD9\u91CC\u53EA\u5C55\u793A\u5DF2\u6709\u8BB0\u5F55\uFF0C\u4E0D\u53D1\u8D77\u767B\u5F55\u3002" }),
    !families.length && !independent.length && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(EmptyReference, { loaded, error, children: "\u6682\u65E0\u767B\u5F55\u8BB0\u5F55\u3002" }),
    families.map(([id, family]) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "zw-ykw-provider", children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", { children: providerName(id, family) }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: "zw-ykw-root", children: [family.idp, (family.members?.length ?? 0) + " \u4E2A\u7AD9\u70B9"].filter(Boolean).join(" \xB7 ") }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("ul", { children: (family.members ?? []).map((key) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: member(key) }, key)) }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("details", { className: "zw-ykw-outline", children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("summary", { children: "\u6280\u672F\u53C2\u8003" }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { className: "zw-ykw-root", children: [
          id,
          family.credentialKey && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
            " \xB7 \u51ED\u636E\u952E\uFF1A",
            family.credentialKey
          ] })
        ] }),
        family.evidence && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: "zw-ykw-root", children: family.evidence })
      ] })
    ] }, id)),
    independent.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "zw-ykw-provider", children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", { children: "\u7AD9\u70B9\u72EC\u7ACB\u8D26\u53F7" }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("ul", { children: independent.map(([key]) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: member(key) }, key)) })
    ] })
  ] });
}
function ScriptsView({ scripts = [], loaded, error }) {
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", { className: "zw-ykw-reader", children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", { children: "\u811A\u672C\u6E05\u5355" }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: "zw-ykw-root", children: "\u8BB0\u5FC6\u6839\u4E0B scripts/ \u4E2D\u7684\u5171\u4EAB\u811A\u672C\u3002\u6B64\u5904\u53EA\u663E\u793A\u6E05\u5355\uFF0C\u4E0D\u8FD0\u884C\u811A\u672C\u3002" }),
    !scripts.length ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(EmptyReference, { loaded, error, children: "\u6682\u65E0\u5171\u4EAB\u811A\u672C\u3002\u7AD9\u70B9\u4E13\u7528\u811A\u672C\u53EF\u5728\u5BF9\u5E94\u7AD9\u70B9\u6863\u6848\u4E2D\u67E5\u770B\u3002" }) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("table", { className: "zw-ykw-table zw-ykw-inventory", children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("thead", { children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", { children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", { scope: "col", children: "\u811A\u672C" }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", { scope: "col", children: "\u7528\u9014" })
      ] }) }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("tbody", { children: scripts.map((item) => {
        const name2 = typeof item === "string" ? item : item.name;
        return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", { children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", { children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", { children: name2 }) }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", { children: item.purpose || "\u672A\u8BB0\u5F55" })
        ] }, name2);
      }) })
    ] })
  ] });
}
return module.exports;}});
