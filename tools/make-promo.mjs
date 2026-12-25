/**
 * 生成 README 的四张宣传图。用的是 lib/client.js 导出的**真实 CSS**、真实调色板、
 * 真实散射公式和当前版本的端点形变量；图里的轨道就是插件运行时的同一套几何，
 * 不是另画一张示意图。
 *
 *   node tools/make-promo.mjs
 *   # 再用浏览器无头截图（Edge / Chrome 都可以）：
 *   msedge --headless=new --force-device-scale-factor=1.5 --window-size=1200,630 \
 *          --screenshot=docs/rails-hud.png   file:///<temp>/dsh-effort-mosaic-promo/rails.html
 *   msedge --headless=new --force-device-scale-factor=1.5 --window-size=1200,630 \
 *          --screenshot=docs/accent-hud.png  file:///<temp>/dsh-effort-mosaic-promo/accent.html
 *   msedge --headless=new --force-device-scale-factor=1.5 --window-size=1200,630 \
 *          --screenshot=docs/drag-hud.png    file:///<temp>/dsh-effort-mosaic-promo/drag.html
 *   msedge --headless=new --force-device-scale-factor=1.5 --window-size=1200,630 \
 *          --screenshot=docs/shapes-hud.png  file:///<temp>/dsh-effort-mosaic-promo/shapes.html
 *
 * 四张图分别讲：三套风格同屏 / 换强调色后的流转 / 拖拽形变 / 滑块与玻璃。
 * 编排风格的节点光链与甩浪是 Canvas 逐帧绘制的，所以这张图把 lib/client.js 原样内联进页面，
 * 用同一套测试桩拿到 `__internals.createHarnessEngine` 跑真引擎——截图截到的就是运行时那一帧。
 */
import { pathToFileURL } from "node:url";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// 宣传页只调用纯函数与 Canvas 引擎，无需挂载 React 组件。
function promoRequire(name) {
  if (name === "react") return { createElement: () => null };
  if (name === "react-dom") return {};
  throw new Error(name);
}
let captured;
globalThis.window = { __ModuleLoader__: { load(m) { captured = m; } } };
globalThis.__DEM_TEST_HOOK__ = true;
await import(pathToFileURL("./lib/client.js").href);
const I = captured.factory(promoRequire).__internals;

const CSS = I.CSS;
const DEFAULT_ACCENT = "#4A84FF";

/** 端点形变的 CSS 变量；和 `writeDeform()` 同名同值，静态图直接落最终帧。 */
function deformVars(o, fillW) {
  const d = o.deform;
  if (!d) return [];
  return [
    "--dem-knob-sx:" + (d.knobSx ?? 1),
    "--dem-knob-sy:" + (d.knobSy ?? 1),
    "--dem-rail-sx:" + (d.railSx ?? 1),
    "--dem-rail-sy:" + (d.railSy ?? 1),
    "--dem-rail-skew:" + (d.railSkewX ?? 0) + "deg",
    /* 色带 / 粒子层和旋钮共用这份垂直高度：横向拉伸时滑块会被压扁，
       这里取两者较小值，色带不会从滑块上下露出来。 */
    "--dem-fill-sy:" + Math.min(d.knobSy ?? 1, d.railSy ?? 1).toFixed(4),
    "--dem-rail-origin-x:" + fillW.toFixed(2) + "px",
    "--dem-rail-base-origin:" + fillW.toFixed(2) + "px",
  ];
}

/* 稳定伪随机：同一格每次生成的抖动量一致，图可复现 */
function rnd(a, b) {
  const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return v - Math.floor(v);
}

