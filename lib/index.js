/**
 * dsh-effort-mosaic — 宿主半边
 *
 * 提供 GET / POST /effort-mosaic/settings，让对话轨道与插件详情页配置面板共享同一份版式设置。
 * 落盘优先 $DSH_HOME/plugin-data/dsh-effort-mosaic/settings.json，并兼容迁移旧版 lib/.settings.json；
 * 无 DSH_HOME 且不在 profiles 安装目录时回退到 lib/.settings.json。
 * POST 必须同源 + application/json + 自定义头 x-dsh-effort-mosaic: 1（防跨站伪造）。
 */
import { mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/* 宿主设置接口的字段白名单与值域校验 */
const ENUMS = {
  railStyle: new Set(["mosaic", "codex", "harness"]),
  mosaicForm: new Set(["classic", "wave"]),
  codexForm: new Set(["classic", "mobius"]),
  codexMorphFeel: new Set(["flow", "spiral", "snap"]),
  codexMobiusBg: new Set(["classic", "nebula", "astrolabe"]),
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

const FIELDS = [...Object.keys(ENUMS), ...BOOLS, ...HEX_FIELDS, ...TEXT_FIELDS, ...Object.keys(RANGES)];

const SETTINGS_PATH = "/effort-mosaic/settings";

const WRITE_HEADER = "x-dsh-effort-mosaic";

const LEGACY_FILE = fileURLToPath(new URL("./.settings.json", import.meta.url));

/* 落盘路径解析 */
function resolveSettingsFile() {
  const envHome = typeof process !== "undefined" && process.env && typeof process.env.DSH_HOME === "string"
    ? process.env.DSH_HOME.trim()
    : "";
  if (envHome) {
    return join(resolve(envHome), "plugin-data", "dsh-effort-mosaic", "settings.json");
  }
  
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

let shared = load();

/* 读写与字段清洗 */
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
  const temporary = SETTINGS_FILE + ".tmp";
  try {
    mkdirSync(dirname(SETTINGS_FILE), { recursive: true });
    writeFileSync(temporary, JSON.stringify(value));
    renameSync(temporary, SETTINGS_FILE);
    return true;
  } catch {
    try { unlinkSync(temporary); } catch {  }
    return false;
  }
}

function normalizeHex(value) {
  if (typeof value !== "string") return null;
  let s = value.trim().replace(/^#/, "");
  if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
  if (!/^[0-9a-fA-F]{6}$/.test(s)) return null;
  return "#" + s.toUpperCase();
}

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

/* HTTP 工具：请求体（64 KiB 上限）、JSON 响应、同源校验 */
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
  
  return headerOf(req, "host") || headerOf(req, ":authority");
}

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

/* 注册宿主路由 */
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
            const next = Object.assign({}, shared || {}, patch);
            if (!save(next)) {
              sendJson(res, 500, { error: "settings write failed" });
              return;
            }
            shared = next;
          }
          sendJson(res, 200, shared || {});
        },
      }));
    });
  } catch {
    
  }
}
