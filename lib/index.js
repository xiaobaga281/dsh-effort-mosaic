/**
 * dsh-effort-mosaic — 宿主半边（版式设置的跨上下文通道）
 *
 * 客户端（`lib/client.js`）负责绘制与交互；这里只加一条很小的 HTTP 路由：
 *
 *   GET  /effort-mosaic/settings   → 当前这份版式设置（JSON）
 *   POST /effort-mosaic/settings   → 合并一份补丁（JSON），返回合并后的整份
 *
 * 写请求只接受同源、JSON、并带自定义头的调用：跨站页面无法在不触发
 * CORS 预检的情况下伪造这种请求；GET 只读，仍保留给两个上下文拉取设置。
 *
 * 为什么需要它：对话里的轨道和「插件详情页」里的配置面板不是同一个运行时上下文，
 * 它们连 localStorage 都不共享 —— 面板里改成「圆形」只会落在面板自己那份存储里，
 * 轨道读到的永远是空，于是永远按默认形状画。两边都唯一能共同访问的是宿主进程，
 * 所以设置以宿主内存 + 这条路由作为共同事实：面板 POST，轨道 GET。
 *
 * 落盘优先写入 `$DSH_HOME/plugin-data/dsh-effort-mosaic/settings.json`（脱离插件包目录，
 * 升级插件不丢配置，并自动迁移旧版 `lib/.settings.json`）；无 DSH 目录时回退到插件旁 `.settings.json`。
 *
 * @module dsh-effort-mosaic
 */

import { mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** 版式设置的字段白名单与值域校验 —— 客户端不维护副本，宿主这里是唯一来源。 */
const ENUMS = {
  railStyle: new Set(["mosaic", "codex", "harness"]),
  mosaicForm: new Set(["classic", "wave"]),
  tintMode: new Set(["accent", "custom"]),
  knobShape: new Set(["circle", "disc", "rounded", "pill", "blade"]),
  knobFill: new Set(["white", "tinted", "accent", "frosted"]),
  burstStyle: new Set(["ripple", "scan", "shatter", "pulse"]),
  scatterMode: new Set(["off", "top", "all"]),
  scatterStyle: new Set(["spray", "drift", "fall", "tide"]),
  harnessNoteStyle: new Set(["off", "notes", "starlight", "energy", "ocean", "sakura", "playful", "custom"]),
};

const BOOLS = new Set(["dragMotion", "glassMaterial", "harnessNotes"]);
const HEX_FIELDS = new Set(["accent", "tintColor"]);
const TEXT_FIELDS = new Set(["harnessNoteCustom"]);
const RANGES = {
  knobSize: [30, 34, true],
  burstIntensity: [0.4, 1.8, false],
  burstSpeed: [0.6, 1.4, false],
  scatterAmount: [0.4, 2.4, false],
};

const FIELDS = [
  "railStyle", "mosaicForm", "dragMotion", "glassMaterial", "accent", "tintMode", "tintColor",
  "knobShape", "knobSize", "knobFill", "burstIntensity", "burstSpeed", "burstStyle",
  "scatterMode", "scatterAmount", "scatterStyle", "harnessNotes", "harnessNoteStyle", "harnessNoteCustom",
];

/** 路由路径。 */
const SETTINGS_PATH = "/effort-mosaic/settings";

/** 写请求必须带的头；自定义头会迫使跨站请求先走 CORS 预检。 */
const WRITE_HEADER = "x-dsh-effort-mosaic";

/** 旧版落盘位置（插件包目录内），仅作兼容迁移和无 DSH 目录时的回退。 */
const LEGACY_FILE = fileURLToPath(new URL("./.settings.json", import.meta.url));

/**
 * 落盘位置优先放在插件安装目录之外（`$DSH_HOME/plugin-data/dsh-effort-mosaic/settings.json`），
 * 避免 DSH 通过 `dsh plugin` 更新/重装插件包时覆盖包目录导致外观设置丢失；
 * 仅在本地开发目录且未设置 `DSH_HOME` 时回退到插件旁的 `.settings.json`。
 */
function resolveSettingsFile() {
  const envHome = typeof process !== "undefined" && process.env && typeof process.env.DSH_HOME === "string"
    ? process.env.DSH_HOME.trim()
    : "";
  if (envHome) {
    return join(resolve(envHome), "plugin-data", "dsh-effort-mosaic", "settings.json");
  }
  /* 识别 DSH 标准安装路径：`<dshHome>/profiles/<profile>/node_modules/dsh-effort-mosaic/lib/` */
  let cur = dirname(LEGACY_FILE);
  for (let i = 0; i < 8; i += 1) {
    const parent = dirname(cur);
    if (parent === cur) break;
    if (cur.endsWith("/profiles") || cur.endsWith("\\profiles")) {
      return join(parent, "plugin-data", "dsh-effort-mosaic", "settings.json");
    }
    cur = parent;
  }
  return LEGACY_FILE;
}

const SETTINGS_FILE = resolveSettingsFile();

/** 宿主内存里的那份设置（null = 还没有人写过）。 */
let shared = load();

function readJsonFile(file) {
  try {
    const raw = readFileSync(file, "utf8");
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const clean = pick(parsed);
    return Object.keys(clean).length ? clean : null;
  } catch {
    return null;
  }
}

function load() {
  const primary = readJsonFile(SETTINGS_FILE);
  if (primary) return primary;
  if (SETTINGS_FILE !== LEGACY_FILE) {
    const migrated = readJsonFile(LEGACY_FILE);
    if (migrated) {
      save(migrated);
      return migrated;
    }
  }
  return null;
}

function save(value) {
  const text = JSON.stringify(value);
  try {
    mkdirSync(dirname(SETTINGS_FILE), { recursive: true });
  } catch { /* 目录已存在或无权限 */ }
  /* 先写临时文件再 rename：进程在写的中途退出时，不会留下半截 JSON。
     Windows 上 rename 覆盖目标可能被占用，失败就退回直接写。 */
  const temporary = SETTINGS_FILE + ".tmp";
  try {
    writeFileSync(temporary, text);
    renameSync(temporary, SETTINGS_FILE);
  } catch {
    try { writeFileSync(SETTINGS_FILE, text); } catch { /* 没权限：内存态继续生效 */ }
    try { unlinkSync(temporary); } catch { /* 临时文件不存在或被占用：忽略 */ }
  }
}

function normalizeHex(value) {
  if (typeof value !== "string") return null;
  let s = value.trim().replace(/^#/, "");
  if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
  if (!/^[0-9a-fA-F]{6}$/.test(s)) return null;
  return "#" + s.toUpperCase();
}

/** 只保留白名单字段，并校验枚举、布尔、色值与数值范围。 */
function pick(source) {
  const out = {};
  if (!source || typeof source !== "object" || Array.isArray(source)) return out;
  for (const key of FIELDS) {
    if (!Object.prototype.hasOwnProperty.call(source, key)) continue;
    const val = source[key];
    if (Object.prototype.hasOwnProperty.call(ENUMS, key)) {
      if (typeof val === "string" && ENUMS[key].has(val)) out[key] = val;
      continue;
    }
    if (BOOLS.has(key)) {
      if (typeof val === "boolean") out[key] = val;
      continue;
    }
    if (HEX_FIELDS.has(key)) {
      const hex = normalizeHex(val);
      if (hex) out[key] = hex;
      continue;
    }
    if (TEXT_FIELDS.has(key)) {
      if (typeof val === "string") {
        out[key] = val.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 32);
      }
      continue;
    }
    if (Object.prototype.hasOwnProperty.call(RANGES, key)) {
      const n = typeof val === "number" ? val : parseFloat(val);
      if (!Number.isFinite(n)) continue;
      const [lo, hi, round] = RANGES[key];
      const clamped = n < lo ? lo : n > hi ? hi : n;
      out[key] = round ? Math.round(clamped) : clamped;
    }
  }
  return out;
}

/**
 * 读完请求体（限制大小，避免一条坏请求把宿主拖住）。
 * 超限时立刻丢掉后续数据并返回 null，调用方据此回 413；
 * 不把半截请求体当成合法 JSON 继续解析。
 */
function readBody(req, limit = 64 * 1024) {
  return new Promise((resolve) => {
    let size = 0;
    let tooLarge = false;
    let done = false;
    const chunks = [];
    function finish(value) {
      if (done) return;
      done = true;
      resolve(value);
    }
    req.on("data", (chunk) => {
      if (tooLarge || done) return;
      size += chunk.length;
      if (size > limit) {
        tooLarge = true;
        chunks.length = 0;
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => finish(tooLarge ? null : Buffer.concat(chunks).toString("utf8")));
    req.on("error", () => finish(null));
    req.on("aborted", () => finish(null));
  });
}

function sendJson(res, status, value) {
  try {
    res.statusCode = status;
    res.setHeader("content-type", "application/json; charset=utf-8");
    res.setHeader("cache-control", "no-store");
    res.setHeader("x-content-type-options", "nosniff");
    res.end(JSON.stringify(value));
  } catch {
    /* 连接已断：忽略 */
  }
}

function headerOf(req, name) {
  const headers = req && req.headers;
  if (!headers) return "";
  const value = headers[name];
  if (Array.isArray(value)) return value.length ? String(value[0]) : "";
  return value === undefined || value === null ? "" : String(value);
}

function hostOf(req) {
  /* HTTP/1.1 用 host；HTTP/2 的 authority 是 :authority。 */
  return headerOf(req, "host") || headerOf(req, ":authority");
}

/**
 * 允许无 Origin 的 GET / 本机调用（curl、宿主内部转调），但只要浏览器带了
 * Origin 或 Sec-Fetch-Site，就必须是同一来源。这样跨站页面即使能发请求，
 * 也不能把 POST 当普通表单或 text/plain 简单请求打进来。
 */
function requestOriginAllowed(req) {
  const site = headerOf(req, "sec-fetch-site").toLowerCase();
  if (site && site !== "same-origin" && site !== "none") return false;

  const origin = headerOf(req, "origin");
  if (!origin) return true;
  if (origin === "null") return false;

  try {
    const parsed = new URL(origin);
    return parsed.host.toLowerCase() === hostOf(req).toLowerCase();
  } catch {
    return false;
  }
}

/** POST 专用校验：同源 + 自定义头 + application/json。 */
function writeRequestAllowed(req, res) {
  if (!requestOriginAllowed(req)) {
    sendJson(res, 403, { error: "cross-origin write blocked" });
    return false;
  }
  if (headerOf(req, WRITE_HEADER) !== "1") {
    sendJson(res, 403, { error: "missing write header" });
    return false;
  }
  const contentType = headerOf(req, "content-type").split(";")[0].trim().toLowerCase();
  if (contentType !== "application/json") {
    sendJson(res, 415, { error: "application/json required" });
    return false;
  }
  return true;
}

/**
 * 插件体：注册那条路由。
 *
 * @param ctx - cordis 上下文。
 */
export function apply(ctx) {
  try {
    if (!ctx || typeof ctx.inject !== "function") return;
    ctx.inject(["webServer"], (child) => {
      child.effect(() => child.webServer.register({
        kind: "exact",
        path: SETTINGS_PATH,
        handler: async (req, res) => {
          if (req.method === "GET") {
            if (!requestOriginAllowed(req)) {
              sendJson(res, 403, { error: "cross-origin read blocked" });
              return;
            }
            sendJson(res, 200, shared || {});
            return;
          }
          if (req.method !== "POST") {
            res.statusCode = 405;
            res.setHeader("allow", "GET, POST");
            res.end();
            return;
          }
          if (!writeRequestAllowed(req, res)) return;
          const raw = await readBody(req);
          if (raw === null) {
            sendJson(res, 413, { error: "request body too large" });
            return;
          }
          let parsed;
          try {
            parsed = JSON.parse(raw || "{}");
          } catch {
            sendJson(res, 400, { error: "invalid json" });
            return;
          }
          if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
            sendJson(res, 400, { error: "json object required" });
            return;
          }
          const patch = pick(parsed);
          if (Object.keys(patch).length > 0) {
            shared = Object.assign({}, shared || {}, patch);
            save(shared);
          }
          sendJson(res, 200, shared || {});
        },
      }));
    });
  } catch {
    /* 没有 webServer 的组合：客户端退回 localStorage，插件照常工作 */
  }
}