/** 一格一格的马赛克；scatter=true 时按真实 scatterPose 把方块甩出去。 */
function cellsHtml(fillW, opts) {
  const o = opts || {};
  const amount = o.amount || 1.6;
  const cols = Math.ceil(fillW / 5);
  let out = "";
  for (let gy = 0; gy < 6; gy += 1) {
    for (let gx = 0; gx < cols; gx += 1) {
      const gx0 = gx * 5;
      const gy0 = gy * 5;
      if (gx0 > fillW - 1) continue;
      const esc = rnd(gx + 1, gy + 3);
      const dir = rnd(gx + 9, gy + 11) < 0.5 ? -1 : 1;
      const jit = 0.45 + rnd(gx + 5, gy + 7) * 0.55;
      let x = gx0;
      let y = gy0;
      let op = 1;
      let scale = 1;
      if (o.scatter) {
        const dEdge = 1 - gx0 / fillW;
        const sc = dEdge <= 0.2 ? 0 : Math.pow((dEdge - 0.2) / 0.8, 1.1);
        if (sc > 0 && esc < 0.03 + 0.72 * sc) {
          const life = rnd(gx + 13, gy + 17);
          const pose = I.scatterPose("spray", sc, life, { gx: gx0, gy: gy0, dir, jit, esc }, amount, 0);
          y = gy0 + pose.dy;
          /* 与真机一致：spray 的纵向位移夹回 30px 带内，否则最上/最下一行会被推出
             胶囊轮廓，轨道上边界出现阶梯缺口。 */
          const cellSpan = 5 * pose.scale;
          y = Math.min(Math.max(y, 0), 30 - cellSpan);
          scale = pose.scale;
          op = 0.74 + 0.26 * pose.opMul;
          x = gx0 - (esc - 0.5) * 12 * sc;
        }
      }
      /* 与真机同一条左端渐隐：x / 0.18w，避免出现一条发白的硬边 */
      op *= Math.min(1, Math.max(0, x) / (0.18 * fillW));
      if (x < 0) op *= Math.max(0, 1 + x / 2);
      const size = (5 * scale).toFixed(2);
      out += '<i class="dem-cell" style="width:' + size + "px;height:" + size
        + "px;opacity:" + op.toFixed(2)
        + ";transform:translate3d(" + x.toFixed(2) + "px," + y.toFixed(2) + "px,0);background:"
        + I.cellColor(gx0, fillW) + '"></i>';
    }
  }
  return out;
}

/** 轨道几何：圆 / 超椭圆到圆心竖切，其余铺到滑块右缘。 */
function geomOf(o) {
  const knobW = I.knobWidthOf({ knobShape: o.shape, knobSize: o.size });
  const travel = Math.max(0, o.width - knobW);
  const cx = knobW / 2 + travel * o.pct;
  const solidRound = o.shape === "circle" || o.shape === "disc";
  return {
    knobW, travel, cx,
    fillW: solidRound ? cx : cx + knobW / 2,
    mosaicW: cx + knobW / 2,
    tailRadius: solidRound ? 0 : o.shape === "rounded" ? Math.round(o.size * 0.06)
      : Math.min(knobW, o.size) / 2,
    cutX: o.shape === "blade" ? Math.max(0, cx - knobW / 2 + 1) : Math.max(0, cx - 8),
    tailInset: o.shape === "blade" ? knobW - 1 : knobW / 2 + 8,
  };
}

/** 三套风格共用的轨道变量（强调色可换）。 */
function baseVars(o, pal, g) {
  return [
    "--dem-accent:" + pal.accent,
    "--dem-c1:" + pal.stops[0], "--dem-c2:" + pal.stops[1],
    "--dem-c3:" + pal.stops[2], "--dem-c4:" + pal.stops[3],
    "--dem-accent-rgb:" + pal.rgb.join(","),
    "--dem-knob-size:" + o.size + "px",
    "--dem-knob-w:" + g.knobW + "px",
    "--dem-knob-r:" + (g.knobW / 2) + "px",
    "--dem-knob-x:" + g.cx.toFixed(2) + "px",
    "--dem-knob-radius:" + I.knobRadiusOf({ knobShape: o.shape, knobSize: o.size }),
    "--dem-knob-fill:" + I.knobSurfaceOf({ knobShape: o.shape, knobFill: o.knobFill || "white" }, pal),
    "--dem-fill-h:30px",
    "--dem-band-inset:0px",
    "--dem-fill-tail-radius:" + g.tailRadius + "px",
    "--dem-track-radius:" + I.trackRadiusOf({ knobShape: o.shape, knobSize: o.size }),
    "--dem-fill-tail-x:" + g.cutX.toFixed(2) + "px",
    "--dem-knob-tail-inset:" + g.tailInset + "px",
    "--dem-slot-bg:rgba(255,255,255,.10)",
    "--dem-rail-origin-x:" + g.mosaicW.toFixed(2) + "px",
    "--dem-rail-base-origin:" + g.mosaicW.toFixed(2) + "px",
  ];
}

/** 马赛克轨道。 */
function track(opts) {
  const o = Object.assign({ width: 1040, pct: 1, shape: "circle", size: 34, scatter: false, accent: DEFAULT_ACCENT }, opts);
  const pal = I.paletteOf(o.accent);
  const g = geomOf(o);
  const vars = baseVars(o, pal, g).concat(deformVars(o, g.mosaicW)).join(";");
  const dragAttr = o.deform ? ' data-dragging="1" data-measured="1"' : "";
  const burstAttr = o.burst ? ' data-burst="1" data-halo="1" data-burst-style="scan"' : "";
  const glassAttr = o.glass === false ? ' data-glass="0"' : ' data-glass="1"';
  return '<div class="stage-vars" style="' + vars + '"><div class="dem-track" data-rail="mosaic" data-knob-shape="' + o.shape + '"' + glassAttr + dragAttr + burstAttr + ' style="width:' + o.width + 'px;--dem-track-radius:' + I.trackRadiusOf({ knobShape: o.shape, knobSize: o.size }) + '">'
    + '<div class="dem-fill" style="width:' + g.fillW.toFixed(2) + 'px"></div>'
    + '<div class="dem-mosaic-clip"><div class="dem-mosaic" style="width:' + g.mosaicW.toFixed(2) + 'px">'
    + cellsHtml(g.mosaicW, { scatter: o.scatter })
    + "</div></div>"
    + '<div class="dem-knob" style="left:' + g.cx.toFixed(2) + 'px"></div>'
    + "</div></div>";
}

/** 霓虹的双层视差星尘：数量、类名与变量名和真机 `CODEX_DUST` 一致。 */
function neonDustHtml() {
  let out = "";
  for (let i = 0; i < 16; i += 1) {
    const dur = 3.6 + 2.4 * rnd(i, 7);
    out += '<i class="dem-codex-star--micro" style="--y:' + (14 + 72 * rnd(i, 23)).toFixed(1)
      + "%;--sz:" + (0.85 + 0.50 * rnd(i, 12)).toFixed(2)
      + "px;--dur:" + dur.toFixed(2)
      + "s;--delay:" + (-dur * rnd(i, 5)).toFixed(2)
      + "s;--tw:" + (2.0 + 2.2 * rnd(i, 11)).toFixed(2)
      + "s;--td:" + (-3.0 * rnd(i, 13)).toFixed(2) + 's"></i>';
  }
  for (let j = 0; j < 8; j += 1) {
    const dur = 2.3 + 1.6 * rnd(j + 40, 7);
    out += '<i class="dem-codex-star--spark" style="--y:' + (18 + 64 * rnd(j + 40, 23)).toFixed(1)
      + "%;--sz:" + (1.35 + 0.55 * rnd(j + 40, 12)).toFixed(2)
      + "px;--dur:" + dur.toFixed(2)
      + "s;--delay:" + (-dur * rnd(j + 40, 5)).toFixed(2)
      + "s;--tw:" + (1.7 + 1.6 * rnd(j + 40, 11)).toFixed(2)
      + "s;--td:" + (-2.5 * rnd(j + 40, 13)).toFixed(2) + 's"></i>';
  }
  return out;
}

/** 霓虹轨道：真实 CSS + 真实四云极光；最高档静态展开成擦除完成态。 */
function neonTrack(opts) {
  const o = Object.assign({ width: 1040, pct: 1, size: 34, dust: true, accent: DEFAULT_ACCENT }, opts);
  const pal = I.paletteOf(o.accent);
  const g = geomOf(Object.assign({ shape: "circle" }, o));
  const nm = I.neonMeshVarsOf(o.accent);
  const vars = baseVars(o, pal, g).concat([
    "--dem-neon-gradient:" + I.neonGradientOf(o.accent),
    "--dem-neon-b1:" + nm.b1, "--dem-neon-b2:" + nm.b2,
    "--dem-neon-w1:" + nm.w1, "--dem-neon-w2:" + nm.w2,
    "--dem-neon-l1:" + nm.l1, "--dem-neon-l2:" + nm.l2,
    "--dem-neon-v1:" + nm.v1, "--dem-neon-v2:" + nm.v2,
    "--dem-neon-speed:1",
  ], deformVars(o, g.fillW)).join(";");
  const max = o.pct >= 1 ? "1" : "0";
  const dragAttr = o.deform ? ' data-dragging="1" data-measured="1"' : "";
  return '<div class="stage-vars" style="' + vars + '">'
    + '<div class="dem-track" data-rail="codex" data-knob-shape="circle" data-max="' + max
    + '" data-measured="1" data-burst="0" data-burst-style="scan"' + dragAttr + ' style="width:' + o.width + 'px;--dem-track-radius:' + I.trackRadiusOf({ knobShape: "circle", knobSize: o.size }) + '">'
    + '<div class="dem-fill" style="width:' + g.fillW.toFixed(2) + 'px">'
    + '<div class="dem-codex"><div class="dem-codex-grad"></div>'
    + '<div class="dem-codex-mesh dem-codex-mesh--violet"></div>'
    + '<div class="dem-codex-mesh dem-codex-mesh--blue"></div>'
    + '<div class="dem-codex-mesh dem-codex-mesh--lavender"></div>'
    + '<div class="dem-codex-mesh dem-codex-mesh--white"></div>'
    + (o.dust === false ? "" : '<div class="dem-codex-dust">' + neonDustHtml() + "</div>")
    + '<div class="dem-codex-wipe" data-run="static"></div>'
    + '</div></div>'
    + '<div class="dem-knob" style="--dem-knob-x:' + g.cx.toFixed(2) + 'px"></div>'
    + "</div></div>";
}

/** 编排轨道：真实 CSS 的实底 + 波幕底色；节点光链与甩浪由页面里的真引擎逐帧画出来。 */
function harnessTrack(opts) {
  const o = Object.assign({ width: 1040, pct: 1, size: 34, accent: DEFAULT_ACCENT }, opts);
  const pal = I.paletteOf(o.accent);
  const g = geomOf(Object.assign({ shape: "circle" }, o));
  const hc = I.harnessColorsOf(o.accent);
  const vars = baseVars(o, pal, g).concat([
    "--dem-harness-deep:" + hc.deepStr,
    "--dem-harness-mid:" + hc.midStr,
    "--dem-harness-bright:" + hc.brightStr,
    "--dem-neon-speed:1",
  ], deformVars(o, g.fillW)).join(";");
  const max = o.pct >= 1 ? "1" : "0";
  return '<div class="stage-vars" style="' + vars + '">'
    + '<div class="dem-track" data-rail="harness" data-knob-shape="circle" data-max="' + max
    + '" data-measured="1" data-burst="0" data-promo-lv="' + o.pct + '" data-promo-top="' + max
    + '" style="width:' + o.width + 'px;--dem-track-radius:' + I.trackRadiusOf({ knobShape: "circle", knobSize: o.size }) + '">'
    + '<div class="dem-fill" style="width:' + g.fillW.toFixed(2) + 'px">'
    + '<div class="dem-harness-flow"></div>'
    + "</div>"
    + '<div class="dem-harness-layer" aria-hidden="true"><canvas class="dem-harness-canvas"></canvas></div>'
    + '<div class="dem-knob" style="--dem-knob-x:' + g.cx.toFixed(2) + 'px"></div>'
    + "</div></div>";
}

/** 页面里跑真引擎：把 lib/client.js 原样内联，用同一套桩拿到 __internals，再逐条挂引擎。 */
const CLIENT_SRC = fs.readFileSync("./lib/client.js", "utf8").replace(/<\/script/gi, "<\\/script");
const HARNESS_BOOT = '<script>window.__DEM_TEST_HOOK__ = true;'
  + 'window.__ModuleLoader__ = { load: function (m) { window.__DEM_MOD = m; } };</script>'
  + "<script>" + CLIENT_SRC + "</script>"
  + "<script>(function () {"
  + "var I = window.__DEM_MOD.factory(" + promoRequire.toString() + ").__internals;"
  + "Array.prototype.forEach.call(document.querySelectorAll(\".dem-track[data-rail='harness']\"), function (track) {"
  + " var canvas = track.querySelector('.dem-harness-canvas');"
  + " var knob = track.querySelector('.dem-knob');"
  + " if (!canvas || !knob) return;"
  + " var lv = parseFloat(track.getAttribute('data-promo-lv') || '1');"
  + " var top = track.getAttribute('data-promo-top') === '1';"
  + " var engine = I.createHarnessEngine({"
  + "  canvas: canvas, trackEl: track,"
  + "  lvRef: { current: lv }, topRef: { current: top }, draggingRef: { current: false },"
  + "  geomRef: function () {"
  + "   var t = track.getBoundingClientRect();"
  + "   var k = knob.getBoundingClientRect();"
  + "   return { left: k.left - t.left, right: k.right - t.left };"
  + "  },"
  + "  countRef: { current: 4 }, defaultIndexRef: { current: 1 }, activeMarkRef: { current: -1 }"
  + " });"
  + " if (top) window.setTimeout(function () { engine.triggerBurst(); }, 2300);"
  + "});"
  + "})();</script>";

/** 换色图里那一排角色色：深底 / 主色 / 邻色 / 高光，全部来自真实派生函数。 */
function roleChipsHtml(accent) {
  const nm = I.neonMeshVarsOf(accent);
  return ["v1", "b1", "l1", "w1"].map(function (k) {
    return '<i style="background:rgb(' + nm[k] + ')"></i>';
  }).join("");
}

const shapeDefs = [
  ["circle", "默认", "超椭圆 · 15px"],
  ["disc", "圆形", "正圆 · 999px"],
  ["rounded", "方", "6% 圆角 · 2px"],
  ["pill", "胶囊", "短边一半 · 15px"],
  ["blade", "细棒", "6.3px"],
];

let logoHtml = "";
for (let i = 0; i < 9; i += 1) logoHtml += '<i style="opacity:' + (i === 4 ? 1 : 0.42) + '"></i>';

const COMMON = `
*{box-sizing:border-box}
html,body{margin:0;padding:0;background:#07090e}
body{width:1200px;height:630px;overflow:hidden;color:#eef3ff;
  font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;
  -webkit-font-smoothing:antialiased;text-rendering:geometricPrecision}
.promo{position:relative;width:1200px;height:630px;overflow:hidden;
  background:
    radial-gradient(920px 520px at 78% 6%, rgba(74,132,255,.15), rgba(74,132,255,0) 70%),
    radial-gradient(660px 380px at 4% 102%, rgba(74,132,255,.07), rgba(74,132,255,0) 72%),
    linear-gradient(180deg,#0b1019 0%,#07090e 58%,#05070b 100%)}
.brand{position:absolute;left:64px;top:44px;display:flex;align-items:center;gap:11px;
  font-size:13px;letter-spacing:.02em;color:#d8e4ff;font-weight:600}
.logo{display:grid;grid-template-columns:repeat(3,5px);grid-auto-rows:5px;gap:3px}
.logo i{display:block;background:#6f9dff;border-radius:1px;box-shadow:0 0 7px rgba(74,132,255,.4)}
h1{position:absolute;left:64px;top:100px;margin:0;font-size:54px;line-height:1.04;
  letter-spacing:-.03em;font-weight:700;color:#f1f5ff}
h1 em{font-style:normal;color:#7da6ff}
.sub{position:absolute;left:64px;top:172px;margin:0;font-size:16px;line-height:1.55;
  color:#99aac2;max-width:920px}
.rows{position:absolute;left:64px;right:64px;top:232px;display:flex;flex-direction:column;gap:24px}
.row-label{display:flex;align-items:baseline;gap:12px;margin-bottom:9px}
.row-label b{font-size:14px;color:#e4edff;font-weight:600}
.row-label span{font-size:12.5px;color:#7f8fa8}
.stage-vars{display:flex;justify-content:center}
.foot{position:absolute;left:64px;bottom:36px;font-size:12.5px;color:#667793;letter-spacing:.02em}
.foot b{color:#93a8c9;font-weight:500}
/* 静态宣传图专用（运行时已改用 Canvas） */
.dem-cell{position:absolute;left:0;top:0;transform-origin:0 0;border-radius:0}
.dem-track[data-rail='codex'] .dem-codex-dust i{position:absolute;inset:0;display:block;animation:demCodexDust calc(var(--dur,4.6s) / var(--dem-neon-speed,1)) linear var(--delay,0s) infinite;animation-play-state:paused}
.dem-track[data-rail='codex'] .dem-codex-dust i::before{content:'';position:absolute;left:100%;top:var(--y,50%);width:var(--sz,1.1px);height:var(--sz,1.1px);border-radius:50%;background:#fff;transform:translate(-50%,-50%);animation-play-state:paused}
.dem-track[data-rail='codex'] .dem-codex-dust i.dem-codex-star--micro::before{box-shadow:0 0 2px rgba(215,210,255,.65);animation:demCodexTwinkle var(--tw,2.4s) ease-in-out var(--td,0s) infinite;animation-play-state:paused}
.dem-track[data-rail='codex'] .dem-codex-dust i.dem-codex-star--spark::before{box-shadow:0 0 3.5px .5px rgba(255,255,255,.82),0 0 6px 1px rgba(196,174,255,.52);animation:demCodexSpark var(--tw,2s) ease-in-out var(--td,0s) infinite;animation-play-state:paused}
.dem-track[data-rail='codex'][data-max='1'] .dem-codex-dust i,.dem-track[data-rail='codex'][data-max='1'] .dem-codex-dust i::before{animation-play-state:running}
@keyframes demCodexDust{from{transform:translateX(0)}to{transform:translateX(-105%)}}
@keyframes demCodexTwinkle{0%,100%{opacity:.24;transform:translate(-50%,-50%) scale(.74)}50%{opacity:.96;transform:translate(-50%,-50%) scale(1.08)}}
@keyframes demCodexSpark{0%,100%{opacity:.32;transform:translate(-50%,-50%) scale(.7)}45%{opacity:1;transform:translate(-50%,-50%) scale(1.16)}}
`;

function doc(o) {
  return '<!doctype html><html lang="zh-CN" style="width:' + o.w + 'px;height:' + o.h + 'px">'
    + '<head><meta charset="utf-8"><style>' + CSS + '</style><style>' + COMMON + '</style><style>' + o.css + '</style></head>'
    + '<body style="width:' + o.w + 'px;height:' + o.h + 'px"><main class="promo">' + o.body + "</main>"
    + (o.script || "") + "</body></html>";
}

const brand = '<div class="brand"><span class="logo">' + logoHtml + "</span><span>dsh-effort-mosaic</span></div>";

/* ────────────────────────────── 01 · 三套风格同屏 ────────────────────────────── */
const rails = doc({
  w: 1200, h: 630,
  script: HARNESS_BOOT,
  css: `
    .rows{top:238px;gap:40px}
    .rail-row .stage-vars{justify-content:flex-start}
  `,
  body: brand
    + "<h1>推理等级，<em>看得见</em></h1>"
    + '<p class="sub">把模型菜单里的 Off / Low / High / Max，换成一条能拖、能弹、能读的滑轨。三套风格随时切换。</p>'
    + '<div class="rows">'
    + '<div class="rail-row"><div class="row-label"><b>马赛克</b><span>像素方块墙，越往左越散 · 最高档点亮并让粒子越界</span></div>'
    + track({ width: 1072, pct: 1, size: 34, shape: "disc", scatter: true, amount: 3.1 }) + "</div>"
    + '<div class="rail-row"><div class="row-label"><b>霓虹</b><span>平涂强调色 · 最高档擦出四云交融的丝绸极光与 24 颗星尘</span></div>'
    + neonTrack({ width: 1072, pct: 1, size: 34 }) + "</div>"
    + '<div class="rail-row"><div class="row-label"><b>编排</b><span>深海蓝实底叠丝绸波幕 · 节点光链按档位逐段点亮</span></div>'
    + harnessTrack({ width: 1072, pct: 1, size: 34 }) + "</div>"
    + "</div>"
    + '<div class="foot"><b>5 种滑块</b> · <b>2 档尺寸</b> · <b>4 种填充</b> · <b>任意强调色</b> · 零依赖 · 无构建</div>',
});

/* ────────────────────────────── 02 · 换强调色后的流转 ────────────────────────────── */
const accentRows = [
  ["#4A84FF", "默认蓝"],
  ["#FF5A5F", "珊瑚红"],
  ["#FACC15", "柠檬黄"],
  ["#22C55E", "翠绿"],
  ["#A855F7", "紫罗兰"],
].map(function (p) {
  return '<div class="arow">'
    + '<div class="ameta"><i style="background:' + p[0] + '"></i><code>' + p[0] + "</code><span>" + p[1] + "</span></div>"
    + '<div class="achips">' + roleChipsHtml(p[0]) + "</div>"
    + '<div class="arail">' + neonTrack({ width: 700, pct: 1, size: 30, accent: p[0] }) + "</div>"
    + "</div>";
}).join("");

const accent = doc({
  w: 1200, h: 630,
  css: `
    .rows{top:230px;gap:30px}
    .arow{display:flex;align-items:center;gap:20px}
    .ameta{width:186px;display:flex;align-items:center;gap:9px;flex:none}
    .ameta i{width:14px;height:14px;border-radius:4px;box-shadow:inset 0 0 0 1px rgba(255,255,255,.18)}
    .ameta code{font-family:"SFMono-Regular",Consolas,"Cascadia Mono",monospace;font-size:12px;color:#c7d8f7}
    .ameta span{font-size:12px;color:#6f7f99}
    .achips{display:flex;gap:5px;flex:none}
    .achips i{width:20px;height:20px;border-radius:6px;box-shadow:inset 0 0 0 1px rgba(255,255,255,.16)}
    .arail{flex:1;min-width:0}
    .arail .stage-vars{justify-content:flex-start}
    .legend{position:absolute;left:64px;bottom:36px;display:flex;gap:22px;font-size:12px;color:#667793}
  `,
  body: brand
    + "<h1>换任何强调色，<em>流转都好看</em></h1>"
    + '<p class="sub">主色保留你的色相 · 邻色取 ±45° 且避开黄绿浑浊带 · 高光固定一条近白冰带 · 深底往邻色方向压暗。</p>'
    + '<div class="rows">' + accentRows + "</div>"
    + '<div class="legend"><span>每行四格 = 深底 / 主色 / 邻色 / 高光</span><span>默认蓝仍逐字取定稿原值</span></div>',
});

/* ────────────────────────────── 03 · 拖拽形变 ────────────────────────────── */
const drag = doc({
  w: 1200, h: 630,
  css: `
    .rows{top:232px;gap:40px}
    .rail-row .stage-vars{justify-content:flex-start}
    /* 外拉时轨道以滑块右缘为锚点横向放大 5%，左端会向外扩；先右移 56px 再画，
       拉伸后的左端仍落在版心内。 */
    .stretch{padding-left:56px}
    .stretch .stage-vars{justify-content:flex-start}
  `,
  body: brand
    + "<h1>拉一下，<em>回弹</em></h1>"
    + '<p class="sub">滑块只做轴向拉伸，轨道、色带、粒子共用同一条右缘；锚点贴在滑块这一侧，轨道不会越过滑块外沿。</p>'
    + '<div class="rows">'
    + '<div class="rail-row"><div class="row-label"><b>外拉端点</b><span>越过最高档继续外拉：玻璃、色带、粒子与滑块一起弹性拉伸</span></div>'
    + '<div class="stretch">' + track({ width: 1016, pct: 1, size: 34, shape: "disc", scatter: true, amount: 3.0, deform: { knobSx: 1.38, knobSy: 1.02, railSx: 1.05, railSy: 0.985, railSkewX: 2.0 } }) + "</div></div>"
    + '<div class="rail-row"><div class="row-label"><b>纵向拉扯</b><span>上下拖：滑块与轨道一起拉高 / 压扁，色带取两者较小值不露边</span></div>'
    + track({ width: 1072, pct: 0.62, size: 34, shape: "disc", deform: { knobSx: 1.03, knobSy: 1.30, railSx: 1.0, railSy: 1.10, railSkewX: 0 } }) + "</div>"
    + '<div class="rail-row"><div class="row-label"><b>静止</b><span>未越过端点时轨道保持原形，松手按临界阻尼吸附回最近档位</span></div>'
    + track({ width: 1072, pct: 0.62, size: 34, shape: "disc" }) + "</div>"
    + "</div>"
    + '<div class="foot">拖动跟手不跳档 · 点击只判最近档位 · 键盘 <b>← → ↑ ↓ / Home / End</b> 同样换档</div>',
});

/* ────────────────────────────── 04 · 滑块与玻璃 ────────────────────────────── */
const shapes = doc({
  w: 1200, h: 630,
  css: `
    .rows{top:226px;gap:34px}
    .shape-row{display:flex;justify-content:space-between;align-items:flex-start}
    .shape-cell{width:196px;text-align:center}
    .shape-cell .stage-vars{display:block}
    .shape-cell .dem-track{margin:0 auto}
    .shape-cell b{display:block;margin-top:12px;font-size:13px;color:#e4edff;font-weight:600}
    .shape-cell span{display:block;margin-top:4px;font-size:11px;color:#6f7f99}
    .glass-row{display:flex;gap:40px}
    .glass-cell{flex:1}
    .glass-cell .stage-vars{justify-content:flex-start}
    .glass-cell b{display:block;margin-bottom:9px;font-size:13px;color:#e4edff;font-weight:600}
    .glass-cell span{font-size:11.5px;color:#6f7f99}
  `,
  body: brand
    + "<h1>同一轨道，<em>五种手感</em></h1>"
    + '<p class="sub">轨道圆角跟着滑块自己的圆角率走：正圆满胶囊 · 默认超椭圆 · 方 2px · 胶囊 15px · 细棒 6.3px。</p>'
    + '<div class="rows">'
    + '<div class="shape-row">'
    + shapeDefs.map(function (d) {
      return '<div class="shape-cell">' + track({ width: 196, pct: 0.72, shape: d[0], size: 30 })
        + "<b>" + d[1] + "</b><span>" + d[2] + "</span></div>";
    }).join("")
    + "</div>"
    + '<div class="glass-row">'
    + '<div class="glass-cell"><b>液态玻璃 · 开</b>' + track({ width: 500, pct: 0.8, size: 30 }) + "<span>背景折射 + 上缘镜面 + 底缘厚度</span></div>"
    + '<div class="glass-cell"><b>液态玻璃 · 关</b>' + track({ width: 500, pct: 0.8, size: 30, glass: false }) + "<span>退成扁平底 + 1px 描边</span></div>"
    + "</div>"
    + '<div class="glass-row">'
    + '<div class="glass-cell"><b>滑块 30 px</b>' + track({ width: 500, pct: 0.8, size: 30 }) + "<span>与轨道等高，边缘齐平</span></div>"
    + '<div class="glass-cell"><b>滑块 34 px</b>' + track({ width: 500, pct: 0.8, size: 34 }) + "<span>比轨道高 4px，上下各探出 2px</span></div>"
    + "</div>"
    + "</div>"
    + '<div class="foot"><b>4 种填充</b> 白瓷 / 染色 / 强调色 / 磨砂 · 全部参数在插件详情页实时预览</div>',
});

const OUT = path.join(os.tmpdir(), "dsh-effort-mosaic-promo");
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(OUT + "/rails.html", rails);
fs.writeFileSync(OUT + "/accent.html", accent);
fs.writeFileSync(OUT + "/drag.html", drag);
fs.writeFileSync(OUT + "/shapes.html", shapes);
console.log("written", OUT + "/rails.html", OUT + "/accent.html", OUT + "/drag.html", "and", OUT + "/shapes.html");
console.log("next: screenshot each 1200x630 @1.5x -> docs/rails-hud.png, docs/accent-hud.png, docs/drag-hud.png, docs/shapes-hud.png");
