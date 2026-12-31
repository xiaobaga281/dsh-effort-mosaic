/**
 * dsh-effort-mosaic — 客户端
 *
 * 把 DSH 模型菜单里的「推理等级」行换成三条可切换的交互式滑轨：
 *   mosaic 马赛克（经典粒子墙 / 激光点阵）、codex 霓虹（流光星尘 / 紫韵莫比乌斯）、harness 编排（节点光链 + 波峰符号）。
 *
 * 档位数据：读 ctx.modelDirectories.directoryFor(sessionId) 的模型 reasoning.efforts，
 * 写 directory.select({ provider, model, reasoningEffort })，订阅 store.subscribe + useSyncExternalStore。
 * 通过菜单触发器定位浮层，优先匹配推理等级标签和档位名称，仅在确认是两项模型菜单时回退到第二行。
 * 设置：本页 localStorage + CustomEvent，面板与对话轨道之间经宿主路由 /effort-mosaic/settings 同步。
 */
window.__ModuleLoader__.load({
  id: "dsh-effort-mosaic",
  factory: function (require) {
    var React = require("react");
    var ReactDOM = require("react-dom");

    var PACKAGE_ID = "dsh-effort-mosaic";
    var SLOT_NAME = "conversation.input.right";
    var ENTRY_ID = "effort-mosaic-anchor";
    var ENTRY_ORDER = 55;

    var EFFORT_ROW_LABELS = ["推理等级", "思考强度", "Effort", "Reasoning", "Thinking"];

    /* ── 几何 / 粒子墙 / 吸附形变 / 越界参数 ── */
    var TRACK_HEIGHT = 30;

    var ROWS = 6;

    var CELL = TRACK_HEIGHT / ROWS;

    var AMP_POWER = 1.0;

    var STILL_ZONE = 0.02;

    var MAX_DRIFT_CELLS = 3;

    var DRIFT_SPAN = 0.42;

    var SETTLE_OMEGA = 20;

    var DEFORM_FOLLOW = 28;
    var DEFORM_OMEGA = 18;
    var DEFORM_ZETA = 0.55;

    var TAP_SLOP = 5;

    var TAIL_CUT_GUARD = 8;

    var CLICK_LAND_MS = 300;
    var PREVIEW_LAND_MS = 300;

    var SCATTER_DEAD = 0.10;

    var SCATTER_FLOOR = 0.03;
    var SCATTER_GAIN = 0.72;

    var SCATTER_AGE_MIN = 0.45;

    var SCATTER_REACH = 1.0;

    var SCATTER_SHRINK = 0.5;

    var SPEED_BASE = 0.132;

    var SPEED_PER_LEVEL = 2.4;

    var BURST_DECAY_PER_SEC = 3.0;

    var FADE_POWER = 2.4;

    var FADE_IN_SPAN = 0.09;

    var COMMIT_DEADLINE_MS = 10000;
    var RETRY_DELAYS = [60, 240, 540, 960, 1500, 3000, 3000];

    /* ── 设置项与默认值（白名单与值域见 lib/index.js 的 FIELDS / ENUMS） ── */
    var SETTINGS_KEY = "dsh-effort-mosaic:settings:v1";

    var SHAPES = ["circle", "disc", "rounded", "pill", "blade"];
    var FILLS = ["white", "tinted", "accent", "frosted"];

    var RAIL_STYLES = ["mosaic", "codex", "harness"];
    var RAIL_META = {
      mosaic: {
        label: "马赛克",
        tag: "经典粒子墙",
        summary: "右侧密实网格 · 左侧渐散 · 支持粒子越界",
        hint: "拖动试弹性形变与越界 · 点击重播满档点亮",
        playLabel: "重播点亮",
        hasScatter: true,
        hasBurstStyle: true,
      },
      codex: {
        label: "霓虹",
        tag: "蓝白紫丝绸",
        summary: "平涂强调色 · 满档软擦除 · 蓝白紫四云交融与星尘闪烁",
        hint: "拖动试弹性形变 · 切至 Max 触发蓝白紫丝绸交融流动",
        playLabel: "重播擦除",
        hasScatter: false,
        hasBurstStyle: true,
      },
      harness: {
        label: "编排",
        tag: "极光波幕",
        summary: "深蓝丝绸实底 · 节点即刻度 · 极光波幕 + 拨弦甩浪与甩出的音符",
        hint: "拖动可拨弦传导波纹 · Max 切入极光波幕大甩浪与波峰甩出的音符",
        playLabel: "重播甩浪",
        hasScatter: false,
        hasBurstStyle: false,
      },
    };
    var WAVE_META = Object.assign({}, RAIL_META.mosaic, {
      tag: "激光点阵",
      summary: "最高档点亮六行方块，光波沿轨道向左流动",
      hint: "切至 Max 播放激光点阵，其他档位保持静止",
      hasScatter: false,
    });
    var CODEX_MORPH_FEELS = ["flow", "spiral", "snap"];
    var CODEX_MOBIUS_BGS = ["classic", "nebula", "astrolabe"];
    var CODEX_MOBIUS_META = Object.assign({}, RAIL_META.codex, {
      tag: "紫韵莫比乌斯",
      summary: "普通档紫云左移随档提速 · Max 无缝合流为晶钻 \u221E 莫比乌斯环",
      hint: "拖动体验多档加速 · 切至 Max 看左移星尘合流成莫比乌斯环",
      playLabel: "重播汇聚",
    });
    function railMetaOf(style, mosaicForm, codexForm) {
      if (style === "mosaic" && mosaicForm === "wave") return WAVE_META;
      if (style === "codex" && codexForm === "mobius") return CODEX_MOBIUS_META;
      return RAIL_META[style] || RAIL_META.mosaic;
    }

    var BURST_STYLES = ["ripple", "scan", "shatter", "pulse"];

    var SCATTER_MODES = ["off", "top", "all"];

    var SCATTER_STYLES = ["spray", "drift", "fall", "tide"];

    var HARNESS_NOTE_STYLES = ["off", "notes", "starlight", "energy", "ocean", "sakura", "playful", "custom"];
    var HARNESS_NOTE_PRESETS = {
      notes: ["\u266A", "\u266B"],
      starlight: ["\u2728", "\u2B50", "\uD83D\uDCAB", "\uD83C\uDF1F"],
      energy: ["\u26A1"],
      ocean: ["\u2744\uFE0F"],
      sakura: ["\uD83C\uDF38"],
      playful: ["\uD83E\uDD8B"],
    };

    var DEFAULT_SETTINGS = {

      railStyle: "mosaic",

      mosaicForm: "classic",

      codexForm: "classic",
      codexMorphFeel: "flow",
      codexMobiusBg: "classic",

      dragMotion: true,

      glassMaterial: true,

      accent: "#4A84FF",

      tintMode: "accent",
      tintColor: "#4A84FF",

      knobShape: "circle",

      knobSize: 30,

      knobFill: "white",

      burstIntensity: 1,

      burstSpeed: 1,

      burstStyle: "ripple",

      scatterMode: "top",

      scatterAmount: 1.6,

      scatterStyle: "spray",

      harnessNotes: true,
      harnessNoteStyle: "notes",
      harnessNoteCustom: "\uD83D\uDC31 \uD83D\uDC3E \uD83D\uDC99 \u2728",
    };

    var FILL_STOPS = [0.84, 0.674, 0.475, 0.21, 0];

    var FILL_DRIFT = [0.28, 0.18, 0.08, 0, 0];

    var DESIGNER_STOPS = ["#E2ECFE", "#C4D8FD", "#A0BCFB", "#7097F9", "#4A84FF"];
    var DESIGNER_LEFT = [226, 236, 254];
    var DESIGNER_RIGHT = [74, 132, 255];
    var DESIGNER_HIGHLIGHT = [241, 247, 255];

    /* ── 霓虹星尘 / 滑块火星（模块加载时生成一次，重渲染不重建） ── */
    function codexRand(a, t) {
      var r = 43758.5453 * Math.sin((a + 1) * 12.9898 + 78.233 * t);
      return r - Math.floor(r);
    }

    var CODEX_DUST_ITEMS = (function () {
      var out = [];
      for (var i = 0; i < 16; i += 1) {
        var microDur = 3.6 + 2.4 * codexRand(i, 7);
        out.push({
          yFrac: 0.14 + 0.72 * codexRand(i, 23),
          sz: 0.85 + 0.50 * codexRand(i, 12),
          dur: microDur,
          delay: -microDur * codexRand(i, 5),
          tw: 2.0 + 2.2 * codexRand(i, 11),
          td: -3.0 * codexRand(i, 13),
          isSpark: false,
        });
      }
      for (var j = 0; j < 8; j += 1) {
        var sparkDur = 2.3 + 1.6 * codexRand(j + 40, 7);
        out.push({
          yFrac: 0.18 + 0.64 * codexRand(j + 40, 23),
          sz: 1.35 + 0.55 * codexRand(j + 40, 12),
          dur: sparkDur,
          delay: -sparkDur * codexRand(j + 40, 5),
          tw: 1.7 + 1.6 * codexRand(j + 40, 11),
          td: -2.5 * codexRand(j + 40, 13),
          isSpark: true,
        });
      }
      return out;
    })();

    var CODEX_SPARK_ITEMS = (function () {
      var out = [];
      for (var i = 0; i < 18; i += 1) {
        out.push({
          angleRad: (i / 18 * 360 - 90 + (codexRand(i, 31) - 0.5) * 12) * Math.PI / 180,
          dist: 16 + 22 * codexRand(i, 17),
          dur: 0.75 + 0.35 * codexRand(i, 19),
          delay: codexRand(i, 23) * 0.06,
          sz: 2.8 + codexRand(i, 29) * 2.4,
        });
      }
      return out;
    })();

    /* 默认强调色下的霓虹色标：冰白压成冷冰蓝、薰衣草压成饱和兰紫，避免把紫色洗浅。 */
    var NEON_STOPS = [
      [0, "#2F5BFF"], [32, "#4A42F6"], [66, "#591BF0"], [100, "#6C22F8"],
    ];

    var NEON_MESH_BASE = {
      b1: "#2A82FF", b2: "#4294FF",
      w1: "#AACAFF", w2: "#8E88FF",
      l1: "#BA84FF", l2: "#985EFF",
      v1: "#5410F0", v2: "#7224FC",
    };

    var PURPLE_STOPS_BASE = ["#2D1878", "#441FB0", "#5B25D9"];
    var PURPLE_CLOUD_BASE = {
      b1: "#3A1EC4", b2: "#5126E6",
      o1: "#8846FF", o2: "#A96BFF",
      s1: "#C49EFF", s2: "#9266FF",
    };

    var HARNESS_BASE = {
      deep: "#15348A",
      mid: "#2C66EB",
      bright: "#6AA6FA",
    };

    /* ── 颜色：HSL / 强调色派生角色 / 调色板 / 霓虹与编排配色 ── */
    function rgbToHsl(rgb) {
      var r = clampByte(rgb[0]) / 255;
      var g = clampByte(rgb[1]) / 255;
      var b = clampByte(rgb[2]) / 255;
      var max = Math.max(r, g, b);
      var min = Math.min(r, g, b);
      var l = (max + min) / 2;
      var h = 0;
      var s = 0;
      if (max !== min) {
        var d = max - min;
        s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
        if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
        else if (max === g) h = (b - r) / d + 2;
        else h = (r - g) / d + 4;
        h /= 6;
      }
      return [h, s, l];
    }

    function hslToRgb(h, s, l) {
      var r, g, b;
      if (s <= 0) {
        r = g = b = l;
      } else {
        var q = l < 0.5 ? l * (1 + s) : l + s - l * s;
        var p = 2 * l - q;
        var hue2rgb = function (t) {
          if (t < 0) t += 1;
          if (t > 1) t -= 1;
          if (t < 1 / 6) return p + (q - p) * 6 * t;
          if (t < 1 / 2) return q;
          if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
          return p;
        };
        r = hue2rgb(h + 1 / 3);
        g = hue2rgb(h);
        b = hue2rgb(h - 1 / 3);
      }
      return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
    }

    function muddyBandDist(deg) {
      return Math.abs(((deg - 110 + 540) % 360) - 180);
    }

    function normHue(deg) {
      return ((deg % 360) + 360) % 360;
    }

    function blendHueShort(h1, h2, w) {
      var diff = ((h2 - h1 + 540) % 360) - 180;
      return normHue(h1 + diff * w);
    }

    function avoidMuddyHue(hDeg, baseH) {
      var h = normHue(hDeg);
      var base = normHue(baseH);
      if (base >= 68 && base <= 152) return h;
      if (h > 86 && h < 132) {
        return h < 109 ? 86 - (109 - h) * 0.25 : 132 + (h - 109) * 0.25;
      }
      return h;
    }

    function hslDegRgbInto(h, s, l, out) {
      var hh = normHue(h) / 360;
      var ss = clamp01(s);
      var ll = clamp01(l);
      var r, g, b;
      if (ss <= 0) {
        r = g = b = ll;
      } else {
        var q = ll < 0.5 ? ll * (1 + ss) : ll + ss - ll * ss;
        var p = 2 * ll - q;
        var tr = hh + 1 / 3; if (tr > 1) tr -= 1;
        var tg = hh;
        var tb = hh - 1 / 3; if (tb < 0) tb += 1;
        r = tr < 1 / 6 ? p + (q - p) * 6 * tr : (tr < 1 / 2 ? q : (tr < 2 / 3 ? p + (q - p) * (2 / 3 - tr) * 6 : p));
        g = tg < 1 / 6 ? p + (q - p) * 6 * tg : (tg < 1 / 2 ? q : (tg < 2 / 3 ? p + (q - p) * (2 / 3 - tg) * 6 : p));
        b = tb < 1 / 6 ? p + (q - p) * 6 * tb : (tb < 1 / 2 ? q : (tb < 2 / 3 ? p + (q - p) * (2 / 3 - tb) * 6 : p));
      }
      out[0] = Math.round(r * 255);
      out[1] = Math.round(g * 255);
      out[2] = Math.round(b * 255);
      return out;
    }

    function hslDegRgb(h, s, l) {
      return hslDegRgbInto(h, s, l, [0, 0, 0]);
    }

    function roleRgb(c) {
      var h = ((c.h % 360) + 360) % 360;
      return hslToRgb(h / 360, clamp01(c.s), clamp01(c.l));
    }

    function roleClamp(v, lo, hi) {
      return v < lo ? lo : v > hi ? hi : v;
    }

    var rolesCache = null;

    function accentRolesOf(accentHex) {
      var base = hexToRgb(DEFAULT_SETTINGS.accent);
      var cur = hexToRgb(accentHex) || base;
      var hex = rgbToHex(cur);
      if (hex === DEFAULT_SETTINGS.accent) return null;
      if (rolesCache && rolesCache.hex === hex) return rolesCache;
      var hsl = rgbToHsl(cur);
      var h = hsl[0] * 360;
      var s = hsl[1];
      var l = hsl[2];
      var off = muddyBandDist(h + 45) >= muddyBandDist(h - 45) ? 45 : -45;
      var main = {
        h: h,
        s: roleClamp(s, 0.36, 0.95),
        l: roleClamp(l, 0.46, 0.62),
      };
      var second = {
        h: h + off,
        s: roleClamp(main.s * 0.95, 0.34, 0.95),
        l: roleClamp(main.l - 0.06, 0.40, 0.56),
      };
      var hi = {
        h: h + off * 0.34,
        s: roleClamp(main.s * 0.5, 0.16, 0.60),
        l: 0.84,
      };
      var deep = {
        h: h + off * 0.7,
        s: roleClamp(main.s * 0.92, 0.34, 0.95),
        l: roleClamp(main.l - 0.26, 0.20, 0.34),
      };
      rolesCache = { hex: hex, off: off, main: main, second: second, hi: hi, deep: deep };
      return rolesCache;
    }

    function driftHueRgb(rgb, deg) {
      if (!deg) return rgb;
      var hsl = rgbToHsl(rgb);
      var nh = (hsl[0] + deg / 360) % 1;
      if (nh < 0) nh += 1;
      return hslToRgb(nh, hsl[1], hsl[2]);
    }

    function neonGradientOf(accentHex) {
      var roles = accentRolesOf(accentHex);
      var parts = [];
      for (var i = 0; i < NEON_STOPS.length; i += 1) {
        var pos = NEON_STOPS[i][0];
        if (!roles) {
          parts.push(NEON_STOPS[i][1] + " " + pos + "%");
          continue;
        }
        var t = pos / 100;
        var c = {
          h: roles.main.h + roles.off * t,
          s: roleClamp(roles.main.s * 0.98, 0.30, 0.95),
          l: roleClamp(roles.main.l + 0.02 * t, 0.44, 0.64),
        };
        parts.push(rgbToHex(roleRgb(c)) + " " + pos + "%");
      }
      return "linear-gradient(90deg," + parts.join(",") + ")";
    }

    function neonMeshVarsOf(accentHex) {
      var roles = accentRolesOf(accentHex);
      var out = {};
      if (!roles) {
        var keys = Object.keys(NEON_MESH_BASE);
        for (var i = 0; i < keys.length; i += 1) {
          out[keys[i]] = hexToRgb(NEON_MESH_BASE[keys[i]]).join(",");
        }
        return out;
      }
      var m = roles.main;
      var s2 = roles.second;
      var hi = roles.hi;
      var dp = roles.deep;
      out.b1 = roleRgb(m).join(",");
      out.b2 = roleRgb({ h: m.h, s: m.s, l: roleClamp(m.l + 0.08, 0, 0.78) }).join(",");
      out.w1 = roleRgb(hi).join(",");
      out.w2 = roleRgb({ h: hi.h, s: hi.s, l: 0.77 }).join(",");
      out.l1 = roleRgb({ h: s2.h, s: s2.s, l: roleClamp(s2.l + 0.17, 0, 0.78) }).join(",");
      out.l2 = roleRgb({ h: s2.h, s: s2.s, l: roleClamp(s2.l + 0.06, 0, 0.70) }).join(",");
      out.v1 = roleRgb(dp).join(",");
      out.v2 = roleRgb({ h: dp.h, s: dp.s, l: roleClamp(dp.l + 0.10, 0, 0.52) }).join(",");
      return out;
    }

    /** 霓虹第二套普通档星云调色板（默认 #4A84FF 精确走字面值，换色解除紫韵锁定并避开浑浊黄绿带）。 */
    function purplePaletteOf(accentHex) {
      var roles = accentRolesOf(accentHex);
      if (!roles) {
        var clouds = {};
        var keys = Object.keys(PURPLE_CLOUD_BASE);
        for (var i = 0; i < keys.length; i += 1) {
          clouds[keys[i]] = hexToRgb(PURPLE_CLOUD_BASE[keys[i]]).join(",");
        }
        return {
          gradient: "linear-gradient(90deg," + PURPLE_STOPS_BASE[0] + " 0%," + PURPLE_STOPS_BASE[1] + " 52%," + PURPLE_STOPS_BASE[2] + " 100%)",
          clouds: clouds,
        };
      }
      var mH = roles.main.h;
      var sH = roles.second.h;
      var dH = roles.deep.h;
      var hH = roles.hi.h;
      var dir = roles.off >= 0 ? 1 : -1;
      var midH = avoidMuddyHue(blendHueShort(mH, sH, 0.5), mH);
      var c1 = rgbToHex(hslDegRgb(avoidMuddyHue(dH - 14 * dir, mH), roleClamp(roles.deep.s, 0.56, 0.92), 0.28));
      var c2 = rgbToHex(hslDegRgb(midH, roleClamp(roles.second.s, 0.58, 0.94), 0.41));
      var c3 = rgbToHex(hslDegRgb(avoidMuddyHue(sH + 18 * dir, mH), roleClamp(roles.second.s, 0.60, 0.95), 0.52));
      return {
        gradient: "linear-gradient(90deg," + c1 + " 0%," + c2 + " 52%," + c3 + " 100%)",
        clouds: {
          b1: hslDegRgb(avoidMuddyHue(mH - 10 * dir, mH), roleClamp(roles.main.s * 0.92, 0.48, 0.90), 0.48).join(","),
          b2: hslDegRgb(midH, roleClamp(roles.main.s * 0.92, 0.48, 0.92), 0.56).join(","),
          o1: hslDegRgb(avoidMuddyHue(sH + 16 * dir, mH), roleClamp(roles.second.s, 0.54, 0.94), 0.64).join(","),
          o2: hslDegRgb(avoidMuddyHue(sH + 24 * dir, mH), roleClamp(roles.second.s, 0.56, 0.94), 0.72).join(","),
          s1: hslDegRgb(hH, roleClamp(roles.hi.s, 0.30, 0.72), 0.86).join(","),
          s2: hslDegRgb(avoidMuddyHue(sH + 16 * dir, mH), roleClamp(roles.second.s * 0.88, 0.44, 0.88), 0.74).join(","),
        },
      };
    }

    /* 紫韵莫比乌斯动态配色常量：柔和深邃 + 柔光流转 + 0.8× 速度 */
    var MOBIUS_SPEED_SCALE = 0.8;
    var MOBIUS_FLOW_SPD = 0.78;
    var MOBIUS_BASE_L = [0.20, 0.27, 0.33];
    var MOBIUS_VEIL_A = 0.28;
    var MOBIUS_VIG_A = 0.20;
    var MOBIUS_NEB_GAIN = 0.90;
    var MOBIUS_DRIFT_AMP = 22;
    var MOBIUS_DRIFT_FREQ = 0.46;
    var MOBIUS_FILAMENT_REL_OFF = [-16, -24, 38, 8, 22, -6];
    var MOBIUS_FILAMENT_L = [0.56, 0.54, 0.52, 0.58, 0.56, 0.54];
    var MOBIUS_FILAMENT_CSPD = [0.46, 0.62, 0.52, 0.44, 0.66, 0.56];
    var MOBIUS_FILAMENT_CPH = [0.0, 1.15, 2.3, 3.45, 4.6, 5.75];
    var MOBIUS_TMP_RGB = [0, 0, 0];
    var MOBIUS_THEME_SCRATCH = {
      mainH: 224, secH: 266, mainS: 0.94,
      p1Hex: "", p2Hex: "", p3Hex: "",
      mx1Hex: "", mx2Hex: "", mx3Hex: "",
      coreFarHex: "#e6efff",
      bg0: [0, 0, 0], bg1: [0, 0, 0], bg2: [0, 0, 0], vig: [0, 0, 0],
      starCoolRgb: [0, 0, 0], starWarmRgb: [0, 0, 0],
      meridianRgb: [0, 0, 0], arcOuterA: [0, 0, 0], arcOuterB: [0, 0, 0],
      haloMainRgb: [0, 0, 0], haloSecRgb: [0, 0, 0],
      neon: { b1: "", b2: "", w1: "", w2: "", l1: "", l2: "", v1: "", v2: "" },
      pClouds: { b1: "", b2: "", o1: "", o2: "", s1: "", s2: "" },
      filaments: ["", "", "", "", "", ""],
    };

    function computeMobiusTheme(accentHex, t) {
      var cur = hexToRgb(accentHex) || hexToRgb(DEFAULT_SETTINGS.accent);
      var curHex = rgbToHex(cur);
      var roles = accentRolesOf(curHex);
      var mainH, mainS, mainL, secH, secS, deepH, deepS, hiH, hiS, off;
      if (!roles) {
        mainH = 224; mainS = 0.94; mainL = 0.58;
        secH = 266; secS = 0.92;
        deepH = 258; deepS = 0.88;
        hiH = 232; hiS = 0.78;
        off = 44;
      } else {
        off = roles.off;
        mainH = roles.main.h; mainS = roles.main.s; mainL = roles.main.l;
        secH = roles.second.h; secS = roles.second.s;
        deepH = roles.deep.h; deepS = roles.deep.s;
        hiH = roles.hi.h; hiS = roles.hi.s;
      }
      var globalShift = t > 0 ? MOBIUS_DRIFT_AMP * Math.sin(t * MOBIUS_DRIFT_FREQ) : 0;
      var secShift = t > 0 ? MOBIUS_DRIFT_AMP * Math.sin(t * MOBIUS_DRIFT_FREQ + 1.1) : 0;
      var dir = off >= 0 ? 1 : -1;

      var mH = avoidMuddyHue(mainH + globalShift * 0.78, mainH);
      var sH = avoidMuddyHue(secH + secShift * 0.96, mainH);
      var dH = avoidMuddyHue(deepH + globalShift * 0.68, mainH);
      var hH = avoidMuddyHue(hiH + secShift * 0.62, mainH);
      var midH = avoidMuddyHue(blendHueShort(mH, sH, 0.5), mainH);
      var out = MOBIUS_THEME_SCRATCH;
      out.mainH = mH;
      out.secH = sH;
      out.mainS = mainS;

      out.p1Hex = rgbToHex(hslDegRgbInto(avoidMuddyHue(dH - 14 * dir, mainH), roleClamp(deepS, 0.56, 0.92), 0.28, MOBIUS_TMP_RGB));
      out.p2Hex = rgbToHex(hslDegRgbInto(midH, roleClamp(secS, 0.58, 0.94), 0.41, MOBIUS_TMP_RGB));
      out.p3Hex = rgbToHex(hslDegRgbInto(avoidMuddyHue(sH + 18 * dir, mainH), roleClamp(secS, 0.60, 0.95), 0.52, MOBIUS_TMP_RGB));

      out.mx1Hex = rgbToHex(hslDegRgbInto(avoidMuddyHue(mH - 18 * dir, mainH), roleClamp(mainS * 0.94, 0.46, 0.94), MOBIUS_BASE_L[0], MOBIUS_TMP_RGB));
      out.mx2Hex = rgbToHex(hslDegRgbInto(midH, roleClamp(secS * 0.94, 0.48, 0.94), MOBIUS_BASE_L[1], MOBIUS_TMP_RGB));
      out.mx3Hex = rgbToHex(hslDegRgbInto(avoidMuddyHue(sH + 18 * dir, mainH), roleClamp(secS * 0.96, 0.50, 0.96), MOBIUS_BASE_L[2], MOBIUS_TMP_RGB));

      hslDegRgbInto(dH, roleClamp(deepS * 0.76, 0.36, 0.84), 0.12, out.bg0);
      hslDegRgbInto(midH, roleClamp(secS * 0.78, 0.38, 0.86), 0.15, out.bg1);
      hslDegRgbInto(avoidMuddyHue(sH + 16 * dir, mainH), roleClamp(secS * 0.80, 0.38, 0.86), 0.14, out.bg2);
      hslDegRgbInto(dH, roleClamp(deepS * 0.70, 0.32, 0.80), 0.08, out.vig);

      out.neon.b1 = hslDegRgbInto(avoidMuddyHue(mH - 14 * dir, mainH), roleClamp(mainS, 0.48, 0.96), roleClamp(mainL + 0.02, 0.54, 0.64), MOBIUS_TMP_RGB).join(",");
      out.neon.b2 = hslDegRgbInto(avoidMuddyHue(mH - 6 * dir, mainH), roleClamp(mainS, 0.48, 0.96), roleClamp(mainL + 0.10, 0.60, 0.72), MOBIUS_TMP_RGB).join(",");
      out.neon.w1 = hslDegRgbInto(hH, roleClamp(hiS * 0.65, 0.18, 0.58), 0.92, MOBIUS_TMP_RGB).join(",");
      out.neon.w2 = hslDegRgbInto(hH, roleClamp(hiS * 0.72, 0.22, 0.64), 0.86, MOBIUS_TMP_RGB).join(",");
      out.neon.l1 = hslDegRgbInto(avoidMuddyHue(sH + 18 * dir, mainH), roleClamp(secS, 0.46, 0.94), 0.72, MOBIUS_TMP_RGB).join(",");
      out.neon.l2 = hslDegRgbInto(avoidMuddyHue(sH + 12 * dir, mainH), roleClamp(secS, 0.46, 0.94), 0.62, MOBIUS_TMP_RGB).join(",");
      out.neon.v1 = hslDegRgbInto(avoidMuddyHue(dH + 6 * dir, mainH), roleClamp(deepS, 0.50, 0.96), 0.36, MOBIUS_TMP_RGB).join(",");
      out.neon.v2 = hslDegRgbInto(sH, roleClamp(secS, 0.50, 0.96), 0.45, MOBIUS_TMP_RGB).join(",");

      out.pClouds.b1 = hslDegRgbInto(avoidMuddyHue(mH - 10 * dir, mainH), roleClamp(mainS * 0.92, 0.48, 0.90), 0.48, MOBIUS_TMP_RGB).join(",");
      out.pClouds.b2 = hslDegRgbInto(midH, roleClamp(mainS * 0.92, 0.48, 0.92), 0.56, MOBIUS_TMP_RGB).join(",");
      out.pClouds.o1 = hslDegRgbInto(avoidMuddyHue(sH + 16 * dir, mainH), roleClamp(secS, 0.54, 0.94), 0.64, MOBIUS_TMP_RGB).join(",");
      out.pClouds.o2 = hslDegRgbInto(avoidMuddyHue(sH + 24 * dir, mainH), roleClamp(secS, 0.56, 0.94), 0.72, MOBIUS_TMP_RGB).join(",");
      out.pClouds.s1 = hslDegRgbInto(hH, roleClamp(hiS, 0.30, 0.72), 0.86, MOBIUS_TMP_RGB).join(",");
      out.pClouds.s2 = hslDegRgbInto(avoidMuddyHue(sH + 16 * dir, mainH), roleClamp(secS * 0.88, 0.44, 0.88), 0.74, MOBIUS_TMP_RGB).join(",");

      for (var fi = 0; fi < 6; fi += 1) {
        var anchorH = (fi < 2 || fi === 5) ? mainH : secH;
        var waveH = t > 0 ? (MOBIUS_DRIFT_AMP * 0.85) * Math.sin(t * MOBIUS_FILAMENT_CSPD[fi] + MOBIUS_FILAMENT_CPH[fi]) : 0;
        var fh = avoidMuddyHue(anchorH + MOBIUS_FILAMENT_REL_OFF[fi] * dir + globalShift * 0.45 + waveH, mainH);
        hslDegRgbInto(fh, roleClamp(mainS * 0.95, 0.48, 0.95), MOBIUS_FILAMENT_L[fi], MOBIUS_TMP_RGB);
        out.filaments[fi] = MOBIUS_TMP_RGB[0] + "," + MOBIUS_TMP_RGB[1] + "," + MOBIUS_TMP_RGB[2];
      }

      hslDegRgbInto(avoidMuddyHue(mH + 6 * dir, mainH), roleClamp(hiS, 0.38, 0.88), 0.88, out.starCoolRgb);
      hslDegRgbInto(avoidMuddyHue(sH + 12 * dir, mainH), roleClamp(hiS, 0.42, 0.90), 0.90, out.starWarmRgb);
      hslDegRgbInto(hH, roleClamp(hiS, 0.40, 0.85), 0.86, out.meridianRgb);
      hslDegRgbInto(sH, roleClamp(secS, 0.46, 0.92), 0.80, out.arcOuterA);
      hslDegRgbInto(mH, roleClamp(mainS, 0.46, 0.92), 0.82, out.arcOuterB);
      out.coreFarHex = rgbToHex(hslDegRgbInto(hH, roleClamp(hiS * 0.70, 0.22, 0.60), 0.93, MOBIUS_TMP_RGB));
      hslDegRgbInto(mH, roleClamp(mainS * 0.88, 0.38, 0.90), 0.78, out.haloMainRgb);
      hslDegRgbInto(avoidMuddyHue(sH + 12 * dir, mainH), roleClamp(secS * 0.88, 0.38, 0.92), 0.78, out.haloSecRgb);
      return out;
    }

    function harnessColorsOf(accentHex) {
      var roles = accentRolesOf(accentHex);
      var deep;
      var mid;
      var bright;
      if (!roles) {
        deep = hexToRgb(HARNESS_BASE.deep);
        mid = hexToRgb(HARNESS_BASE.mid);
        bright = hexToRgb(HARNESS_BASE.bright);
      } else {
        deep = roleRgb(roles.deep);
        mid = roleRgb(roles.main);
        bright = roleRgb({
          h: roles.main.h + roles.off * 0.4,
          s: roleClamp(roles.main.s * 0.72, 0.25, 0.85),
          l: roleClamp(roles.main.l + 0.22, 0.70, 0.84),
        });
      }
      return {
        deep: deep,
        mid: mid,
        bright: bright,
        deepStr: deep.join(","),
        midStr: mid.join(","),
        brightStr: bright.join(","),
      };
    }

    function neonBurstVarsOf(snap) {
      var i = clampNum(snap.burstIntensity, 0.4, 1.8, DEFAULT_SETTINGS.burstIntensity);
      var sp = clampNum(snap.burstSpeed, 0.6, 1.4, DEFAULT_SETTINGS.burstSpeed);
      return {
        ripple: (1 + 0.10 * i).toFixed(3),
        scan: (1 + 0.12 * i).toFixed(3),
        shatter: (1 + 0.14 * i).toFixed(3),
        pulse: (1 + 0.10 * i).toFixed(3),
        durRipple: (0.9 / sp).toFixed(3) + "s",
        durScan: (1 / sp).toFixed(3) + "s",
        durShatter: (0.8 / sp).toFixed(3) + "s",
        durPulse: (2.4 / sp).toFixed(3) + "s",
      };
    }

    function clampNum(v, lo, hi, fallback) {
      var n = typeof v === "number" ? v : parseFloat(v);
      if (!isFinite(n)) return fallback;
      return n < lo ? lo : n > hi ? hi : n;
    }

    function hexToRgb(hex) {
      var s = String(hex || "").trim().replace(/^#/, "");
      if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
      if (!/^[0-9a-fA-F]{6}$/.test(s)) return null;
      return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
    }

    function rgbToHex(rgb) {
      var out = "#";
      for (var i = 0; i < 3; i += 1) {
        var v = clampByte(rgb[i]);
        out += (v < 16 ? "0" : "") + v.toString(16);
      }
      return out.toUpperCase();
    }

    function mixWhite(rgb, amount) {
      return [
        rgb[0] + (255 - rgb[0]) * amount,
        rgb[1] + (255 - rgb[1]) * amount,
        rgb[2] + (255 - rgb[2]) * amount,
      ];
    }

    function paletteOf(accentHex) {
      var rgb = hexToRgb(accentHex) || hexToRgb(DEFAULT_SETTINGS.accent);
      var hex = rgbToHex(rgb);
      if (hex === DEFAULT_SETTINGS.accent) {
        return {
          accent: hex,
          rgb: DESIGNER_RIGHT.slice(),
          stops: DESIGNER_STOPS.slice(),
          left: DESIGNER_LEFT.slice(),
          highlight: DESIGNER_HIGHLIGHT.slice(),
        };
      }
      var roles = accentRolesOf(hex);
      var drift = roles ? roles.off : 0;
      var stops = [];
      for (var i = 0; i < FILL_STOPS.length; i += 1) {
        stops.push(rgbToHex(driftHueRgb(mixWhite(rgb, FILL_STOPS[i]), drift * FILL_DRIFT[i])));
      }
      return {
        accent: hex,
        rgb: rgb,
        stops: stops,
        left: driftHueRgb(mixWhite(rgb, FILL_STOPS[0]), drift * FILL_DRIFT[0]),
        highlight: driftHueRgb(mixWhite(rgb, 0.93), drift * FILL_DRIFT[0]),
      };
    }

    function normalizeSettings(raw) {
      var src = raw && typeof raw === "object" ? raw : {};
      var out = {};
      out.railStyle = RAIL_STYLES.indexOf(src.railStyle) === -1
        ? DEFAULT_SETTINGS.railStyle : src.railStyle;
      out.mosaicForm = src.mosaicForm === "wave" ? "wave" : DEFAULT_SETTINGS.mosaicForm;
      out.codexForm = src.codexForm === "mobius" ? "mobius" : DEFAULT_SETTINGS.codexForm;
      out.codexMorphFeel = CODEX_MORPH_FEELS.indexOf(src.codexMorphFeel) === -1
        ? DEFAULT_SETTINGS.codexMorphFeel : src.codexMorphFeel;
      out.codexMobiusBg = CODEX_MOBIUS_BGS.indexOf(src.codexMobiusBg) === -1
        ? DEFAULT_SETTINGS.codexMobiusBg : src.codexMobiusBg;

      out.dragMotion = src.dragMotion === false ? false : true;
      out.glassMaterial = src.glassMaterial === false ? false : true;
      out.accent = hexToRgb(src.accent) ? rgbToHex(hexToRgb(src.accent)) : DEFAULT_SETTINGS.accent;
      out.tintMode = src.tintMode === "custom" ? "custom" : "accent";
      out.tintColor = hexToRgb(src.tintColor) ? rgbToHex(hexToRgb(src.tintColor)) : DEFAULT_SETTINGS.tintColor;
      out.knobShape = SHAPES.indexOf(src.knobShape) === -1
        ? DEFAULT_SETTINGS.knobShape : src.knobShape;

      out.knobSize = Math.round(clampNum(src.knobSize, 30, 34, DEFAULT_SETTINGS.knobSize));
      out.knobFill = FILLS.indexOf(src.knobFill) === -1
        ? DEFAULT_SETTINGS.knobFill : src.knobFill;
      out.burstIntensity = clampNum(src.burstIntensity, 0.4, 1.8, DEFAULT_SETTINGS.burstIntensity);
      out.burstSpeed = clampNum(src.burstSpeed, 0.6, 1.4, DEFAULT_SETTINGS.burstSpeed);
      out.burstStyle = BURST_STYLES.indexOf(src.burstStyle) === -1
        ? DEFAULT_SETTINGS.burstStyle : src.burstStyle;

      out.scatterMode = SCATTER_MODES.indexOf(src.scatterMode) === -1 ? DEFAULT_SETTINGS.scatterMode : src.scatterMode;
      out.scatterAmount = clampNum(src.scatterAmount, 0.4, 2.4, DEFAULT_SETTINGS.scatterAmount);
      out.scatterStyle = SCATTER_STYLES.indexOf(src.scatterStyle) === -1 ? "spray" : src.scatterStyle;

      if (HARNESS_NOTE_STYLES.indexOf(src.harnessNoteStyle) !== -1) {
        out.harnessNoteStyle = src.harnessNoteStyle;
      } else {
        out.harnessNoteStyle = src.harnessNotes === false ? "off" : DEFAULT_SETTINGS.harnessNoteStyle;
      }
      out.harnessNotes = out.harnessNoteStyle !== "off";
      if (typeof src.harnessNoteCustom === "string") {
        out.harnessNoteCustom = src.harnessNoteCustom.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 32);
      } else {
        out.harnessNoteCustom = DEFAULT_SETTINGS.harnessNoteCustom;
      }
      return out;
    }

    /* ── 滑块与轨道几何：宽高、圆角、玻璃表面、填充收口 ── */
    function knobWidthOf(snap) {
      var size = snap.knobSize;

      if (snap.knobShape === "pill") return size * 1.6;
      if (snap.knobShape === "blade") return size * 0.42;
      return size;
    }

    function knobCornerOf(snap) {

      if (snap.knobShape === "circle") return Math.round(snap.knobSize * 0.5);
      if (snap.knobShape === "rounded") return Math.round(snap.knobSize * 0.06);
      return null;
    }

    var KNOB_BORDER_WIDTH = 1;

    function knobRadiusOf(snap) {
      var corner = knobCornerOf(snap);
      return corner === null ? "999px" : corner + "px";
    }

    function trackRadiusPx(snap) {
      if (snap.knobShape === "rounded") return knobCornerOf(snap);
      if (snap.knobShape === "blade") return Math.round(knobWidthOf(snap) * 5) / 10;
      return TRACK_HEIGHT / 2;
    }

    function trackRadiusOf(snap) {
      return trackRadiusPx(snap) + "px";
    }

    function fillEndsAtCenter(snap) {
      return snap.knobShape === "disc" || snap.knobShape === "circle";
    }

    function fillTailRadiusOf(snap) {
      var knobW = knobWidthOf(snap);
      var corner = knobCornerOf(snap);
      var outer = corner === null ? Math.min(knobW, snap.knobSize) / 2 : corner;
      return Math.max(0, outer);
    }

    function bandHeightOf(snap) {
      return Math.min(TRACK_HEIGHT, snap.knobSize);
    }

    function knobRingOf(snap, pal) {
      if (snap.knobFill === "accent") return pal.stops[3];
      if (snap.knobFill === "tinted") return pal.stops[2];
      if (snap.knobFill === "frosted") return "#c3cad6";
      return "#dde3ec";
    }

    function knobSurfaceOf(snap, pal) {
      var a = pal.accent;
      if (snap.knobFill === "accent") {

        return "linear-gradient(180deg," + pal.stops[1] + " 0%,"
          + a + " 52%,"
          + pal.stops[3] + " 100%)";
      }
      if (snap.knobFill === "tinted") {

        return "linear-gradient(180deg," + pal.stops[0] + " 0%,"
          + pal.stops[1] + " 40%,"
          + pal.stops[2] + " 100%)";
      }
      if (snap.knobFill === "frosted") {

        return "linear-gradient(180deg,#f1f3f7 0%,#dfe4ec 52%,#cbd2dd 100%)";
      }

      return "linear-gradient(180deg,#ffffff 0%,#ffffff 58%,#f2f6ff 100%)";
    }

    function knobSheenOf(snap) {
      if (snap.knobFill === "accent") return "inset 0 1px 1px rgba(255,255,255,.55),inset 0 -2px 4px rgba(12,24,60,.22)";

      if (snap.knobFill === "frosted") return "inset 0 1px 3px rgba(255,255,255,.99),inset 0 -8px 12px rgba(148,166,196,.20)";
      return "inset 0 1px 1px rgba(255,255,255,.95),inset 0 -2px 3px rgba(20,40,90,.10)";
    }

    /* ── 设置状态、宿主跨上下文同步、主题 CSS 变量 ── */
    var settings = normalizeSettings(null);

    var palette = paletteOf(settings.accent);

    var paletteVersion = 0;
    var lastPaletteAccent = "";
    var lastThemeVars = Object.create(null);
    var dispatchingLocalSettings = false;
    var settingsListeners = new Set();

    function sameSettings(a, b) {
      if (a === b) return true;
      if (!a || !b) return false;
      for (var k in DEFAULT_SETTINGS) {
        if (Object.prototype.hasOwnProperty.call(DEFAULT_SETTINGS, k) && a[k] !== b[k]) {
          return false;
        }
      }
      return true;
    }

    function setThemeVar(root, name, value) {
      var str = String(value);
      if (lastThemeVars[name] === str) return;
      lastThemeVars[name] = str;
      root.style.setProperty(name, str);
    }

    function readStoredSettings() {
      try {
        if (typeof localStorage === "undefined") return null;
        var raw = localStorage.getItem(SETTINGS_KEY);
        if (!raw) return null;
        return JSON.parse(raw);
      } catch (err) {
        return null;
      }
    }

    function persistSettings(next) {
      try {
        if (typeof localStorage === "undefined") return;
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
      } catch (err) {}
    }

    var HOST_SETTINGS_URL = "/effort-mosaic/settings";
    var hostPullSeq = 0;
    var lastHostPullAt = 0;

    function pullHostSettings(force) {
      try {
        if (typeof fetch !== "function") return;
        var now = Date.now();
        if (!force && now - lastHostPullAt < 400) return;
        lastHostPullAt = now;
        var seq = ++hostPullSeq;
        fetch(HOST_SETTINGS_URL, {
          headers: { accept: "application/json", "x-dsh-effort-mosaic": "1" },
          cache: "no-store",
        })
          .then(function (res) { return res && res.ok ? res.json() : null; })
          .then(function (data) {
            if (seq !== hostPullSeq) return;
            if (!data || typeof data !== "object" || Array.isArray(data)) return;
            if (Object.keys(data).length === 0) {

              if (readStoredSettings()) pushHostSettings(settings);
              return;
            }
            var mergedHost = Object.assign({}, settings, data);
            if (data.harnessNotes === false && !Object.prototype.hasOwnProperty.call(data, "harnessNoteStyle")) {
              mergedHost.harnessNoteStyle = "off";
            }
            var next = normalizeSettings(mergedHost);
            if (sameSettings(settings, next)) return;
            settings = next;
            persistSettings(settings);
            syncThemeVars();
            notifyLocalSettings();
          })
          .catch(function () {  });
      } catch (err) {  }
    }

    function pushHostSettings(patch) {
      try {
        if (typeof fetch !== "function") return;
        var body = Object.assign({}, patch);
        if (!Object.keys(body).length) return;
        fetch(HOST_SETTINGS_URL, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-dsh-effort-mosaic": "1",
          },
          body: JSON.stringify(body),
        }).then(function (response) {
          if (response.status === 500) console.warn("[" + PACKAGE_ID + "] 宿主配置写入失败，请检查配置目录权限及磁盘空间。");
        }).catch(function () {  });
      } catch (err) {  }
    }

    function readEffectiveSettings() {
      return readStoredSettings();
    }

    function notifyLocalSettings() {
      var current = [];
      settingsListeners.forEach(function (fn) { current.push(fn); });
      for (var i = 0; i < current.length; i += 1) {
        try { current[i](); } catch (err) {  }
      }
    }

    var SETTINGS_EVENT = "dsh-effort-mosaic:settings";

    function notifySettings() {
      notifyLocalSettings();
      try {
        if (typeof window !== "undefined" && typeof window.dispatchEvent === "function"
          && typeof window.CustomEvent === "function") {
          dispatchingLocalSettings = true;
          try {
            window.dispatchEvent(new window.CustomEvent(SETTINGS_EVENT));
          } finally {
            dispatchingLocalSettings = false;
          }
        }
      } catch (err) {  }
    }

    function reloadSettingsFromStorage() {
      var next = normalizeSettings(readEffectiveSettings());
      if (sameSettings(settings, next)) return;
      settings = next;
      syncThemeVars();
      notifyLocalSettings();
    }

    function updateSettings(patch) {
      var next = normalizeSettings(Object.assign({}, settings, patch));
      if (sameSettings(settings, next)) return settings;
      settings = next;

      pushHostSettings(patch);
      persistSettings(settings);
      syncThemeVars();
      notifySettings();
      return settings;
    }

    function resetSettings() {

      settings = normalizeSettings(null);
      pushHostSettings(settings);
      persistSettings(settings);
      syncThemeVars();
      notifySettings();
      return settings;
    }

    function subscribeSettings(listener) {
      settingsListeners.add(listener);
      return function () { settingsListeners.delete(listener); };
    }

    function getSettings() {
      return settings;
    }

    function tintColorOf(snap) {
      var s = snap || settings;
      return s.tintMode === "custom" ? s.tintColor : s.accent;
    }

    function tintRgbCssOf(snap) {
      var hex = tintColorOf(snap);
      var rgb = hexToRgb(hex);
      return rgb ? ("rgb(" + rgb[0] + ", " + rgb[1] + ", " + rgb[2] + ")") : hex;
    }

    function syncThemeVars() {
      try {
        var pal = paletteOf(settings.accent);
        palette = pal;
        if (pal.accent !== lastPaletteAccent) {
          lastPaletteAccent = pal.accent;
          paletteVersion += 1;
        }
        var root = document.documentElement;
        if (!root || !root.style || typeof root.style.setProperty !== "function") return;
        setThemeVar(root, "--dem-accent", pal.accent);
        setThemeVar(root, "--dem-c1", pal.stops[0]);
        setThemeVar(root, "--dem-c2", pal.stops[1]);
        setThemeVar(root, "--dem-c3", pal.stops[2]);
        setThemeVar(root, "--dem-c4", pal.stops[3]);
        setThemeVar(root, "--dem-accent-rgb", pal.rgb.join(","));
        var knobW = knobWidthOf(settings);
        setThemeVar(root, "--dem-knob-size", settings.knobSize + "px");
        setThemeVar(root, "--dem-knob-w", knobW + "px");
        setThemeVar(root, "--dem-knob-r", (knobW / 2) + "px");

        var tailInset = settings.knobShape === "blade" ? knobW - 1
          : knobW / 2 + TAIL_CUT_GUARD;
        setThemeVar(root, "--dem-knob-tail-inset", tailInset + "px");
        setThemeVar(root, "--dem-knob-radius", knobRadiusOf(settings));

        var bandH = bandHeightOf(settings);
        setThemeVar(root, "--dem-fill-h", bandH + "px");
        setThemeVar(root, "--dem-band-inset", ((TRACK_HEIGHT - bandH) / 2) + "px");

        var tailRadius = fillTailRadiusOf(settings);
        setThemeVar(root, "--dem-fill-tail-radius", Math.max(0, tailRadius) + "px");
        setThemeVar(root, "--dem-neon-gradient", neonGradientOf(settings.accent));
        var nm = neonMeshVarsOf(settings.accent);
        setThemeVar(root, "--dem-neon-b1", nm.b1);
        setThemeVar(root, "--dem-neon-b2", nm.b2);
        setThemeVar(root, "--dem-neon-w1", nm.w1);
        setThemeVar(root, "--dem-neon-w2", nm.w2);
        setThemeVar(root, "--dem-neon-l1", nm.l1);
        setThemeVar(root, "--dem-neon-l2", nm.l2);
        setThemeVar(root, "--dem-neon-v1", nm.v1);
        setThemeVar(root, "--dem-neon-v2", nm.v2);
        var pp = purplePaletteOf(settings.accent);
        setThemeVar(root, "--dem-purple-gradient", pp.gradient);
        setThemeVar(root, "--dem-purple-b1", pp.clouds.b1);
        setThemeVar(root, "--dem-purple-b2", pp.clouds.b2);
        setThemeVar(root, "--dem-purple-o1", pp.clouds.o1);
        setThemeVar(root, "--dem-purple-o2", pp.clouds.o2);
        setThemeVar(root, "--dem-purple-s1", pp.clouds.s1);
        setThemeVar(root, "--dem-purple-s2", pp.clouds.s2);
        setThemeVar(root, "--dem-neon-speed", String(clampNum(settings.burstSpeed, 0.6, 1.4, DEFAULT_SETTINGS.burstSpeed)));
        var hc = harnessColorsOf(settings.accent);
        setThemeVar(root, "--dem-harness-deep", hc.deepStr);
        setThemeVar(root, "--dem-harness-mid", hc.midStr);
        setThemeVar(root, "--dem-harness-bright", hc.brightStr);
        var nb = neonBurstVarsOf(settings);
        setThemeVar(root, "--dem-neon-peak-ripple", nb.ripple);
        setThemeVar(root, "--dem-neon-peak-scan", nb.scan);
        setThemeVar(root, "--dem-neon-peak-shatter", nb.shatter);
        setThemeVar(root, "--dem-neon-peak-pulse", nb.pulse);
        setThemeVar(root, "--dem-neon-dur-ripple", nb.durRipple);
        setThemeVar(root, "--dem-neon-dur-scan", nb.durScan);
        setThemeVar(root, "--dem-neon-dur-shatter", nb.durShatter);
        setThemeVar(root, "--dem-neon-dur-pulse", nb.durPulse);
        setThemeVar(root, "--dem-knob-fill", knobSurfaceOf(settings, pal));
        setThemeVar(root, "--dem-knob-sheen", knobSheenOf(settings));

        var ringWidth = KNOB_BORDER_WIDTH + "px";
        var ringColor = knobRingOf(settings, pal);
        setThemeVar(root, "--dem-knob-ring-w", ringWidth);
        setThemeVar(root, "--dem-knob-ring", ringColor);

        setThemeVar(root, "--dem-knob-guard", ringColor);
        setThemeVar(root, "--dem-burst-alpha", String(0.5 * settings.burstIntensity));
        setThemeVar(root, "--dem-glow-alpha", String(0.45 * settings.burstIntensity));

        setThemeVar(root, "--dem-scatter-clip", "0px");
      } catch (err) {}
    }

    var ROOT_THEME_VARS = [
      "--dem-accent", "--dem-c1", "--dem-c2", "--dem-c3", "--dem-c4", "--dem-accent-rgb",
      "--dem-knob-size", "--dem-knob-w", "--dem-knob-r", "--dem-knob-tail-inset",
      "--dem-knob-radius", "--dem-fill-h", "--dem-band-inset", "--dem-fill-tail-radius",
      "--dem-neon-gradient", "--dem-neon-speed",
      "--dem-neon-b1", "--dem-neon-b2", "--dem-neon-w1", "--dem-neon-w2",
      "--dem-neon-l1", "--dem-neon-l2", "--dem-neon-v1", "--dem-neon-v2",
      "--dem-purple-gradient", "--dem-purple-b1", "--dem-purple-b2",
      "--dem-purple-o1", "--dem-purple-o2", "--dem-purple-s1", "--dem-purple-s2",
      "--dem-harness-deep", "--dem-harness-mid", "--dem-harness-bright",
      "--dem-neon-peak-ripple", "--dem-neon-peak-scan", "--dem-neon-peak-shatter", "--dem-neon-peak-pulse",
      "--dem-neon-dur-ripple", "--dem-neon-dur-scan", "--dem-neon-dur-shatter", "--dem-neon-dur-pulse",
      "--dem-knob-fill", "--dem-knob-sheen",
      "--dem-knob-ring-w", "--dem-knob-ring", "--dem-knob-guard",
      "--dem-burst-alpha", "--dem-glow-alpha", "--dem-scatter-clip",
    ];

    function clearThemeVars() {
      lastThemeVars = Object.create(null);
      lastPaletteAccent = "";
      try {
        var root = typeof document !== "undefined" ? document.documentElement : null;
        if (!root || !root.style || typeof root.style.removeProperty !== "function") return;
        for (var i = 0; i < ROOT_THEME_VARS.length; i += 1) {
          root.style.removeProperty(ROOT_THEME_VARS[i]);
        }
      } catch (err) {  }
    }

    settings = normalizeSettings(readStoredSettings());
    palette = paletteOf(settings.accent);

    function bindSettingsSync() {
      if (typeof window === "undefined" || typeof window.addEventListener !== "function") {
        return function () {};
      }
      function onLocalEvent() {
        if (dispatchingLocalSettings) return;
        reloadSettingsFromStorage();
      }
      function onStorage(event) {
        if (!event || event.key !== SETTINGS_KEY) return;
        reloadSettingsFromStorage();
      }
      function onFocus() {
        if (composers.size > 0 || settingsListeners.size > 0) pullHostSettings(false);
      }
      function onVisibility() {
        if (typeof document !== "undefined" && !document.hidden
          && (composers.size > 0 || settingsListeners.size > 0)) {
          pullHostSettings(false);
        }
      }
      window.addEventListener(SETTINGS_EVENT, onLocalEvent);
      window.addEventListener("storage", onStorage);
      window.addEventListener("focus", onFocus);
      if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
        document.addEventListener("visibilitychange", onVisibility);
      }
      return function () {
        window.removeEventListener(SETTINGS_EVENT, onLocalEvent);
        window.removeEventListener("storage", onStorage);
        window.removeEventListener("focus", onFocus);
        if (typeof document !== "undefined" && typeof document.removeEventListener === "function") {
          document.removeEventListener("visibilitychange", onVisibility);
        }
      };
    }

    /* ── 样式表（静态模板字面量；轨道高度 30px 与 TRACK_HEIGHT 保持一致） ── */
    var CSS = `.dem-inline{box-sizing:border-box;flex-basis:100%;width:100%;min-width:0;background:transparent;clip-path:inset(-22px -40px -22px -10px);contain:layout paint style;overflow-clip-margin:40px;isolation:isolate;transform:translateZ(0)}
/* DSH reads this hidden probe for the native caption. Never sample an interpolated color. */
:root[data-windows-titlebar] body>span[style*="--dsw-specific-sidebar-fill"][style*="--dsw-alias-label-primary"]{transition:none!important;animation:none!important}
:root[data-windows-titlebar][data-dsh-glaze-theme] body>span[style*="--dsw-specific-sidebar-fill"]{--dsw-specific-sidebar-fill:transparent}
.dem-inline:empty{display:none}
.dem-track{--dem-track-radius:15px;--dem-slot-bg:var(--dsw-alias-border-l1,color-mix(in srgb,var(--dsw-alias-label-primary,#0f1115) 8%,transparent));position:relative;box-sizing:border-box;height:30px;margin:2px 0 0;border-radius:var(--dem-track-radius,999px);background:transparent;padding:var(--dem-band-inset,0px) 0;background-clip:content-box;cursor:pointer;touch-action:none;user-select:none;-webkit-user-select:none;overflow:visible;transition:box-shadow .5s ease}
.dem-track::before,.dem-track-bg{content:'';position:absolute;inset:var(--dem-band-inset,0px) 0;border-radius:inherit;pointer-events:none;z-index:0;background:radial-gradient(120% 200% at 100% 50%,rgba(var(--dem-accent-rgb,74,132,255),.10) 0%,rgba(var(--dem-accent-rgb,74,132,255),0) 56%),linear-gradient(180deg,rgba(255,255,255,.035) 0%,rgba(255,255,255,.008) 24%,rgba(8,14,26,.02) 70%,rgba(255,255,255,.018) 100%),color-mix(in srgb,var(--dem-slot-bg) 52%,transparent);box-shadow:inset 0 -5px 9px -7px rgba(8,14,26,.10),0 6px 16px rgba(8,14,26,.14),0 1px 3px rgba(8,14,26,.08);backdrop-filter:blur(22px) saturate(1.65) brightness(1.02);-webkit-backdrop-filter:blur(22px) saturate(1.65) brightness(1.02);transform-origin:var(--dem-rail-origin-x,var(--dem-rail-base-origin,50%)) 50%;transform:translate3d(0,var(--dem-rail-ty,0px),0) scaleX(var(--dem-rail-sx,1)) scaleY(var(--dem-rail-sy,1)) skewX(var(--dem-rail-skew,0deg)) skewY(var(--dem-rail-skew-y,0deg));will-change:transform;transition:box-shadow .42s ease}
.dem-track[data-dragging='1']::before,.dem-track[data-dragging='1']>.dem-track-bg{transition:box-shadow .2s ease}
.dem-track::after,.dem-track-fx{content:'';position:absolute;inset:var(--dem-band-inset,0px) 0;border-radius:inherit;pointer-events:none;z-index:2;background:radial-gradient(26% 165% at 10% -52%,rgba(255,255,255,.14) 0%,rgba(255,255,255,.035) 42%,rgba(255,255,255,0) 72%);box-shadow:0 0 0 4px rgba(var(--dem-accent-rgb,74,132,255),0),0 0 28px 6px rgba(var(--dem-accent-rgb,74,132,255),0);opacity:1;transition:box-shadow 2.2s cubic-bezier(.4,0,.2,1);transform:translate3d(0,var(--dem-rail-ty,0px),0) scaleX(var(--dem-rail-sx,1)) scaleY(var(--dem-rail-sy,1)) skewX(var(--dem-rail-skew,0deg)) skewY(var(--dem-rail-skew-y,0deg));transform-origin:var(--dem-rail-origin-x,var(--dem-rail-base-origin,50%)) 50%;will-change:transform}
.dem-track[data-glass='0']::before,.dem-track[data-glass='0']>.dem-track-bg{background:color-mix(in srgb,var(--dem-slot-bg) 58%,var(--dsw-alias-card-fill,#141922));box-shadow:inset 0 0 0 1px var(--dsw-alias-border-l1,rgba(255,255,255,.10)),0 1px 2px rgba(8,14,26,.10);backdrop-filter:none;-webkit-backdrop-filter:none}
.dem-inline .dem-track[data-live='1']>.dem-track-bg{backdrop-filter:none;-webkit-backdrop-filter:none}
.dem-track[data-glass='0']::after,.dem-track[data-glass='0']>.dem-track-fx{background:none}
.dem-track[data-live='1']::before,.dem-track[data-live='1']::after{display:none}
.dem-track[data-live='1']{contain:layout style;isolation:isolate}
/* Fade only the overflow. Keep the track and knob fully opaque at both ends. */
.dem-glow-bounds{
  --fade-right:clamp(0px,var(--dem-glow-right,16px),40px);
  margin:-22px calc(-1 * var(--fade-right)) -22px -10px;padding:22px var(--fade-right) 22px 10px;pointer-events:none;
  overflow:clip;
  --fade-bottom:var(--dem-glow-bottom,22px);
  --halo-inset:calc(var(--dem-knob-size,30px) / 2);
  --halo-height:37px;
  --halo-x:calc(100% - var(--fade-right) - var(--halo-inset));
  --halo-radius:calc(var(--halo-inset) + min(22px,var(--fade-right)));
  --halo-core:calc(var(--halo-inset) + min(3px,var(--fade-right) * .35));
  mask-image:
    linear-gradient(transparent,rgba(0,0,0,.12) 5px,#000 21px,#000 calc(100% - 19px),
      rgba(0,0,0,.12) calc(100% - 22px + var(--fade-bottom) * .8),transparent calc(100% - 22px + var(--fade-bottom))),
    linear-gradient(to right,transparent,#000 10px,#000 calc(var(--halo-x) - 16px),transparent var(--halo-x)),
    radial-gradient(ellipse var(--halo-radius) var(--halo-height) at var(--halo-x) 50%,#000 var(--halo-core),
      rgba(0,0,0,.58) calc(50% + var(--halo-core) / 2),transparent 100%);
  mask-repeat:no-repeat;
  mask-composite:intersect,add,add;
}
/* Keep straight sides opaque. The blade's end cap is half its width. */
.dem-glow-bounds[data-knob-shape='rounded']{--halo-height:68px}
.dem-glow-bounds[data-knob-shape='blade']{--halo-inset:calc(var(--dem-knob-w,12.6px) / 2);--halo-height:52px}
.dem-glow-bounds>.dem-track{pointer-events:auto}
.dem-track[data-live='1'] .dem-track-bg,.dem-track[data-live='1'] .dem-track-fx,.dem-track[data-live='1'] .dem-marks{contain:layout style}
.dem-track[data-live='1'] .dem-mosaic-clip{contain:layout style;will-change:auto}
.dem-track[data-live='1'] .dem-track-bg,.dem-track[data-live='1'] .dem-track-fx,.dem-track[data-live='1'] .dem-marks,.dem-track[data-live='1'] .dem-flush-clip,.dem-track[data-live='1'] .dem-mosaic,.dem-track[data-live='1'] .dem-harness-layer{transform:none}
.dem-track[data-live='1']>.dem-track-fx{box-shadow:none;transition:none}
.dem-track[data-live='1']>.dem-track-fx::before,.dem-track[data-live='1']>.dem-track-fx::after{content:'';position:absolute;inset:0;border-radius:inherit;pointer-events:none;opacity:0;will-change:opacity}
.dem-track[data-live='1']>.dem-track-fx::after{box-shadow:inset 0 0 0 1px rgba(var(--dem-accent-rgb,74,132,255),var(--dem-glow-alpha,.45)),0 0 20px 2px rgba(var(--dem-accent-rgb,74,132,255),var(--dem-glow-alpha,.45));transition:opacity 2.2s cubic-bezier(.4,0,.2,1)}
.dem-track[data-live='1'][data-halo='1']>.dem-track-fx::after{opacity:1;transition:opacity .16s ease-out}
.dem-track[data-live='1'][data-rail='codex']>.dem-track-fx::before{box-shadow:inset 0 0 0 1px rgba(var(--dem-neon-v1,84,16,240),.22),0 0 14px 0 rgba(var(--dem-neon-v1,84,16,240),.24);transition:opacity .38s ease-out}
.dem-track[data-live='1'][data-rail='harness']>.dem-track-fx::before{box-shadow:inset 0 0 0 1px rgba(var(--dem-accent-rgb,74,132,255),.22),0 0 15px 0 rgba(var(--dem-accent-rgb,74,132,255),.24);transition:opacity .38s ease-out}
.dem-track[data-live='1'][data-rail='codex'][data-max='1']:not([data-burst='1'])>.dem-track-fx::before,.dem-track[data-live='1'][data-rail='harness'][data-max='1']:not([data-burst='1'])>.dem-track-fx::before{opacity:1}
.dem-track[data-live='1'] .dem-track-bg,.dem-track[data-live='1'] .dem-track-fx,.dem-track[data-live='1'] .dem-marks,.dem-track[data-live='1'] .dem-flush-clip,.dem-track[data-live='1'] .dem-fill,.dem-track[data-live='1'] .dem-mosaic,.dem-track[data-live='1'] .dem-harness-layer{will-change:transform}
.dem-track[data-live='1'][data-mosaic-form='wave'] .dem-marks,.dem-track[data-live='1'][data-rail='codex'] .dem-marks{will-change:opacity}
.dem-track[data-live='1'][data-rail='codex'] .dem-mark{will-change:opacity,scale,transform}
.dem-track[data-live='1'][data-rail='codex'] .dem-codex-dust{-webkit-mask-image:none;mask-image:none}
.dem-track[data-live='1'][data-rail='codex'] .dem-codex{will-change:opacity}
.dem-track[data-live='1'][data-rail='codex'] .dem-codex-mesh{will-change:transform,opacity}
.dem-track[data-live='1'][data-rail='codex'] .dem-codex-wipe{will-change:transform}
.dem-track[data-glass='0'] .dem-fill::after{display:none}
.dem-track:focus-visible{outline:none}
.dem-track:focus-visible>.dem-track-bg{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,#4a84ff);outline-offset:0}
.dem-fill-clip{position:absolute;left:0;top:var(--dem-band-inset,0px);width:100%;height:var(--dem-fill-h,30px);pointer-events:none;z-index:1;clip-path:inset(-18px 0 -18px -10%)}
.dem-fill{position:absolute;left:0;top:50%;height:var(--dem-fill-h,30px);--dem-fill-tail-x:calc(100% - var(--dem-knob-tail-inset,15px));transform:translate3d(0,calc(-50% + var(--dem-rail-ty,0px)),0) scaleX(var(--dem-rail-sx,1)) scaleY(var(--dem-fill-sy,1)) skewX(var(--dem-rail-skew,0deg)) skewY(var(--dem-rail-skew-y,0deg));transform-origin:var(--dem-rail-origin-x,var(--dem-rail-base-origin,100%)) 50%;border-radius:var(--dem-track-radius,999px) var(--dem-fill-tail-radius,15px) var(--dem-fill-tail-radius,15px) var(--dem-track-radius,999px);overflow:hidden;pointer-events:none;transition:width .3s cubic-bezier(.22,1,.36,1);-webkit-mask-image:linear-gradient(90deg,#000 0 calc(var(--dem-fill-tail-x,100%) - .5px),rgba(0,0,0,0) calc(var(--dem-fill-tail-x,100%) + .5px));mask-image:linear-gradient(90deg,#000 0 calc(var(--dem-fill-tail-x,100%) - .5px),rgba(0,0,0,0) calc(var(--dem-fill-tail-x,100%) + .5px));background:repeating-linear-gradient(90deg,rgba(255,255,255,.20) 0 .6px,transparent .6px 5px),repeating-linear-gradient(180deg,rgba(20,50,110,.13) 0 .6px,transparent .6px 5px),linear-gradient(90deg,var(--dem-c1,#e2ecfe) 0%,var(--dem-c2,#c4d8fd) 26%,var(--dem-c3,#a0bcfb) 58%,var(--dem-c4,#7097f9) 86%,var(--dem-accent,#4a84ff) 100%)}
.dem-fill::before{content:'';position:absolute;inset:0;border-radius:inherit;pointer-events:none;z-index:5;opacity:0;background:linear-gradient(180deg,rgba(255,255,255,.52) 0%,rgba(255,255,255,.26) 55%,rgba(255,255,255,.14) 100%)}
.dem-fill::after{content:'';position:absolute;inset:0;border-radius:inherit;pointer-events:none;background:none;box-shadow:inset 0 -6px 10px -8px rgba(8,20,48,.22);opacity:.72}
.dem-fill-fade{position:absolute;left:0;top:0;bottom:0;width:16%;pointer-events:none;background:linear-gradient(90deg,color-mix(in srgb,var(--dem-slot-bg,rgba(150,160,175,.18)) 18%,transparent) 0%,rgba(0,0,0,0) 100%)}
.dem-mosaic{--dem-head-cut:min(var(--dem-track-radius,999px),calc(var(--dem-fill-h,30px) / 2));position:absolute;left:0;top:0;height:var(--dem-fill-h,30px);width:0;overflow:visible;pointer-events:none;transform:translate3d(0,var(--dem-rail-ty,0px),0) scaleX(var(--dem-rail-sx,1)) scaleY(var(--dem-fill-sy,1)) skewX(var(--dem-rail-skew,0deg)) skewY(var(--dem-rail-skew-y,0deg));transform-origin:var(--dem-rail-origin-x,var(--dem-rail-base-origin,100%)) 50%;-webkit-mask-clip:no-clip;mask-clip:no-clip;-webkit-mask-image:linear-gradient(90deg,rgba(0,0,0,0) 0 calc(var(--dem-head-cut) - .5px),#000 calc(var(--dem-head-cut) + .5px)),linear-gradient(180deg,rgba(0,0,0,0) 0 calc(var(--dem-head-cut) - .5px),#000 calc(var(--dem-head-cut) + .5px) calc(100% - var(--dem-head-cut) + .5px),rgba(0,0,0,0) calc(100% - var(--dem-head-cut) + .5px)),radial-gradient(circle at var(--dem-head-cut) var(--dem-head-cut),#000 calc(var(--dem-head-cut) - 1px),rgba(0,0,0,0) var(--dem-head-cut)),radial-gradient(circle at var(--dem-head-cut) calc(100% - var(--dem-head-cut)),#000 calc(var(--dem-head-cut) - 1px),rgba(0,0,0,0) var(--dem-head-cut));mask-image:linear-gradient(90deg,rgba(0,0,0,0) 0 calc(var(--dem-head-cut) - .5px),#000 calc(var(--dem-head-cut) + .5px)),linear-gradient(180deg,rgba(0,0,0,0) 0 calc(var(--dem-head-cut) - .5px),#000 calc(var(--dem-head-cut) + .5px) calc(100% - var(--dem-head-cut) + .5px),rgba(0,0,0,0) calc(100% - var(--dem-head-cut) + .5px)),radial-gradient(circle at var(--dem-head-cut) var(--dem-head-cut),#000 calc(var(--dem-head-cut) - 1px),rgba(0,0,0,0) var(--dem-head-cut)),radial-gradient(circle at var(--dem-head-cut) calc(100% - var(--dem-head-cut)),#000 calc(var(--dem-head-cut) - 1px),rgba(0,0,0,0) var(--dem-head-cut));clip-path:inset(calc(-1 * var(--dem-scatter-clip,0px)) var(--dem-knob-tail-inset,15px) calc(-1 * var(--dem-scatter-clip,0px)) 0)}
.dem-mosaic-clip{position:absolute;left:0;top:var(--dem-band-inset,0px);width:100%;height:var(--dem-fill-h,30px);pointer-events:none;overflow:visible;z-index:1;clip-path:inset(calc(-1 * var(--dem-scatter-clip,0px) - 12px) 0 calc(-1 * var(--dem-scatter-clip,0px) - 12px) -10%);-webkit-mask-clip:no-clip;mask-clip:no-clip;-webkit-mask-image:linear-gradient(90deg,#000 0 calc(var(--dem-fill-tail-x,100%) - .5px),rgba(0,0,0,0) calc(var(--dem-fill-tail-x,100%) + .5px));mask-image:linear-gradient(90deg,#000 0 calc(var(--dem-fill-tail-x,100%) - .5px),rgba(0,0,0,0) calc(var(--dem-fill-tail-x,100%) + .5px))}
.dem-mosaic-canvas{position:absolute;left:0;top:0;display:block;pointer-events:none}
.dem-track[data-live='1'] .dem-fill,.dem-track[data-live='1'] .dem-flush-clip,.dem-codex-purple,.dem-codex-mobius-wrap{contain:layout style paint}
.dem-track[data-live='1'] .dem-fill{top:0;transform:none;transition:none}
.dem-track[data-live='1'] .dem-mosaic-clip,.dem-track[data-live='1'] .dem-mosaic,.dem-track[data-live='1'] .dem-wave{-webkit-mask-image:none;mask-image:none;clip-path:none}
.dem-track[data-live='1'] .dem-knob{left:0;transition:none;will-change:transform}
.dem-track[data-live='1'] .dem-knob::after{will-change:opacity,transform}
.dem-track[data-live='1'] .dem-flush{will-change:opacity,transform}
.dem-track[data-live='1'] .dem-fill::before{display:none}
.dem-track[data-live='1'] .dem-flush-clip::before{content:'';position:absolute;inset:0;border-radius:inherit;pointer-events:none;opacity:0;will-change:opacity;background:linear-gradient(180deg,rgba(255,255,255,.52) 0%,rgba(255,255,255,.26) 55%,rgba(255,255,255,.14) 100%)}
.dem-track[data-mosaic-form='wave'] .dem-fill{background:rgba(var(--dem-accent-rgb,74,132,255),.32);transition:opacity .28s ease}
.dem-track[data-wave-on] .dem-fill{opacity:0}
@media (prefers-reduced-motion:reduce){.dem-track[data-mosaic-form='wave'] .dem-fill{transition:none}}
.dem-track:not([data-live='1'])[data-mosaic-form='wave']:not([data-wave-on]) .dem-mosaic-clip{visibility:hidden}
.dem-wave{position:absolute;left:0;top:0;pointer-events:none}
.dem-track[data-wave-on] .dem-marks{opacity:0;transition:opacity .53s linear}
.dem-track[data-mosaic-form='wave'][data-max='1'][data-measured='0'] .dem-marks,.dem-track[data-wave-on][data-measured='0'] .dem-marks{opacity:0;transition:none}
.dem-marks{position:absolute;inset:var(--dem-band-inset,0px) 0;pointer-events:none;z-index:3;transform-origin:var(--dem-rail-origin-x,var(--dem-rail-base-origin,50%)) 50%;transform:translate3d(0,var(--dem-rail-ty,0px),0) scaleX(var(--dem-rail-sx,1)) scaleY(var(--dem-rail-sy,1)) skewX(var(--dem-rail-skew,0deg)) skewY(var(--dem-rail-skew-y,0deg));will-change:transform}
.dem-mark{position:absolute;top:50%;width:4px;height:4px;margin:-2px 0 0 -2px;border-radius:50%;background:#64789C;pointer-events:none;transition:transform .14s ease,background-color .14s ease,box-shadow .14s ease}
.dem-mark--bar{width:3px;height:12px;margin:-6px 0 0 -1.5px;border-radius:1px;background:#92A4C2}
.dem-mark[data-active='1']{transform:scale(1.5);background:var(--dem-accent,#4a84ff);box-shadow:0 0 6px rgba(var(--dem-accent-rgb,74,132,255),.55)}
.dem-mark--bar[data-active='1']{transform:scaleX(1.3) scaleY(1.18)}
.dem-knob{position:absolute;top:50%;left:var(--dem-knob-x,0px);width:var(--dem-knob-w,30px);height:var(--dem-knob-size,30px);margin:calc(var(--dem-knob-size,30px) * -0.5) 0 0 calc(var(--dem-knob-r,15px) * -1);box-sizing:border-box;z-index:4;border:0;--dem-knob-cap-r:min(var(--dem-knob-radius,999px),calc(var(--dem-knob-w,30px) * var(--dem-knob-sx,1) * 0.5),calc(var(--dem-knob-size,30px) * var(--dem-knob-sy,1) * 0.5));border-radius:calc(var(--dem-knob-cap-r) / var(--dem-knob-sx,1)) / calc(var(--dem-knob-cap-r) / var(--dem-knob-sy,1));background:var(--dem-knob-fill,#ffffff);box-shadow:inset 0 0 0 var(--dem-knob-ring-w,1px) var(--dem-knob-ring,#dfeafd),var(--dem-knob-sheen,inset 0 1px 1px rgba(255,255,255,.95)),0 0 0 1px var(--dem-knob-guard,#dde3ec),0 2px 8px rgba(8,14,26,.18),0 1px 2px rgba(8,14,26,.10);transform-origin:50% 50%;transform:translate3d(0,var(--dem-knob-ty,0px),0) scaleX(var(--dem-knob-sx,1)) scaleY(var(--dem-knob-sy,1));will-change:auto;pointer-events:none;transition:left .3s cubic-bezier(.22,1,.36,1)}
.dem-track[data-knob-shape='disc'] .dem-knob,.dem-knob[data-knob-shape='disc']{width:var(--dem-knob-size,30px);height:var(--dem-knob-size,30px);margin-left:calc(var(--dem-knob-size,30px) * -0.5);border-radius:50%!important}
.dem-track[data-measured='0'] .dem-knob,.dem-track[data-measured='0'] .dem-fill{transition:none}
.dem-track[data-ready='0']{opacity:0;pointer-events:none;height:0;margin-top:0;margin-bottom:0;padding-top:0;padding-bottom:0}
.dem-track[data-dragging='1'] .dem-knob,.dem-track[data-dragging='1'] .dem-fill{transition:none}
.dem-track[data-dragging='1'] .dem-knob{will-change:transform}
.dem-track[data-snapping='1'] .dem-knob,.dem-track[data-snapping='1'] .dem-fill{transition:none}
.dem-knob::after{content:'';position:absolute;inset:0;border-radius:inherit;opacity:0;transform:scale(1.06);pointer-events:none;transition:opacity 2.2s cubic-bezier(.4,0,.2,1),transform 2.2s cubic-bezier(.4,0,.2,1)}
.dem-track .dem-knob::after{
  --halo-color:rgba(var(--dem-accent-rgb,74,132,255),var(--dem-burst-alpha,.5));
  box-shadow:0 0 6px 1px var(--halo-color),0 0 16px 3px var(--halo-color),0 0 26px 2px var(--halo-color);
}
.dem-track[data-halo='1'] .dem-knob::after{opacity:1;transform:scale(1);transition:opacity .16s ease-out,transform .16s ease-out}
.dem-flush-clip{position:absolute;inset:var(--dem-band-inset,0px) 0;border-radius:var(--dem-track-radius,999px);overflow:hidden;pointer-events:none;z-index:1;transform:translate3d(0,var(--dem-rail-ty,0px),0) scaleX(var(--dem-rail-sx,1)) scaleY(var(--dem-rail-sy,1)) skewX(var(--dem-rail-skew,0deg)) skewY(var(--dem-rail-skew-y,0deg));transform-origin:var(--dem-rail-origin-x,var(--dem-rail-base-origin,100%)) 50%;will-change:transform}
.dem-flush{position:absolute;inset:0;border-radius:var(--dem-track-radius,999px);pointer-events:none;opacity:0;background:radial-gradient(115% 170% at 100% 50%,rgba(255,255,255,.94) 0%,rgba(var(--dem-accent-rgb,74,132,255),.34) 26%,rgba(var(--dem-accent-rgb,74,132,255),0) 64%)}
.dem-track[data-burst='1']::after{box-shadow:inset 0 0 0 1px rgba(var(--dem-accent-rgb,74,132,255),var(--dem-glow-alpha,.45)),0 0 20px 2px rgba(var(--dem-accent-rgb,74,132,255),var(--dem-glow-alpha,.45));transition-duration:.16s;transition-timing-function:ease-out}
.dem-track[data-burst='1'][data-burst-style='ripple'] .dem-flush{transform-origin:100% 50%;animation:demFlush .8s cubic-bezier(.22,1,.36,1) forwards}
.dem-track[data-burst='1'][data-burst-style='ripple'] .dem-fill::before,.dem-track[data-live='1'][data-burst='1'][data-burst-style='ripple'] .dem-flush-clip::before{animation:demGlow .75s ease-out}
/* 最高档点亮样式：ripple / scan / shatter / pulse */
@keyframes demFlush{0%{opacity:0;transform:scaleX(.035)}16%{opacity:.6}64%{opacity:.3}100%{opacity:0;transform:scaleX(1)}}
@keyframes demGlow{0%{opacity:0}26%{opacity:.52}100%{opacity:0}}
.dem-track[data-burst='1'][data-burst-style='scan'] .dem-flush{background:linear-gradient(90deg,transparent 0%,rgba(255,255,255,.95) 7%,rgba(255,255,255,.45) 20%,transparent 42%);transform-origin:100% 50%;animation:demScan .95s cubic-bezier(.2,.75,.25,1) forwards}
.dem-track[data-burst='1'][data-burst-style='scan'] .dem-fill::before,.dem-track[data-live='1'][data-burst='1'][data-burst-style='scan'] .dem-flush-clip::before{animation:demScanGlow .95s ease-out}
@keyframes demScan{0%{opacity:0;transform:translateX(64%) scaleX(.42)}10%{opacity:1}70%{opacity:.55}100%{opacity:0;transform:translateX(-82%) scaleX(.42)}}
@keyframes demScanGlow{0%{opacity:0}34%{opacity:.40}100%{opacity:0}}
.dem-track[data-burst='1'][data-burst-style='shatter'] .dem-fill::before,.dem-track[data-live='1'][data-burst='1'][data-burst-style='shatter'] .dem-flush-clip::before{animation:demShatter .6s ease-out}
.dem-track[data-burst='1'][data-burst-style='shatter'] .dem-flush{background:linear-gradient(180deg,rgba(255,255,255,.55) 0%,rgba(255,255,255,.28) 100%);animation:demShatter .6s ease-out}
@keyframes demShatter{0%{opacity:0}14%{opacity:.78}46%{opacity:.08}100%{opacity:0}}
.dem-track[data-burst='1'][data-burst-style='pulse'] .dem-flush{background:radial-gradient(125% 100% at 100% 50%,rgba(255,255,255,.88) 0%,rgba(255,255,255,.38) 40%,transparent 80%);transform-origin:100% 50%;animation:demPulseSweep 2.4s cubic-bezier(.4,0,.3,1) forwards}
.dem-track[data-burst='1'][data-burst-style='pulse'] .dem-fill::before,.dem-track[data-live='1'][data-burst='1'][data-burst-style='pulse'] .dem-flush-clip::before{animation:demPulse 2.4s ease-in-out}
.dem-track[data-burst='1'][data-burst-style='pulse'] .dem-knob::after{animation:demPulseHalo 2.4s ease-in-out forwards}
@keyframes demPulseSweep{0%{opacity:0;transform:scaleX(.05)}22%{opacity:.6;transform:scaleX(.56)}46%{opacity:.28;transform:scaleX(.84)}68%{opacity:.55;transform:scaleX(1)}100%{opacity:0;transform:scaleX(1)}}
@keyframes demPulse{0%{opacity:0}20%{opacity:.42}38%{opacity:.06}60%{opacity:.30}100%{opacity:0}}
@keyframes demPulseHalo{0%{opacity:.15;transform:scale(.97)}22%{opacity:.6;transform:scale(1.03)}38%{opacity:.22;transform:scale(.99)}68%{opacity:.5;transform:scale(1.02)}100%{opacity:.15;transform:scale(1)}}
/* 霓虹（codex） */
.dem-track[data-rail='codex'] .dem-fill{--dem-fill-tail-x:calc(100% - var(--dem-knob-tail-inset,var(--dem-knob-r,15px)));border-radius:var(--dem-track-radius,999px) var(--dem-fill-tail-radius,15px) var(--dem-fill-tail-radius,15px) var(--dem-track-radius,999px);background:var(--dem-accent,#4a84ff)}
.dem-track[data-rail='codex'] .dem-fill-fade{display:none}
.dem-track[data-rail='codex'] .dem-mosaic-clip{display:none}
.dem-track[data-rail='codex'] .dem-mark{opacity:1;scale:1;transition:opacity .46s cubic-bezier(.22,.61,.36,1) calc(20ms + var(--dem-mark-i,0) * 28ms),scale .56s cubic-bezier(.16,.92,.28,1) calc(20ms + var(--dem-mark-i,0) * 28ms),transform .14s ease,background-color .14s ease,box-shadow .14s ease}
.dem-track[data-rail='codex'][data-codex-top='1'] .dem-mark{opacity:0;scale:.24;transition:opacity .34s cubic-bezier(.4,0,.2,1) calc(var(--dem-mark-i,0) * 30ms),scale .38s cubic-bezier(.4,0,.2,1) calc(var(--dem-mark-i,0) * 30ms),transform .14s ease,background-color .14s ease,box-shadow .14s ease}
.dem-track[data-rail='codex'][data-codex-top='1'][data-measured='0'] .dem-mark{opacity:0;scale:.24;transition:none}
@keyframes demCodexRipple{0%{opacity:0}30%{opacity:clamp(0,calc((var(--dem-neon-peak-ripple,1.1) - 1) * 2.2),.72)}100%{opacity:0}}
@keyframes demCodexScan{0%{opacity:0}45%{opacity:clamp(0,calc((var(--dem-neon-peak-scan,1.12) - 1) * 2.2),.78)}100%{opacity:0}}
@keyframes demCodexShatter{0%{opacity:0}14%{opacity:clamp(0,calc((var(--dem-neon-peak-shatter,1.14) - 1) * 2.6),.88)}48%{opacity:.06}100%{opacity:0}}
@keyframes demCodexPulse{0%{opacity:0}20%{opacity:clamp(0,calc((var(--dem-neon-peak-pulse,1.1) - 1) * 2.2),.72)}38%{opacity:.05}60%{opacity:clamp(0,calc((var(--dem-neon-peak-pulse,1.1) - 1) * 1.75),.58)}100%{opacity:0}}
.dem-track[data-rail='codex'][data-burst='1'][data-burst-style='ripple'] .dem-fill::before,.dem-track[data-live='1'][data-rail='codex'][data-burst='1'][data-burst-style='ripple'] .dem-flush-clip::before{animation:demCodexRipple var(--dem-neon-dur-ripple,.9s) cubic-bezier(.33,.06,.36,1)}
.dem-track[data-rail='codex'][data-burst='1'][data-burst-style='scan'] .dem-fill::before,.dem-track[data-live='1'][data-rail='codex'][data-burst='1'][data-burst-style='scan'] .dem-flush-clip::before{animation:demCodexScan var(--dem-neon-dur-scan,1s) cubic-bezier(.33,.06,.36,1)}
.dem-track[data-rail='codex'][data-burst='1'][data-burst-style='shatter'] .dem-fill::before,.dem-track[data-live='1'][data-rail='codex'][data-burst='1'][data-burst-style='shatter'] .dem-flush-clip::before{animation:demCodexShatter var(--dem-neon-dur-shatter,.8s) ease-out}
.dem-track[data-rail='codex'][data-burst='1'][data-burst-style='pulse'] .dem-fill::before,.dem-track[data-live='1'][data-rail='codex'][data-burst='1'][data-burst-style='pulse'] .dem-flush-clip::before{animation:demCodexPulse var(--dem-neon-dur-pulse,2.4s) ease-in-out}
.dem-track[data-rail='codex'] .dem-codex{position:absolute;inset:0;overflow:hidden;pointer-events:none;contain:layout style paint;opacity:0;transition:opacity .46s cubic-bezier(.4,0,.2,1) .16s}
.dem-track[data-rail='codex'][data-max='1'] .dem-codex{opacity:1;transition:opacity .34s cubic-bezier(.3,.1,.3,1) .06s}
.dem-track[data-rail='codex'][data-max='1']:not([data-burst='1'])::after{box-shadow:0 0 0 1px rgba(var(--dem-neon-v1,84,16,240),.22),0 0 14px 0 rgba(var(--dem-neon-v1,84,16,240),.24);transition-duration:.38s;transition-timing-function:ease-out}
.dem-track[data-rail='codex'] .dem-codex-grad{position:absolute;inset:0;background:var(--dem-neon-gradient,linear-gradient(90deg,#2F5BFF 0%,#4A42F6 32%,#591BF0 66%,#6C22F8 100%))}
.dem-track[data-rail='codex'] .dem-codex-mesh{position:absolute;inset:-95% -42%;pointer-events:none;z-index:1;animation-play-state:paused}
.dem-track[data-rail='codex'] .dem-codex-mesh--blue{background:radial-gradient(38% 115% at 24% 52%,rgba(var(--dem-neon-b1,42,130,255),.96) 0%,rgba(var(--dem-neon-b2,66,148,255),.76) 38%,rgba(var(--dem-neon-b2,66,148,255),.21) 64%,rgba(var(--dem-neon-b1,42,130,255),0) 82%);animation:demCodexSilkBlue calc(8.6s / var(--dem-neon-speed,1)) ease-in-out infinite;animation-play-state:paused}
.dem-track[data-rail='codex'] .dem-codex-mesh--white{background:radial-gradient(27% 102% at 32% 48%,rgba(198,220,255,.17) 0%,rgba(var(--dem-neon-w1,170,202,255),.12) 28%,rgba(var(--dem-neon-w2,142,136,255),.04) 54%,rgba(var(--dem-neon-w2,142,136,255),0) 72%);animation:demCodexSilkWhite calc(6.6s / var(--dem-neon-speed,1)) cubic-bezier(.45,.05,.55,.95) infinite;animation-play-state:paused}
.dem-track[data-rail='codex'] .dem-codex-mesh--lavender{background:radial-gradient(34% 102% at 56% 56%,rgba(var(--dem-neon-l1,186,132,255),.38) 0%,rgba(var(--dem-neon-l2,152,94,255),.24) 40%,rgba(var(--dem-neon-l2,152,94,255),0) 73%);animation:demCodexSilkLavender calc(10.4s / var(--dem-neon-speed,1)) ease-in-out infinite;animation-play-state:paused}
.dem-track[data-rail='codex'] .dem-codex-mesh--violet{background:radial-gradient(36% 116% at 78% 48%,rgba(var(--dem-neon-v1,84,16,240),.94) 0%,rgba(var(--dem-neon-v2,114,36,252),.56) 46%,rgba(var(--dem-neon-v1,84,16,240),0) 78%);animation:demCodexSilkViolet calc(7.8s / var(--dem-neon-speed,1)) ease-in-out infinite;animation-play-state:paused}
.dem-track[data-rail='codex'][data-max='1'] .dem-codex-mesh{animation-play-state:running}
@keyframes demCodexSilkBlue{0%,100%{transform:translate3d(-14%,5%,0) scaleX(.92) rotate(-3deg);opacity:.92}50%{transform:translate3d(32%,-6%,0) scaleX(1.28) rotate(3deg);opacity:1}}
@keyframes demCodexSilkWhite{0%,100%{transform:translate3d(-16%,-4%,0) scaleX(.86) skewX(-20deg);opacity:.76}50%{transform:translate3d(28%,4%,0) scaleX(1.24) skewX(-8deg);opacity:.90}}
@keyframes demCodexSilkLavender{0%,100%{transform:translate3d(20%,6%,0) scaleX(.96) skewX(14deg);opacity:.80}50%{transform:translate3d(-26%,-6%,0) scaleX(1.26) skewX(-12deg);opacity:.98}}
@keyframes demCodexSilkViolet{0%,100%{transform:translate3d(14%,-3%,0) scaleX(.96);opacity:.86}50%{transform:translate3d(-22%,3%,0) scaleX(1.22);opacity:1}}
.dem-track[data-rail='codex'] .dem-codex-wipe{position:absolute;top:0;bottom:0;left:0;right:-96px;z-index:3;pointer-events:none;transform:translateX(-100%);background:linear-gradient(90deg,var(--dem-accent,#4a84ff) 0 calc(100% - 96px),color-mix(in srgb,var(--dem-accent,#4a84ff) 84%,transparent) calc(100% - 70px),color-mix(in srgb,var(--dem-accent,#4a84ff) 56%,transparent) calc(100% - 46px),color-mix(in srgb,var(--dem-accent,#4a84ff) 26%,transparent) calc(100% - 22px),rgba(0,0,0,0) 100%)}
.dem-track[data-rail='codex'] .dem-codex-wipe[data-run='1']{animation:demCodexWipeIn .98s cubic-bezier(.36,.04,.3,1) .05s both}
.dem-track[data-rail='codex'] .dem-codex-wipe[data-run='0']{animation:demCodexWipeOut .7s cubic-bezier(.4,0,.28,1) both}
.dem-track[data-rail='codex'] .dem-codex-wipe[data-run='static']{animation:none;transform:translateX(-100%)}
.dem-track[data-rail='codex'] .dem-codex-wipe[data-run='hold']{animation:none;transform:translateX(0)}
@keyframes demCodexWipeIn{from{transform:translateX(0)}to{transform:translateX(-100%)}}
@keyframes demCodexWipeOut{from{transform:translateX(-100%)}to{transform:translateX(0)}}
.dem-track[data-rail='codex'] .dem-codex-dust{position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:2;contain:layout style paint;-webkit-mask-image:linear-gradient(90deg,transparent 0%,#000 6%,#000 94%,transparent 100%);mask-image:linear-gradient(90deg,transparent 0%,#000 6%,#000 94%,transparent 100%)}
.dem-codex-dust-canvas{position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none;will-change:transform}
.dem-track[data-rail='codex'] .dem-codex-fw{position:absolute;inset:0;pointer-events:none;z-index:4}
.dem-codex-fw-canvas{position:absolute;left:-48px;top:-48px;pointer-events:none;display:block;will-change:transform}
.dem-codex-grad-flow{position:absolute;top:0;bottom:0;left:0;width:240%;pointer-events:none;will-change:transform}
.dem-track[data-rail='codex'][data-codex-form='mobius'] .dem-fill{background:var(--dem-mob-p-grad,var(--dem-purple-gradient,linear-gradient(90deg,#2D1878 0%,#441FB0 52%,#5B25D9 100%)))}
.dem-track[data-rail='codex'][data-codex-form='mobius'] .dem-codex{left:0;top:0;bottom:0;right:auto;width:var(--dem-track-w,100%);z-index:1;transition:opacity .55s ease-out}
.dem-track[data-rail='codex'][data-codex-form='mobius'][data-max='1'] .dem-codex{opacity:1;transition:opacity .82s cubic-bezier(.28,.06,.22,1)}
.dem-track[data-rail='codex'][data-codex-form='mobius'] .dem-codex-grad{overflow:hidden;background:var(--dem-mob-max-grad,linear-gradient(90deg,#122454 0%,#2b1c6d 52%,#401e88 100%))}
.dem-track[data-rail='codex'][data-codex-form='mobius'] .dem-codex-mesh--blue{background:radial-gradient(34% 120% at 30% 52%,rgba(var(--dem-mob-b1,var(--dem-neon-b1,42,130,255)),.94) 0%,rgba(var(--dem-mob-b2,var(--dem-neon-b2,66,148,255)),.74) 38%,rgba(var(--dem-mob-b2,var(--dem-neon-b2,66,148,255)),.22) 64%,rgba(var(--dem-mob-b1,var(--dem-neon-b1,42,130,255)),0) 82%);animation-name:demMobiusSilkBlue;animation-duration:calc(8.97s / var(--dem-neon-speed,1));animation-timing-function:ease-in-out}
.dem-track[data-rail='codex'][data-codex-form='mobius'] .dem-codex-mesh--white{background:radial-gradient(28% 108% at 32% 48%,rgba(var(--dem-mob-w1,var(--dem-neon-w1,170,202,255)),.18) 0%,rgba(var(--dem-mob-w2,var(--dem-neon-w2,142,136,255)),.097) 32%,rgba(var(--dem-mob-w2,var(--dem-neon-w2,142,136,255)),0) 70%);animation-name:demMobiusSilkWhite;animation-duration:calc(7.37s / var(--dem-neon-speed,1));animation-timing-function:cubic-bezier(.42,.06,.56,.94)}
.dem-track[data-rail='codex'][data-codex-form='mobius'] .dem-codex-mesh--lavender{background:radial-gradient(38% 114% at 58% 56%,rgba(var(--dem-mob-l1,var(--dem-neon-l1,186,132,255)),.42) 0%,rgba(var(--dem-mob-l2,var(--dem-neon-l2,152,94,255)),.244) 42%,rgba(var(--dem-mob-l2,var(--dem-neon-l2,152,94,255)),0) 76%);animation-name:demMobiusSilkLavender;animation-duration:calc(10.90s / var(--dem-neon-speed,1));animation-timing-function:ease-in-out}
.dem-track[data-rail='codex'][data-codex-form='mobius'] .dem-codex-mesh--violet{background:radial-gradient(34% 120% at 70% 48%,rgba(var(--dem-mob-v1,var(--dem-neon-v1,84,16,240)),.92) 0%,rgba(var(--dem-mob-v2,var(--dem-neon-v2,114,36,252)),.56) 46%,rgba(var(--dem-mob-v1,var(--dem-neon-v1,84,16,240)),0) 80%);animation-name:demMobiusSilkViolet;animation-duration:calc(8.33s / var(--dem-neon-speed,1));animation-timing-function:ease-in-out}
.dem-track[data-rail='codex'][data-codex-form='mobius'][data-max='1'] .dem-codex-mesh{animation-play-state:running}
@keyframes demMobiusSilkBlue{0%,100%{transform:translate3d(-32%,7%,0) scaleX(.90) skewX(-12deg);opacity:.90}50%{transform:translate3d(32%,-7%,0) scaleX(1.32) skewX(10deg);opacity:1}}
@keyframes demMobiusSilkWhite{0%,100%{transform:translate3d(-28%,-5%,0) scaleX(.88) skewX(-24deg);opacity:.78}50%{transform:translate3d(36%,5%,0) scaleX(1.28) skewX(-6deg);opacity:1}}
@keyframes demMobiusSilkLavender{0%,100%{transform:translate3d(28%,7%,0) scaleX(.94) skewX(16deg);opacity:.82}50%{transform:translate3d(-32%,-7%,0) scaleX(1.30) skewX(-14deg);opacity:1}}
@keyframes demMobiusSilkViolet{0%,100%{transform:translate3d(32%,-4%,0) scaleX(.94);opacity:.88}50%{transform:translate3d(-24%,4%,0) scaleX(1.28);opacity:1}}
.dem-codex-purple{position:absolute;top:0;left:0;bottom:0;width:var(--dem-track-w,100%);pointer-events:none;z-index:0;overflow:hidden}
.dem-codex-purple::after{content:'';position:absolute;inset:0;pointer-events:none;z-index:2;background:linear-gradient(90deg,rgba(var(--dem-mob-ps2,var(--dem-purple-s2,146,102,255)),.05) 0%,rgba(var(--dem-mob-ps1,var(--dem-purple-s1,196,158,255)),.16) 100%);opacity:clamp(0,calc((var(--dem-purple-bright,1) - .88) * 4.545),1);transition:opacity .38s ease}
.dem-codex-purple-grad{position:absolute;inset:0;overflow:hidden;background:var(--dem-mob-p-grad,var(--dem-purple-gradient,linear-gradient(90deg,#2D1878 0%,#441FB0 52%,#5B25D9 100%)))}
.dem-codex-pcloud{position:absolute;inset:-95% -42%;pointer-events:none;will-change:transform,opacity}
.dem-codex-pcloud--deep{background:radial-gradient(36% 118% at 30% 52%,rgba(var(--dem-mob-pb1,var(--dem-purple-b1,58,30,196)),.94) 0%,rgba(var(--dem-mob-pb2,var(--dem-purple-b2,81,38,230)),.62) 44%,rgba(var(--dem-mob-pb1,var(--dem-purple-b1,58,30,196)),0) 78%)}
.dem-codex-pcloud--orchid{background:radial-gradient(36% 114% at 68% 48%,rgba(var(--dem-mob-po1,var(--dem-purple-o1,136,70,255)),.90) 0%,rgba(var(--dem-mob-po2,var(--dem-purple-o2,169,107,255)),.54) 46%,rgba(var(--dem-mob-po1,var(--dem-purple-o1,136,70,255)),0) 78%)}
.dem-codex-pcloud--sheen{background:radial-gradient(30% 106% at 46% 50%,rgba(var(--dem-mob-ps1,var(--dem-purple-s1,196,158,255)),.42) 0%,rgba(var(--dem-mob-ps2,var(--dem-purple-s2,146,102,255)),.16) 44%,rgba(var(--dem-mob-ps2,var(--dem-purple-s2,146,102,255)),0) 72%)}
.dem-codex-mobius-wrap{position:absolute;top:0;left:0;bottom:0;width:var(--dem-track-w,100%);pointer-events:none;z-index:2}
.dem-codex-mobius-canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
/* 编排（harness） */
.dem-track[data-rail='harness'] .dem-fill{background:linear-gradient(90deg,rgb(var(--dem-harness-mid,44,102,235)) 0%,rgb(var(--dem-harness-mid,44,102,235)) 34%,var(--dem-accent,#4a84ff) 84%,rgb(var(--dem-harness-bright,106,166,250)) 100%);background:linear-gradient(90deg,color-mix(in srgb,rgb(var(--dem-harness-deep,21,52,138)) 52%,rgb(var(--dem-harness-mid,44,102,235))) 0%,color-mix(in srgb,rgb(var(--dem-harness-deep,21,52,138)) 52%,rgb(var(--dem-harness-mid,44,102,235))) 34%,var(--dem-accent,#4a84ff) 84%,rgb(var(--dem-harness-bright,106,166,250)) 100%)}
.dem-track[data-rail='harness'] .dem-harness-flow{position:absolute;inset:-80% -40%;pointer-events:none;background:radial-gradient(34% 115% at 36% 48%,rgba(var(--dem-harness-bright,106,166,250),.56) 0%,rgba(var(--dem-accent-rgb,74,132,255),.18) 46%,rgba(var(--dem-accent-rgb,74,132,255),0) 78%),radial-gradient(30% 105% at 74% 52%,rgba(226,244,255,.38) 0%,rgba(226,244,255,0) 72%);will-change:transform,opacity;animation:demHarnessSilk calc(7.2s / var(--dem-neon-speed,1)) ease-in-out infinite;animation-play-state:paused}
.dem-track[data-rail='harness'][data-max='1'] .dem-harness-flow{animation-play-state:running}
@keyframes demHarnessSilk{0%,100%{transform:translate3d(-16%,-4%,0) scaleX(.90) skewX(-16deg);opacity:.82}50%{transform:translate3d(20%,4%,0) scaleX(1.22) skewX(-8deg);opacity:1}}
.dem-track[data-rail='harness'][data-max='1']:not([data-burst='1'])::after{box-shadow:0 0 0 1px rgba(var(--dem-accent-rgb,74,132,255),0),0 0 15px 0 rgba(var(--dem-accent-rgb,74,132,255),.24);transition-duration:.38s;transition-timing-function:ease-out}
.dem-track[data-rail='harness'] .dem-fill-fade{display:none}
.dem-track[data-rail='harness'][data-burst='1'] .dem-fill::before{animation:none}
.dem-track[data-rail='harness'] .dem-marks{display:none}
.dem-track[data-rail='harness']::after,.dem-track[data-rail='harness']>.dem-track-fx{background:linear-gradient(180deg,rgba(255,255,255,.075) 0%,rgba(255,255,255,.02) 34%,rgba(255,255,255,0) 62%)}
.dem-harness-layer{position:absolute;left:0;right:0;top:-50px;bottom:-50px;pointer-events:none;z-index:3;transform:translate3d(0,var(--dem-rail-ty,0px),0) scaleX(var(--dem-rail-sx,1)) scaleY(var(--dem-fill-sy,1)) skewX(var(--dem-rail-skew,0deg)) skewY(var(--dem-rail-skew-y,0deg));transform-origin:var(--dem-rail-origin-x,var(--dem-rail-base-origin,100%)) 50%}
.dem-harness-canvas{display:block;width:100%;height:100%}
.dem-note-anchor{position:relative;height:0;pointer-events:none;z-index:1}
.dem-note-anchor canvas{position:absolute;display:block;left:0;width:100%;height:74px;top:-52px}
/* 提示条与配置面板 */
.dem-hint{margin-top:6px;font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary,#6b7280)}
.dem-cfg{box-sizing:border-box;display:flex;flex-direction:column;gap:14px;min-width:0;max-width:100%;padding:16px;border:1px solid var(--dsw-alias-border-l1,#dfe6f0);border-radius:16px;background:var(--dsw-alias-card-fill,#ffffff);box-shadow:0 1px 2px rgba(16,24,40,.06);font-size:13px;line-height:20px;color:var(--dsw-alias-label-primary,#172033)}
.dem-cfg-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap}
.dem-cfg-head-copy{display:flex;flex-direction:column;gap:2px;min-width:0}
.dem-cfg-title-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.dem-cfg-title{font-size:15px;font-weight:650;letter-spacing:.01em}
.dem-cfg-badge{padding:1px 8px;border-radius:999px;font-size:11px;line-height:17px;font-weight:600;color:var(--dem-accent,#4a84ff);background:color-mix(in srgb,var(--dem-accent,#4a84ff) 12%,transparent);border:1px solid color-mix(in srgb,var(--dem-accent,#4a84ff) 26%,transparent)}
.dem-cfg-desc{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary,#667085)}
.dem-cfg-preview{box-sizing:border-box;max-width:100%;padding:14px 16px 12px;border-radius:14px;overflow:hidden;background:color-mix(in srgb,var(--dem-accent,#4a84ff) 4%,var(--dsw-alias-bg-base,#f5f8fd));border:1px solid var(--dsw-alias-border-l1,#d9e4f2);box-shadow:inset 0 1px 0 color-mix(in srgb,var(--dsw-alias-label-primary,#ffffff) 4%,transparent)}
.dem-cfg-preview[data-bg='light']{--dsw-alias-label-primary:#172033;--dsw-alias-label-secondary:#667085;--dsw-alias-card-fill:#ffffff;--dsw-alias-border-l1:#d9e4f2;--dsw-alias-interactive-bg-hover:#eaf0f8;background:linear-gradient(180deg,#f8fbff 0%,#edf3fb 100%);border-color:#d9e4f2;box-shadow:inset 0 1px 0 #ffffff;color:#172033}
.dem-cfg-preview[data-bg='dark']{--dsw-alias-label-primary:#eef2fb;--dsw-alias-label-secondary:#94a3b8;--dsw-alias-card-fill:#161b26;--dsw-alias-border-l1:rgba(255,255,255,.10);--dsw-alias-interactive-bg-hover:rgba(255,255,255,.08);background:linear-gradient(180deg,#1a202e 0%,#121722 100%);border-color:rgba(255,255,255,.10);box-shadow:inset 0 1px 0 rgba(255,255,255,.06);color:#eef2fb}
.dem-cfg-preview-head{position:relative;z-index:2;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
.dem-cfg-preview-status{display:inline-flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0}
.dem-cfg-preview-label{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary,#667085)}
.dem-cfg-preview-value{font-size:13px;line-height:18px;font-weight:600;min-width:46px;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-primary,#172033)}
.dem-cfg-preview-value[data-hot='1']{font-weight:700}
.dem-cfg-preview-tools{display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap}
.dem-cfg-bg-seg{display:inline-flex;padding:2px;border-radius:8px;gap:1px;background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.06))}
.dem-cfg-bg-btn{appearance:none;border:0;background:transparent;cursor:pointer;padding:2px 8px;border-radius:6px;font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary,#667085);transition:background .15s ease,color .15s ease}
.dem-cfg-bg-btn:hover{color:var(--dsw-alias-label-primary,#172033)}
.dem-cfg-bg-btn[data-on='1']{background:var(--dsw-alias-card-fill,#ffffff);color:var(--dsw-alias-label-primary,#172033);font-weight:600;box-shadow:0 1px 2px rgba(8,14,26,.10)}
.dem-cfg-preview-stage{position:relative;isolation:isolate;transform:translateZ(0);min-height:46px;padding:30px 0 24px}
.dem-cfg-preview-stage .dem-track{width:100%;max-width:100%;margin:0;cursor:grab}
.dem-cfg-preview[data-bg='light'] .dem-cfg-preview-stage .dem-track{--dem-slot-bg:#c8d7e9}
.dem-cfg-preview[data-bg='dark'] .dem-cfg-preview-stage .dem-track{--dem-slot-bg:rgba(255,255,255,.12)}
.dem-cfg-preview-stage .dem-track:active{cursor:grabbing}
.dem-cfg-preview-foot{position:relative;z-index:2;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding-top:8px;border-top:1px solid color-mix(in srgb,var(--dsw-alias-border-l1,#d9e4f2) 70%,transparent)}
.dem-cfg-play{appearance:none;border:1px solid color-mix(in srgb,var(--dem-accent,#4a84ff) 38%,var(--dsw-alias-border-l1,rgba(0,0,0,.12)));background:color-mix(in srgb,var(--dem-accent,#4a84ff) 12%,var(--dsw-alias-card-fill,transparent));color:var(--dsw-alias-label-primary,#172033);font-size:11px;font-weight:600;line-height:16px;padding:4px 11px;border-radius:8px;cursor:pointer;transition:background .16s ease,border-color .16s ease,transform .12s ease}
.dem-cfg-play:hover{border-color:var(--dem-accent,#4a84ff);background:color-mix(in srgb,var(--dem-accent,#4a84ff) 20%,var(--dsw-alias-card-fill,transparent))}
.dem-cfg-play:active{transform:scale(.97)}
.dem-cfg-styles-wrap{display:flex;flex-direction:column;gap:8px;min-width:0}
.dem-cfg-section-bar{display:flex;align-items:baseline;justify-content:space-between;gap:8px;flex-wrap:wrap}
.dem-cfg-section-title{font-size:12px;font-weight:600;color:var(--dsw-alias-label-primary,#172033);letter-spacing:.01em}
.dem-cfg-section-sub{font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary,#667085)}
.dem-cfg-styles{display:grid;grid-template-columns:repeat(auto-fit,minmax(136px,1fr));gap:8px;min-width:0}
.dem-cfg-style-card{appearance:none;position:relative;display:flex;flex-direction:column;gap:8px;text-align:left;padding:10px 11px;border-radius:12px;cursor:pointer;min-width:0;border:1px solid var(--dsw-alias-border-l1,#dfe6f0);background:color-mix(in srgb,var(--dsw-alias-bg-base,#f8fafc) 55%,var(--dsw-alias-card-fill,#ffffff));color:var(--dsw-alias-label-primary,#172033);transition:border-color .16s ease,background .16s ease,box-shadow .16s ease}
.dem-cfg-style-card:hover{border-color:color-mix(in srgb,var(--dem-accent,#4a84ff) 45%,var(--dsw-alias-border-l1,#cbd5e1))}
.dem-cfg-style-card[data-on='1']{border-color:var(--dem-accent,#4a84ff);background:color-mix(in srgb,var(--dem-accent,#4a84ff) 9%,var(--dsw-alias-card-fill,#ffffff));box-shadow:0 0 0 1px color-mix(in srgb,var(--dem-accent,#4a84ff) 32%,transparent)}
.dem-cfg-style-top{display:flex;align-items:center;justify-content:space-between;gap:6px}
.dem-cfg-style-name{font-size:13px;font-weight:600;line-height:18px}
.dem-cfg-style-dot{width:7px;height:7px;border-radius:50%;flex:0 0 7px;background:var(--dsw-alias-border-l1,rgba(128,140,160,.3));transition:background .16s ease,box-shadow .16s ease}
.dem-cfg-style-card[data-on='1'] .dem-cfg-style-dot{background:var(--dem-accent,#4a84ff);box-shadow:0 0 8px rgba(var(--dem-accent-rgb,74,132,255),.7)}
.dem-cfg-style-tag{font-size:11px;line-height:15px;color:var(--dsw-alias-label-secondary,#667085)}
.dem-cfg-glyph{position:relative;height:20px;margin:2px 0;border-radius:10px;overflow:hidden;background:color-mix(in srgb,var(--dsw-alias-border-l1,rgba(128,140,160,.2)) 65%,transparent)}
.dem-cfg-glyph-knob{position:absolute;right:2px;top:50%;width:16px;height:16px;margin-top:-8px;border-radius:6px;background:linear-gradient(180deg,#ffffff 0%,#edf3ff 100%);box-shadow:0 1px 4px rgba(8,14,26,.34),inset 0 0 0 1px rgba(255,255,255,.85);z-index:3;pointer-events:none}
.dem-cfg-glyph--mosaic{background:linear-gradient(90deg,color-mix(in srgb,var(--dem-accent,#4a84ff) 6%,transparent) 0%,color-mix(in srgb,var(--dem-accent,#4a84ff) 24%,transparent) 42%,color-mix(in srgb,var(--dem-accent,#4a84ff) 64%,transparent) 74%,var(--dem-accent,#4a84ff) 100%)}
.dem-cfg-glyph-wall{position:absolute;top:0;bottom:0;right:8px;width:44%;pointer-events:none;background:repeating-linear-gradient(90deg,rgba(255,255,255,.26) 0 1px,transparent 1px 4px),repeating-linear-gradient(180deg,rgba(15,35,88,.22) 0 1px,transparent 1px 4px),linear-gradient(90deg,color-mix(in srgb,var(--dem-c2,#c4d8fd) 40%,transparent) 0%,var(--dem-accent,#4a84ff) 100%);-webkit-mask-image:linear-gradient(90deg,transparent 0%,#000 32%,#000 100%);mask-image:linear-gradient(90deg,transparent 0%,#000 32%,#000 100%)}
.dem-cfg-glyph--mosaic i{position:absolute;display:block;width:4px;height:4px;border-radius:0;background:color-mix(in srgb,var(--dem-accent,#4a84ff) 72%,var(--dem-c2,#c4d8fd));box-shadow:0 0 3px rgba(var(--dem-accent-rgb,74,132,255),.4)}
.dem-cfg-glyph--codex{background:radial-gradient(42% 130% at 32% 48%,rgba(198,220,255,.34) 0%,rgba(var(--dem-neon-w1,170,202,255),.24) 36%,transparent 76%),var(--dem-neon-gradient,linear-gradient(90deg,#2F5BFF,#591BF0,#6C22F8))}
.dem-cfg-glyph--codex i{position:absolute;display:block;width:2.6px;height:2.6px;border-radius:50%;background:#ffffff;box-shadow:0 0 5px rgba(255,255,255,.85)}
.dem-cfg-glyph--harness{overflow:visible;background:linear-gradient(90deg,rgb(var(--dem-harness-deep,21,52,138)) 0%,rgb(var(--dem-harness-mid,44,102,235)) 46%,var(--dem-accent,#4a84ff) 80%,rgb(var(--dem-harness-bright,106,166,250)) 100%)}
.dem-cfg-glyph-line{position:absolute;inset:0;width:100%;height:100%;overflow:visible;pointer-events:none;z-index:1;filter:drop-shadow(0 0 2px rgba(var(--dem-accent-rgb,74,132,255),.85))}
.dem-cfg-glyph--harness i{position:absolute;display:block;width:3.5px;margin-left:-1.75px;border-radius:2px;background:rgba(246,250,255,.95);box-shadow:0 0 5px rgba(var(--dem-accent-rgb,74,132,255),.8);z-index:2}
.dem-cfg-group{display:flex;flex-direction:column;gap:10px;min-width:0;max-width:100%;padding:12px 14px;border-radius:12px;border:1px solid var(--dsw-alias-border-l1,#e4eaf3);background:color-mix(in srgb,var(--dsw-alias-bg-base,#f8fafc) 50%,var(--dsw-alias-card-fill,#ffffff))}
.dem-cfg-group-head{display:flex;align-items:baseline;justify-content:space-between;gap:8px;flex-wrap:wrap}
.dem-cfg-group-title{font-size:11px;font-weight:650;letter-spacing:.06em;text-transform:uppercase;color:var(--dsw-alias-label-secondary,#667085)}
.dem-cfg-row{display:flex;align-items:center;gap:10px;flex-wrap:wrap;min-width:0;max-width:100%;min-height:28px}
.dem-cfg-label{flex:0 0 72px;font-size:12px;color:var(--dsw-alias-label-secondary,#667085);white-space:nowrap}
.dem-cfg-split{display:flex;align-items:center;gap:14px;flex-wrap:wrap;min-width:0}
.dem-cfg-split-item{display:inline-flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0}
.dem-cfg-switches{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:8px;min-width:0}
.dem-cfg-tile{display:flex;align-items:center;justify-content:space-between;gap:10px;min-width:0;padding:8px 10px;border-radius:10px;border:1px solid var(--dsw-alias-border-l1,#e4eaf3);background:var(--dsw-alias-card-fill,#ffffff)}
.dem-cfg-tile-copy{display:flex;flex-direction:column;gap:1px;min-width:0}
.dem-cfg-tile-title{font-size:12px;font-weight:500;line-height:17px;color:var(--dsw-alias-label-primary,#172033)}
.dem-cfg-tile-sub{font-size:11px;line-height:15px;color:var(--dsw-alias-label-secondary,#667085)}
.dem-cfg-switch{position:relative;flex:0 0 36px;width:36px;height:20px;padding:0;border:0;border-radius:999px;background:var(--dsw-alias-border-l1,#d0d8e6);cursor:pointer;transition:background .18s ease,box-shadow .18s ease}
.dem-cfg-switch::after{content:'';position:absolute;left:2px;top:2px;width:16px;height:16px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(8,14,26,.28);transition:transform .18s cubic-bezier(.32,.72,.36,1)}
.dem-cfg-switch[data-on='1']{background:var(--dem-accent,#4a84ff);box-shadow:0 0 0 1px color-mix(in srgb,var(--dem-accent,#4a84ff) 58%,transparent)}
.dem-cfg-switch[data-on='1']::after{transform:translateX(16px)}
.dem-cfg-switch:focus-visible{outline:2px solid var(--dsw-focus-ring-color,#4a84ff);outline-offset:2px}
.dem-cfg-swatches{display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0;max-width:100%}
.dem-cfg-swatch{position:relative;flex:0 0 22px;width:22px;height:22px;padding:0;border-radius:50%;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.12));cursor:pointer;box-shadow:0 1px 2px rgba(15,25,50,.10);transition:transform .16s ease,box-shadow .16s ease}
.dem-cfg-swatch:hover{transform:translateY(-1px);box-shadow:0 3px 8px rgba(15,25,50,.18)}
.dem-cfg-swatch[data-on='1']{box-shadow:0 0 0 2px var(--dsw-alias-card-fill,#ffffff),0 0 0 4px currentColor}
.dem-cfg-color-wrap{display:inline-flex;align-items:center;gap:6px;min-width:0;max-width:100%}
.dem-cfg-picker{position:relative;flex:0 0 24px;width:24px;height:24px;padding:0;border-radius:50%;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.14));background:transparent;cursor:pointer;overflow:hidden}
.dem-cfg-picker::-webkit-color-swatch-wrapper{padding:0}
.dem-cfg-picker::-webkit-color-swatch{border:0;border-radius:50%}
.dem-cfg-hex{width:88px;flex:0 1 88px;min-width:0;height:26px;padding:0 8px;box-sizing:border-box;border-radius:7px;border:1px solid var(--dsw-alias-border-l1,#d0d8e6);background:var(--dsw-alias-bg-base,#ffffff);color:var(--dsw-alias-label-primary,#172033);font-size:12px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;outline:none;text-transform:uppercase}
.dem-cfg-hex:focus{border-color:var(--dem-accent,#4a84ff)}
.dem-cfg-hex[data-invalid='1']{border-color:#ef4444}
.dem-cfg-emoji{width:168px;flex:1 1 168px;min-width:120px;max-width:260px;height:26px;padding:0 8px;box-sizing:border-box;border-radius:7px;border:1px solid var(--dsw-alias-border-l1,#d0d8e6);background:var(--dsw-alias-bg-base,#ffffff);color:var(--dsw-alias-label-primary,#172033);font-size:13px;outline:none}
.dem-cfg-emoji:focus{border-color:var(--dem-accent,#4a84ff)}
.dem-cfg-chip{appearance:none;border:1px solid var(--dsw-alias-border-l1,#d0d8e6);background:var(--dsw-alias-card-fill,#ffffff);color:var(--dsw-alias-label-primary,#172033);border-radius:7px;padding:2px 8px;font-size:11px;line-height:18px;cursor:pointer;transition:border-color .15s ease,background .15s ease}
.dem-cfg-chip:hover{border-color:var(--dem-accent,#4a84ff)}
.dem-cfg-seg{display:inline-flex;max-width:100%;flex-wrap:wrap;padding:2px;border-radius:9px;gap:2px;background:var(--dsw-alias-interactive-bg-hover,#f1f5fa)}
.dem-cfg-opt{appearance:none;border:0;background:transparent;cursor:pointer;padding:3px 10px;border-radius:7px;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary,#667085);transition:background .16s ease,color .16s ease}
.dem-cfg-opt:hover{color:var(--dsw-alias-label-primary,#172033)}
.dem-cfg-opt[data-on='1']{background:color-mix(in srgb,var(--dsw-alias-card-fill,#ffffff) 90%,var(--dem-accent,#4a84ff) 10%);color:var(--dsw-alias-label-primary,#172033);font-weight:600;box-shadow:0 0 0 1px color-mix(in srgb,var(--dem-accent,#4a84ff) 40%,var(--dsw-alias-border-l1,#c3d7f6)),0 1px 2px rgba(15,25,50,.08)}
.dem-cfg-sliders{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px 14px;min-width:0}
.dem-cfg-slider-cell{display:flex;flex-direction:column;gap:5px;min-width:0}
.dem-cfg-slider-top{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px}
.dem-cfg-range{appearance:none;width:100%;height:4px;border-radius:2px;outline:none;cursor:pointer;background:linear-gradient(90deg,var(--dem-accent,#4a84ff) 0%,color-mix(in srgb,var(--dem-accent,#4a84ff) 26%,transparent) 100%)}
.dem-cfg-range::-webkit-slider-thumb{appearance:none;width:14px;height:14px;border-radius:50%;background:var(--dem-knob-fill,#fff);border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.14));box-shadow:0 1px 3px rgba(15,25,50,.24);cursor:grab}
.dem-cfg-value{font-size:12px;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-secondary,#667085)}
.dem-cfg-divider{height:1px;background:var(--dsw-alias-border-l1,rgba(0,0,0,.08));margin:2px 0}
.dem-cfg-reset{appearance:none;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.12));background:transparent;cursor:pointer;padding:4px 10px;border-radius:8px;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary,#667085);transition:color .16s ease,border-color .16s ease}
.dem-cfg-reset:hover{color:var(--dsw-alias-label-primary,#172033);border-color:var(--dem-accent,#4a84ff)}
.dem-cfg-note{font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary,#667085)}
.dem-track,.dem-track::before,.dem-track::after,.dem-track *,.dem-track *::before,.dem-track *::after{corner-shape:round}
.dem-track[data-knob-shape='circle'] .dem-knob{corner-shape:superellipse(1.5)}
.dem-track .dem-knob::after,.dem-track .dem-track-fx::before,.dem-track .dem-track-fx::after{corner-shape:inherit}
.dem-track[data-knob-shape='disc'] .dem-knob,.dem-track[data-knob-shape='disc'] .dem-knob::after{corner-shape:round}
/* 滑块形状专项微调与减弱动效 */
.dem-track[data-knob-shape='circle']{corner-shape:superellipse(1.5)}
.dem-track::before,.dem-track::after,.dem-track>.dem-track-bg,.dem-track>.dem-track-fx,.dem-track .dem-fill-clip,.dem-track .dem-fill,.dem-track .dem-fill::before,.dem-track .dem-fill::after,.dem-track .dem-flush-clip,.dem-track .dem-flush{corner-shape:inherit}
.dem-track[data-knob-shape='blade'] .dem-fill{--dem-fill-tail-x:100%;-webkit-mask-image:none;mask-image:none;clip-path:inset(0 1px 0 0)}
.dem-track[data-knob-shape='circle'] .dem-fill,.dem-track[data-knob-shape='disc'] .dem-fill{--dem-fill-tail-x:100%;--dem-fill-tail-radius:0;-webkit-mask-image:radial-gradient(circle calc(var(--dem-knob-size,30px) / 2) at 100% 50%,transparent 0 calc(var(--dem-knob-size,30px) / 2 - .5px),#000 calc(var(--dem-knob-size,30px) / 2));mask-image:radial-gradient(circle calc(var(--dem-knob-size,30px) / 2) at 100% 50%,transparent 0 calc(var(--dem-knob-size,30px) / 2 - .5px),#000 calc(var(--dem-knob-size,30px) / 2))}
.dem-cfg-swatch,.dem-cfg-picker,.dem-cfg-switch,.dem-cfg-switch::after,.dem-cfg-style-dot,.dem-cfg-glyph--codex i,.dem-cfg-range::-webkit-slider-thumb{corner-shape:round}
@media (prefers-reduced-motion:reduce){.dem-codex-grad-flow{display:none}.dem-track[data-wave-on] .dem-marks,.dem-codex-purple::after,.dem-track[data-live='1']>.dem-track-fx::before,.dem-track[data-live='1']>.dem-track-fx::after{transition:none}.dem-track[data-rail='codex'] .dem-mark{transition:none!important}.dem-knob,.dem-fill,.dem-mark{transition-duration:0s}.dem-track[data-rail='codex'] .dem-codex-mesh,.dem-track[data-rail='codex'] .dem-codex-wipe,.dem-track[data-rail='harness'] .dem-harness-flow,.dem-track[data-burst='1'] .dem-flush,.dem-track[data-burst='1'] .dem-wave,.dem-track[data-burst='1'] .dem-fill::before,.dem-track[data-live='1'][data-burst='1'] .dem-flush-clip::before,.dem-track[data-halo='1'] .dem-knob::after{animation:none!important}.dem-track[data-rail='codex'] .dem-codex-wipe[data-run='1'],.dem-track[data-rail='codex'] .dem-codex-wipe[data-run='static']{transform:translateX(-100%)}.dem-track[data-rail='codex'] .dem-codex-wipe[data-run='0'],.dem-track[data-rail='codex'] .dem-codex-wipe[data-run='hold']{transform:translateX(0)}}`;

    /* ── 档位模型读取：models / efforts → 归一化 levels ── */
    var EMPTY_SNAPSHOT = Object.freeze({
      current: null,
      groups: [],
      status: "idle",
      error: null,
    });

    function modelIdOf(value) {
      if (typeof value === "string") return value.trim();
      if (value && typeof value === "object") {
        if (typeof value.id === "string") return value.id.trim();
        if (typeof value.value === "string") return value.value.trim();
      }
      return "";
    }

    function modelOf(state) {
      var current = state && state.current;
      var wanted = modelIdOf(current && current.model);
      if (!current || typeof current.provider !== "string" || wanted.length === 0) return null;
      var groups = state && Array.isArray(state.groups) ? state.groups : [];
      var fallback = null;
      for (var i = 0; i < groups.length; i += 1) {
        var group = groups[i];
        if (!group || !Array.isArray(group.models)) continue;
        var models = group.models;
        for (var j = 0; j < models.length; j += 1) {
          var model = models[j];
          if (!model || model.id !== wanted) continue;

          if (group.id === current.provider) return model;
          if (fallback === null) fallback = model;
        }
      }
      return fallback;
    }

    function levelsOf(state) {
      var model = modelOf(state);
      var efforts = model && model.reasoning && Array.isArray(model.reasoning.efforts) ? model.reasoning.efforts : [];
      var out = [];
      for (var i = 0; i < efforts.length; i += 1) {
        var effort = efforts[i];

        if (typeof effort === "string" && effort.trim().length > 0) {
          out.push({ id: effort.trim(), name: effort.trim() });
          continue;
        }
        if (!effort || typeof effort.id !== "string" || effort.id.length === 0) continue;
        out.push({
          id: effort.id,
          name: typeof effort.name === "string" && effort.name.length > 0
            ? effort.name
            : (typeof effort.label === "string" && effort.label.length > 0 ? effort.label : effort.id),
        });
      }
      return out;
    }

    function effortValueOf(value) {
      if (typeof value === "string") return value.trim();
      if (value && typeof value === "object") {
        if (typeof value.id === "string") return value.id.trim();
        if (typeof value.value === "string") return value.value.trim();
        if (typeof value.name === "string") return value.name.trim();
      }
      return "";
    }

    function sameEffortId(a, b) {
      var left = typeof a === "string" ? a.trim().toLowerCase() : "";
      var right = typeof b === "string" ? b.trim().toLowerCase() : "";
      return left.length > 0 && left === right;
    }

    function explicitEffortId(state) {
      var current = state && state.current;
      var explicit = effortValueOf(current && current.reasoningEffort);
      var levels = levelsOf(state);
      var explicitIsLevel = indexOfLevel(levels, explicit) >= 0;

      var placeholder = /^(default|auto|none)$/i.test(explicit) && !explicitIsLevel;
      if (!placeholder && explicit.length > 0) {
        if (levels.length === 0 || explicitIsLevel) return explicit;
      }
      return null;
    }

    function effectiveEffortId(state) {
      var explicit = explicitEffortId(state);
      if (explicit !== null) return explicit;
      var model = modelOf(state);
      var fallback = effortValueOf(model && model.reasoning && model.reasoning.defaultEffort);
      if (fallback.length > 0) return fallback;
      return null;
    }

    function indexOfLevel(levels, id) {
      if (typeof id !== "string") return -1;
      var needle = id.trim().toLowerCase();
      if (!needle) return -1;
      for (var i = 0; i < levels.length; i += 1) {
        var level = levels[i];
        if (!level) continue;
        var levelId = typeof level.id === "string" ? level.id.trim().toLowerCase() : "";
        var levelName = typeof level.name === "string" ? level.name.trim().toLowerCase() : "";
        if (levelId === needle || levelName === needle) return i;
      }
      return -1;
    }

    function rowEffortIndex(row, levels) {
      if (!row || typeof document === "undefined" || typeof document.createTreeWalker !== "function") return -1;
      var walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT, null);
      var node;
      function normalize(value) {
        return (value || "").replace(/[\s\u00a0\u200b]+/g, " ").trim().toLowerCase();
      }
      function matches(value) {
        var text = normalize(value);
        if (!text) return -1;
        var candidates = [text];

        for (var li = 0; li < EFFORT_ROW_LABELS.length; li += 1) {
          var label = normalize(EFFORT_ROW_LABELS[li]);
          if (text.indexOf(label) === 0) {
            candidates.push(normalize(text.slice(label.length).replace(/^[：:·\-—\s]+/, "")));
          }
        }

        var pieces = text.split(/[^a-z0-9\u4e00-\u9fff]+/i);
        for (var pi = 0; pi < pieces.length; pi += 1) {
          if (pieces[pi]) candidates.push(pieces[pi]);
        }
        for (var ci = 0; ci < candidates.length; ci += 1) {
          if (!candidates[ci]) continue;
          for (var i = 0; i < levels.length; i += 1) {
            var level = levels[i];
            if (!level) continue;
            var id = normalize(level.id);
            var name = normalize(level.name);
            if ((id && id === candidates[ci]) || (name && name === candidates[ci])) return i;
          }
        }
        return -1;
      }
      while ((node = walker.nextNode())) {
        var found = matches(node.nodeValue);
        if (found >= 0) return found;
      }
      return -1;
    }

    /* ── 马赛克粒子数值：颜色、速度、位移场、越界姿态、端点位姿 ── */
    function clamp01(value) {
      if (!(value > 0)) return 0;
      return value > 1 ? 1 : value;
    }

    function pctOfIndex(index, count) {
      if (count <= 0) return 0;
      if (count === 1) return 1;
      var safe = Math.max(0, Math.min(count - 1, index));
      return safe / (count - 1);
    }

    function indexOfPct(pct, count) {
      if (count <= 1) return 0;
      return Math.max(0, Math.min(count - 1, Math.round(clamp01(pct) * (count - 1))));
    }

    function hash01(a, b) {
      var n = a * 374761393 + b * 668265263;
      n = (n ^ (n >> 13)) * 1274126177;
      n = n ^ (n >> 16);
      return ((n >>> 0) % 100000) / 100000;
    }

    function cellColor(x, w) {
      var t = w <= 0 ? 0 : clamp01(x / w);
      var pal = palette;
      if (Math.random() < 0.06) {
        return "rgb(" + clampByte(pal.highlight[0]) + "," + clampByte(pal.highlight[1]) + "," + clampByte(pal.highlight[2]) + ")";
      }

      var k = 0.80 + Math.random() * 0.26;
      var r = (pal.left[0] + (pal.rgb[0] - pal.left[0]) * t) * k;
      var g = (pal.left[1] + (pal.rgb[1] - pal.left[1]) * t) * k;
      var b = (pal.left[2] + (pal.rgb[2] - pal.left[2]) * t) * k;
      return "rgb(" + clampByte(r) + "," + clampByte(g) + "," + clampByte(b) + ")";
    }

    function clampByte(v) {
      if (!(v > 0)) return 0;
      return v > 255 ? 255 : Math.round(v);
    }

    function particleSpeedOf(lv, intensity, power) {
      if (!isFinite(lv)) lv = 0;
      lv = Math.max(0, Math.min(1, lv));
      var i = isFinite(intensity) ? intensity : DEFAULT_SETTINGS.burstIntensity;
      var topRamp = lv > 0.82 ? Math.min(1, (lv - 0.82) / 0.18) : 0;
      var topBoost = 1 + 1.6 * i;
      var burstLift = Math.min(Math.max(0, isFinite(power) ? power : 0), Math.max(0, i)) * 0.06;
      var speed = (SPEED_BASE + SPEED_PER_LEVEL * lv) * (1 + topRamp * (topBoost - 1)) * (1 + burstLift);
      return isFinite(speed) && speed > 0 ? speed : SPEED_BASE;
    }

    function ampOf(gx, w) {
      if (w <= 0) return 0;
      var d = 1 - gx / w;
      if (d <= STILL_ZONE) return 0;
      return Math.pow((d - STILL_ZONE) / (1 - STILL_ZONE), AMP_POWER);
    }

    function scatterLocal(escAmt, sc) {

      var t = Math.max(0, Math.min(1, (escAmt - sc * 0.34) / 0.66));
      return t * t * (3 - 2 * t);
    }

    // Matches the vertical padding of .dem-glow-bounds. Travel can exceed
    // this distance, but the extra pixels are never visible.
    var GLOW_PAD_Y = 22;

    function scatterPose(style, sc, life, cell, amount, waveT) {

      var amt = isFinite(amount) ? amount : DEFAULT_SETTINGS.scatterAmount;
      var reach = TRACK_HEIGHT * SCATTER_REACH * amt;
      if (style === "drift") {
        var ed = sc * (0.35 + 0.65 * life);
        var sway = Math.sin(waveT * 1.7 + cell.gx * 0.08 + cell.gy * 0.35);
        return { dy: cell.dir * cell.jit * reach * ed * (0.82 + 0.3 * sway), scale: 1, opMul: 1 - 0.4 * ed };
      }
      if (style === "fall") {

        var ef = sc * (0.20 + 0.80 * life * life);

        var bias = cell.esc > 0.06 ? 1 : -0.22;
        return {
          dy: bias * cell.jit * reach * ef * 1.3,
          scale: 1 - 0.35 * Math.min(1, ef),
          opMul: 1 - 0.3 * ef,
        };
      }
      if (style === "tide") {
        var wave = 0.5 + 0.5 * Math.sin(waveT * 1.15 + cell.gx * 0.03);
        var et = sc * (0.25 + 0.75 * wave) * (0.5 + 0.5 * life);
        return {
          dy: cell.dir * cell.jit * reach * et,
          scale: 1 - 0.4 * Math.min(1, et),
          opMul: 1 - 0.15 * et,
        };
      }
      var e = sc * (SCATTER_AGE_MIN + (1 - SCATTER_AGE_MIN) * life);
      return {
        dy: cell.dir * cell.jit * reach * e,
        scale: 1 - SCATTER_SHRINK * Math.min(1, e * 1.3),
        opMul: 1 - 0.3 * e,
      };
    }

    /* ── 动画基础：临界阻尼吸附、逐帧循环、Canvas 工具 ── */
    var useLayout = React.useLayoutEffect;
    var rmMatchFn = null;
    var rmMediaQuery = null;

    function isReducedMotion() {
      try {
        var mm = typeof window !== "undefined" && window.matchMedia;
        if (typeof mm !== "function") return false;
        if (mm !== rmMatchFn) {
          rmMatchFn = mm;
          rmMediaQuery = mm.call(window, "(prefers-reduced-motion: reduce)") || null;
        }
        return !!(rmMediaQuery && rmMediaQuery.matches);
      } catch (err) {
        return false;
      }
    }

    // Ease into motion without a large first-frame jump, then brake to zero velocity.
    function travelProgress(t) {
      var rest = 1 - t;
      return 1 - rest * rest * rest * (1 + 2.25 * t);
    }

    function settleAt(from, to, v0, t, omega) {
      var w = isFinite(omega) && omega > 0 ? omega : SETTLE_OMEGA;
      var A = from - to;
      var critical = w * Math.abs(A);
      var speed = isFinite(v0) ? v0 : 0;
      if ((to > from && speed < 0) || (to < from && speed > 0)) speed = 0;
      speed = Math.max(-critical, Math.min(critical, speed));
      var B = speed + w * A;
      return to + (A + B * t) * Math.exp(-w * t);
    }

    // Advance input and springs before painting canvases, even when a canvas
    // was already animating or was woken by this frame's movement.
    var railMotion = new Set();
    var railPaint = new Set();
    var railMotionBatch = [];
    var railPaintBatch = [];
    var railFrame = null;
    function runRailPhase(queue, batch, stamp) {
      if (queue.size === 0) return;
      batch.length = 0;
      queue.forEach(function (cb) { batch.push(cb); });
      for (var i = 0; i < batch.length; i += 1) {
        var callback = batch[i];
        if (!queue.delete(callback)) continue;
        try { callback(stamp); } catch (err) { console.error(err); }
      }
      batch.length = 0;
    }
    function drawRails(stamp) {
      railFrame = null;
      runRailPhase(railMotion, railMotionBatch, stamp);
      runRailPhase(railPaint, railPaintBatch, stamp);
      if (railFrame === null && (railMotion.size || railPaint.size)) {
        railFrame = window.requestAnimationFrame(drawRails);
      }
    }
    function requestRailFrame(callback, paint) {
      (paint ? railPaint : railMotion).add(callback);
      if (railFrame === null) railFrame = window.requestAnimationFrame(drawRails);
      return callback;
    }
    function cancelRailFrame(callback) {
      railMotion.delete(callback);
      railPaint.delete(callback);
      if (!railMotion.size && !railPaint.size && railFrame !== null) {
        if (typeof window !== "undefined" && typeof window.cancelAnimationFrame === "function") {
          window.cancelAnimationFrame(railFrame);
        }
        railFrame = null;
      }
    }

    var hiddenRailLoops = new Set();
    var hiddenWakeBound = false;
    function onHiddenRailVisibility() {
      if (typeof document !== "undefined" && document.hidden) return;
      if (hiddenWakeBound && typeof document !== "undefined" && typeof document.removeEventListener === "function") {
        document.removeEventListener("visibilitychange", onHiddenRailVisibility);
      }
      hiddenWakeBound = false;
      if (hiddenRailLoops.size === 0) return;
      var wakeList = [];
      hiddenRailLoops.forEach(function (fn) { wakeList.push(fn); });
      hiddenRailLoops.clear();
      for (var i = 0; i < wakeList.length; i += 1) {
        try { wakeList[i](); } catch (err) { console.error(err); }
      }
    }
    function parkHiddenRailLoop(wakeFn) {
      hiddenRailLoops.add(wakeFn);
      if (!hiddenWakeBound && typeof document !== "undefined" && typeof document.addEventListener === "function") {
        hiddenWakeBound = true;
        document.addEventListener("visibilitychange", onHiddenRailVisibility);
      }
    }
    function unparkHiddenRailLoop(wakeFn) {
      hiddenRailLoops.delete(wakeFn);
      if (hiddenRailLoops.size === 0 && hiddenWakeBound
        && typeof document !== "undefined" && typeof document.removeEventListener === "function") {
        document.removeEventListener("visibilitychange", onHiddenRailVisibility);
        hiddenWakeBound = false;
      }
    }

    function createRailLoop(observeTarget, onFrame) {
      var rafId = null;
      var lastTs = 0;
      var alive = true;
      var visible = true;
      var io = null;

      function wake() {
        unparkHiddenRailLoop(wake);
        if (!alive || !visible || rafId !== null) return;
        if (typeof document !== "undefined" && document.hidden) {
          parkHiddenRailLoop(wake);
          return;
        }
        lastTs = 0;
        rafId = requestRailFrame(tick, true);
      }

      if (observeTarget && typeof IntersectionObserver === "function") {
        try {
          io = new IntersectionObserver(function (entries) {
            var entry = entries[entries.length - 1];
            visible = !!(entry && entry.isIntersecting);
            if (visible) wake();
          }, { threshold: 0 });
          io.observe(observeTarget);
        } catch (err) {
          io = null;
          visible = true;
        }
      }

      function tick(ts) {
        if (!alive) return;
        if (!visible) {
          rafId = null;
          return;
        }
        if (typeof document !== "undefined" && document.hidden) {
          rafId = null;
          lastTs = 0;
          parkHiddenRailLoop(wake);
          return;
        }

        var dt = lastTs === 0 ? 0 : Math.max(0, Math.min(48, ts - lastTs));
        lastTs = ts;
        var reduced = isReducedMotion();

        var idle = onFrame(dt, reduced) === false;
        if (reduced || idle) {
          rafId = null;
          return;
        }
        rafId = requestRailFrame(tick, true);
      }

      tick(typeof performance !== "undefined" ? performance.now() : Date.now());

      return {
        refresh: wake,
        destroy: function () {
          alive = false;
          unparkHiddenRailLoop(wake);
          if (io !== null) {
            try { io.disconnect(); } catch (err) {  }
            io = null;
          }
          if (rafId !== null) {
            cancelRailFrame(rafId);
            rafId = null;
          }
        },
      };
    }

    function laserHash(a, b, c) {
      var h = (a | 0) * 374761393 + (b | 0) * 668265263 + (c | 0) * 1274126177;
      h = (h ^ (h >>> 13)) * 1274126177;
      h = h ^ (h >>> 16);
      return ((h >>> 0) % 100000) / 100000;
    }

    function smoothRamp(t) {
      t = clamp01(t);
      return t * t * (3 - 2 * t);
    }

    function fillRoundRect(ctx, x, y, w, h, r) {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + w - r, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + r);
      ctx.lineTo(x + w, y + h - r);
      ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      ctx.lineTo(x + r, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - r);
      ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.closePath();
      ctx.fill();
    }
    var HARNESS_PAL_CACHE = null;
    function getHarnessPalette(accentHex, ver) {
      if (HARNESS_PAL_CACHE && HARNESS_PAL_CACHE.ver === ver && HARNESS_PAL_CACHE.hex === accentHex) return HARNESS_PAL_CACHE;
      var hc = harnessColorsOf(accentHex);
      var rgb = palette.rgb;
      var rgbStr = rgb[0] + "," + rgb[1] + "," + rgb[2];
      var sprite = null;
      if (typeof document !== "undefined" && typeof document.createElement === "function") {
        var c = document.createElement("canvas");
        if (c && typeof c.getContext === "function") {
          c.width = 64;
          c.height = 64;
          var g = c.getContext("2d");
          if (g && typeof g.createRadialGradient === "function") {
            var rad = g.createRadialGradient(32, 32, 1, 32, 32, 31);
            rad.addColorStop(0, "rgba(244,250,255,0.92)");
            rad.addColorStop(0.46, "rgba(" + hc.brightStr + ",0.62)");
            rad.addColorStop(1, "rgba(" + rgbStr + ",0)");
            g.fillStyle = rad;
            g.fillRect(0, 0, 64, 64);
            sprite = c;
          }
        }
      }
      HARNESS_PAL_CACHE = { ver: ver, hex: accentHex, hc: hc, rgbStr: rgbStr, brStr: hc.brightStr, glow: sprite };
      return HARNESS_PAL_CACHE;
    }

    // CSS superellipse(1.5) uses exponent 2^1.5. Sample once for both canvases.
    var squircleArc = [];
    if (window.CSS && window.CSS.supports && window.CSS.supports("corner-shape", "superellipse(1.5)")) {
      for (let arcStep = 0; arcStep <= 16; arcStep += 1) {
        const angle = arcStep * Math.PI / 32;
        squircleArc.push(1 - Math.pow(Math.cos(angle), Math.SQRT1_2),
          1 - Math.pow(Math.sin(angle), Math.SQRT1_2));
      }
    }

    function clipMosaicCanvas(ctx, s, bandH, rightCut) {
      var r = Math.min(trackRadiusPx(s), bandH * 0.5);
      var right = Math.max(r, rightCut);
      if (rightCut < r) {
        var rc = Math.max(0, rightCut);
        ctx.beginPath();
        ctx.moveTo(0, 0); ctx.lineTo(rc, 0); ctx.lineTo(rc, bandH); ctx.lineTo(0, bandH);
        ctx.closePath();
        ctx.clip();
      }
      ctx.beginPath();
      ctx.moveTo(r, 0);
      ctx.lineTo(right, 0);
      ctx.lineTo(right, bandH);
      ctx.lineTo(r, bandH);
      if (s.knobShape === "circle" && squircleArc.length) {
        for (var i = squircleArc.length - 2; i >= 0; i -= 2) {
          ctx.lineTo(r * squircleArc[i], bandH - r * squircleArc[i + 1]);
        }
        for (var j = 0; j < squircleArc.length; j += 2) {
          ctx.lineTo(r * squircleArc[j], r * squircleArc[j + 1]);
        }
      } else {
        ctx.arcTo(0, bandH, 0, bandH - r, r);
        ctx.lineTo(0, r);
        ctx.arcTo(0, 0, r, 0, r);
      }
      ctx.closePath();
      ctx.clip();
    }

    var LASER_GRID_CACHE = null;
    function laserGridOf(w, h) {
      if (LASER_GRID_CACHE && LASER_GRID_CACHE.w === w && LASER_GRID_CACHE.h === h) return LASER_GRID_CACHE;
      var cell = h / ROWS, size = cell * 0.72, cols = Math.ceil(w / cell), invW = 1 / Math.max(1, w);
      var rw = [], rs = [], rp = [], rw2 = [], rs2 = [], rp2 = [], cells = [];
      for (var r = 0; r < ROWS; r += 1) {
        rw[r] = 3 + Math.floor(laserHash(0, r, 47) * 5);
        rs[r] = 5.0 + 10.0 * laserHash(0, r, 43);
        rp[r] = laserHash(0, r, 53) * Math.PI * 2;
        rw2[r] = 2 + Math.floor(laserHash(0, r, 61) * 4);
        rs2[r] = rs[r] * (rw2[r] / rw[r]);
        rp2[r] = laserHash(0, r, 71) * Math.PI * 2;
      }
      for (var col = 0; col < cols; col += 1) {
        var x = col * cell, t = clamp01((x + cell * 0.5) * invW);
        var halfFade = (1 - clamp01((t - 0.02) / 0.48)) * 0.5;
        var vis = smoothRamp((t - 0.045) / 0.36);
        if (!vis) continue;
        for (var row = 0; row < ROWS; row += 1) {
          var base = (0.92 + 0.08 * t) * (0.25 + 0.75 * laserHash(col, row, 7));
          cells.push({
            col: col, row: row, x: x, y: row * cell, t: t, base: base, vis: vis, halfFade: halfFade,
            edgeJit: (laserHash(col, row, 31) - 0.5) * 0.05,
            exp1: 2.6 + 3.4 * laserHash(col, row, 17),
            p2Mul: 0.55 + 0.45 * laserHash(col, row, 19),
            ampMul: 1.15 * (0.9 + 0.1 * laserHash(col, row, 29)),
            flashMul: 0.55 + 0.45 * laserHash(col, row, 73),
            whiteSeed: (0.35 + 0.65 * t) * (0.55 + 0.45 * laserHash(col, row, 71)),
            noiseOff: laserHash(col, row, 5) * 17,
          });
        }
      }
      LASER_GRID_CACHE = { w: w, h: h, size: size, wave1: new Float64Array(ROWS), wave2: new Float64Array(ROWS), rw: rw, rs: rs, rp: rp, rw2: rw2, rs2: rs2, rp2: rp2, cells: cells };
      return LASER_GRID_CACHE;
    }

    var LASER_SPRITES_CACHE = null;
    function getLaserDotSprites(rgb, size) {
      var rgbCsv = rgb.join(","), szKey = Math.round(size * 20), key = rgbCsv + ":" + szKey;
      if (LASER_SPRITES_CACHE && LASER_SPRITES_CACHE.key === key) return LASER_SPRITES_CACHE;
      if (typeof document === "undefined" || typeof document.createElement !== "function") return null;
      function mkDot(amount, rad) {
        var c = document.createElement("canvas");
        if (!c || typeof c.getContext !== "function") return null;
        var sPx = Math.max(8, Math.ceil(size * 2));
        c.width = sPx; c.height = sPx;
        var g = c.getContext("2d");
        if (!g) return null;
        g.scale(sPx / size, sPx / size);
        g.fillStyle = "rgb(" + rgb.map(function (v) { return Math.round(v + (255 - v) * amount); }).join(",") + ")";
        fillRoundRect(g, 0, 0, size, size, rad);
        return c;
      }
      var base = mkDot(0.60, 1.1), peak = mkDot(0.72, 0.7);
      if (!base || !peak) return null;
      LASER_SPRITES_CACHE = { key: key, tint: "rgba(" + rgbCsv + ",", base: base, peak: peak };
      return LASER_SPRITES_CACHE;
    }

    var LASER_WASH_CACHE = null;

    /* 马赛克 laser 形态（mosaicForm=wave）：每次只画最高档点亮的那一层 */
    function paintLaser(ctx, w, h, timeSec, rgb, clipFn) {
      // Sweep past the cap so the moving highlight fades out completely.
      var front = 1.03 - 1.23 * Math.min(1, timeSec / 1.6);
      var grid = laserGridOf(w, h), sprites = getLaserDotSprites(rgb, grid.size);
      var tint = sprites ? sprites.tint : ("rgba(" + rgb.join(",") + ",");
      var s40 = 0.32 + 0.12 * smoothRamp((0.54 - front) / 0.36);
      var s100 = 0.32 + 0.43 * smoothRamp((1.03 - front) / 0.26);
      var s40Q = Math.round(s40 * 1000);
      var s100Q = Math.round(s100 * 1000);
      var wash;
      if (LASER_WASH_CACHE && LASER_WASH_CACHE.ctx === ctx && LASER_WASH_CACHE.w === w
        && LASER_WASH_CACHE.tint === tint && LASER_WASH_CACHE.s40Q === s40Q && LASER_WASH_CACHE.s100Q === s100Q) {
        wash = LASER_WASH_CACHE.grad;
      } else {
        wash = ctx.createLinearGradient(0, 0, w, 0);
        wash.addColorStop(0, tint + "0)");
        wash.addColorStop(0.05, tint + "0.008)");
        wash.addColorStop(0.13, tint + "0.075)");
        wash.addColorStop(0.25, tint + "0.27)");
        wash.addColorStop(0.40, tint + s40 + ")");
        wash.addColorStop(1, tint + s100 + ")");
        LASER_WASH_CACHE = { ctx: ctx, w: w, tint: tint, s40Q: s40Q, s100Q: s100Q, grad: wash };
      }
      ctx.clearRect(0, 0, w, h);
      ctx.save();
      if (clipFn) clipFn();
      ctx.fillStyle = wash;
      ctx.fillRect(0, 0, w, h);

      var TAU = Math.PI * 2, rowWaveT1 = grid.wave1, rowWaveT2 = grid.wave2, cells = grid.cells, sz = grid.size;
      for (var r = 0; r < ROWS; r += 1) {
        rowWaveT1[r] = timeSec * grid.rs[r] + grid.rp[r];
        rowWaveT2[r] = timeSec * grid.rs2[r] + grid.rp2[r];
      }
      var baseStr = sprites ? "" : ("rgb(" + rgb.map(function (v) { return Math.round(v + (255 - v) * 0.60); }).join(",") + ")");
      var peakStr = sprites ? "" : ("rgb(" + rgb.map(function (v) { return Math.round(v + (255 - v) * 0.72); }).join(",") + ")");

      for (var ci = 0; ci < cells.length; ci += 1) {
        var c = cells[ci];
        var appear = smoothRamp((c.t - front - c.edgeJit) / 0.09);
        if (!appear) continue;
        var u1 = ((c.t * grid.rw[c.row] * TAU + rowWaveT1[c.row]) / TAU) % 1;
        if (u1 < 0) u1 += 1;
        var u2 = ((c.t * grid.rw2[c.row] * TAU + rowWaveT2[c.row]) / TAU) % 1;
        if (u2 < 0) u2 += 1;
        var pulse = Math.max(Math.pow(1 - u1, c.exp1), Math.pow(1 - u2, 3.4) * c.p2Mul) * 0.85;
        var tt = timeSec * 1.5 + c.noiseOff, step = Math.floor(tt), f = tt - step;
        var nA = laserHash(c.col, c.row, (step % 997) + 55), nB = laserHash(c.col, c.row, ((step + 1) % 997) + 55);
        var flick = nA + (nB - nA) * f * f * (3 - 2 * f);
        var gap = 0.6 + 0.4 * clamp01((flick - c.halfFade) / 0.3);
        var gridAlpha = clamp01(c.base * c.vis * gap * appear * c.ampMul);
        if (gridAlpha < 0.008) continue;

        ctx.globalAlpha = Math.min(1, gridAlpha * 0.55);
        if (sprites) ctx.drawImage(sprites.base, c.x + 0.5, c.y + 0.5, sz, sz);
        else { ctx.fillStyle = baseStr; fillRoundRect(ctx, c.x + 0.5, c.y + 0.5, sz, sz, 1.1); }

        var whiteAmt = clamp01(pulse * c.whiteSeed);
        whiteAmt = Math.max(whiteAmt, clamp01(1 - (c.t - front) / 0.16) * c.flashMul);
        if (whiteAmt > 0.03) {
          ctx.globalAlpha = Math.min(1, gridAlpha * (0.1 + 0.72 * whiteAmt));
          if (sprites) ctx.drawImage(sprites.peak, c.x + 0.5, c.y + 0.5, sz, sz);
          else { ctx.fillStyle = peakStr; fillRoundRect(ctx, c.x + 0.5, c.y + 0.5, sz, sz, 0.7); }
        }
      }
      ctx.globalAlpha = 1;
      ctx.restore();
    }

    function createMosaicWave(opts) {
      var host = opts.host;
      var track = opts.trackEl;
      var bandH = bandHeightOf(settings);
      var canvas = document.createElement("canvas");
      var ctx = canvas.getContext("2d");
      if (!ctx) return null;

      while (host.firstChild) host.removeChild(host.firstChild);
      host.style.width = opts.width + "px";
      host.style.overflow = "hidden";
      host.style.clipPath = "";
      canvas.className = "dem-wave";
      var dpr = Math.min(2, (typeof window !== "undefined" && window.devicePixelRatio) || 1);
      canvas.width = Math.ceil(opts.width * dpr);
      canvas.height = Math.ceil(bandH * dpr);
      canvas.style.width = opts.width + "px";
      canvas.style.height = bandH + "px";
      host.appendChild(canvas);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      var initGrid = laserGridOf(opts.width, bandH);
      getLaserDotSprites(palette.rgb, initGrid.size);
      var atEndNow = opts.burstArmedRef.current && opts.lvRef.current >= 0.9995;

      var seconds = atEndNow ? 1.6 : 0;
      var staticAccent = null;
      var active = atEndNow;
      if (active) track.setAttribute("data-wave-on", "1");

      var loop = createRailLoop(track, function (dt, reduced) {
        var atEnd = opts.burstArmedRef.current && opts.lvRef.current >= 0.9995;
        if (atEnd !== active) {
          active = atEnd;
          seconds = 0;
          if (active) {
            track.setAttribute("data-wave-on", "1");
          } else {
            track.removeAttribute("data-wave-on");
            ctx.clearRect(0, 0, opts.width, bandH);
          }
        }
        if (!active) return false;
        var geom = opts.geomRef ? opts.geomRef() : null;
        if (!geom) return;
        if (reduced && seconds === 1.6 && staticAccent === settings.accent) return;
        staticAccent = reduced ? settings.accent : null;
        seconds = reduced ? 1.6 : seconds + dt / 1000;
        var w = opts.fillWidthRef(geom);
        var guard = settings.knobShape === "blade" ? -1 : TAIL_CUT_GUARD;
        var rightCut = Math.max(0, Math.min(w, geom.cx - (geom.cut || 0) - guard));
        paintLaser(ctx, opts.width, bandH, seconds, palette.rgb, function () {
          clipMosaicCanvas(ctx, settings, bandH, rightCut);
        });
      });
      return {
        refresh: loop.refresh,
        triggerBurst: function () {
          seconds = 0;
          ctx.clearRect(0, 0, opts.width, bandH);
          loop.refresh();
        },
        destroy: function () {
          loop.destroy();
          track.removeAttribute("data-wave-on");
          if (canvas.parentNode === host) host.removeChild(canvas);
        },
      };
    }

    function createMosaicEngine(opts) {
      var host = opts.host;
      var width = opts.width;
      var lvRef = opts.lvRef;
      var fillWidthRef = opts.fillWidthRef;
      var burstPowerRef = opts.burstPowerRef;
      var topRef = opts.topRef;
      var softEdge = opts.softEdge;
      var geomRef = opts.geomRef;

      var cols = Math.max(4, Math.floor(width / CELL));
      var amplitudes = new Float64Array(cols);
      var scatterWeights = new Float64Array(cols);
      var columnWidth = -1;
      var cells = [];
      var escDraw = [];
      var trackEl = opts.trackEl || (host.closest ? host.closest(".dem-track") : null);
      function measureLeftPad() {
        if (!trackEl || typeof trackEl.getBoundingClientRect !== "function") return 0;
        var box = trackEl.closest
          ? trackEl.closest('.dem-cfg-preview, [role="menu"], [data-radix-popper-content-wrapper]')
          : null;
        if (!box && trackEl.closest) {
          var inline = trackEl.closest(".dem-inline");
          if (inline && inline.parentElement) box = inline.parentElement.parentElement || inline.parentElement;
        }
        if (!box || typeof box.getBoundingClientRect !== "function") return 0;
        var tr = trackEl.getBoundingClientRect();
        var br = box.getBoundingClientRect();
        var bl = 0;
        if (typeof window !== "undefined" && typeof window.getComputedStyle === "function") {
          try { bl = parseFloat(window.getComputedStyle(box).borderLeftWidth) || 0; } catch (err) { bl = 0; }
        }
        var gap = tr.left - (br.left + bl);
        if (!isFinite(gap) || gap <= 0) return 0;
        return Math.min(48, Math.ceil(gap));
      }
      var leftPad = measureLeftPad();
      var lastPadX = -1;
      var lastPadY = -1;
      var escAmt = (settings.scatterMode === "all"
        || (settings.scatterMode === "top" && (!topRef || topRef.current === true))) ? 1 : 0;
      var waveT = Math.random() * 4;
      var warnedNonFinite = false;

      while (host.firstChild) host.removeChild(host.firstChild);
      host.style.width = width + "px";
      host.style.overflow = "visible";
      host.style.clipPath = "";
      var canvas = document.createElement("canvas");
      var ctx = canvas && typeof canvas.getContext === "function" ? canvas.getContext("2d") : null;
      if (!ctx) return null;
      canvas.className = "dem-mosaic-canvas";
      host.appendChild(canvas);

      var bandH = bandHeightOf(settings);
      var edgePad = bandH >= TRACK_HEIGHT ? 1 : 0;
      var cellH = (bandH - edgePad * 2) / ROWS;
      for (var gy = 0; gy < ROWS; gy += 1) {
        for (var gx = 0; gx < cols; gx += 1) {
          cells.push({
            gx: gx * CELL,
            gy: edgePad + gy * cellH,
            life: hash01(gx + 1, gy + 3),
            jit: 0.45 + hash01(gx + 5, gy + 7) * 0.55,
            dir: hash01(gx + 9, gy + 11) < 0.5 ? -1 : 1,
            esc: hash01(gx + 13, gy + 17),
            cx: -999,
            ver: -1,
            color: "",
          });
        }
      }

      function syncCanvasSize(padX, padY, dpr) {
        var cw = width + padX;
        var bw = Math.max(1, Math.ceil(cw * dpr));
        var bh = Math.max(1, Math.ceil((bandH + padY * 2) * dpr));
        if (lastPadX !== padX || lastPadY !== padY || canvas.width !== bw || canvas.height !== bh) {
          lastPadX = padX;
          lastPadY = padY;
          canvas.width = bw;
          canvas.height = bh;
          canvas.style.width = cw + "px";
          canvas.style.height = (bandH + padY * 2) + "px";
          canvas.style.left = (-padX) + "px";
          canvas.style.top = (-padY) + "px";
        }
        ctx.setTransform(dpr, 0, 0, dpr, padX * dpr, padY * dpr);
      }

      var maxPadX = settings.scatterMode !== "off" ? leftPad : 0;
      var maxPadY = settings.scatterMode !== "off" ? GLOW_PAD_Y : 0;
      var initDpr = Math.min(2, (typeof window !== "undefined" && window.devicePixelRatio) || 1);
      syncCanvasSize(maxPadX, maxPadY, initDpr);

      var loop = createRailLoop(trackEl || host, function (dt) {
        var geom = geomRef ? geomRef() : null;
        var w = fillWidthRef(geom);
        if (!isFinite(w) || w < 0) w = 0;

        var scatterMode = settings.scatterMode;
        var scattered = scatterMode === "all"
          || (scatterMode === "top" && (!topRef || topRef.current === true));
        var escTarget = scattered ? 1 : 0;
        var escTau = scattered ? 0.24 : 0.17;
        var escStep = 1 - Math.exp(-Math.min(50, dt) / 1000 / escTau);
        escAmt += (escTarget - escAmt) * escStep;
        if (Math.abs(escTarget - escAmt) < 0.002) escAmt = escTarget;

        var allocPadX = scatterMode !== "off" ? leftPad : 0;
        var allocPadY = scatterMode !== "off" ? GLOW_PAD_Y : 0;
        var padX = escAmt > 0.01 ? leftPad : 0;
        var clipPad = escAmt > 0.01 ? allocPadY : 0;
        var dpr = Math.min(2, (typeof window !== "undefined" && window.devicePixelRatio) || 1);
        syncCanvasSize(allocPadX, allocPadY, dpr);
        ctx.clearRect(-allocPadX, -allocPadY, width + allocPadX, bandH + allocPadY * 2);

        var guard = settings.knobShape === "blade" ? -1 : TAIL_CUT_GUARD;
        var rightCut = geom ? Math.max(0, Math.min(w, geom.cx - (geom.cut || 0) - guard)) : w;
        if (w < CELL || rightCut <= 0.5) {
          return escAmt === escTarget ? false : undefined;
        }

        var dtSec = dt / 1000;
        waveT += dtSec;
        if (waveT > 100000) waveT -= 100000;
        var power = burstPowerRef ? burstPowerRef.current : 0;
        if (power > 0 && burstPowerRef) {
          burstPowerRef.current = Math.max(0, power - BURST_DECAY_PER_SEC * settings.burstSpeed * dtSec);
        }
        var lv = isFinite(lvRef.current) ? lvRef.current : 0;
        var speedBase = particleSpeedOf(lv, settings.burstIntensity, power);
        if (!isFinite(speedBase) || speedBase <= 0) speedBase = SPEED_BASE;

        ctx.save();
        clipMosaicCanvas(ctx, settings, bandH, rightCut);

        var curScatterStyle = settings.scatterStyle;
        var curScatterAmt = settings.scatterAmount;
        var maxGx = softEdge ? w : w - CELL;
        var escN = 0;

        // All six rows share the same profile. Reuse it while parked at Max.
        if (w !== columnWidth) {
          columnWidth = w;
          for (var col = 0; col < cols; col += 1) {
            var gx = col * CELL;
            amplitudes[col] = ampOf(gx, w);
            var dEdge = 1 - gx / w;
            scatterWeights[col] = dEdge <= SCATTER_DEAD ? 0 : Math.pow((dEdge - SCATTER_DEAD) / (1 - SCATTER_DEAD), 1.1);
          }
        }
        for (var i = 0; i < cells.length; i += 1) {
          var c = cells[i];
          if (c.gx > maxGx) continue;

          var column = i % cols;
          var amp = amplitudes[column];
          if (amp <= 0) {
            if (c.cx < -90 || c.ver !== paletteVersion) {
              c.cx = c.gx;
              c.ver = paletteVersion;
              c.color = cellColor(c.gx, w);
            }
            if (c.gx <= rightCut) {
              ctx.globalAlpha = 1;
              ctx.fillStyle = c.color;
              ctx.fillRect(c.gx, c.gy, CELL, cellH);
            }
            continue;
          }

          c.life += speedBase * (0.2 + 0.8 * amp) * dtSec;
          if (c.life >= 1) {
            c.life -= 1;
            c.dir = Math.random() < 0.5 ? -1 : 1;
            c.jit = 0.45 + Math.random() * 0.55;
          }

          var y = c.gy;
          var scale = 1;
          var ex = 0;
          var poseMul = 1;
          var escShiftX = 0;

          if (escAmt > 0 && w > 0) {
            var sc = scatterWeights[column];
            if (sc > 0 && c.esc < SCATTER_FLOOR + SCATTER_GAIN * sc) {
              var local = scatterLocal(escAmt, sc);
              if (local > 0) {
                var pose = scatterPose(curScatterStyle, sc, c.life, c, curScatterAmt, waveT);
                ex = sc * local;
                y = c.gy + pose.dy * local;
                scale = 1 - (1 - pose.scale) * local;
                poseMul = pose.opMul;
                escShiftX = (c.esc - 0.5) * 12 * ex;
              }
            }
          }

          var drift = amp * w * DRIFT_SPAN;
          var maxDrift = c.gx + CELL * MAX_DRIFT_CELLS + (ex > 0 ? padX * ex : 0);
          if (drift > maxDrift) drift = maxDrift;
          var x = c.gx - drift * c.life - escShiftX;

          var fadeAmt = Math.min(1, amp * 4.5);
          var op = 1 - fadeAmt * Math.pow(c.life, FADE_POWER);
          if (c.life < FADE_IN_SPAN) op *= c.life / FADE_IN_SPAN;
          var edge = w > 0 ? Math.min(1, Math.max(0, x) / (0.18 * w)) : 1;
          op *= ex > 0 ? edge + (1 - edge) * 0.85 : edge;
          if (ex > 0) op *= poseMul;
          if (x < 0) {
            if (ex > 0 && padX > 0) {
              var leftRem = x + padX;
              var leftFade = Math.min(8, Math.max(2, padX * 0.4));
              if (leftRem <= 0) op = 0;
              else if (leftRem < leftFade) op *= leftRem / leftFade;
            } else {
              op = ex > 0 ? op * Math.max(0, 1 + x / 2) : 0;
            }
          }

          if (!isFinite(x) || !isFinite(y)) {
            if (!warnedNonFinite && typeof console !== "undefined") {
              warnedNonFinite = true;
              try {
                console.warn("[" + PACKAGE_ID + "] 粒子位移出现非有限值", {
                  gx: c.gx, gy: c.gy, w: w, amount: curScatterAmt, style: curScatterStyle,
                });
              } catch (err) {  }
            }
            if (!isFinite(x)) { x = c.gx; c.cx = -999; }
            if (!isFinite(y)) { y = c.gy; c.cx = -999; }
          }
          if (!isFinite(scale) || scale <= 0) scale = 1;
          if (!isFinite(op) || op <= 0.008 || x > rightCut || y > bandH + clipPad || y + cellH * scale < -clipPad) continue;

          if (Math.abs(x - c.cx) > CELL || c.ver !== paletteVersion) {
            c.cx = x;
            c.ver = paletteVersion;
            c.color = cellColor(x, w);
          }
          if (ex > 0 && (x < 0 || Math.abs(y - c.gy) > 1.5)) {
            escDraw[escN++] = x;
            escDraw[escN++] = y;
            escDraw[escN++] = CELL * scale;
            escDraw[escN++] = cellH * scale;
            escDraw[escN++] = op;
            escDraw[escN++] = c.color;
          } else {
            ctx.globalAlpha = op;
            ctx.fillStyle = c.color;
            ctx.fillRect(x, y, CELL * scale, cellH * scale);
          }
        }
        ctx.restore();
        if (escN > 0) {
          ctx.save();
          ctx.beginPath();
          ctx.moveTo(-padX, -clipPad);
          ctx.lineTo(rightCut, -clipPad);
          ctx.lineTo(rightCut, bandH + clipPad);
          ctx.lineTo(-padX, bandH + clipPad);
          ctx.closePath();
          ctx.clip();
          for (var ei = 0; ei < escN; ei += 6) {
            ctx.globalAlpha = escDraw[ei + 4];
            ctx.fillStyle = escDraw[ei + 5];
            ctx.fillRect(escDraw[ei], escDraw[ei + 1], escDraw[ei + 2], escDraw[ei + 3]);
          }
          ctx.restore();
        }
        ctx.globalAlpha = 1;
      });

      return {
        triggerBurst: function () {
          if (burstPowerRef) {
            burstPowerRef.current = settings.burstStyle === "shatter"
              ? settings.burstIntensity * 1.9
              : settings.burstIntensity;
          }
          loop.refresh();
        },
        refresh: loop.refresh,
        destroy: function () {
          loop.destroy();
          escDraw.length = 0;
          if (canvas.parentNode === host) host.removeChild(canvas);
        },
      };
    }

    function addPillPath(ctx, x, y, w, h, r) {
      var rad = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
      if (typeof ctx.roundRect === "function") {
        ctx.roundRect(x, y, w, h, rad);
      } else {
        ctx.moveTo(x + rad, y);
        ctx.lineTo(x + w - rad, y);
        ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
        ctx.lineTo(x + w, y + h - rad);
        ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
        ctx.lineTo(x + rad, y + h);
        ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
        ctx.lineTo(x, y + rad);
        ctx.quadraticCurveTo(x, y, x + rad, y);
        ctx.closePath();
      }
    }

    function fillPillRect(ctx, x, y, w, h, r) {
      ctx.beginPath();
      addPillPath(ctx, x, y, w, h, r);
      ctx.fill();
    }

    var HARNESS_GLYPH_CACHE = Object.create(null);
    var HARNESS_GLYPH_KEYS = [];

    function splitNoteGraphemes(text) {
      var s = typeof text === "string" ? text.replace(/[\u0000-\u001f\u007f]/g, "").trim() : "";
      if (!s) return ["\u2728"];
      var list = [];
      if (typeof Intl === "object" && Intl && typeof Intl.Segmenter === "function") {
        try {
          var seg = new Intl.Segmenter("en", { granularity: "grapheme" });
          var it = seg.segment(s);
          var iter = it[Symbol.iterator]();
          var step;
          while (!(step = iter.next()).done) {
            var part = step.value && step.value.segment ? step.value.segment.trim() : "";
            if (part) list.push(part);
            if (list.length >= 8) break;
          }
        } catch (err) {  }
      }
      if (list.length === 0) {
        var chars = Array.from(s);
        for (var i = 0; i < chars.length && list.length < 8; i += 1) {
          var ch = chars[i].trim();
          if (ch) list.push(ch);
        }
      }
      return list.length > 0 ? list : ["\u2728"];
    }

    function isMonoNoteGlyph(ch) {
      return typeof ch === "string" && /^(?!\p{Emoji_Presentation})[\u2600-\u27BF\u25A0-\u25FF]$/u.test(ch);
    }

    function harnessNotePackOf(snap) {
      if (!snap || snap.harnessNoteStyle === "off" || snap.harnessNotes === false) return [];
      if (snap.harnessNoteStyle === "custom") return splitNoteGraphemes(snap.harnessNoteCustom);
      return HARNESS_NOTE_PRESETS[snap.harnessNoteStyle] || HARNESS_NOTE_PRESETS.notes;
    }

    function getHarnessGlyphSprite(glyph, mono, brStr) {
      if (typeof document === "undefined" || typeof document.createElement !== "function") return null;
      var key = (mono ? "m:" : "e:") + brStr + ":" + glyph;
      if (HARNESS_GLYPH_CACHE[key]) return HARNESS_GLYPH_CACHE[key];
      var c = document.createElement("canvas");
      if (!c || typeof c.getContext !== "function") return null;
      var sz = 64;
      c.width = sz;
      c.height = sz;
      var g = c.getContext("2d");
      if (!g) return null;
      var mid = sz * 0.5;
      g.textAlign = "center";
      g.textBaseline = "middle";
      if (mono) {
        g.font = "600 32px 'Segoe UI Symbol','Segoe UI',serif";
        g.lineWidth = 4;
        g.strokeStyle = "rgba(22,52,124,0.26)";
        g.strokeText(glyph, mid, mid);
        g.shadowColor = "rgba(" + brStr + ",0.95)";
        g.shadowBlur = 14;
        g.fillStyle = "rgba(252,254,255,0.99)";
        g.fillText(glyph, mid, mid);
      } else {
        g.font = "30px 'Segoe UI Emoji','Apple Color Emoji','Noto Color Emoji',sans-serif";
        g.shadowColor = "rgba(" + brStr + ",0.65)";
        g.shadowBlur = 10;
        g.fillText(glyph, mid, mid);
      }
      if (HARNESS_GLYPH_KEYS.length >= 64) {
        var old = HARNESS_GLYPH_KEYS.shift();
        delete HARNESS_GLYPH_CACHE[old];
      }
      HARNESS_GLYPH_KEYS.push(key);
      HARNESS_GLYPH_CACHE[key] = c;
      return c;
    }

    /* 编排 Canvas 引擎：节点光链、极光波幕、拨弦甩浪与波峰符号精灵 */
    function createHarnessEngine(opts) {
      var glyphCanvas = opts.glyphCanvas;
      var glyphCtx = glyphCanvas && glyphCanvas.getContext("2d");
      var inline = glyphCanvas && glyphCanvas.closest(".dem-inline");
      var hadGlyphs = false;
      var canvas = opts.canvas;
      var trackEl = opts.trackEl;
      var lvRef = opts.lvRef;
      var topRef = opts.topRef;
      var draggingRef = opts.draggingRef;
      var geomRef = opts.geomRef;
      var countRef = opts.countRef;
      var defaultIndexRef = opts.defaultIndexRef;
      var activeMarkRef = opts.activeMarkRef;

      var widthRef = opts.widthRef;
      var phase = Math.random() * 6.28;
      var isMaxAtMount = !!(topRef && topRef.current === true);
      var maxMotion = isMaxAtMount ? 1 : 0;
      var whips = [];
      var notes = [];
      var knobBloom = 0;
      var dragImpulse = 0;
      var activePts = [];
      var activeCount = 0;
      var plainPills = [];
      var gradCache = null;

      function nextAmbientDelay() {
        var sp = clampNum(settings.burstSpeed, 0.6, 1.4, DEFAULT_SETTINGS.burstSpeed);
        return (2.5 + Math.random() * 2.1) / sp;
      }
      var initHPal = getHarnessPalette(settings.accent, paletteVersion);
      var initPack = harnessNotePackOf(settings);
      for (var ig = 0; ig < initPack.length; ig += 1) {
        getHarnessGlyphSprite(initPack[ig], isMonoNoteGlyph(initPack[ig]), initHPal.brStr);
      }
      var ambientCooldown = nextAmbientDelay();

      function launchWhip(scale, durScale) {
        var intensity = clampNum(settings.burstIntensity, 0.4, 1.8, DEFAULT_SETTINGS.burstIntensity);
        var sp = clampNum(settings.burstSpeed, 0.6, 1.4, DEFAULT_SETTINGS.burstSpeed);
        whips.push({
          t: 0,
          dur: (durScale || 1.02) / sp,
          power: 1.05 * intensity * (scale || 1),
        });
        if (whips.length > 4) whips.shift();
        knobBloom = Math.max(knobBloom, Math.min(1.2, 0.9 * (scale || 1)));
        ambientCooldown = nextAmbientDelay();
      }

      function launchNote(nx, midY, dy, notePack) {
        var launchX = nx + (Math.random() - 0.5) * 16;
        var launchSize = 14 + Math.random() * 5;
        for (var q = 0; q < notes.length; q += 1) {
          var prior = notes[q];
          if ((prior.y - midY) * dy >= 0 && Math.abs(prior.x - launchX) < (prior.size + launchSize) * 0.62) {
            return;
          }
        }
        var pickedGlyph = settings.harnessNoteStyle === "notes"
          ? (Math.random() > 0.45 ? "\u266A" : "\u266B")
          : notePack[Math.floor(Math.random() * notePack.length)];
        notes.push({
          x: launchX,
          y: midY + dy + (dy < 0 ? -1 : 1) * (4 + Math.random() * 8),
          vx: -95 - Math.random() * 75,
          vy: (dy < 0 ? -1 : 1) * (14 + Math.random() * 20),
          life: 0,
          maxLife: 0.85 + Math.random() * 0.5,
          note: pickedGlyph,
          mono: isMonoNoteGlyph(pickedGlyph),
          size: launchSize,
          rot: (Math.random() - 0.5) * 0.5,
          spin: (Math.random() - 0.5) * 0.5,
          swayAmp: 2 + Math.random() * 2,
          swayFreq: 3.5 + Math.random() * 1.5,
          swayPhase: Math.random() * Math.PI * 2,
        });
      }

      function traceSpline(ctx, pts, len, anchorX, midY) {
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (var p = 0; p < len - 1; p += 1) {
          var cur = pts[p];
          var nxt = pts[p + 1];
          ctx.quadraticCurveTo(cur.x, cur.y, (cur.x + nxt.x) * 0.5, (cur.y + nxt.y) * 0.5);
        }
        var lastPt = pts[len - 1];
        ctx.quadraticCurveTo(lastPt.x, lastPt.y, anchorX, midY);
      }

      var loop = createRailLoop(trackEl || canvas, function (dt, reduced) {
        if (!canvas || typeof canvas.getContext !== "function") return;
        var cw = widthRef && widthRef.current > 0 ? widthRef.current : (canvas.clientWidth || (trackEl ? trackEl.clientWidth : 0));
        var ch = widthRef && widthRef.current > 0 ? (TRACK_HEIGHT + 100) : (canvas.clientHeight || (TRACK_HEIGHT + 48));
        if (!(cw > 0) || !(ch > 0)) return;
        var dpr = Math.min(2, window.devicePixelRatio || 1);
        var bw = Math.round(cw * dpr);
        var bh = Math.round(ch * dpr);
        if (canvas.width !== bw || canvas.height !== bh) {
          canvas.width = bw;
          canvas.height = bh;
        }
        var ctx = canvas.getContext("2d");
        if (!ctx) return;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, cw, ch);

        var dtSec = dt / 1000;
        var isDragging = !!(draggingRef && draggingRef.current);
        var atTop = !!(topRef && topRef.current);
        var isMaxLive = atTop && !isDragging;
        var sp = clampNum(settings.burstSpeed, 0.6, 1.4, DEFAULT_SETTINGS.burstSpeed);

        var motionTarget = isMaxLive ? 1 : 0;
        var tau = isMaxLive ? 0.24 : 0.18;
        if (reduced) {
          maxMotion = motionTarget;
          dragImpulse = 0;
        } else {
          maxMotion += (motionTarget - maxMotion) * (1 - Math.exp(-dtSec / tau));
          if (Math.abs(motionTarget - maxMotion) < 0.002) maxMotion = motionTarget;
          phase += dtSec * (1.1 + maxMotion * 4.5) * sp;
          if (phase > 6283.185) phase -= 6283.185;
          dragImpulse *= Math.exp(-dtSec * 4.4);
          if (Math.abs(dragImpulse) < 0.004) dragImpulse = 0;
        }

        if (knobBloom > 0) {
          knobBloom = Math.max(0, knobBloom - dtSec * 1.55);
        }

        if (!reduced && isMaxLive && maxMotion > 0.85) {
          ambientCooldown -= dtSec;
          if (ambientCooldown <= 0) {
            launchWhip(0.72 + Math.random() * 0.28, 0.84 + Math.random() * 0.18);
          }
        } else if (!isMaxLive) {
          ambientCooldown = 2.6 / sp;
        }

        for (var wi = whips.length - 1; wi >= 0; wi -= 1) {
          whips[wi].t += dtSec;
          if (reduced || whips[wi].t >= whips[wi].dur) whips.splice(wi, 1);
        }

        var notePack = harnessNotePackOf(settings);
        if (notePack.length === 0 && notes.length > 0) notes.length = 0;
        for (var ni = notes.length - 1; ni >= 0; ni -= 1) {
          var note = notes[ni];
          note.life += dtSec;
          note.rot += note.spin * dtSec;
          var sway = Math.sin(note.life * note.swayFreq + note.swayPhase) * note.swayAmp;
          note.x += (note.vx + sway) * dtSec;
          note.y += note.vy * dtSec;
          note.vy *= Math.pow(0.975, dtSec * 60);
          if (reduced || note.life >= note.maxLife) notes.splice(ni, 1);
        }

        var geom = geomRef ? geomRef() : null;
        var lv = isFinite(lvRef.current) ? clamp01(lvRef.current) : 0;
        var knobW = knobWidthOf(settings);
        var knobLeft = geom && isFinite(geom.left) ? geom.left : Math.max(0, (cw - knobW) * lv);
        var knobRight = geom && isFinite(geom.right) ? geom.right : Math.min(cw, knobLeft + knobW);
        var activeEdge = Math.max(0, knobLeft - 2);
        var midY = ch * 0.5;
        var pal = getHarnessPalette(settings.accent, paletteVersion);
        var rgbStr = pal.rgbStr;
        var brStr = pal.brStr;
        var glowSprite = pal.glow;
        var whipGain = (atTop || lv >= 0.96) ? 1 : Math.max(0.28, maxMotion);

        var cnt = countRef && countRef.current > 1 ? countRef.current : 4;
        var defIdx = defaultIndexRef && typeof defaultIndexRef.current === "number" ? defaultIndexRef.current : 1;
        var hoverIdx = activeMarkRef && typeof activeMarkRef.current === "number" ? activeMarkRef.current : -1;
        var travel = Math.max(0, cw - knobW);
        var startX = knobW * 0.5;
        var segs = Math.max(1, cnt - 1);
        var subs = Math.max(3, Math.round((travel / segs) / 13.5));
        var totalNodes = segs * subs;

        activeCount = 0;
        var plainPillsN = 0;

        for (var idx = 0; idx <= totalNodes; idx += 1) {
          var nx = startX + (totalNodes > 0 ? (travel * idx) / totalNodes : 0);
          var isDetent = (idx % subs === 0);
          var dIdx = isDetent ? Math.round(idx / subs) : -1;
          var isDef = dIdx === defIdx;
          var isHovered = hoverIdx >= 0 && dIdx === hoverIdx;

          if (nx > knobRight + 2) {
            var dw = isDef ? 5.8 : isDetent ? 5.2 : 4.6;
            var dh = isHovered ? 16.0 : isDef ? 15.5 : isDetent ? 12.2 : 8.4;
            if (!isHovered && !isDef && !isDetent) {
              plainPills[plainPillsN++] = nx - dw * 0.5;
              plainPills[plainPillsN++] = midY - dh * 0.5;
              plainPills[plainPillsN++] = dw;
              plainPills[plainPillsN++] = dh;
              plainPills[plainPillsN++] = dw * 0.46;
            } else {
              if ((isHovered || isDef) && glowSprite) {
                var gr = isHovered ? 15 : 12;
                ctx.globalAlpha = isHovered ? 0.65 : 0.34;
                ctx.drawImage(glowSprite, nx - gr, midY - gr, gr * 2, gr * 2);
                ctx.globalAlpha = 1;
              }
              ctx.fillStyle = isHovered ? "rgba(226,239,255,0.96)"
                : isDef ? ("rgba(" + rgbStr + ",0.58)") : ("rgba(" + rgbStr + ",0.38)");
              fillPillRect(ctx, nx - dw * 0.5, midY - dh * 0.5, dw, dh, dw * 0.46);
            }
            continue;
          }
          if (nx > activeEdge) continue;

          var norm = activeEdge > 1 ? clamp01(nx / activeEdge) : 0;
          var edgeL = Math.min(1, nx / Math.max(18, cw * 0.10));
          var dy = 0;
          var stretch = 0;
          var energy = 0.08 * maxMotion;
          var peakSpawn = 0;

          if (!reduced) {
            var envEnds = Math.sin(Math.max(0.06, Math.min(0.94, norm)) * Math.PI);
            var primaryWave = Math.sin(phase + norm * (4.8 + maxMotion * 3.0));
            var overtone = Math.sin(phase * 1.6 + norm * 3.4) * 0.22 * maxMotion;
            var swayWave = primaryWave + overtone;
            var idleAmp = (0.75 + lv * 0.55) * (1 - maxMotion);
            var maxAmp = 3.1 * maxMotion;
            dy = swayWave * (idleAmp + maxAmp) * envEnds;
            var waveNorm = clamp01(0.5 + 0.5 * swayWave);
            stretch = waveNorm * (0.55 * (1 - maxMotion) + 3.2 * maxMotion);
            energy = waveNorm * (0.05 * (1 - maxMotion) + 0.26 * maxMotion);

            if (Math.abs(dragImpulse) > 0.01) {
              var strum = Math.sin(norm * 10 - phase * 1.8) * dragImpulse * 6.8 * envEnds;
              dy += strum;
              stretch += Math.abs(strum) * 0.55;
              energy += Math.abs(strum) * 0.09;
            }

            for (var k = 0; k < whips.length; k += 1) {
              var wh = whips[k];
              var u = clamp01(wh.t / wh.dur);
              var easeU = 1 - Math.pow(1 - u, 1.85);
              var front = 1.08 - easeU * 1.38;
              var dist = norm - front;
              if (Math.abs(dist) < 0.52) {
                var widthSigma = 0.16;
                var envTime = Math.sin(Math.min(1, u * 1.08) * Math.PI) * (1 - u * 0.25) * whipGain;
                var envSpace = 0.35 + 0.65 * Math.sin(Math.max(0.05, Math.min(0.95, norm)) * Math.PI);
                var gauss = Math.exp(-(dist * dist) / (2 * widthSigma * widthSigma));
                var whipShape = -Math.cos(dist * 7.8) * gauss;
                var ampPx = Math.min(22, 15.0 * wh.power) * envTime * envSpace;
                dy += whipShape * ampPx;
                var peakMag = Math.abs(whipShape) * envTime;
                stretch += peakMag * Math.min(11, 8.2 * wh.power);
                energy += peakMag * 0.95;
                if (Math.abs(whipShape) > 0.70 && envTime > 0.42) {
                  peakSpawn = Math.max(peakSpawn, peakMag);
                }
              }
            }

            if (notePack.length > 0 && peakSpawn > 0.52 && Math.random() < 0.16 && notes.length < 10) {
              launchNote(nx, midY, dy, notePack);
            }
          }

          var baseW = isDef ? 5.8 : isDetent ? 5.2 : 4.8;
          var baseH = isDef ? 14.5 : isDetent ? 11.8 : 8.8;
          var ptSlot = activePts[activeCount];
          if (!ptSlot) { ptSlot = {}; activePts[activeCount] = ptSlot; }
          ptSlot.x = nx;
          ptSlot.y = midY + dy;
          ptSlot.w = baseW + Math.min(2.0, energy * 1.4);
          ptSlot.h = baseH + stretch + (isHovered ? 3.5 : 0);
          ptSlot.alpha = edgeL * Math.min(1, 0.68 + norm * 0.28 + energy * 0.34 + (isDetent ? 0.08 : 0));
          ptSlot.energy = energy;
          ptSlot.edgeL = edgeL;
          ptSlot.isHovered = isHovered;
          activeCount += 1;
        }

        if (plainPillsN > 0) {
          ctx.fillStyle = "rgba(" + rgbStr + ",0.21)";
          ctx.beginPath();
          for (var pi = 0; pi < plainPillsN; pi += 5) {
            addPillPath(ctx, plainPills[pi], plainPills[pi + 1], plainPills[pi + 2], plainPills[pi + 3], plainPills[pi + 4]);
          }
          ctx.fill();
        }

        if (activeCount > 0) {
          var lastPt = activePts[activeCount - 1];
          var anchorX = Math.max(lastPt.x, knobLeft + 1);
          var axSpan = Math.max(1, anchorX);
          var axQ = Math.round(axSpan * 2);
          var mmQ = Math.round(maxMotion * 100);
          if (!gradCache || gradCache.ctx !== ctx || gradCache.ver !== paletteVersion
            || gradCache.midY !== midY || gradCache.axQ !== axQ || gradCache.mmQ !== mmQ) {
            var nextRg = (gradCache && gradCache.ctx === ctx && gradCache.ver === paletteVersion
              && gradCache.midY === midY && gradCache.mmQ === mmQ) ? gradCache.rg : null;
            if (!nextRg) {
              nextRg = ctx.createLinearGradient(0, midY - 18, 0, midY + 15);
              nextRg.addColorStop(0, "rgba(225,244,255," + (0.11 + maxMotion * 0.08).toFixed(2) + ")");
              nextRg.addColorStop(0.55, "rgba(" + brStr + "," + (0.07 + maxMotion * 0.05).toFixed(2) + ")");
              nextRg.addColorStop(1, "rgba(" + rgbStr + ",0)");
            }
            var nextAg = ctx.createLinearGradient(0, 0, axSpan, 0);
            nextAg.addColorStop(0, "rgba(" + rgbStr + ",0)");
            nextAg.addColorStop(0.24, "rgba(" + rgbStr + "," + (0.35 + maxMotion * 0.25).toFixed(2) + ")");
            nextAg.addColorStop(1, "rgba(" + brStr + "," + (0.65 + maxMotion * 0.28).toFixed(2) + ")");
            var nextLg = ctx.createLinearGradient(0, 0, axSpan, 0);
            nextLg.addColorStop(0, "rgba(255,255,255,0)");
            nextLg.addColorStop(0.20, "rgba(235,244,255," + (0.45 + maxMotion * 0.26).toFixed(2) + ")");
            nextLg.addColorStop(1, "rgba(255,255,255," + (0.78 + maxMotion * 0.22).toFixed(2) + ")");
            gradCache = { ctx: ctx, ver: paletteVersion, midY: midY, axQ: axQ, mmQ: mmQ, rg: nextRg, ag: nextAg, lg: nextLg };
          }

          traceSpline(ctx, activePts, activeCount, anchorX, midY);
          ctx.lineTo(anchorX, midY + 14);
          ctx.lineTo(activePts[0].x, midY + 14);
          ctx.closePath();
          ctx.fillStyle = gradCache.rg;
          ctx.fill();

          traceSpline(ctx, activePts, activeCount, anchorX, midY);
          ctx.lineCap = "round";
          ctx.strokeStyle = gradCache.ag;
          ctx.lineWidth = 2.8 + maxMotion * 0.7;
          ctx.stroke();

          ctx.strokeStyle = "rgba(" + brStr + "," + (0.11 + maxMotion * 0.09).toFixed(2) + ")";
          ctx.lineWidth = 6.6 + maxMotion * 5.0;
          ctx.stroke();

          ctx.strokeStyle = "rgba(" + brStr + "," + (0.24 + maxMotion * 0.16).toFixed(2) + ")";
          ctx.lineWidth = 4.0 + maxMotion * 2.8;
          ctx.stroke();

          ctx.strokeStyle = gradCache.lg;
          ctx.lineWidth = 1.5 + maxMotion * 0.45;
          ctx.stroke();
        }

        if (knobBloom > 0.02 && activeEdge > 4 && isFinite(knobLeft) && isFinite(midY) && glowSprite) {
          var br = 16 + knobBloom * 14;
          ctx.globalAlpha = Math.min(1, 0.75 * knobBloom);
          ctx.drawImage(glowSprite, knobLeft - br, midY - br, br * 2, br * 2);
          ctx.globalAlpha = 1;
        }

        for (var a = 0; a < activeCount; a += 1) {
          var pt = activePts[a];
          if (!isFinite(pt.x) || !isFinite(pt.y)) continue;
          if ((pt.energy > 0.07 || pt.isHovered) && glowSprite) {
            var eGlow = pt.energy + (pt.isHovered ? 0.55 : 0);
            var glowR = 9 + eGlow * 10;
            ctx.globalAlpha = Math.min(0.80, eGlow * 0.58 * pt.edgeL);
            ctx.drawImage(glowSprite, pt.x - glowR, pt.y - glowR, glowR * 2, glowR * 2);
            ctx.globalAlpha = 1;
          }
          var rx = pt.x - pt.w * 0.5;
          var ry = pt.y - pt.h * 0.5;
          var rr = Math.min(pt.w * 0.48, 3.2);

          ctx.fillStyle = "rgba(222,236,255," + pt.alpha.toFixed(2) + ")";
          fillPillRect(ctx, rx, ry, pt.w, pt.h, rr);
          ctx.strokeStyle = "rgba(" + rgbStr + "," + ((pt.isHovered ? 0.65 : 0.34) * pt.edgeL).toFixed(2) + ")";
          ctx.lineWidth = pt.isHovered ? 1.15 : 0.8;
          ctx.stroke();
        }

        // The rail's feathered mask must never cut through a glyph.
        var ink = glyphCtx || ctx;
        if (glyphCtx && (notes.length || hadGlyphs)) {
          var glyphH = TRACK_HEIGHT + GLOW_PAD_Y * 2;
          var gh = Math.round(glyphH * dpr);
          if (glyphCanvas.width !== bw || glyphCanvas.height !== gh) {
            glyphCanvas.width = bw;
            glyphCanvas.height = gh;
          }
          ink.setTransform(dpr, 0, 0, dpr, 0, 0);
          ink.clearRect(0, 0, cw, glyphH);
          hadGlyphs = notes.length > 0;
        }
        if (notes.length > 0) {
          var room = inline ? parseFloat(inline.style.getPropertyValue("--dem-glow-bottom")) : GLOW_PAD_Y;
          if (!isFinite(room)) room = 10;
          for (var nk = 0; nk < notes.length; nk += 1) {
            var nt = notes[nk];
            if (!isFinite(nt.x) || !isFinite(nt.y)) continue;
            var radius = nt.size * 0.7;
            var edge = Math.min(nt.x, cw - nt.x);
            if (edge <= radius) continue;
            var na = (1 - smoothRamp((nt.life / nt.maxLife - 0.52) / 0.48)) * smoothRamp((edge - radius) / nt.size);
            var offset = nt.y - midY;
            // Leave the menu heading clear; the settings preview has extra space.
            var topRoom = inline ? 10 : GLOW_PAD_Y;
            var reach = TRACK_HEIGHT / 2 + (offset < 0 ? topRoom : room) - radius;
            var y = (glyphCtx ? glyphH / 2 : midY) + reach * Math.tanh(offset / reach);
            var sprite = getHarnessGlyphSprite(nt.note, nt.mono, brStr);
            ink.save();
            ink.translate(nt.x, y);
            ink.rotate(nt.rot);
            ink.globalAlpha = na;
            if (sprite) {
              var drawW = nt.size * 2;
              ink.drawImage(sprite, -drawW * 0.5, -drawW * 0.5, drawW, drawW);
            } else {
              ink.textAlign = "center";
              ink.textBaseline = "middle";
              ink.font = (nt.mono ? "600 " : "") + nt.size.toFixed(1)
                + (nt.mono ? "px 'Segoe UI Symbol','Segoe UI',serif" : "px 'Segoe UI Emoji','Apple Color Emoji','Noto Color Emoji',sans-serif");
              ink.fillStyle = "rgba(252,254,255,0.99)";
              ink.fillText(nt.note, 0, 0);
            }
            ink.restore();
          }
        }

        if (!reduced && !isDragging && lv <= 0.001 && activeCount === 0
          && whips.length === 0 && notes.length === 0 && knobBloom <= 0.001
          && maxMotion <= 0.001 && Math.abs(dragImpulse) <= 0.004) {
          return false;
        }
      });

      return {
        triggerBurst: function () {
          launchWhip(1.0, 1.02);
          loop.refresh();
        },
        triggerSettle: function (scale) {
          launchWhip(scale || 0.38, 0.58);
          loop.refresh();
        },
        injectDrag: function (dv) {
          if (!isFinite(dv) || Math.abs(dv) < 0.01) return;
          dragImpulse = clampNum(dragImpulse + dv * 15, -1.45, 1.45, 0);
          loop.refresh();
        },
        refresh: loop.refresh,
        destroy: function () {
          loop.destroy();
          plainPills.length = 0;
          gradCache = null;
          if (glyphCtx) glyphCtx.clearRect(0, 0, glyphCanvas.width, glyphCanvas.height);
          if (canvas && typeof canvas.getContext === "function") {
            var ctx = canvas.getContext("2d");
            if (ctx) ctx.clearRect(0, 0, canvas.width || 0, canvas.height || 0);
          }
        },
      };
    }

    /* ── 霓虹第二套引擎（紫韵莫比乌斯）：多档紫云加速左移 + Max 无缝合流 ∞ 星环与三套满档背景 ── */
    var CODEX_HALO_SPRITES = null;
    function getCodexHaloSprites() {
      if (CODEX_HALO_SPRITES) return CODEX_HALO_SPRITES;
      if (typeof document === "undefined" || typeof document.createElement !== "function") return null;
      try {
        var S = 48;
        var half = S / 2;
        var microCanvas = document.createElement("canvas");
        microCanvas.width = S;
        microCanvas.height = S;
        var mc = microCanvas.getContext("2d");
        if (!mc || typeof mc.createRadialGradient !== "function") return null;
        var mg = mc.createRadialGradient(half, half, 0, half, half, half - 1);
        mg.addColorStop(0.00, "rgba(232,226,255,0.68)");
        mg.addColorStop(0.28, "rgba(212,204,255,0.34)");
        mg.addColorStop(0.62, "rgba(198,188,255,0.08)");
        mg.addColorStop(1.00, "rgba(198,188,255,0)");
        mc.fillStyle = mg;
        mc.fillRect(0, 0, S, S);

        var sparkCanvas = document.createElement("canvas");
        sparkCanvas.width = S;
        sparkCanvas.height = S;
        var sc = sparkCanvas.getContext("2d");
        if (!sc || typeof sc.createRadialGradient !== "function") return null;
        var sg = sc.createRadialGradient(half, half, 0, half, half, half - 1);
        sg.addColorStop(0.00, "rgba(255,255,255,0.90)");
        sg.addColorStop(0.22, "rgba(242,236,255,0.58)");
        sg.addColorStop(0.48, "rgba(198,176,255,0.22)");
        sg.addColorStop(0.78, "rgba(188,164,255,0.04)");
        sg.addColorStop(1.00, "rgba(188,164,255,0)");
        sc.fillStyle = sg;
        sc.fillRect(0, 0, S, S);

        CODEX_HALO_SPRITES = { micro: microCanvas, spark: sparkCanvas };
      } catch (err) {
        CODEX_HALO_SPRITES = null;
      }
      return CODEX_HALO_SPRITES;
    }

    function buildMobiusHaloPair(rgb) {
      if (typeof document === "undefined" || typeof document.createElement !== "function") return null;
      try {
        var S = 48;
        var half = S / 2;
        var r = rgb[0], g = rgb[1], b = rgb[2];
        var hiR = Math.round(r + (255 - r) * 0.56);
        var hiG = Math.round(g + (255 - g) * 0.56);
        var hiB = Math.round(b + (255 - b) * 0.56);

        var mc = document.createElement("canvas");
        mc.width = S;
        mc.height = S;
        var mctx = mc.getContext("2d");
        if (!mctx || typeof mctx.createRadialGradient !== "function") return null;
        var mg = mctx.createRadialGradient(half, half, 0, half, half, half - 1);
        mg.addColorStop(0.00, "rgba(255,255,255,0.82)");
        mg.addColorStop(0.28, "rgba(" + hiR + "," + hiG + "," + hiB + ",0.44)");
        mg.addColorStop(0.62, "rgba(" + r + "," + g + "," + b + ",0.12)");
        mg.addColorStop(1.00, "rgba(" + r + "," + g + "," + b + ",0)");
        mctx.fillStyle = mg;
        mctx.fillRect(0, 0, S, S);

        var sc = document.createElement("canvas");
        sc.width = S;
        sc.height = S;
        var sctx = sc.getContext("2d");
        if (!sctx || typeof sctx.createRadialGradient !== "function") return null;
        var sg = sctx.createRadialGradient(half, half, 0, half, half, half - 1);
        sg.addColorStop(0.00, "rgba(255,255,255,0.96)");
        sg.addColorStop(0.22, "rgba(" + hiR + "," + hiG + "," + hiB + ",0.68)");
        sg.addColorStop(0.50, "rgba(" + r + "," + g + "," + b + ",0.28)");
        sg.addColorStop(0.80, "rgba(" + r + "," + g + "," + b + ",0.06)");
        sg.addColorStop(1.00, "rgba(" + r + "," + g + "," + b + ",0)");
        sctx.fillStyle = sg;
        sctx.fillRect(0, 0, S, S);
        return { micro: mc, spark: sc };
      } catch (err) {
        return null;
      }
    }

    var MOBIUS_DYN_HALO_CACHE = { key: "", main: null, sec: null };
    function getMobiusDynamicHalos(theme) {
      var q1 = Math.round(theme.mainH / 2) * 2;
      var q2 = Math.round(theme.secH / 2) * 2;
      var qS = Math.round(theme.mainS * 20);
      var key = q1 + "|" + q2 + "|" + qS;
      if (MOBIUS_DYN_HALO_CACHE.key !== key) {
        var mainPair = buildMobiusHaloPair(theme.haloMainRgb);
        var secPair = buildMobiusHaloPair(theme.haloSecRgb);
        if (!mainPair || !secPair) return null;
        MOBIUS_DYN_HALO_CACHE.key = key;
        MOBIUS_DYN_HALO_CACHE.main = mainPair;
        MOBIUS_DYN_HALO_CACHE.sec = secPair;
      }
      return MOBIUS_DYN_HALO_CACHE;
    }

    var CODEX_B1_COUNT = 74;
    var CODEX_B1_TEMPLATES = (function () {
      var out = [];
      for (var i = 0; i < CODEX_B1_COUNT; i += 1) {
        var id = 900 + i;
        var isSpark = (i % 5 === 2);
        var isEdge = isSpark || (codexRand(id, 9) < 0.82);
        var sign = (i & 1) === 0 ? 1 : -1;
        var vAbs = isEdge
          ? (0.84 + 0.16 * codexRand(id, 15))
          : (0.05 + 0.33 * codexRand(id, 15));
        var corePx = isSpark
          ? (1.35 + 0.55 * codexRand(id, 12))
          : (0.85 + 0.50 * codexRand(id, 12));
        out.push({
          idx: i,
          isSpark: isSpark,
          s0: (i / CODEX_B1_COUNT) * 2 + (codexRand(id, 5) - 0.5) * (0.36 / CODEX_B1_COUNT),
          v: sign * vAbs,
          corePx: corePx,
          speedMul: 0.98 + 0.04 * codexRand(id, 7),
          twPeriod: isSpark ? 1.7 + 1.6 * codexRand(id, 11) : 2.0 + 2.2 * codexRand(id, 11),
          twPhase: codexRand(id, 13) * 6.283,
          driftX0: codexRand(id + 200, 3),
          driftY0: 0.15 + 0.70 * codexRand(id + 200, 17),
          driftMul: isSpark ? (1.08 + 0.22 * codexRand(id + 200, 19)) : (0.78 + 0.24 * codexRand(id + 200, 19)),
          bobAmp: 0.6 + 0.55 * codexRand(id + 200, 23),
          bobPhase: codexRand(id + 200, 29) * 6.283,
        });
      }
      return out;
    })();

    var CODEX_MORPH_CONFIG = {
      flow: { dur: 1.15, wave: 0.24, swirl: 0.00 },
      spiral: { dur: 1.32, wave: 0.30, swirl: 0.55 },
      snap: { dur: 0.82, wave: 0.16, swirl: 0.00 },
    };

    function buildMobiusBLut(A, By, Bz) {
      var N = 256;
      var cum = new Float64Array(N + 1);
      var TAU = Math.PI * 2;
      var prevX = 0;
      var prevY = 0;
      var prevZ = Bz;
      var total = 0;
      for (var i = 1; i <= N; i += 1) {
        var u = (i / N) * TAU;
        var x = A * Math.sin(u);
        var y = By * Math.sin(2 * u);
        var z = Bz * Math.cos(u);
        var dx = x - prevX, dy = y - prevY, dz = 0.34 * (z - prevZ);
        total += Math.sqrt(dx * dx + dy * dy + dz * dz);
        cum[i] = total;
        prevX = x;
        prevY = y;
        prevZ = z;
      }
      var inv = total > 0 ? 1 / total : 1;
      for (var j = 1; j <= N; j += 1) cum[j] *= inv;
      cum[N] = 1;
      return { A: A, By: By, Bz: Bz, cum: cum, N: N };
    }

    function sampleMobiusBU(lut, s) {
      var sWrap = ((s % 2) + 2) % 2;
      var lap = sWrap >= 1 ? 1 : 0;
      var frac = sWrap - lap;
      var cum = lut.cum;
      var N = lut.N;
      var lo = 0;
      var hi = N;
      while (lo + 1 < hi) {
        var mid = (lo + hi) >> 1;
        if (cum[mid] <= frac) lo = mid;
        else hi = mid;
      }
      var c0 = cum[lo];
      var c1 = cum[lo + 1];
      var tSeg = c1 > c0 ? (frac - c0) / (c1 - c0) : 0;
      return ((lo + tSeg) / N) * Math.PI * 2 + lap * Math.PI * 2;
    }

    var MOBIUS_B_OUT = { x: 0, y: 0, z: 0, maxZ: 0, caustic: 0 };
    var MOBIUS_PM_OUT = { x: 0, y: 0, z: 0, maxZ: 0, caustic: 0 };
    var MOBIUS_PP_OUT = { x: 0, y: 0, z: 0, maxZ: 0, caustic: 0 };
    var MOBIUS_STATE_OUT = { x: 0, y: 0, z: 0, maxZ: 0, caustic: 0, vx: 0, vy: 0, vz: 0 };
    var DASH_EMPTY = [];
    function cmpDrawZ(a, b) { return a.z - b.z; }

    function evalMobiusB(u, v, t, f, geomB, out) {
      var A = geomB.A;
      var By = geomB.By;
      var Bz = geomB.Bz;
      var w = geomB.w;
      var su = Math.sin(u);
      var cu = Math.cos(u);
      var s2 = Math.sin(2 * u);
      var c2 = Math.cos(2 * u);
      var Cx = A * su;
      var Cy = By * s2;
      var Cz = Bz * cu;
      var Tx = A * cu;
      var Ty = 2 * By * c2;
      var Tz = -Bz * su;
      var tLen = Math.sqrt(Tx * Tx + Ty * Ty + Tz * Tz) || 1;
      var tx = Tx / tLen;
      var ty = Ty / tLen;
      var tz = Tz / tLen;
      var nx = Ty;
      var ny = -Tx;
      var nLen = Math.sqrt(nx * nx + ny * ny) || 1;
      nx /= nLen;
      ny /= nLen;
      var bx = -tz * ny;
      var by = tz * nx;
      var bz = tx * ny - ty * nx;
      var bLen = Math.sqrt(bx * bx + by * by + bz * bz) || 1;
      bx /= bLen;
      by /= bLen;
      bz /= bLen;
      var theta = 0.5 * u + 0.42 + 0.14 * t;
      var cth = Math.cos(theta);
      var sth = Math.sin(theta);
      var rx = cth * nx + sth * bx;
      var ry = cth * ny + sth * by;
      var rz = sth * bz;
      var Px = Cx + w * v * rx;
      var Py = Cy + w * v * ry;
      var Pz = Cz + w * v * rz;
      var D = 6.5 * Bz;
      var persp = D / Math.max(D * 0.35, D - Pz);
      var surfNz = tx * ry - ty * rx;
      var edgePinch = 1 - Math.min(1, Math.abs(surfNz));
      var target = out || MOBIUS_B_OUT;
      target.x = f.cx + Px * persp;
      target.y = f.cy + Py * persp;
      target.z = Pz;
      target.maxZ = Bz + w;
      target.caustic = edgePinch;
      return target;
    }

    function evalMobiusSlotPos(lut, f, slotTpl, tEval, out) {
      return evalMobiusB(sampleMobiusBU(lut, slotTpl.s0 - 0.125 * slotTpl.speedMul * tEval), slotTpl.v, tEval, f, f.geomB, out || MOBIUS_B_OUT);
    }

    function evalMobiusSlotState(lut, f, slotTpl, tEval, out) {
      var dtEps = 0.016;
      var sCenter = slotTpl.s0 - 0.125 * slotTpl.speedMul * tEval;
      var sMinus = slotTpl.s0 - 0.125 * slotTpl.speedMul * (tEval - dtEps);
      var sPlus = slotTpl.s0 - 0.125 * slotTpl.speedMul * (tEval + dtEps);
      var p = evalMobiusB(sampleMobiusBU(lut, sCenter), slotTpl.v, tEval, f, f.geomB, MOBIUS_B_OUT);
      var pm = evalMobiusB(sampleMobiusBU(lut, sMinus), slotTpl.v, tEval - dtEps, f, f.geomB, MOBIUS_PM_OUT);
      var pp = evalMobiusB(sampleMobiusBU(lut, sPlus), slotTpl.v, tEval + dtEps, f, f.geomB, MOBIUS_PP_OUT);
      var invDt2 = 1 / (2 * dtEps);
      var target = out || MOBIUS_STATE_OUT;
      target.x = p.x;
      target.y = p.y;
      target.z = p.z;
      target.maxZ = p.maxZ;
      target.caustic = p.caustic;
      target.vx = (pp.x - pm.x) * invDt2;
      target.vy = (pp.y - pm.y) * invDt2;
      target.vz = (pp.z - pm.z) * invDt2;
      return target;
    }

    function codexLeftEdgeFade(x, W) {
      var t = clamp01(x / Math.max(10, W * 0.055));
      return t * t * (3 - 2 * t);
    }

    var CODEX_DEEP_STARS = (function () {
      var count = 32;
      var out = [];
      for (var i = 0; i < count; i += 1) {
        var seed = 3100 + i * 7;
        var baseX = (i + 0.15 + 0.70 * codexRand(seed, 3)) / count;
        var yBand = i % 4;
        var baseY = yBand === 0
          ? (0.10 + 0.22 * codexRand(seed, 5))
          : (yBand === 1
            ? (0.68 + 0.22 * codexRand(seed, 5))
            : (0.28 + 0.44 * codexRand(seed, 5)));
        var cool = codexRand(seed, 11) > 0.45;
        out.push({
          x0: baseX,
          y0: baseY,
          r: 0.52 + 0.48 * codexRand(seed, 13),
          alpha: 0.20 + 0.24 * codexRand(seed, 17),
          speed: 4.5 + 5.5 * codexRand(seed, 19),
          twPeriod: 2.6 + 3.4 * codexRand(seed, 23),
          twPhase: codexRand(seed, 29) * Math.PI * 2,
          cool: cool,
        });
      }
      return out;
    })();

    var CODEX_NEBULA_FILAMENTS = [
      { x0: 0.06, y0: 0.50, rx: 0.28, ry: 0.96, rot: -0.18, ph: 1.1, a1: 0.28, mode: "drift", dir: 1, driftSpd: 0.13, dynAmp: 0.26, dynSpd: 0.58 },
      { x0: 0.16, y0: 0.34, rx: 0.36, ry: 0.96, rot: -0.34, ph: 0.4, a1: 0.34, mode: "sweep", dir: 1, driftSpd: 0.10, dynAmp: 0.32, dynSpd: 0.72 },
      { x0: 0.78, y0: 0.62, rx: 0.34, ry: 0.98, rot: 0.30,  ph: 1.9, a1: 0.26, mode: "drift", dir: -1, driftSpd: 0.16, dynAmp: 0.30, dynSpd: 0.64 },
      { x0: 0.46, y0: 0.48, rx: 0.32, ry: 0.92, rot: -0.22, ph: 3.1, a1: 0.32, mode: "sweep", dir: -1, driftSpd: 0.12, dynAmp: 0.36, dynSpd: 0.55 },
      { x0: 0.66, y0: 0.24, rx: 0.28, ry: 0.80, rot: 0.42,  ph: 4.5, a1: 0.24, mode: "drift", dir: 1, driftSpd: 0.11, dynAmp: 0.28, dynSpd: 0.84 },
      { x0: 0.30, y0: 0.78, rx: 0.30, ry: 0.82, rot: -0.40, ph: 5.2, a1: 0.24, mode: "sweep", dir: -1, driftSpd: 0.14, dynAmp: 0.30, dynSpd: 0.68 },
    ];

    var ASTRO_GLOW_LAYERS = [
      { u0: 0.14, u1: 0.980, a: 0.28, w: 0.85 },
      { u0: 0.44, u1: 0.950, a: 0.36, w: 1.00 },
      { u0: 0.68, u1: 0.910, a: 0.42, w: 1.12 },
    ];
    var ASTRO_CORE_LAYERS = [
      { u0: 0.00, u1: 0.995, a: 0.11, w: 0.72, wh: 0.10 },
      { u0: 0.20, u1: 0.980, a: 0.14, w: 0.82, wh: 0.22 },
      { u0: 0.38, u1: 0.962, a: 0.18, w: 0.92, wh: 0.36 },
      { u0: 0.54, u1: 0.942, a: 0.22, w: 1.00, wh: 0.50 },
      { u0: 0.68, u1: 0.918, a: 0.26, w: 1.08, wh: 0.66 },
      { u0: 0.78, u1: 0.892, a: 0.30, w: 1.14, wh: 0.82 },
    ];

    function createCodexMobiusEngine(opts) {
      var canvas = opts.canvas;
      var trackEl = opts.trackEl;
      var widthRef = opts.widthRef;
      var codexMaxEl = opts.codexMaxEl;
      var purpleWrap = opts.purpleWrap;
      var purpleFlowEl = opts.purpleFlowEl;
      var maxFlowEl = opts.maxFlowEl;
      var cloudDeep = opts.cloudDeep;
      var cloudOrchid = opts.cloudOrchid;
      var cloudSheen = opts.cloudSheen;
      var lvRef = opts.lvRef;
      var topRef = opts.topRef;
      var draggingRef = opts.draggingRef;

      var isMaxAtMount = !!(topRef && topRef.current === true);
      var bgPhase = 1.65;
      var driftTime = 1.85;
      var mobiusTime = 1.85;
      var colorTime = 0;
      var lastCssApplyTime = -99;
      var lastAccentSeen = "";
      var lastReducedSeen = null;
      var mode = isMaxAtMount ? "mobius" : "drift";
      var morphTime = 0;
      var replayDriftTimer = 0;
      var dissolveTime = 0;
      var dissolveDur = 0.65;
      var wasMaxLive = isMaxAtMount;
      var initBgMode = settings.codexMobiusBg || DEFAULT_SETTINGS.codexMobiusBg;
      var bgProgress = isMaxAtMount ? 1 : 0;
      var maxBlend = isMaxAtMount ? 1 : 0;
      var wNebula = isMaxAtMount && (initBgMode === "nebula" || initBgMode === "astrolabe") ? 1 : 0;
      var wDeepStars = initBgMode === "nebula" ? 1 : 0;
      var wAstrolabe = isMaxAtMount && initBgMode === "astrolabe" ? 1 : 0;
      var maxCoveredSec = isMaxAtMount ? 1 : 0;
      var hasSeeded = false;
      var lastBright = -1;
      var lastFeel = settings.codexMorphFeel || DEFAULT_SETTINGS.codexMorphFeel;
      var lutCache = null;
      var drawListScratch = [];
      for (var di = 0; di < CODEX_B1_COUNT; di += 1) {
        drawListScratch.push({ z: 0, x: 0, y: 0, dNorm: 0.68, caustic: 0, tpl: CODEX_B1_TEMPLATES[di] });
      }

      var initLv = isFinite(lvRef && lvRef.current) ? clamp01(lvRef.current) : 0;
      var initU = clamp01(initLv / 0.78);
      var curBgSpeed = 0.25 + 1.35 * Math.pow(initU, 1.85);
      var curDriftSpeed = 10 + 58 * Math.pow(initU, 1.95);

      var stars = [];
      for (var i = 0; i < CODEX_B1_COUNT; i += 1) {
        var tpl = CODEX_B1_TEMPLATES[i];
        stars.push({
          tpl: tpl,
          xFrac: tpl.driftX0,
          slotIdx: tpl.idx,
          captured: true,
          ex0: 0, ey0: 0, ez0: 0,
          evx0: 0, evy0: 0, evz0: 0,
          capDNorm: 0.68,
          capCaustic: 0, lCaustic: 0,
          delay: 0,
          swirlAmp: 0,
          xPred: 0, yPred: 0,
          lx: 0, ly: 0, lz: 0,
          lvx: -curDriftSpeed * tpl.driftMul, lvy: 0, lvz: 0,
          ldNorm: 0.68,
        });
      }

      var framingScratch = { W: 0, H: 0, scale: 1, leftPad: 0, usableW: 0, cx: 0, cy: 0, geomB: { A: 0, By: 0, Bz: 0, w: 0 } };
      function getFraming(cw, ch) {
        var scale = ch / TRACK_HEIGHT;
        var knobW = knobWidthOf(settings) * scale;
        var leftPad = Math.max(11, ch * 0.44);
        var rightPad = knobW + Math.max(6, ch * 0.22);
        var usableW = Math.max(60, cw - leftPad - rightPad);
        var out = framingScratch;
        out.W = cw;
        out.H = ch;
        out.scale = scale;
        out.leftPad = leftPad;
        out.usableW = usableW;
        out.cx = leftPad + usableW * 0.5;
        out.cy = ch * 0.5;
        out.geomB.A = Math.max(28, Math.min(usableW * 0.455, Math.max(ch * 6.2, usableW * 0.38)));
        out.geomB.By = 0.312 * ch;
        out.geomB.Bz = 0.56 * ch;
        out.geomB.w = 0.096 * ch;
        return out;
      }

      function getLut(geomB) {
        if (!lutCache || Math.abs(lutCache.A - geomB.A) > 0.05
          || Math.abs(lutCache.By - geomB.By) > 0.05
          || Math.abs(lutCache.Bz - geomB.Bz) > 0.05) {
          lutCache = buildMobiusBLut(geomB.A, geomB.By, geomB.Bz);
        }
        return lutCache;
      }

      function assignMobiusSlots(lut, f, feel) {
        var tTarget = mobiusTime + feel.wave * 0.45 + feel.dur * 0.72;
        var targets = new Array(CODEX_B1_COUNT);
        for (var j = 0; j < CODEX_B1_COUNT; j += 1) {
          var stState = evalMobiusSlotState(lut, f, CODEX_B1_TEMPLATES[j], tTarget);
          targets[j] = { x: stState.x, y: stState.y, vx: stState.vx };
        }
        function costFor(st, tg) {
          var dirPenalty = (st.lvx < -8 * f.scale && tg.vx > 8 * f.scale && Math.abs(tg.x - f.cx) < f.usableW * 0.28)
            ? 18 * f.scale
            : 0;
          return Math.hypot(tg.x - st.xPred, (tg.y - st.yPred) * 1.5) + dirPenalty;
        }
        function matchSubset(isSparkFilter) {
          var starIdxs = [];
          var slotIdxs = [];
          for (var s = 0; s < CODEX_B1_COUNT; s += 1) {
            if (CODEX_B1_TEMPLATES[s].isSpark === isSparkFilter) {
              starIdxs.push(s);
              slotIdxs.push(s);
            }
          }
          var assigned = new Array(starIdxs.length);
          var used = new Array(slotIdxs.length);
          var order = [];
          for (var oi = 0; oi < starIdxs.length; oi += 1) order.push(oi);
          order.sort(function (a, b) {
            return stars[starIdxs[b]].xPred - stars[starIdxs[a]].xPred;
          });
          for (var k = 0; k < order.length; k += 1) {
            var kStar = order[k];
            var st = stars[starIdxs[kStar]];
            var bestSlotK = 0;
            var bestCost = Infinity;
            for (var ks = 0; ks < slotIdxs.length; ks += 1) {
              if (used[ks]) continue;
              var c = costFor(st, targets[slotIdxs[ks]]);
              if (c < bestCost) {
                bestCost = c;
                bestSlotK = ks;
              }
            }
            used[bestSlotK] = true;
            assigned[kStar] = slotIdxs[bestSlotK];
          }
          for (var pass = 0; pass < 2; pass += 1) {
            for (var a = 0; a < starIdxs.length; a += 1) {
              var sa = stars[starIdxs[a]];
              for (var b = a + 1; b < starIdxs.length; b += 1) {
                var sb = stars[starIdxs[b]];
                var ta = targets[assigned[a]];
                var tb = targets[assigned[b]];
                var curC = costFor(sa, ta) + costFor(sb, tb);
                var swpC = costFor(sa, tb) + costFor(sb, ta);
                if (swpC + 0.5 < curC) {
                  var tmp = assigned[a];
                  assigned[a] = assigned[b];
                  assigned[b] = tmp;
                }
              }
            }
          }
          for (var r = 0; r < starIdxs.length; r += 1) {
            stars[starIdxs[r]].slotIdx = assigned[r];
          }
        }
        matchSubset(true);
        matchSubset(false);
      }

      function captureStarIntoMorph(lut, f, feel, st, idx) {
        var slotTpl = CODEX_B1_TEMPLATES[st.slotIdx];
        var tgt = evalMobiusSlotState(lut, f, slotTpl, mobiusTime);
        var maxCarry = 135 * f.scale;
        var maxCarryY = 75 * f.scale;
        st.captured = true;
        st.ex0 = st.lx - tgt.x;
        st.ey0 = st.ly - tgt.y;
        st.ez0 = st.lz - tgt.z;
        st.evx0 = roleClamp(st.lvx - tgt.vx, -maxCarry, maxCarry);
        st.evy0 = roleClamp(st.lvy - tgt.vy, -maxCarryY, maxCarryY);
        st.evz0 = roleClamp((st.lz ? st.lvz : 0) - tgt.vz, -maxCarry, maxCarry);
        st.capDNorm = st.ldNorm;
        st.capCaustic = st.lCaustic;
        st.swirlAmp = feel.swirl > 0
          ? (6 + 7 * codexRand(idx + 50, 13)) * f.scale * (st.ly >= f.cy ? -1 : 1) * feel.swirl
          : 0;
      }

      function enterMaxMorph(cw, ch) {
        var f = getFraming(cw, ch);
        var feelKey = settings.codexMorphFeel || DEFAULT_SETTINGS.codexMorphFeel;
        lastFeel = feelKey;
        var feel = CODEX_MORPH_CONFIG[feelKey] || CODEX_MORPH_CONFIG.flow;
        var lut = getLut(f.geomB);
        var fromPureDrift = mode === "drift";
        var minX = f.leftPad;
        var maxX = f.leftPad + f.usableW;
        for (var k = 0; k < CODEX_B1_COUNT; k += 1) {
          var st = stars[k];
          if (!fromPureDrift) {
            st.delay = 0;
          } else if (st.lx < f.leftPad + 28 * f.scale) {
            st.delay = Math.min(0.06, feel.wave * 0.25);
          } else {
            var normX = clamp01((st.lx - f.leftPad) / f.usableW);
            st.delay = 0.01 + feel.wave * (1 - normX);
          }
          st.captured = false;
          var xPredRaw = st.lx + st.lvx * st.delay;
          st.xPred = xPredRaw < minX ? minX : (xPredRaw > maxX ? maxX : xPredRaw);
          var yPredRaw = st.ly + st.lvy * st.delay;
          st.yPred = roleClamp(yPredRaw, 2.5 * f.scale, f.H - 2.5 * f.scale);
        }
        assignMobiusSlots(lut, f, feel);
        mode = "morph";
        morphTime = 0;
        if (!fromPureDrift) {
          for (var j = 0; j < CODEX_B1_COUNT; j += 1) {
            captureStarIntoMorph(lut, f, feel, stars[j], j);
          }
        }
      }

      function seedStars(cw, ch) {
        var sf = getFraming(cw, ch);
        var sLut = mode === "mobius" ? getLut(sf.geomB) : null;
        for (var si = 0; si < CODEX_B1_COUNT; si += 1) {
          var sst = stars[si];
          var stpl = sst.tpl;
          if (sLut) {
            var curS = evalMobiusSlotState(sLut, sf, CODEX_B1_TEMPLATES[sst.slotIdx], mobiusTime);
            sst.lx = curS.x;
            sst.ly = curS.y;
            sst.lz = curS.z;
            sst.lvx = curS.vx;
            sst.lvy = curS.vy;
            sst.lvz = curS.vz;
            sst.ldNorm = clamp01((curS.z / curS.maxZ + 1) * 0.5);
            sst.lCaustic = curS.caustic;
          } else {
            sst.lx = sst.xFrac * sf.W;
            sst.ly = sf.H * stpl.driftY0 + Math.sin(driftTime * 1.4 + stpl.bobPhase) * stpl.bobAmp * sf.scale;
            sst.lz = 0;
            sst.lvx = -(curDriftSpeed * stpl.driftMul * sf.scale) * (sf.W / Math.max(120, sf.W));
            sst.lvy = Math.cos(driftTime * 1.4 + stpl.bobPhase) * 1.4 * stpl.bobAmp * sf.scale;
            sst.lvz = 0;
            sst.ldNorm = 0.68;
            sst.lCaustic = 0;
          }
        }
        hasSeeded = true;
      }

      function enterDriftDissolve(cw, ch, durOverride) {
        var f = getFraming(cw, ch);
        var lut = mode === "mobius" ? getLut(f.geomB) : null;
        var maxCarry = 135 * f.scale;
        var maxCarryY = 75 * f.scale;
        dissolveDur = durOverride || 0.65;
        for (var k = 0; k < CODEX_B1_COUNT; k += 1) {
          var st = stars[k];
          if (lut) {
            var curM = evalMobiusSlotState(lut, f, CODEX_B1_TEMPLATES[st.slotIdx], mobiusTime);
            st.lx = curM.x;
            st.ly = curM.y;
            st.lz = curM.z;
            st.lvx = curM.vx;
            st.lvy = curM.vy;
            st.lvz = curM.vz;
            st.ldNorm = clamp01((curM.z / curM.maxZ + 1) * 0.5);
            st.lCaustic = curM.caustic;
          }
          var tpl = st.tpl;
          var vxDrift = -curDriftSpeed * tpl.driftMul * f.scale * (f.W / Math.max(120, f.W));
          var targetYNow = f.H * tpl.driftY0 + Math.sin(driftTime * 1.4 + tpl.bobPhase) * tpl.bobAmp * f.scale;
          var targetVyNow = Math.cos(driftTime * 1.4 + tpl.bobPhase) * 1.4 * tpl.bobAmp * f.scale;
          // Release onto the visible phase; the dissolve and steady drift share this carrier.
          st.xFrac = ((st.lx / f.W) % 1 + 1) % 1;
          st.ey0 = st.ly - targetYNow;
          st.ez0 = st.lz;
          st.evx0 = roleClamp(st.lvx - vxDrift, -maxCarry, maxCarry);
          st.evy0 = roleClamp(st.lvy - targetVyNow, -maxCarryY, maxCarryY);
          st.evz0 = roleClamp(st.lvz, -maxCarry, maxCarry);
          st.capDNorm = st.ldNorm;
          st.capCaustic = st.lCaustic;
        }
        mode = "dissolve";
        dissolveTime = 0;
      }

      function updatePurpleClouds() {
        var ph = bgPhase;
        var mul = 1.35;
        if (cloudDeep && cloudDeep.style) {
          var s1 = Math.sin(ph * 0.85);
          var c1 = Math.cos(ph * 0.85);
          cloudDeep.style.transform =
            "translate3d(" + (-18 * mul + 28 * mul * (0.5 + 0.5 * s1)).toFixed(2) + "%," + (5 * c1).toFixed(2) + "%,0) "
            + "scaleX(" + (0.92 + 0.30 * (0.5 + 0.5 * s1)).toFixed(3) + ") "
            + "skewX(" + (10 * s1).toFixed(2) + "deg)";
          cloudDeep.style.opacity = (0.86 + 0.14 * (0.5 + 0.5 * c1)).toFixed(3);
        }
        if (cloudOrchid && cloudOrchid.style) {
          var s2 = Math.sin(ph * 1.05 + 1.4);
          var c2 = Math.cos(ph * 1.05 + 1.4);
          cloudOrchid.style.transform =
            "translate3d(" + (22 * mul - 34 * mul * (0.5 + 0.5 * s2)).toFixed(2) + "%," + (-6 * c2).toFixed(2) + "%,0) "
            + "scaleX(" + (0.90 + 0.32 * (0.5 + 0.5 * c2)).toFixed(3) + ") "
            + "skewX(" + (-16 + 24 * s2).toFixed(2) + "deg)";
          cloudOrchid.style.opacity = (0.78 + 0.22 * (0.5 + 0.5 * s2)).toFixed(3);
        }
        if (cloudSheen && cloudSheen.style) {
          var s3 = Math.sin(ph * 1.30 + 2.7);
          var c3 = Math.cos(ph * 1.30 + 2.7);
          cloudSheen.style.transform =
            "translate3d(" + (-20 * mul + 36 * mul * (0.5 + 0.5 * s3)).toFixed(2) + "%," + (4 * c3).toFixed(2) + "%,0) "
            + "scaleX(" + (0.86 + 0.30 * (0.5 + 0.5 * s3)).toFixed(3) + ") "
            + "skewX(" + (-20 + 14 * s3).toFixed(2) + "deg)";
          cloudSheen.style.opacity = (0.72 + 0.28 * (0.5 + 0.5 * c3)).toFixed(3);
        }
      }

      var MOBIUS_MAX_VARS = [
        "--dem-mob-b1", "--dem-mob-b2", "--dem-mob-w1", "--dem-mob-w2",
        "--dem-mob-l1", "--dem-mob-l2", "--dem-mob-v1", "--dem-mob-v2",
        "--dem-mob-max-grad",
      ];
      var MOBIUS_PURPLE_VARS = [
        "--dem-mob-pb1", "--dem-mob-pb2", "--dem-mob-po1", "--dem-mob-po2",
        "--dem-mob-ps1", "--dem-mob-ps2", "--dem-mob-p-grad",
      ];

      function applyMobiusDomVars(theme, reduced, force) {
        if (purpleFlowEl && purpleFlowEl.style) {
          if (reduced) {
            purpleFlowEl.style.display = "none";
          } else {
            purpleFlowEl.style.display = "";
            var shiftP = -29 + 29 * Math.sin(bgPhase * 0.56);
            purpleFlowEl.style.transform = "translate3d(" + shiftP.toFixed(2) + "%,0,0)";
          }
        }
        if (maxFlowEl && maxFlowEl.style) {
          if (reduced) {
            maxFlowEl.style.display = "none";
          } else {
            maxFlowEl.style.display = "";
            var shiftM = -29 + 29 * Math.sin(driftTime * 0.52 * MOBIUS_FLOW_SPD + 0.7);
            maxFlowEl.style.transform = "translate3d(" + shiftM.toFixed(2) + "%,0,0)";
          }
        }
        if (!force && Math.abs(colorTime - lastCssApplyTime) < 0.05) return;
        lastCssApplyTime = colorTime;
        lastAccentSeen = settings.accent;
        lastReducedSeen = reduced;

        if (codexMaxEl && codexMaxEl.style && typeof codexMaxEl.style.setProperty === "function") {
          var ms = codexMaxEl.style;
          ms.setProperty("--dem-mob-b1", theme.neon.b1);
          ms.setProperty("--dem-mob-b2", theme.neon.b2);
          ms.setProperty("--dem-mob-w1", theme.neon.w1);
          ms.setProperty("--dem-mob-w2", theme.neon.w2);
          ms.setProperty("--dem-mob-l1", theme.neon.l1);
          ms.setProperty("--dem-mob-l2", theme.neon.l2);
          ms.setProperty("--dem-mob-v1", theme.neon.v1);
          ms.setProperty("--dem-mob-v2", theme.neon.v2);
          ms.setProperty("--dem-mob-max-grad", "linear-gradient(90deg," + theme.mx1Hex + " 0%," + theme.mx2Hex + " 52%," + theme.mx3Hex + " 100%)");
        }
        if (purpleWrap && purpleWrap.style && typeof purpleWrap.style.setProperty === "function") {
          var ps = purpleWrap.style;
          ps.setProperty("--dem-mob-pb1", theme.pClouds.b1);
          ps.setProperty("--dem-mob-pb2", theme.pClouds.b2);
          ps.setProperty("--dem-mob-po1", theme.pClouds.o1);
          ps.setProperty("--dem-mob-po2", theme.pClouds.o2);
          ps.setProperty("--dem-mob-ps1", theme.pClouds.s1);
          ps.setProperty("--dem-mob-ps2", theme.pClouds.s2);
          ps.setProperty("--dem-mob-p-grad", "linear-gradient(90deg," + theme.p1Hex + " 0%," + theme.p2Hex + " 52%," + theme.p3Hex + " 100%)");
        }
        if (!reduced) {
          if (purpleFlowEl && purpleFlowEl.style) {
            purpleFlowEl.style.background = "linear-gradient(90deg," + theme.p1Hex + " 0%," + theme.p2Hex + " 25%," + theme.p3Hex + " 50%," + theme.p2Hex + " 75%," + theme.p1Hex + " 100%)";
          }
          if (maxFlowEl && maxFlowEl.style) {
            maxFlowEl.style.background = "linear-gradient(90deg," + theme.mx1Hex + " 0%," + theme.mx2Hex + " 26%," + theme.mx3Hex + " 50%," + theme.mx2Hex + " 76%," + theme.mx1Hex + " 100%)";
          }
        }
      }

      function drawNebulaFilaments(ctx, f, t, blend, theme) {
        if (blend <= 0.003) return;
        var TAU = Math.PI * 2;
        ctx.save();
        if (typeof ctx.createLinearGradient === "function") {
          var baseG = ctx.createLinearGradient(0, 0, f.W, 0);
          var midStop = 0.45 + 0.18 * Math.sin(t * 0.65);
          baseG.addColorStop(0.0, "rgba(" + theme.bg0[0] + "," + theme.bg0[1] + "," + theme.bg0[2] + "," + (MOBIUS_VEIL_A * 1.05).toFixed(3) + ")");
          baseG.addColorStop(midStop, "rgba(" + theme.bg1[0] + "," + theme.bg1[1] + "," + theme.bg1[2] + "," + (MOBIUS_VEIL_A * 0.65).toFixed(3) + ")");
          baseG.addColorStop(1.0, "rgba(" + theme.bg2[0] + "," + theme.bg2[1] + "," + theme.bg2[2] + "," + (MOBIUS_VEIL_A * 0.95).toFixed(3) + ")");
          ctx.globalAlpha = blend;
          ctx.fillStyle = baseG;
          ctx.fillRect(0, 0, f.W, f.H);
        }
        ctx.globalCompositeOperation = "screen";
        var flowT = t * MOBIUS_FLOW_SPD;
        for (var i = 0; i < CODEX_NEBULA_FILAMENTS.length; i += 1) {
          var nf = CODEX_NEBULA_FILAMENTS[i];
          var waveD = Math.sin(flowT * nf.dynSpd + nf.ph);
          var cx;
          var edgeWin = 1;
          if (nf.mode === "drift") {
            var uWrap = (((nf.x0 + nf.dir * nf.driftSpd * flowT) % 1.4) + 1.4) % 1.4 - 0.2;
            cx = f.W * uWrap;
            edgeWin = Math.min(clamp01((uWrap + 0.22) / 0.24), clamp01((1.22 - uWrap) / 0.24));
          } else {
            cx = f.W * (nf.x0 + nf.dynAmp * waveD);
          }
          var cy = f.H * (nf.y0 + 0.20 * Math.cos(flowT * nf.dynSpd * 0.85 + nf.ph));
          var rx = f.W * nf.rx;
          var ry = f.H * nf.ry;
          var a = nf.a1 * MOBIUS_NEB_GAIN * blend * edgeWin * (0.78 + 0.28 * (0.5 + 0.5 * Math.cos(flowT * nf.dynSpd * 1.2 + nf.ph)));
          if (a <= 0.008) continue;

          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(nf.rot + 0.14 * waveD);
          ctx.scale(rx, ry);
          if (typeof ctx.createRadialGradient === "function") {
            var rgbStr = theme.filaments[i];
            var rg = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
            rg.addColorStop(0.00, "rgba(" + rgbStr + "," + Math.min(0.68, a).toFixed(3) + ")");
            rg.addColorStop(0.46, "rgba(" + rgbStr + "," + Math.min(0.42, a * 0.48).toFixed(3) + ")");
            rg.addColorStop(1.00, "rgba(" + rgbStr + ",0)");
            ctx.globalAlpha = 1;
            ctx.fillStyle = rg;
            ctx.beginPath();
            ctx.arc(0, 0, 1, 0, TAU);
            ctx.fill();
          }
          ctx.restore();
        }
        ctx.globalCompositeOperation = "source-over";
        if (typeof ctx.createLinearGradient === "function") {
          var vigV = ctx.createLinearGradient(0, 0, 0, f.H);
          var vr = theme.vig[0], vg = theme.vig[1], vb = theme.vig[2];
          vigV.addColorStop(0.00, "rgba(" + vr + "," + vg + "," + vb + "," + MOBIUS_VIG_A.toFixed(2) + ")");
          vigV.addColorStop(0.28, "rgba(" + vr + "," + vg + "," + vb + ",0)");
          vigV.addColorStop(0.72, "rgba(" + vr + "," + vg + "," + vb + ",0)");
          vigV.addColorStop(1.00, "rgba(" + vr + "," + vg + "," + vb + "," + (MOBIUS_VIG_A * 1.15).toFixed(2) + ")");
          ctx.globalAlpha = blend;
          ctx.fillStyle = vigV;
          ctx.fillRect(0, 0, f.W, f.H);
        }
        ctx.restore();
      }

      function drawDeepMicroStars(ctx, f, t, blend, lv, modeWeight, theme) {
        var levelGain = (0.22 + 0.78 * blend) * clamp01(lv * 4) * modeWeight;
        if (levelGain <= 0.003) return;
        var TAU = Math.PI * 2;
        var cR = theme.starCoolRgb;
        var wR = theme.starWarmRgb;
        ctx.save();
        for (var i = 0; i < CODEX_DEEP_STARS.length; i += 1) {
          var ds = CODEX_DEEP_STARS[i];
          var xFrac = ((ds.x0 - (t * ds.speed * f.scale) / Math.max(120, f.W)) % 1 + 1) % 1;
          var x = xFrac * f.W;
          var y = ds.y0 * f.H;
          var tw = 0.52 + 0.48 * (0.5 - 0.5 * Math.cos((t / ds.twPeriod) * TAU + ds.twPhase));
          var a = ds.alpha * levelGain * tw * codexLeftEdgeFade(x, f.W);
          if (a <= 0.01) continue;
          var mix = 0.5 + 0.5 * Math.sin(t * 0.7 + i * 0.9);
          if (!ds.cool) mix = 1 - mix;
          var rr = Math.round(cR[0] + (wR[0] - cR[0]) * mix);
          var gg = Math.round(cR[1] + (wR[1] - cR[1]) * mix);
          var bb = Math.round(cR[2] + (wR[2] - cR[2]) * mix);
          ctx.globalAlpha = a;
          ctx.fillStyle = "rgb(" + rr + "," + gg + "," + bb + ")";
          ctx.beginPath();
          ctx.arc(x, y, ds.r * f.scale, 0, TAU);
          ctx.fill();
        }
        ctx.restore();
      }

      function drawEllipseSweep(ctx, rx, ry, headAng, span, dir, rgb, coreGain, glowGain, coreW, glowW) {
        var r = rgb[0], g = rgb[1], b = rgb[2];
        var glowPrefix = "rgba(" + r + "," + g + "," + b + ",";
        ctx.lineCap = "round";
        for (var gi = 0; gi < ASTRO_GLOW_LAYERS.length; gi += 1) {
          var gl = ASTRO_GLOW_LAYERS[gi];
          var ga = glowGain * gl.a;
          if (ga <= 0.008) continue;
          var ga0 = headAng - dir * span * (1 - gl.u0);
          var ga1 = headAng - dir * span * (1 - gl.u1);
          var gLo = ga0 < ga1 ? ga0 : ga1;
          var gHi = ga0 < ga1 ? ga1 : ga0;
          ctx.lineWidth = glowW * gl.w;
          ctx.strokeStyle = glowPrefix + ga.toFixed(3) + ")";
          ctx.beginPath();
          ctx.ellipse(0, 0, rx, ry, 0, gLo, gHi);
          ctx.stroke();
        }
        for (var ci = 0; ci < ASTRO_CORE_LAYERS.length; ci += 1) {
          var cl = ASTRO_CORE_LAYERS[ci];
          var ca = coreGain * cl.a;
          if (ca <= 0.01) continue;
          var ca0 = headAng - dir * span * (1 - cl.u0);
          var ca1 = headAng - dir * span * (1 - cl.u1);
          var cLo = ca0 < ca1 ? ca0 : ca1;
          var cHi = ca0 < ca1 ? ca1 : ca0;
          var cr = Math.round(r + (255 - r) * cl.wh);
          var cg = Math.round(g + (255 - g) * cl.wh);
          var cb = Math.round(b + (255 - b) * cl.wh);
          ctx.lineWidth = coreW * cl.w;
          ctx.strokeStyle = "rgba(" + cr + "," + cg + "," + cb + "," + ca.toFixed(3) + ")";
          ctx.beginPath();
          ctx.ellipse(0, 0, rx, ry, 0, cLo, cHi);
          ctx.stroke();
        }
      }

      function drawAstrolabeArcs(ctx, f, t, blend, theme) {
        if (blend <= 0.003) return;
        var TAU = Math.PI * 2;
        var cx = f.cx, cy = f.cy;
        var rx1 = f.geomB.A * 1.12;
        var ry1 = f.H * 0.44;
        var rx2 = f.geomB.A * 0.88;
        var ry2 = f.H * 0.36;
        var xStart = f.leftPad * 0.55;
        var xEnd = f.leftPad + f.usableW + 4 * f.scale;
        var mRgb = theme.meridianRgb;
        var aA = theme.arcOuterA;
        var aB = theme.arcOuterB;
        ctx.save();
        ctx.globalAlpha = blend;
        ctx.lineWidth = Math.max(0.7, 0.78 * f.scale);
        if (typeof ctx.createLinearGradient === "function" && typeof ctx.setLineDash === "function") {
          var merG = ctx.createLinearGradient(xStart, 0, xEnd, 0);
          merG.addColorStop(0.00, "rgba(" + mRgb[0] + "," + mRgb[1] + "," + mRgb[2] + ",0)");
          merG.addColorStop(0.14, "rgba(" + mRgb[0] + "," + mRgb[1] + "," + mRgb[2] + ",0.18)");
          merG.addColorStop(0.86, "rgba(" + mRgb[0] + "," + mRgb[1] + "," + mRgb[2] + ",0.18)");
          merG.addColorStop(1.00, "rgba(" + mRgb[0] + "," + mRgb[1] + "," + mRgb[2] + ",0)");
          ctx.strokeStyle = merG;
          ctx.setLineDash([2.5 * f.scale, 4 * f.scale]);
          ctx.beginPath();
          ctx.moveTo(xStart, cy);
          ctx.lineTo(xEnd, cy);
          ctx.stroke();
          ctx.setLineDash(DASH_EMPTY);
        }
        var ticks = [cx - rx1 * 0.92, cx, cx + rx1 * 0.92];
        ctx.strokeStyle = "rgba(" + mRgb[0] + "," + mRgb[1] + "," + mRgb[2] + ",0.20)";
        for (var ti = 0; ti < ticks.length; ti += 1) {
          var halfT = (ti === 1 ? 5.5 : 3.2) * f.scale;
          ctx.beginPath();
          ctx.moveTo(ticks[ti], cy - halfT);
          ctx.lineTo(ticks[ti], cy + halfT);
          ctx.stroke();
        }
        if (typeof ctx.ellipse === "function") {
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(0.055 * Math.sin(t * 0.25) - 0.07);
          if (typeof ctx.createLinearGradient === "function") {
            var gAng = t * 0.62;
            var gx = Math.cos(gAng) * rx1;
            var gy = Math.sin(gAng) * ry1;
            var eg1 = ctx.createLinearGradient(-gx, -gy, gx, gy);
            eg1.addColorStop(0.0, "rgba(" + aA[0] + "," + aA[1] + "," + aA[2] + ",0.12)");
            eg1.addColorStop(0.5, "rgba(" + aB[0] + "," + aB[1] + "," + aB[2] + ",0.30)");
            eg1.addColorStop(1.0, "rgba(" + aA[0] + "," + aA[1] + "," + aA[2] + ",0.12)");
            ctx.strokeStyle = eg1;
          } else {
            ctx.strokeStyle = "rgba(" + aB[0] + "," + aB[1] + "," + aB[2] + ",0.22)";
          }
          ctx.beginPath();
          ctx.ellipse(0, 0, rx1, ry1, 0, 0, TAU);
          ctx.stroke();
          var outCoreW = Math.max(1.05, 1.25 * f.scale);
          var outGlowW = Math.max(2.2, 3.0 * f.scale);
          var outHead = t * 0.72;
          drawEllipseSweep(ctx, rx1, ry1, outHead, 0.76, 1, aB, 0.76, 0.20, outCoreW, outGlowW);
          drawEllipseSweep(ctx, rx1, ry1, outHead + Math.PI, 0.76, 1, aA, 0.72, 0.18, outCoreW, outGlowW);
          ctx.restore();

          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(-0.045 * Math.sin(t * 0.22 + 1.2) + 0.08);
          if (typeof ctx.createLinearGradient === "function") {
            var gAng2 = -t * 0.54 + 1.1;
            var gx2 = Math.cos(gAng2) * rx2;
            var gy2 = Math.sin(gAng2) * ry2;
            var eg2 = ctx.createLinearGradient(-gx2, -gy2, gx2, gy2);
            eg2.addColorStop(0.0, "rgba(" + aB[0] + "," + aB[1] + "," + aB[2] + ",0.12)");
            eg2.addColorStop(0.5, "rgba(" + aA[0] + "," + aA[1] + "," + aA[2] + ",0.26)");
            eg2.addColorStop(1.0, "rgba(" + aB[0] + "," + aB[1] + "," + aB[2] + ",0.12)");
            ctx.strokeStyle = eg2;
          } else {
            ctx.strokeStyle = "rgba(" + aA[0] + "," + aA[1] + "," + aA[2] + ",0.20)";
          }
          if (typeof ctx.setLineDash === "function") ctx.setLineDash([6 * f.scale, 5 * f.scale]);
          ctx.beginPath();
          ctx.ellipse(0, 0, rx2, ry2, 0, 0, TAU);
          ctx.stroke();
          if (typeof ctx.setLineDash === "function") ctx.setLineDash(DASH_EMPTY);
          var inCoreW = Math.max(0.90, 1.08 * f.scale);
          var inGlowW = Math.max(1.9, 2.4 * f.scale);
          var inHead = -t * 0.88 + 0.9;
          drawEllipseSweep(ctx, rx2, ry2, inHead, 0.66, -1, aA, 0.58, 0.15, inCoreW, inGlowW);
          drawEllipseSweep(ctx, rx2, ry2, inHead + Math.PI, 0.66, -1, aB, 0.54, 0.14, inCoreW, inGlowW);
          ctx.restore();
        }
        ctx.restore();
      }

      if (widthRef && widthRef.current > 0) getLut(getFraming(widthRef.current, TRACK_HEIGHT).geomB);
      updatePurpleClouds();

      var loop = createRailLoop(trackEl || canvas, function (dt, reduced) {
        if (!canvas || typeof canvas.getContext !== "function") return false;
        var cw = widthRef && widthRef.current > 0 ? widthRef.current : (canvas.clientWidth || (trackEl ? trackEl.clientWidth : 0));
        var ch = widthRef && widthRef.current > 0 ? TRACK_HEIGHT : (canvas.clientHeight || TRACK_HEIGHT);
        if (!(cw > 0) || !(ch > 0)) return true;
        if (!hasSeeded) seedStars(cw, ch);

        var dpr = Math.min(2, (typeof window !== "undefined" && window.devicePixelRatio) || 1);
        var bw = Math.round(cw * dpr);
        var bh = Math.round(ch * dpr);
        if (canvas.width !== bw || canvas.height !== bh) {
          canvas.width = bw;
          canvas.height = bh;
        }
        var ctx = canvas.getContext("2d");
        if (!ctx) return false;

        var dtSec = dt / 1000;
        var isDragging = !!(draggingRef && draggingRef.current);
        var atTop = !!(topRef && topRef.current);
        var isMaxLive = atTop && !isDragging;
        var lv = isFinite(lvRef && lvRef.current) ? clamp01(lvRef.current) : 0;
        var sp = clampNum(settings.burstSpeed, 0.6, 1.4, DEFAULT_SETTINGS.burstSpeed) * MOBIUS_SPEED_SCALE;
        var uLv = clamp01(lv / 0.78);
        var targetBgSpeed = (0.25 + 1.35 * Math.pow(uLv, 1.85)) * sp;
        var targetDriftSpeed = (10 + 58 * Math.pow(uLv, 1.95)) * sp;
        var targetBright = 0.88 + 0.22 * uLv;

        if (purpleWrap && purpleWrap.style && Math.abs(targetBright - lastBright) >= 0.01) {
          lastBright = targetBright;
          purpleWrap.style.setProperty("--dem-purple-bright", targetBright.toFixed(3));
        }

        maxCoveredSec = isMaxLive ? Math.min(2, maxCoveredSec + dtSec) : 0;

        var bgMode = settings.codexMobiusBg || DEFAULT_SETTINGS.codexMobiusBg;
        var wantNebula = bgMode === "nebula" || bgMode === "astrolabe";
        var wantDeepStars = bgMode === "nebula";
        var wantAstrolabe = bgMode === "astrolabe";

        if (reduced) {
          replayDriftTimer = 0;
          curBgSpeed = targetBgSpeed;
          curDriftSpeed = targetDriftSpeed;
          bgProgress = isMaxLive ? 1 : 0;
          maxBlend = bgProgress;
          wNebula = wantNebula ? maxBlend : 0;
          wDeepStars = wantDeepStars ? 1 : 0;
          wAstrolabe = wantAstrolabe ? maxBlend : 0;
          mode = isMaxLive ? "mobius" : "drift";
        } else {
          // Linear progress + smoothstep gives zero slope at both enter & arrival, matching .dem-codex 0.82s ease and morph convergence.
          if (isMaxLive) bgProgress = Math.min(1, bgProgress + dtSec / 0.88);
          else bgProgress = Math.max(0, bgProgress - dtSec / 0.58);
          maxBlend = bgProgress * bgProgress * (3 - 2 * bgProgress);
          var bgStep = 1 - Math.exp(-dtSec * 8.5);
          var targetNebula = wantNebula ? maxBlend : 0;
          var targetDeep = wantDeepStars ? 1 : 0;
          var targetAstro = wantAstrolabe ? maxBlend : 0;
          wNebula += (targetNebula - wNebula) * bgStep;
          wDeepStars += (targetDeep - wDeepStars) * bgStep;
          wAstrolabe += (targetAstro - wAstrolabe) * bgStep;
          if (Math.abs(wNebula - targetNebula) < 0.002) wNebula = targetNebula;
          if (Math.abs(wDeepStars - targetDeep) < 0.002) wDeepStars = targetDeep;
          if (Math.abs(wAstrolabe - targetAstro) < 0.002) wAstrolabe = targetAstro;

          var smoothK = 1 - Math.exp(-dtSec * 6);
          curBgSpeed += (targetBgSpeed - curBgSpeed) * smoothK;
          curDriftSpeed += (targetDriftSpeed - curDriftSpeed) * smoothK;
          if (maxCoveredSec < 0.95) {
            bgPhase += dtSec * curBgSpeed;
            if (bgPhase > 6283.185) bgPhase -= 6283.185;
            updatePurpleClouds();
          }

          if (!wasMaxLive && isMaxLive) {
            replayDriftTimer = 0;
            enterMaxMorph(cw, ch);
          } else if (wasMaxLive && !isMaxLive) {
            replayDriftTimer = 0;
            if (mode === "mobius" || mode === "morph") {
              enterDriftDissolve(cw, ch, 0.65);
            }
          }

          if (replayDriftTimer > 0) {
            replayDriftTimer -= dtSec;
            if (replayDriftTimer <= 0) {
              replayDriftTimer = 0;
              if (isMaxLive) enterMaxMorph(cw, ch);
            }
          }
        }
        wasMaxLive = isMaxLive;

        if (!reduced) {
          colorTime += dtSec * sp;
          if (colorTime > 6283.185) colorTime -= 6283.185;
        }
        var theme = computeMobiusTheme(settings.accent, reduced ? 0 : colorTime);
        var needForceCss = reduced !== lastReducedSeen || settings.accent !== lastAccentSeen;
        applyMobiusDomVars(theme, reduced, needForceCss);

        if (!reduced && !isMaxLive && !isDragging && lv <= 0.001 && mode === "drift"
          && bgProgress <= 0.002 && wNebula <= 0.003 && wAstrolabe <= 0.003) {
          bgProgress = 0;
          maxBlend = 0;
          wNebula = 0;
          wAstrolabe = 0;
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.clearRect(0, 0, cw, ch);
          return false;
        }

        var f = getFraming(cw, ch);
        var lut = mode === "drift" || mode === "dissolve" ? null : getLut(f.geomB);
        var feel = CODEX_MORPH_CONFIG[settings.codexMorphFeel || DEFAULT_SETTINGS.codexMorphFeel] || CODEX_MORPH_CONFIG.flow;
        var TAU = Math.PI * 2;
        var morphTotal = feel.dur + feel.wave;

        if (!reduced) {
          driftTime += dtSec * sp;
          if (mode === "morph" || mode === "mobius") mobiusTime += dtSec * sp;
          if (mode === "morph") {
            morphTime += dtSec;
          } else if (mode === "dissolve") {
            dissolveTime += dtSec;
          }
        }

        var morphAllDone = true;

        for (var q = 0; q < CODEX_B1_COUNT; q += 1) {
          var st = stars[q];
          var tpl = st.tpl;
          var vxDrift = -(curDriftSpeed * tpl.driftMul * f.scale);
          if (!reduced) {
            st.xFrac = ((st.xFrac + (vxDrift * dtSec) / Math.max(120, f.W)) % 1 + 1) % 1;
          }
          vxDrift *= f.W / Math.max(120, f.W);
          var driftX = st.xFrac * f.W;
          var driftY = f.H * tpl.driftY0 + Math.sin(driftTime * 1.4 + tpl.bobPhase) * tpl.bobAmp * f.scale;
          var driftVy = Math.cos(driftTime * 1.4 + tpl.bobPhase) * 1.4 * tpl.bobAmp * f.scale;

          var px, py, pz, pvx, pvy, pvz, dNorm, caustic;

          if (mode === "drift") {
            px = driftX;
            py = driftY;
            pz = 0;
            pvx = vxDrift;
            pvy = driftVy;
            pvz = 0;
            dNorm = 0.68;
            caustic = 0;
          } else if (mode === "mobius") {
            var posM = evalMobiusSlotPos(lut, f, CODEX_B1_TEMPLATES[st.slotIdx], mobiusTime);
            px = posM.x;
            py = posM.y;
            pz = posM.z;
            pvx = st.lvx;
            pvy = st.lvy;
            pvz = st.lvz;
            dNorm = clamp01((posM.z / posM.maxZ + 1) * 0.5);
            caustic = posM.caustic;
          } else if (mode === "morph") {
            if (!st.captured && morphTime < st.delay) {
              morphAllDone = false;
              px = driftX;
              py = driftY;
              pz = 0;
              pvx = vxDrift;
              pvy = driftVy;
              pvz = 0;
              dNorm = 0.68;
              caustic = 0;
            } else {
              if (!st.captured) {
                st.lx = driftX;
                st.ly = driftY;
                st.lz = 0;
                st.lvx = vxDrift;
                st.lvy = driftVy;
                st.lvz = 0;
                st.ldNorm = 0.68;
                st.lCaustic = 0;
                st.delay = morphTime;
                captureStarIntoMorph(lut, f, feel, st, q);
              }
              var tgt = evalMobiusSlotState(lut, f, CODEX_B1_TEMPLATES[st.slotIdx], mobiusTime);
              var targetDNorm = clamp01((tgt.z / tgt.maxZ + 1) * 0.5);
              var T = feel.dur;
              var u = clamp01((morphTime - st.delay) / T);
              if (u < 1) morphAllDone = false;
              var oneMinusU = 1 - u;
              var h00 = oneMinusU * oneMinusU * (1 + 2 * u);
              var h10 = u * oneMinusU * oneMinusU;
              var dh00 = -6 * u * oneMinusU / T;
              var dh10 = 1 - 4 * u + 3 * u * u;
              var sPiU = Math.sin(Math.PI * u);
              var cPiU = Math.cos(Math.PI * u);
              var fade = 1 - h00;

              px = tgt.x + h00 * st.ex0 + h10 * (T * st.evx0);
              py = roleClamp(
                tgt.y + h00 * st.ey0 + h10 * (T * st.evy0) + sPiU * sPiU * st.swirlAmp,
                2.0 * f.scale,
                f.H - 2.0 * f.scale,
              );
              pz = tgt.z + h00 * st.ez0 + h10 * (T * st.evz0);
              pvx = tgt.vx + dh00 * st.ex0 + dh10 * st.evx0;
              pvy = tgt.vy + dh00 * st.ey0 + dh10 * st.evy0 + (2 * Math.PI / T) * sPiU * cPiU * st.swirlAmp;
              pvz = tgt.vz + dh00 * st.ez0 + dh10 * st.evz0;
              dNorm = st.capDNorm + (targetDNorm - st.capDNorm) * fade;
              caustic = st.capCaustic * h00 + tgt.caustic * fade;
            }
          } else {
            var Td = dissolveDur;
            var du = clamp01(dissolveTime / Td);
            var oneMinusD = 1 - du;
            var h00d = oneMinusD * oneMinusD * (1 + 2 * du);
            var h10d = du * oneMinusD * oneMinusD;
            var dh00d = -6 * du * oneMinusD / Td;
            var dh10d = 1 - 4 * du + 3 * du * du;
            var fadeD = 1 - h00d;

            var rawPx = driftX + h10d * (Td * st.evx0);
            px = ((rawPx % f.W) + f.W) % f.W;
            py = roleClamp(driftY + h00d * st.ey0 + h10d * (Td * st.evy0), 2.0 * f.scale, f.H - 2.0 * f.scale);
            pz = h00d * st.ez0 + h10d * (Td * st.evz0);
            pvx = vxDrift + dh10d * st.evx0;
            pvy = driftVy + dh00d * st.ey0 + dh10d * st.evy0;
            pvz = dh00d * st.ez0 + dh10d * st.evz0;
            dNorm = st.capDNorm + (0.68 - st.capDNorm) * fadeD;
            caustic = st.capCaustic * h00d;
          }

          st.lx = px;
          st.ly = py;
          st.lz = pz;
          st.lvx = pvx;
          st.lvy = pvy;
          st.lvz = pvz;
          st.ldNorm = dNorm;
          st.lCaustic = caustic;

          var dItem = drawListScratch[q];
          dItem.z = pz;
          dItem.x = px;
          dItem.y = py;
          dItem.dNorm = dNorm;
          dItem.caustic = caustic;
          dItem.tpl = tpl;
        }

        if (!reduced) {
          if (mode === "morph" && (morphAllDone || morphTime >= morphTotal + 0.12)) {
            mode = "mobius";
          } else if (mode === "dissolve" && dissolveTime >= dissolveDur) {
            mode = "drift";
          }
        }

        if (mode !== "drift") {
          drawListScratch.sort(cmpDrawZ);
        }

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, cw, ch);

        if (wNebula > 0.003) drawNebulaFilaments(ctx, f, driftTime, wNebula, theme);
        if (wAstrolabe > 0.003) drawAstrolabeArcs(ctx, f, driftTime, wAstrolabe, theme);
        if (wDeepStars > 0.003) drawDeepMicroStars(ctx, f, driftTime, maxBlend, lv, wDeepStars, theme);

        var dynHalos = getMobiusDynamicHalos(theme);
        for (var idx = 0; idx < drawListScratch.length; idx += 1) {
          var it = drawListScratch[idx];
          var tObj = it.tpl;
          var dn = it.dNorm;
          var edgeFade = codexLeftEdgeFade(it.x, f.W);
          if (edgeFade <= 0.01) continue;
          var phase = (driftTime / tObj.twPeriod) * TAU + tObj.twPhase;
          var wave = 0.5 - 0.5 * Math.cos(phase);
          var causticBoost = 1 + 0.14 * it.caustic * dn;

          if (dynHalos) {
            var twHaloAlpha = 0.50 + 0.50 * wave;
            var twHaloScale = 0.84 + 0.24 * wave;
            var haloDiam = tObj.corePx * (tObj.isSpark ? 4.4 : 2.8) * twHaloScale * (0.54 + 0.62 * dn) * f.scale;
            var haloAlpha = Math.min(1, (tObj.isSpark
              ? (0.10 + 0.78 * Math.pow(dn, 1.40))
              : (0.05 + 0.46 * Math.pow(dn, 1.55))) * twHaloAlpha * causticBoost) * edgeFade;
            if (haloAlpha > 0.025) {
              var halfH = haloDiam * 0.5;
              var hMix = 0.5 + 0.5 * Math.sin(tObj.s0 * TAU - driftTime * 1.05 + dn * 1.4);
              var spA = tObj.isSpark ? dynHalos.main.spark : dynHalos.main.micro;
              var spB = tObj.isSpark ? dynHalos.sec.spark : dynHalos.sec.micro;
              var a1 = haloAlpha * (1 - hMix);
              var a2 = haloAlpha * hMix;
              if (a1 > 0.02) { ctx.globalAlpha = a1; ctx.drawImage(spA, it.x - halfH, it.y - halfH, haloDiam, haloDiam); }
              if (a2 > 0.02) { ctx.globalAlpha = a2; ctx.drawImage(spB, it.x - halfH, it.y - halfH, haloDiam, haloDiam); }
            }
          }

          var depthCoreScale = 0.68 + 0.42 * dn;
          var twCoreScale = tObj.isSpark ? (0.84 + 0.28 * wave) : (0.86 + 0.20 * wave);
          var coreR = Math.max(0.40 * f.scale, 0.5 * tObj.corePx * twCoreScale * depthCoreScale * f.scale);
          var coreAlpha = Math.min(1, (0.58 + 0.42 * Math.pow(dn, 1.05)) * (0.70 + 0.30 * wave) * causticBoost) * edgeFade;
          ctx.globalAlpha = coreAlpha;
          ctx.fillStyle = dn > 0.36 ? "#ffffff" : theme.coreFarHex;
          ctx.beginPath();
          ctx.arc(it.x, it.y, coreR, 0, TAU);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
        return !reduced;
      });

      return {
        refresh: function () { loop.refresh(); },
        triggerBurst: function () {
          var atTopNow = !!(topRef && topRef.current);
          var draggingNow = !!(draggingRef && draggingRef.current);
          if (!atTopNow || draggingNow) return;
          var feelNow = settings.codexMorphFeel || DEFAULT_SETTINGS.codexMorphFeel;
          if (mode === "drift") {
            loop.refresh();
            return;
          }
          if ((mode === "morph" || replayDriftTimer > 0) && lastFeel === feelNow) return;
          if (mode === "dissolve" && lastFeel === feelNow) {
            loop.refresh();
            return;
          }
          var cw = (widthRef && widthRef.current > 0 ? widthRef.current : 272);
          var ch = TRACK_HEIGHT;
          if (!hasSeeded) seedStars(cw, ch);
          lastFeel = feelNow;
          enterDriftDissolve(cw, ch, 0.28);
          replayDriftTimer = 0.34;
          loop.refresh();
        },
        destroy: function () {
          loop.destroy();
          if (cloudDeep && cloudDeep.style) { cloudDeep.style.transform = ""; cloudDeep.style.opacity = ""; }
          if (cloudOrchid && cloudOrchid.style) { cloudOrchid.style.transform = ""; cloudOrchid.style.opacity = ""; }
          if (cloudSheen && cloudSheen.style) { cloudSheen.style.transform = ""; cloudSheen.style.opacity = ""; }
          if (purpleFlowEl && purpleFlowEl.style) {
            purpleFlowEl.style.transform = "";
            purpleFlowEl.style.background = "";
            purpleFlowEl.style.display = "";
          }
          if (maxFlowEl && maxFlowEl.style) {
            maxFlowEl.style.transform = "";
            maxFlowEl.style.background = "";
            maxFlowEl.style.display = "";
          }
          if (codexMaxEl && codexMaxEl.style && typeof codexMaxEl.style.removeProperty === "function") {
            for (var mi = 0; mi < MOBIUS_MAX_VARS.length; mi += 1) {
              codexMaxEl.style.removeProperty(MOBIUS_MAX_VARS[mi]);
            }
          }
          if (purpleWrap && purpleWrap.style && typeof purpleWrap.style.removeProperty === "function") {
            for (var pi = 0; pi < MOBIUS_PURPLE_VARS.length; pi += 1) {
              purpleWrap.style.removeProperty(MOBIUS_PURPLE_VARS[pi]);
            }
          }
          if (canvas && typeof canvas.getContext === "function") {
            var ctx = canvas.getContext("2d");
            if (ctx) ctx.clearRect(0, 0, canvas.width || 0, canvas.height || 0);
          }
        },
      };
    }

    var CODEX_FW_SPRITE_CACHE = null;
    function getCodexFwSprite(rgb) {
      var r = rgb[0], g = rgb[1], b = rgb[2];
      var key = r + "," + g + "," + b;
      if (CODEX_FW_SPRITE_CACHE && CODEX_FW_SPRITE_CACHE.key === key) return CODEX_FW_SPRITE_CACHE.canvas;
      if (typeof document === "undefined" || typeof document.createElement !== "function") return null;
      try {
        var S = 32;
        var half = S * 0.5;
        var c = document.createElement("canvas");
        c.width = S;
        c.height = S;
        var ctx = c.getContext("2d");
        if (!ctx || typeof ctx.createRadialGradient !== "function") return null;
        var mid = mixWhite(rgb, 0.38);
        var grad = ctx.createRadialGradient(half, half, 0, half, half, half - 1);
        grad.addColorStop(0.00, "rgba(255,255,255,0.98)");
        grad.addColorStop(0.24, "rgba(" + Math.round(mid[0]) + "," + Math.round(mid[1]) + "," + Math.round(mid[2]) + ",0.90)");
        grad.addColorStop(0.50, "rgba(" + r + "," + g + "," + b + ",0.42)");
        grad.addColorStop(1.00, "rgba(" + r + "," + g + "," + b + ",0)");
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, S, S);
        CODEX_FW_SPRITE_CACHE = { key: key, canvas: c };
        return c;
      } catch (err) {
        return null;
      }
    }

    function createCodexFxEngine(opts) {
      var dustCanvas = opts.dustCanvas;
      var fwCanvas = opts.fwCanvas;
      var trackEl = opts.trackEl;
      var widthRef = opts.widthRef;
      var topRef = opts.topRef;
      var draggingRef = opts.draggingRef;
      var geomRef = opts.geomRef;

      var FW_PAD = 48;
      var TAU = Math.PI * 2;
      var dustTime = 0;
      var dustDrawn = false;
      var fwActive = false;
      var fwT = 0;
      var fwOriginX = 0;
      var fwMaxDur = 1.2;

      function initWidth() {
        return (widthRef && widthRef.current > 0) ? widthRef.current : (trackEl ? trackEl.clientWidth : 280);
      }
      var initDpr = Math.min(2, (typeof window !== "undefined" && window.devicePixelRatio) || 1);
      var initW = Math.max(60, initWidth());
      function primeCanvasSurface(c) {
        if (!c || typeof c.getContext !== "function") return;
        var ctx = c.getContext("2d");
        if (!ctx) return;
        ctx.fillStyle = "rgba(255,255,255,0.01)";
        ctx.fillRect(0, 0, 1, 1);
        ctx.clearRect(0, 0, 1, 1);
      }
      if (dustCanvas) {
        dustCanvas.width = Math.max(1, Math.ceil(initW * initDpr));
        dustCanvas.height = Math.max(1, Math.ceil(TRACK_HEIGHT * initDpr));
        primeCanvasSurface(dustCanvas);
      }
      if (fwCanvas) {
        fwCanvas.width = Math.max(1, Math.ceil((initW + FW_PAD * 2) * initDpr));
        fwCanvas.height = Math.max(1, Math.ceil((TRACK_HEIGHT + FW_PAD * 2) * initDpr));
        if (fwCanvas.style) {
          fwCanvas.style.width = (initW + FW_PAD * 2) + "px";
          fwCanvas.style.height = (TRACK_HEIGHT + FW_PAD * 2) + "px";
        }
        primeCanvasSurface(fwCanvas);
      }
      getCodexHaloSprites();
      getCodexFwSprite(palette.rgb);

      var loop = createRailLoop(trackEl || fwCanvas || dustCanvas, function (dt, reduced) {
        var cw = (widthRef && widthRef.current > 0) ? widthRef.current : (trackEl ? trackEl.clientWidth : 0);
        if (!(cw > 0)) return false;
        var dpr = Math.min(2, (typeof window !== "undefined" && window.devicePixelRatio) || 1);
        var dtSec = dt / 1000;
        var atTop = !!(topRef && topRef.current) && !(draggingRef && draggingRef.current);
        var sp = clampNum(settings.burstSpeed, 0.6, 1.4, DEFAULT_SETTINGS.burstSpeed);

        if (dustCanvas && typeof dustCanvas.getContext === "function") {
          var dbw = Math.max(1, Math.ceil(cw * dpr));
          var dbh = Math.max(1, Math.ceil(TRACK_HEIGHT * dpr));
          if (dustCanvas.width !== dbw || dustCanvas.height !== dbh) {
            dustCanvas.width = dbw;
            dustCanvas.height = dbh;
          }
          var dctx = dustCanvas.getContext("2d");
          if (dctx) {
            if (atTop) {
              if (!reduced) dustTime += dtSec * sp;
              if (dustTime > 60000) dustTime -= 60000;
              dctx.setTransform(dpr, 0, 0, dpr, 0, 0);
              dctx.clearRect(0, 0, cw, TRACK_HEIGHT);
              var halos = getCodexHaloSprites();
              for (var di = 0; di < CODEX_DUST_ITEMS.length; di += 1) {
                var item = CODEX_DUST_ITEMS[di];
                var uMove = ((dustTime - item.delay) / item.dur % 1 + 1) % 1;
                var x = (1.0 - 1.05 * uMove) * cw;
                var xNorm = x / Math.max(1, cw);
                var edgeFade = xNorm < 0.06 ? clamp01(xNorm / 0.06) : (xNorm > 0.94 ? clamp01((1 - xNorm) / 0.06) : 1);
                if (edgeFade <= 0.01) continue;
                var y = item.yFrac * TRACK_HEIGHT;
                var twU = ((dustTime - item.td) / item.tw % 1 + 1) % 1;
                var wave = 0.5 - 0.5 * Math.cos(twU * TAU);
                var op = (item.isSpark ? (0.32 + 0.68 * wave) : (0.24 + 0.72 * wave)) * edgeFade;
                var sc = item.isSpark ? (0.70 + 0.46 * wave) : (0.74 + 0.34 * wave);
                if (halos) {
                  var hDiam = item.sz * (item.isSpark ? 6.2 : 4.0) * sc;
                  var hHalf = hDiam * 0.5;
                  dctx.globalAlpha = op * (item.isSpark ? 0.72 : 0.48);
                  dctx.drawImage(item.isSpark ? halos.spark : halos.micro, x - hHalf, y - hHalf, hDiam, hDiam);
                }
                dctx.globalAlpha = op;
                dctx.fillStyle = "#ffffff";
                dctx.beginPath();
                dctx.arc(x, y, item.sz * 0.5 * sc, 0, TAU);
                dctx.fill();
              }
              dctx.globalAlpha = 1;
              dustDrawn = true;
            } else if (dustDrawn) {
              dctx.setTransform(dpr, 0, 0, dpr, 0, 0);
              dctx.clearRect(0, 0, cw, TRACK_HEIGHT);
              dustDrawn = false;
            }
          }
        }

        if (fwActive && fwCanvas && typeof fwCanvas.getContext === "function") {
          var fbw = Math.max(1, Math.ceil((cw + FW_PAD * 2) * dpr));
          var fbh = Math.max(1, Math.ceil((TRACK_HEIGHT + FW_PAD * 2) * dpr));
          if (fwCanvas.width !== fbw || fwCanvas.height !== fbh) {
            fwCanvas.width = fbw;
            fwCanvas.height = fbh;
            if (fwCanvas.style) {
              fwCanvas.style.width = (cw + FW_PAD * 2) + "px";
              fwCanvas.style.height = (TRACK_HEIGHT + FW_PAD * 2) + "px";
            }
          }
          var fctx = fwCanvas.getContext("2d");
          if (fctx) {
            fctx.setTransform(dpr, 0, 0, dpr, FW_PAD * dpr, FW_PAD * dpr);
            fctx.clearRect(-FW_PAD, -FW_PAD, cw + FW_PAD * 2, TRACK_HEIGHT + FW_PAD * 2);
            if (reduced || fwT >= fwMaxDur) {
              fwActive = false;
            } else {
              var sprite = getCodexFwSprite(palette.rgb);
              var cy = TRACK_HEIGHT * 0.5;
              var stillGoing = false;
              for (var fi = 0; fi < CODEX_SPARK_ITEMS.length; fi += 1) {
                var sk = CODEX_SPARK_ITEMS[fi];
                var loc = fwT - sk.delay;
                if (loc < 0) { stillGoing = true; continue; }
                if (loc >= sk.dur) continue;
                stillGoing = true;
                var u = loc / sk.dur;
                var ease = 1 - Math.pow(1 - u, 3);
                var opSk = u < 0.08 ? (u / 0.08) : (u < 0.70 ? (1 - 0.15 * ((u - 0.08) / 0.62)) : (0.85 * (1 - (u - 0.70) / 0.30)));
                if (opSk <= 0.01) continue;
                var scSk = u < 0.08 ? (0.4 + 0.6 * (u / 0.08)) : (1.0 - 0.75 * ((u - 0.08) / 0.92));
                var rad = sk.dist * ease;
                var sx = fwOriginX + Math.cos(sk.angleRad) * rad;
                var sy = cy + Math.sin(sk.angleRad) * rad;
                fctx.globalAlpha = opSk;
                if (sprite) {
                  var ds = sk.sz * scSk * 2.8;
                  fctx.drawImage(sprite, sx - ds * 0.5, sy - ds * 0.5, ds, ds);
                } else {
                  fctx.fillStyle = "#ffffff";
                  fctx.beginPath();
                  fctx.arc(sx, sy, Math.max(0.5, sk.sz * 0.5 * scSk), 0, TAU);
                  fctx.fill();
                }
              }
              fctx.globalAlpha = 1;
              fwT += dtSec;
              if (!stillGoing || fwT >= fwMaxDur) fwActive = false;
            }
          } else {
            fwActive = false;
          }
        }

        if (reduced) return false;
        if (!fwActive && !(dustCanvas && atTop)) return false;
      });

      return {
        refresh: function () {
          var needDust = !!(dustCanvas && (dustDrawn || (topRef && topRef.current && !(draggingRef && draggingRef.current))));
          if (!fwActive && !needDust) return;
          loop.refresh();
        },
        triggerFw: function (originX) {
          if (isReducedMotion()) return;
          var geom = geomRef ? geomRef() : null;
          fwOriginX = isFinite(originX) ? originX : (geom ? geom.cx : Math.max(15, initWidth() - knobWidthOf(settings) * 0.5));
          fwT = 0;
          fwMaxDur = 1.2;
          fwActive = true;
          getCodexFwSprite(palette.rgb);
          loop.refresh();
        },
        destroy: function () {
          loop.destroy();
          if (dustCanvas && typeof dustCanvas.getContext === "function") {
            var dctx = dustCanvas.getContext("2d");
            if (dctx) dctx.clearRect(0, 0, dustCanvas.width || 0, dustCanvas.height || 0);
          }
          if (fwCanvas && typeof fwCanvas.getContext === "function") {
            var fctx = fwCanvas.getContext("2d");
            if (fctx) fctx.clearRect(0, 0, fwCanvas.width || 0, fwCanvas.height || 0);
          }
        },
      };
    }

    /* ── 主轨道组件：三套风格共用的渲染、拖拽、吸附、点亮与星尘 ── */
    function EffortTrack(props) {
      var levels = props.levels;
      var count = levels.length;
      var index = Math.max(0, Math.min(count - 1, props.index));

      var liveSettings = React.useSyncExternalStore(subscribeSettings, getSettings, getSettings);

      var viewSettings = liveSettings;
      var viewSettingsRef = React.useRef(viewSettings);
      viewSettingsRef.current = viewSettings;

      var trackRef = React.useRef(null);
      var bgRef = React.useRef(null);
      var fxRef = React.useRef(null);
      var marksRef = React.useRef(null);
      var flushClipRef = React.useRef(null);
      var harnessLayerRef = React.useRef(null);
      var mosaicRef = React.useRef(null);
      var codexCanvasRef = React.useRef(null);
      var codexDustCanvasRef = React.useRef(null);
      var codexFwCanvasRef = React.useRef(null);
      var codexFxRef = React.useRef(null);
      var codexMaxRef = React.useRef(null);
      var codexPurpleRef = React.useRef(null);
      var codexPurpleFlowRef = React.useRef(null);
      var codexMaxFlowRef = React.useRef(null);
      var codexCloudDeepRef = React.useRef(null);
      var codexCloudOrchidRef = React.useRef(null);
      var codexCloudSheenRef = React.useRef(null);
      var harnessCanvasRef = React.useRef(null);
      var glyphCanvasRef = React.useRef(null);
      var fillRef = React.useRef(null);
      var engineRef = React.useRef(null);
      var markElsRef = React.useRef([]);
      var activeMarkRef = React.useRef(-1);

      var _drag = React.useState(false);
      var dragging = _drag[0];
      var setDragging = _drag[1];
      var draggingRef = React.useRef(false);
      draggingRef.current = dragging;

      var livePctRef = React.useRef(null);

      var _localIdx = React.useState(null);
      var localIndex = _localIdx[0];
      var setLocalIndex = _localIdx[1];

      var _snap = React.useState(false);
      var snapping = _snap[0];
      var setSnapping = _snap[1];

      var settleRef = React.useRef(null);
      var settleEndRafRef = React.useRef(null);

      var burstPowerRef = React.useRef(0);

      var _useState = React.useState(0);
      var width = _useState[0];
      var setWidth = _useState[1];
      var widthRef = React.useRef(width);
      widthRef.current = width;

      var _measured = React.useState(false);
      var measured = _measured[0];
      var setMeasured = _measured[1];

      var _introDone = React.useState(false);
      var introDone = _introDone[0];
      var setIntroDone = _introDone[1];

      var burstActiveRef = React.useRef(false);
      var codexWipeRef = React.useRef(null);

      var topIndex = count - 1;

      var shownIndex = localIndex !== null ? Math.max(0, Math.min(topIndex, localIndex)) : index;
      var shownPct = livePctRef.current !== null ? livePctRef.current : pctOfIndex(shownIndex, count);

      var shownPctRef = React.useRef(shownPct);
      shownPctRef.current = shownPct;
      var landMs = typeof props.landMs === "number" && props.landMs >= 0
        ? props.landMs
        : CLICK_LAND_MS;

      var lvRef = React.useRef(0);
      lvRef.current = isFinite(shownPct) ? Math.max(0, Math.min(1, shownPct)) : 0;

      var prevPropIndexRef = React.useRef(index);
      var lastPaintedPctRef = React.useRef(null);

      useLayout(function () {
        var track = trackRef.current;
        if (!track) return undefined;
        function measure() {

          var w = track.clientWidth;
          if (!(w > 0) && typeof track.getBoundingClientRect === "function") {
            w = track.getBoundingClientRect().width;
          }

          setWidth(function (prev) { return Math.abs(prev - w) < 1 ? prev : w; });
          if (w > 0) setMeasured(true);
        }
        measure();
        if (typeof ResizeObserver !== "function") return undefined;
        var ro = new ResizeObserver(measure);
        ro.observe(track);
        return function () { ro.disconnect(); };
      }, []);

      var indexReady = props.indexReady !== false;
      var ready = measured && indexReady;
      React.useEffect(function () {
        if (!ready || introDone) return undefined;
        var raf = window.requestAnimationFrame(function () { setIntroDone(true); });
        return function () {
          if (raf) window.cancelAnimationFrame(raf);
        };
      }, [ready, introDone]);

      var knobRef = React.useRef(null);

      function deformNeutral() {
        return {
          knobSx: 1, knobSy: 1, knobTy: 0,
          railSx: 1, railSy: 1, railSkewX: 0, railSkewY: 0, railTy: 0,
          edge: 0,
        };
      }
      function deformZero() {
        return {
          knobSx: 0, knobSy: 0, knobTy: 0,
          railSx: 0, railSy: 0, railSkewX: 0, railSkewY: 0, railTy: 0,
        };
      }
      var deformRef = React.useRef({
        current: deformNeutral(),
        target: deformNeutral(),
        velocity: deformZero(),
        raf: null,
        active: false,
        last: 0,
      });
      function deformCopy(s) {
        return {
          knobSx: s.knobSx, knobSy: s.knobSy, knobTy: s.knobTy,
          railSx: s.railSx, railSy: s.railSy, railSkewX: s.railSkewX, railSkewY: s.railSkewY, railTy: s.railTy,
          edge: s.edge,
        };
      }
      var domCacheRef = React.useRef({
        knobTf: "", knobBr: "", fillW: "", railTf: "", fillTf: "",
        origin: "", kDef: false, rDef: false, styleKey: "",
      });
      function syncLiveDom() {
        var w = widthRef.current;
        var track = trackRef.current;
        if (!(w > 0) || !track) return;
        var c = domCacheRef.current;
        var s = viewSettingsRef.current || settings;
        var kw = knobWidthOf(s);
        var travelPx = Math.max(0, w - kw);
        var clamped = shownPctRef.current;
        lastPaintedPctRef.current = clamped;
        var knobPx = kw * 0.5 + travelPx * clamped;
        var fillPx = fillEndsAtCenter(s) ? knobPx : kw + travelPx * clamped;
        // Canvas effects follow the physical knob, including interrupted trips.
        atTopRef.current = count > 1 && clamped >= 0.9995;
        var d = deformRef.current.current;

        var kDef = Math.abs(d.knobSx - 1) > 0.0005 || Math.abs(d.knobSy - 1) > 0.0005 || Math.abs(d.knobTy) > 0.02;
        var rDef = Math.abs(d.railSx - 1) > 0.0005 || Math.abs(d.railSy - 1) > 0.0005
          || Math.abs(d.railTy) > 0.02 || Math.abs(d.railSkewX) > 0.01 || Math.abs(d.railSkewY) > 0.01;
        var fillSy = Math.min(d.knobSy, d.railSy);
        var fDef = rDef || Math.abs(fillSy - 1) > 0.0005;

        var knobTf = "translate3d(" + knobPx.toFixed(2) + "px," + (kDef ? d.knobTy.toFixed(2) : "0") + "px,0)"
          + (kDef ? " scaleX(" + d.knobSx.toFixed(4) + ") scaleY(" + d.knobSy.toFixed(4) + ")" : "");
        var knobBr = "";
        if (kDef && s.knobShape !== "disc") {
          var corner = knobCornerOf(s);
          var capR = Math.min(corner === null ? 999 : corner, kw * d.knobSx * 0.5, s.knobSize * d.knobSy * 0.5);
          knobBr = (capR / d.knobSx).toFixed(2) + "px / " + (capR / d.knobSy).toFixed(2) + "px";
        }
        var knob = knobRef.current;
        if (knob && knob.style) {
          if (c.knobTf !== knobTf) { c.knobTf = knobTf; knob.style.transform = knobTf; }
          if (c.knobBr !== knobBr) { c.knobBr = knobBr; knob.style.borderRadius = knobBr; }
        }

        var fillW = fillPx.toFixed(2) + "px";
        var fill = fillRef.current;
        if (fill && fill.style && c.fillW !== fillW) { c.fillW = fillW; fill.style.width = fillW; }

        if (c.kDef !== kDef) { c.kDef = kDef; track.setAttribute("data-knob-deforming", kDef ? "1" : "0"); }
        if (c.rDef !== rDef) { c.rDef = rDef; track.setAttribute("data-rail-deforming", rDef ? "1" : "0"); }

        var origin = (rDef || fDef) ? ((d.edge < 0 ? "0px" : fillW) + " 50%") : "";
        var railTf = rDef
          ? ("translate3d(0," + d.railTy.toFixed(2) + "px,0) scaleX(" + d.railSx.toFixed(4) + ") scaleY("
            + d.railSy.toFixed(4) + ") skewX(" + d.railSkewX.toFixed(3) + "deg) skewY(" + d.railSkewY.toFixed(3) + "deg)")
          : "";
        var fillTf = fDef
          ? ("translate3d(0," + d.railTy.toFixed(2) + "px,0) scaleX(" + d.railSx.toFixed(4) + ") scaleY("
            + fillSy.toFixed(4) + ") skewX(" + d.railSkewX.toFixed(3) + "deg) skewY(" + d.railSkewY.toFixed(3) + "deg)")
          : "";

        var sk = s.railStyle + ":" + s.knobShape + ":" + s.knobSize;
        var originChanged = c.origin !== origin || c.styleKey !== sk;
        c.origin = origin;
        c.styleKey = sk;

        if (c.railTf !== railTf || originChanged) {
          c.railTf = railTf;
          var railNodes = [bgRef.current, fxRef.current, marksRef.current, flushClipRef.current];
          for (var ri = 0; ri < railNodes.length; ri += 1) {
            if (railNodes[ri] && railNodes[ri].style) {
              railNodes[ri].style.transformOrigin = origin;
              railNodes[ri].style.transform = railTf;
            }
          }
        }
        if (c.fillTf !== fillTf || originChanged) {
          c.fillTf = fillTf;
          var fillNodes = [fillRef.current, mosaicRef.current, harnessLayerRef.current];
          for (var fi = 0; fi < fillNodes.length; fi += 1) {
            if (fillNodes[fi] && fillNodes[fi].style) {
              fillNodes[fi].style.transformOrigin = origin;
              fillNodes[fi].style.transform = fillTf;
            }
          }
        }
      }
      var DEFORM_KEYS = ["knobSx", "knobSy", "knobTy", "railSx", "railSy", "railSkewX", "railSkewY", "railTy"];
      function stepDeform(stamp) {
        var d = deformRef.current;
        var now = typeof stamp === "number" ? stamp : Date.now();
        var dt = d.last > 0 ? (now - d.last) / 1000 : 0.016;
        if (!(dt > 0)) dt = 0.016;

        dt = Math.min(0.033, Math.max(0.001, dt));
        d.last = now;
        var t = d.target;
        var c = d.current;
        var v = d.velocity;
        var still = true;
        var i, key, accel;
        if (d.active) {
          var follow = 1 - Math.exp(-DEFORM_FOLLOW * dt);
          for (i = 0; i < DEFORM_KEYS.length; i += 1) {
            key = DEFORM_KEYS[i];
            c[key] += (t[key] - c[key]) * follow;
            v[key] = 0;
            if (Math.abs(t[key] - c[key]) > 0.001) still = false;
          }
        } else {
          var stiffness = DEFORM_OMEGA * DEFORM_OMEGA;
          var damping = 2 * DEFORM_ZETA * DEFORM_OMEGA;
          var steps = Math.max(1, Math.ceil(dt / 0.004));
          var h = dt / steps;
          for (i = 0; i < DEFORM_KEYS.length; i += 1) {
            key = DEFORM_KEYS[i];
            var cv = c[key];
            var vv = v[key];
            var tv = t[key];
            for (var sIdx = 0; sIdx < steps; sIdx += 1) {
              accel = stiffness * (tv - cv) - damping * vv;
              vv += accel * h;
              cv += vv * h;
            }
            c[key] = cv;
            v[key] = vv;
            if (Math.abs(tv - cv) > 0.001 || Math.abs(vv) > 0.02) still = false;
          }
        }
        if (still) {
          d.current = deformCopy(t);
          d.velocity = deformZero();
          syncLiveDom();
          d.raf = null;
          d.last = 0;
          return;
        }
        syncLiveDom();
        d.raf = requestRailFrame(stepDeform);
      }
      function kickDeform() {
        var d = deformRef.current;
        if (d.raf === null) {
          d.last = 0;
          d.raf = requestRailFrame(stepDeform);
        }
      }

      function deformTo(energy, axisX, edgeSide, signX, signY) {

        if (!settings.dragMotion) return;
        var d = deformRef.current;
        var e = clampNum(energy, 0.04, 1, 0.04);
        var ax = clamp01(axisX);
        var ay = 1 - ax;
        var sx = signX < 0 ? -1 : 1;
        var sy = signY < 0 ? -1 : signY > 0 ? 1 : 0;
        var edge = edgeSide < 0 ? -1 : edgeSide > 0 ? 1 : 0;

        var wNow = widthRef.current || 280;
        var maxRailRatio = wNow > 0 ? Math.min(0.035, 10 / wNow) : 0.035;
        var railSx = 1 + maxRailRatio * e * ax - 0.02 * e * ay;

        var knobScale = settings.knobShape === "disc" ? 0.72 : 1;
        d.active = true;
        d.current.edge = edge;

        d.target = {
          knobSx: 1 + (0.32 * e * ax - 0.14 * e * ay) * knobScale,
          knobSy: 1 + (0.32 * e * ay - 0.14 * e * ax) * knobScale,
          knobTy: sy * 3.0 * e * ay,
          railSx: railSx,
          railSy: 1 + 0.22 * e * ay - 0.05 * e * ax,
          railSkewX: -sx * 1.2 * e * ax,
          railSkewY: 0,
          railTy: sy * 3.0 * e * ay,
          edge: edge,
        };
        kickDeform();
      }

      function deformVelocity(speedPctPerSec) {
        if (!settings.dragMotion || isReducedMotion()) return;
        var absV = Math.abs(isFinite(speedPctPerSec) ? speedPctPerSec : 0);
        if (absV < 0.45) {
          deformRelaxIfActive();
          return;
        }
        var sp = clamp01((absV - 0.45) / 2.4);
        var kScale = settings.knobShape === "disc" ? 0.72 : settings.knobShape === "blade" ? 0.55 : 1;
        var d = deformRef.current;
        d.active = true;
        d.current.edge = 0;
        d.target = {
          knobSx: 1 + 0.12 * sp * kScale,
          knobSy: 1 - 0.08 * sp * kScale,
          knobTy: 0,
          railSx: 1,
          railSy: 1,
          railSkewX: 0,
          railSkewY: 0,
          railTy: 0,
          edge: 0,
        };
        kickDeform();
      }

      function deformDetent() {
        if (!settings.dragMotion || isReducedMotion()) return;
        var d = deformRef.current;
        var kScale = settings.knobShape === "disc" ? 0.75 : settings.knobShape === "blade" ? 0.6 : 1;
        var bump = 0.024 * kScale;
        d.current.knobSx = Math.min(1.38, d.current.knobSx + bump);
        d.current.knobSy = Math.min(1.38, d.current.knobSy + bump);
        kickDeform();
      }
      function deformRelax() {
        var d = deformRef.current;
        d.active = false;
        d.target = deformNeutral();

        d.velocity = deformZero();
        d.last = 0;
        kickDeform();
      }

      function deformRelaxIfActive() {
        var d = deformRef.current;
        if (!d.active) return;
        deformRelax();
      }
      function cancelDeform() {
        var d = deformRef.current;
        if (d.raf !== null) {
          cancelRailFrame(d.raf);
          d.raf = null;
        }
        d.active = false;
        d.velocity = deformZero();
        d.last = 0;
      }

      function deformReset() {
        var d = deformRef.current;
        if (d.raf !== null) {
          cancelRailFrame(d.raf);
          d.raf = null;
        }
        d.active = false;
        d.current = deformNeutral();
        d.target = deformNeutral();
        d.velocity = deformZero();
        d.last = 0;
        syncLiveDom();
      }

      React.useEffect(function () {
        if (!liveSettings.dragMotion) deformReset();
      }, [liveSettings.dragMotion]);

      var geomScratchRef = React.useRef({ left: 0, right: 0, cx: 0, cut: 0, r: 0 });
      var knobGeomOf = function () {
        var w = widthRef.current;
        if (!(w > 0)) return null;
        var curSettings = viewSettingsRef.current || settings;
        var kw = knobWidthOf(curSettings);
        var travel = Math.max(0, w - kw);
        var cx = kw * 0.5 + travel * shownPctRef.current;
        var left = cx - kw * 0.5;
        var corner = knobCornerOf(curSettings);
        var shapeR = corner === null ? Math.min(kw, curSettings.knobSize) * 0.5 : corner;
        var out = geomScratchRef.current;
        out.left = Math.max(0, left);
        out.right = Math.max(0, left + kw - KNOB_BORDER_WIDTH);
        out.cx = cx;
        out.cut = kw + 0.5 < TRACK_HEIGHT ? kw * 0.5 : 0;
        out.r = Math.max(0, shapeR - KNOB_BORDER_WIDTH);
        return out;
      };
      var fillWidthOf = function (g) {
        var geom = g || knobGeomOf();
        return geom ? geom.right : 0;
      };

      useLayout(function () {
        if (prevPropIndexRef.current !== index) {
          var fromPct = lastPaintedPctRef.current;
          prevPropIndexRef.current = index;
          setLocalIndex(null);
          var toPct = pctOfIndex(index, count);
          var motion = settleRef.current;
          if (measured && introDone && !draggingRef.current && fromPct !== null
            && ((motion && motion.external) || (!motion && livePctRef.current === null
              && Math.abs(toPct - fromPct) >= 0.0006))) {
            beginTravel(toPct, fromPct);
            return;
          }
        }
        syncLiveDom();
        if (engineRef.current && engineRef.current.refresh) engineRef.current.refresh();
        if (codexFxRef.current && codexFxRef.current.refresh) codexFxRef.current.refresh();
      });

      var knobW = knobWidthOf(viewSettings);

      var softParticleEdge = !!props.softParticleEdge;

      React.useEffect(function () {
        pullHostSettings(false);
      }, []);

      var atTopRef = React.useRef(false);
      atTopRef.current = count > 1 && shownPct >= 0.9995;

      var burstArmedRef = React.useRef(count > 1 && index >= count - 1);
      var barIndex = typeof props.defaultIndex === "number"
        && props.defaultIndex >= 0 && props.defaultIndex < count
        ? props.defaultIndex
        : (count > 1 ? 1 : -1);
      var countRef = React.useRef(count);
      countRef.current = count;
      var defaultIndexRef = React.useRef(barIndex);
      defaultIndexRef.current = barIndex;

      useLayout(function () {
        if (width <= 0) return undefined;
        var style = liveSettings.railStyle;
        var engine = null;
        if (style === "mosaic") {
          var host = mosaicRef.current;
          if (!host) return undefined;
          var createParticles = liveSettings.mosaicForm === "wave" ? createMosaicWave : createMosaicEngine;
          engine = createParticles({
            host: host,
            trackEl: trackRef.current,
            width: width,
            lvRef: lvRef,
            fillWidthRef: fillWidthOf,
            burstPowerRef: burstPowerRef,
            burstArmedRef: burstArmedRef,
            topRef: atTopRef,
            softEdge: softParticleEdge,
            geomRef: knobGeomOf,
          });
        } else if (style === "codex" && liveSettings.codexForm === "mobius") {
          var codexCanvas = codexCanvasRef.current;
          if (!codexCanvas) return undefined;
          engine = createCodexMobiusEngine({
            canvas: codexCanvas,
            trackEl: trackRef.current,
            widthRef: widthRef,
            codexMaxEl: codexMaxRef.current,
            purpleWrap: codexPurpleRef.current,
            purpleFlowEl: codexPurpleFlowRef.current,
            maxFlowEl: codexMaxFlowRef.current,
            cloudDeep: codexCloudDeepRef.current,
            cloudOrchid: codexCloudOrchidRef.current,
            cloudSheen: codexCloudSheenRef.current,
            lvRef: lvRef,
            topRef: atTopRef,
            draggingRef: draggingRef,
          });
        } else if (style === "harness") {
          var canvas = harnessCanvasRef.current;
          if (!canvas) return undefined;
          engine = createHarnessEngine({
            glyphCanvas: glyphCanvasRef.current,
            canvas: canvas,
            trackEl: trackRef.current,
            widthRef: widthRef,
            lvRef: lvRef,
            topRef: atTopRef,
            draggingRef: draggingRef,
            geomRef: knobGeomOf,
            countRef: countRef,
            defaultIndexRef: defaultIndexRef,
            activeMarkRef: activeMarkRef,
          });
        }
        if (!engine) return undefined;
        engineRef.current = engine;
        return function () {
          engine.destroy();
          if (engineRef.current === engine) engineRef.current = null;
        };
      }, [width, count, liveSettings.railStyle, liveSettings.mosaicForm, liveSettings.codexForm, softParticleEdge]);

      useLayout(function () {
        if (engineRef.current && engineRef.current.refresh) engineRef.current.refresh();
      }, [liveSettings.codexMobiusBg, liveSettings.accent, liveSettings.burstSpeed]);

      useLayout(function () {
        if (width <= 0 || liveSettings.railStyle !== "codex") return undefined;
        var fxEngine = createCodexFxEngine({
          dustCanvas: liveSettings.codexForm === "mobius" ? null : codexDustCanvasRef.current,
          fwCanvas: codexFwCanvasRef.current,
          trackEl: trackRef.current,
          widthRef: widthRef,
          topRef: atTopRef,
          draggingRef: draggingRef,
          geomRef: knobGeomOf,
        });
        codexFxRef.current = fxEngine;
        return function () {
          fxEngine.destroy();
          if (codexFxRef.current === fxEngine) codexFxRef.current = null;
        };
      }, [width, liveSettings.railStyle, liveSettings.codexForm]);

      var burstTimerRef = React.useRef(null);
      var burstRafRef = React.useRef(null);

      var codexWipeDroppedRef = React.useRef(false);

      var landNotifyTimerRef = React.useRef(null);
      var landNotifyFrameRef = React.useRef(null);

      function cancelBurstTimers() {
        if (burstRafRef.current !== null) {
          window.cancelAnimationFrame(burstRafRef.current);
          burstRafRef.current = null;
        }
        if (burstTimerRef.current !== null) {
          window.clearTimeout(burstTimerRef.current);
          burstTimerRef.current = null;
        }
      }

      useLayout(function () {
        return function () {
          mountedRef.current = false;
          cancelBurstTimers();
          cancelLandNotify();
          cancelDeform();
        };
      }, []);

      var burstPendingRef = React.useRef(false);
      var mountedRef = React.useRef(false);
      function armBurstOnLand() {
        burstPendingRef.current = true;
      }

      // The laser rail suppresses the ripple overlay, but still needs the halo.
      function showHalo(on) {
        var track = trackRef.current;
        if (track && track.getAttribute("data-halo") !== (on ? "1" : "0")) {
          track.setAttribute("data-halo", on ? "1" : "0");
        }
      }

      function writeBurstAttr(on) {
        showHalo(on);
        burstActiveRef.current = !!on;
        var track = trackRef.current;
        if (!track || !track.setAttribute) return;
        var s = viewSettingsRef.current || settings;
        var isWaveNow = s.railStyle === "mosaic" && s.mosaicForm === "wave";
        var landedNow = atTopRef.current && !draggingRef.current;
        var show = !!on && (!isWaveNow || (landedNow && s.burstStyle !== "ripple"));
        track.setAttribute("data-burst", show ? "1" : "0");
      }

      function restartCodexAnim(withFw) {
        codexGoRef.current = true;
        var track = trackRef.current;
        if (track && track.setAttribute && atTopRef.current && !draggingRef.current) {
          track.setAttribute("data-max", "1");
        }
        var needRaf = false;
        var wipeEl = codexWipeRef.current;
        if (wipeEl && wipeEl.setAttribute) {
          if (wipeEl.getAttribute && wipeEl.getAttribute("data-run") === "1") {
            wipeEl.setAttribute("data-run", "hold");
            needRaf = true;
          } else {
            wipeEl.setAttribute("data-run", "1");
          }
        }
        if (withFw && codexFxRef.current && codexFxRef.current.triggerFw) {
          var s = viewSettingsRef.current || settings;
          var geom = knobGeomOf();
          var cx = geom ? geom.cx : Math.max(knobWidthOf(s) * 0.5, (widthRef.current || 280) - knobWidthOf(s) * 0.5);
          codexFxRef.current.triggerFw(cx);
        }
        return needRaf;
      }

      function replayCodexWipe() {
        if (settings.railStyle !== "codex" || settings.codexForm === "mobius") return;
        codexWipeDroppedRef.current = false;
        if (restartCodexAnim(false)) {
          if (burstRafRef.current !== null) window.cancelAnimationFrame(burstRafRef.current);
          burstRafRef.current = window.requestAnimationFrame(function () {
            burstRafRef.current = null;
            if (!mountedRef.current) return;
            if (codexWipeRef.current && codexWipeRef.current.setAttribute) {
              codexWipeRef.current.setAttribute("data-run", "1");
            }
          });
        }
      }
      function fireBurst() {
        var needCodexRaf = false;
        if (settings.railStyle === "codex") {
          needCodexRaf = restartCodexAnim(true);
        }
        if (engineRef.current && engineRef.current.triggerBurst) {
          engineRef.current.triggerBurst();
        }
        cancelBurstTimers();
        var holdMs = settings.burstStyle === "pulse" ? 2600 : 900;
        if (settings.railStyle === "codex") {
          var nb = neonBurstVarsOf(settings);
          var key = "dur" + settings.burstStyle.charAt(0).toUpperCase() + settings.burstStyle.slice(1);
          holdMs = Math.round(parseFloat(nb[key] || nb.durRipple) * 1000) + 160;
        } else if (settings.railStyle === "harness") {
          var sp = clampNum(settings.burstSpeed, 0.6, 1.4, DEFAULT_SETTINGS.burstSpeed);
          holdMs = Math.round(1040 / sp);
        }
        function startBurst() {
          writeBurstAttr(true);
          burstTimerRef.current = window.setTimeout(function () {
            burstTimerRef.current = null;
            if (mountedRef.current) writeBurstAttr(false);
          }, holdMs);
        }
        if (burstActiveRef.current || needCodexRaf) {
          writeBurstAttr(false);
          burstRafRef.current = window.requestAnimationFrame(function () {
            burstRafRef.current = null;
            if (!mountedRef.current) return;
            if (codexWipeRef.current && codexWipeRef.current.setAttribute) {
              codexWipeRef.current.setAttribute("data-run", "1");
            }
            startBurst();
          });
        } else {
          startBurst();
        }
      }

      var previewBurstNonce = props.burstNonce || 0;
      var previewDemoNonce = props.demoNonce || 0;
      useLayout(function () {
        if (!previewBurstNonce) return;
        fireBurst();
      }, [previewBurstNonce]);
      React.useEffect(function () {
        if (!previewDemoNonce || !settings.dragMotion || isReducedMotion()) return undefined;
        var timers = [];
        function at(ms, fn) { timers.push(window.setTimeout(fn, ms)); }
        deformReset();
        at(16, function () { deformTo(0.86, 1, 1, 1, 0); });
        at(260, function () { deformTo(0.82, 0, 0, 0, -1); });
        at(540, function () { deformTo(0.82, 0, 0, 0, 1); });
        at(820, function () { deformRelax(); });
        return function () {
          for (var i = 0; i < timers.length; i += 1) window.clearTimeout(timers[i]);
          deformReset();
        };
      }, [previewDemoNonce]);

      function flushPendingBurst() {
        if (!burstPendingRef.current) return;
        burstPendingRef.current = false;
        burstArmedRef.current = true;
        fireBurst();
      }

      function notifyLand(targetIndex) {
        var now = latestRef.current;
        if (!now || !now.onLand) return;
        try { now.onLand(targetIndex); } catch (err) {  }
      }
      function cancelLandNotify() {
        if (landNotifyFrameRef.current !== null) {
          window.cancelAnimationFrame(landNotifyFrameRef.current);
          landNotifyFrameRef.current = null;
        }
        if (landNotifyTimerRef.current !== null) {
          window.clearTimeout(landNotifyTimerRef.current);
          landNotifyTimerRef.current = null;
        }
      }

      function notifyLandSoon(targetIndex) {
        cancelLandNotify();
        // Paint the burst before updating the menu label.
        if (targetIndex === topIndex && !isReducedMotion() && !document.hidden) {
          landNotifyFrameRef.current = window.requestAnimationFrame(function () {
            landNotifyFrameRef.current = null;
            if (mountedRef.current) notifyLand(targetIndex);
          });
          return;
        }
        landNotifyTimerRef.current = window.setTimeout(function () {
          landNotifyTimerRef.current = null;
          if (!mountedRef.current) return;
          notifyLand(targetIndex);
        }, 0);
      }

      useLayout(function () {
        if (count < 2) return;
        var firstPaint = !mountedRef.current;
        mountedRef.current = true;
        if (shownIndex === topIndex) {

          if (firstPaint) { burstArmedRef.current = true; return; }

          if (!burstArmedRef.current) {
            armBurstOnLand();
            if (!settleRef.current) flushPendingBurst();
          }
        } else {
          burstArmedRef.current = false;
          burstPendingRef.current = false;
          cancelBurstTimers();
          writeBurstAttr(false);
        }
      }, [shownIndex, count, topIndex]);

      function cancelSettle() {
        var s = settleRef.current;
        if (s && s.raf !== null) cancelRailFrame(s.raf);
        settleRef.current = null;
        if (settleEndRafRef.current !== null) {
          window.cancelAnimationFrame(settleEndRafRef.current);
          settleEndRafRef.current = null;
        }
      }

      function popKnob() {
        var knob = knobRef.current;
        if (!knob || typeof knob.animate !== "function" || isReducedMotion()) return;
        if (!window.CSS || typeof window.CSS.supports !== "function" || !window.CSS.supports("scale", "1")) return;
        try {
          knob.animate([
            { scale: "1" },
            { scale: "1.014", offset: 0.34 },
            { scale: "1" },
          ], { duration: 260, easing: "cubic-bezier(.25,.82,.36,1)" });
        } catch (err) {  }
      }

      function writeVisualPct(targetPct, keepLive) {
        if (!isFinite(targetPct)) return;
        var clamped = clamp01(targetPct);
        // Start the compositor fade during the last few pixels of deceleration.
        if (burstPendingRef.current && (1 - clamped) * widthRef.current <= 3) showHalo(true);
        livePctRef.current = keepLive ? clamped : null;
        shownPctRef.current = clamped;
        lvRef.current = clamped;
        syncLiveDom();
        if (engineRef.current && engineRef.current.refresh) engineRef.current.refresh();
        if (codexFxRef.current && codexFxRef.current.refresh) codexFxRef.current.refresh();
      }

      function setActiveMark(idx) {
        var next = typeof idx === "number" ? idx : -1;
        if (activeMarkRef.current === next) return;
        activeMarkRef.current = next;
        var list = markElsRef.current;
        for (var mi = 0; mi < list.length; mi += 1) {
          var el = list[mi];
          if (el && el.setAttribute) el.setAttribute("data-active", mi === next ? "1" : "0");
        }
        if (engineRef.current && engineRef.current.refresh) engineRef.current.refresh();
      }

      function beginSettle(to, v0, omega, fromOverride) {
        if (!isFinite(to)) return;
        cancelLandNotify();
        var from = isFinite(fromOverride) ? fromOverride : shownPctRef.current;
        if (!isFinite(from)) from = to;
        cancelSettle();
        var track = trackRef.current;
        function mark(on) {
          setSnapping(on);
          if (track && track.setAttribute) track.setAttribute("data-snapping", on ? "1" : "0");
        }

        var reduceMotion = isReducedMotion();
        if (reduceMotion || Math.abs(to - from) < 0.0006) {

          if (!reduceMotion) mark(true);
          writeVisualPct(to, false);
          if (!reduceMotion) popKnob();
          flushPendingBurst();
          notifyLandSoon(indexOfPct(to, count));
          if (reduceMotion) mark(false);
          else {
            settleEndRafRef.current = window.requestAnimationFrame(function () {
              settleEndRafRef.current = null;
              if (mountedRef.current && settleRef.current === null) mark(false);
            });
          }
          return;
        }
        var t0 = (typeof performance !== "undefined" && performance.now)
          ? performance.now() : Date.now();
        mark(true);
        writeVisualPct(from, true);

        var s = { raf: null, from: from, to: to, v0: v0, omega: omega, t0: t0, notified: false };
        settleRef.current = s;

        var maxT = Math.min(0.62, 9.5 / (isFinite(s.omega) && s.omega > 0 ? s.omega : SETTLE_OMEGA));

        function step(now) {
          if (settleRef.current !== s) return;
          var t = Math.max(0, (now - s.t0) / 1000);
          var x = settleAt(s.from, s.to, s.v0, t, s.omega);

          var tol = Math.max(0.0015, Math.abs(s.from - s.to) * 0.01);
          if (!s.notified && Math.abs(x - s.to) <= tol) {
            s.notified = true;
            notifyLandSoon(indexOfPct(s.to, count));
          }
          if (burstPendingRef.current) {

            if (Math.abs(x - s.to) <= tol) flushPendingBurst();
          }
          if (t >= maxT || (t >= 0.09 && Math.abs(x - s.to) < 0.0004)) {
            settleRef.current = null;
            writeVisualPct(s.to, false);
            popKnob();
            if (!s.notified) {
              s.notified = true;
              notifyLandSoon(indexOfPct(s.to, count));
            }

            flushPendingBurst();

            settleEndRafRef.current = window.requestAnimationFrame(function () {
              settleEndRafRef.current = null;
              if (mountedRef.current && settleRef.current === null) mark(false);
            });
            return;
          }
          writeVisualPct(x, true);
          s.raf = requestRailFrame(step);
        }
        s.raf = requestRailFrame(step);
      }

      function beginTravel(to, fromOverride, targetIndex) {
        if (!isFinite(to)) return;
        var from = isFinite(fromOverride) ? fromOverride : shownPctRef.current;
        if (!isFinite(from)) from = to;
        cancelSettle();
        var picked = typeof targetIndex === "number";
        if (isReducedMotion() || !(landMs > 0) || Math.abs(to - from) < 0.0006) {
          setSnapping(false);
          writeVisualPct(to, false);
          if (picked) notifyLandSoon(targetIndex);
          return;
        }
        setSnapping(true);
        var t0 = (typeof performance !== "undefined" && performance.now)
          ? performance.now() : Date.now();
        writeVisualPct(from, true);
        var duration = landMs * (0.64 + 0.36 * Math.sqrt(Math.abs(to - from)));
        var s = { raf: null, from: from, to: to, t0: t0, dur: duration, external: !picked };
        settleRef.current = s;
        function step(now) {
          if (settleRef.current !== s) return;
          var elapsed = Math.max(0, now - s.t0);
          var frac = Math.min(1, elapsed / s.dur);
          var x = s.from + (s.to - s.from) * travelProgress(frac);
          if (frac >= 1 || Math.abs(s.to - x) < 0.0003) {
            settleRef.current = null;
            writeVisualPct(s.to, false);
            setSnapping(false);
            if (s.to === 1) flushPendingBurst();
            if (picked) notifyLandSoon(targetIndex);
            return;
          }
          writeVisualPct(x, true);
          s.raf = requestRailFrame(step);
        }
        s.raf = requestRailFrame(step);
      }

      function landAt(target) {
        var from = shownPctRef.current;
        cancelLandNotify();
        setActiveMark(-1);
        draggingRef.current = false;
        setDragging(false);
        setLocalIndex(target);
        burstPendingRef.current = target === topIndex && count > 1 && !burstArmedRef.current;
        beginTravel(pctOfIndex(target, count), from, target);
        if (!settleRef.current && shownIndex === target) flushPendingBurst();
      }

      React.useEffect(function () {
        return function () { cancelSettle(); };
      }, []);

      var latestRef = React.useRef(null);
      latestRef.current = {
        count: count,
        index: shownIndex,
        topIndex: topIndex,
        onPick: props.onPick,
        onDragIndex: props.onDragIndex,
        cancelPendingPick: props.onCancelPick,
        fireBurst: fireBurst,
        replayCodexWipe: replayCodexWipe,
        codexWipeDropped: codexWipeDroppedRef,
        armBurstOnLand: armBurstOnLand,
        landAt: landAt,
        onLand: props.onLand,
        cancelLandNotify: cancelLandNotify,
        writeVisualPct: writeVisualPct,
        setActiveMark: setActiveMark,
        dropPendingBurst: function () {
          burstPendingRef.current = false;
          if (!burstActiveRef.current) showHalo(false);
          codexWipeDroppedRef.current = false;
        },
        burstArmed: burstArmedRef,
        beginSettle: beginSettle,
        cancelSettle: cancelSettle,
        deformTo: deformTo,
        deformVelocity: deformVelocity,
        deformDetent: deformDetent,
        deformRelax: deformRelax,
        deformRelaxIfActive: deformRelaxIfActive,
        deformReset: deformReset,
      };

      useLayout(function () {
        var track = trackRef.current;
        if (!track) return undefined;

        function pctAt(clientX, baseRect) {
          var rect = baseRect || track.getBoundingClientRect();
          var knob = knobWidthOf(settings);
          var radius = knob / 2;
          var span = rect.width - knob;
          if (!(span > 0)) return 0;
          return clamp01((clientX - rect.left - radius) / span);
        }

        function edgePullOf(clientX, clientY, baseRect) {
          var rect = baseRect || track.getBoundingClientRect();
          var knob = knobWidthOf(settings);
          var radius = knob / 2;
          var span = Math.max(1, rect.width - knob);
          var raw = (clientX - rect.left - radius) / span;
          var overLeft = raw < 0 ? -raw * span : 0;
          var overRight = raw > 1 ? (raw - 1) * span : 0;
          var atEdge = raw <= 0.0001 || raw >= 0.9999;
          var overTop = atEdge ? Math.max(0, rect.top - clientY) : 0;
          var overBottom = atEdge ? Math.max(0, clientY - rect.bottom) : 0;
          return {
            x: overLeft + overRight,
            y: overTop + overBottom,
            left: overLeft,
            right: overRight,
            top: overTop,
            bottom: overBottom,
          };
        }

        function recentSpeed(samples, nowT) {
          if (!samples || samples.length < 2) return 0;
          var last = samples[samples.length - 1];
          var ref = samples[0];
          for (var si = samples.length - 2; si >= 0; si -= 1) {
            ref = samples[si];
            if (nowT - ref.t >= 45) break;
          }
          var dt = last.t - ref.t;
          if (!(dt > 0) || nowT - last.t > 120) return 0;
          return (last.pct - ref.pct) / dt * 1000;
        }

        function checkTop(pct) {
          var now = latestRef.current;
          if (!now || now.count < 2) return;
          if (pct >= 0.9995) {
            if (!now.burstArmed.current) {
              now.burstArmed.current = true;
              now.fireBurst();
            }
          } else if (now.burstArmed.current) {
            now.burstArmed.current = false;
            if (now.codexWipeDropped) now.codexWipeDropped.current = false;
          }
        }

        var press = null;

        function flushMove() {
          if (!press) return;
          press.raf = null;
          var ev = press.pending;
          press.pending = null;
          if (!ev) return;
          var pct = ev.pct;
          var now = latestRef.current;
          var prevPct = shownPctRef.current;
          if (now && now.writeVisualPct) now.writeVisualPct(pct, true);
          if (engineRef.current && engineRef.current.injectDrag) {
            engineRef.current.injectDrag(pct - prevPct);
          }
          var moveSpeed = recentSpeed(press.samples, ev.t);
          checkTop(pct);

          if (now && now.count > 1) {
            var hoverIdx = indexOfPct(pct, now.count);
            if (hoverIdx !== press.lastHover) {
              if (press.lastHover !== -1 && now.deformDetent) now.deformDetent();
              press.lastHover = hoverIdx;
              if (now.setActiveMark) now.setActiveMark(hoverIdx);
              if (now.onDragIndex) now.onDragIndex(hoverIdx);
            }
          }

          if (now && now.deformTo) {
            var pull = edgePullOf(ev.x, ev.y, press.rect);
            var dyFromDown = ev.y - press.y;
            var vTravel = Math.abs(dyFromDown);
            var hTravel = Math.abs(ev.x - press.x);
            var vIntent = vTravel > 8 && vTravel > hTravel * 1.5 ? vTravel - 8 : 0;
            var totalY = Math.max(pull.y, vIntent);
            var total = pull.x + totalY;
            if (total > 0.5) {
              var axisX = pull.x / total;
              var energy = total / (total + 36);
              var side = pct >= 0.9995 ? 1 : pct <= 0.0005 ? -1 : (pull.right > pull.left ? 1 : -1);
              var signY = pull.top > pull.bottom ? -1
                : pull.bottom > pull.top ? 1
                  : (dyFromDown < 0 ? -1 : dyFromDown > 0 ? 1 : 0);
              now.deformTo(Math.max(0.04, energy), axisX, axisX > 0.15 ? side : 0, side, signY);
            } else if (now.deformVelocity) {
              now.deformVelocity(moveSpeed);
            } else if (now.deformRelaxIfActive) {
              now.deformRelaxIfActive();
            }
          }
        }

        function onPointerDown(event) {
          if (event.button !== undefined && event.button !== 0) return;
          event.stopPropagation();
          event.preventDefault();

          try { track.focus({ preventScroll: true }); } catch (err) { track.focus(); }
          try { track.setPointerCapture(event.pointerId); } catch (err) {  }
          var now = latestRef.current;

          if (now) { now.cancelSettle(); now.dropPendingBurst(); if (now.cancelPendingPick) now.cancelPendingPick(); now.deformReset(); now.cancelLandNotify(); }

          var rect0 = track.getBoundingClientRect();
          press = {
            x: event.clientX,
            y: event.clientY,
            from: shownPctRef.current,
            moved: false,
            lastHover: -1,
            rect: rect0,
            raf: null,
            pending: null,
            samples: [{ pct: pctAt(event.clientX, rect0), t: event.timeStamp }],
          };
        }

        function onPointerMove(event) {
          if (!press) return;
          event.stopPropagation();
          var pct = pctAt(event.clientX, press.rect);
          press.samples.push({ pct: pct, t: event.timeStamp });
          if (press.samples.length > 12) press.samples.shift();
          if (!press.moved) {
            var fromDownX = event.clientX - press.x;
            var fromDownY = event.clientY - press.y;
            if (Math.sqrt(fromDownX * fromDownX + fromDownY * fromDownY) < TAP_SLOP) return;
            press.moved = true;
            draggingRef.current = true;
            if (track && track.setAttribute) track.setAttribute("data-dragging", "1");
            setDragging(true);
          }
          press.pending = { x: event.clientX, y: event.clientY, t: event.timeStamp, pct: pct };
          if (press.raf === null) press.raf = requestRailFrame(flushMove);
        }

        function clearPressRaf(held) {
          if (held && held.raf !== null) {
            cancelRailFrame(held.raf);
            held.raf = null;
          }
        }

        function onPointerUp(event) {
          if (!press) return;
          event.stopPropagation();
          var held = press;
          clearPressRaf(held);
          press = null;
          try { track.releasePointerCapture(event.pointerId); } catch (err) {  }

          var now = latestRef.current;
          if (now && now.setActiveMark) now.setActiveMark(-1);
          if (!now) {
            livePctRef.current = null;
            draggingRef.current = false;
            if (track && track.setAttribute) track.setAttribute("data-dragging", "0");
            setDragging(false);
            deformRelax();
            return;
          }
          now.deformRelax();
          var pct = pctAt(event.clientX, held.rect);
          if (!held.moved && Math.hypot(event.clientX - held.x, event.clientY - held.y) >= TAP_SLOP) {
            held.moved = true;
          }

          if (!held.moved) {
            var tapTo = indexOfPct(pct, now.count);
            now.onPick(tapTo);
            now.landAt(tapTo);
            return;
          }

          var target = indexOfPct(pct, now.count);
          held.samples.push({ pct: pct, t: event.timeStamp });
          var speed = recentSpeed(held.samples, event.timeStamp);

          checkTop(pct);

          var wipeDropped = !!(now.codexWipeDropped && now.codexWipeDropped.current);
          if (now.codexWipeDropped) now.codexWipeDropped.current = false;
          if (target === now.topIndex && wipeDropped) now.replayCodexWipe();
          else if (target === now.topIndex && !now.burstArmed.current) now.armBurstOnLand();
          else if (target > 0 && target < now.topIndex && engineRef.current && engineRef.current.triggerSettle) {
            engineRef.current.triggerSettle(0.38);
          }
          now.onPick(target);

          now.beginSettle(pctOfIndex(target, now.count), speed, undefined, pct);
          draggingRef.current = false;
          if (track && track.setAttribute) track.setAttribute("data-dragging", "0");
          setDragging(false);
          setLocalIndex(target);
        }

        function onPointerCancel(event) {
          if (!press) return;
          event.stopPropagation();
          var held = press;
          clearPressRaf(held);
          press = null;
          var now = latestRef.current;
          var pct = held.moved ? pctAt(event.clientX, held.rect) : held.from;
          if (now && now.setActiveMark) now.setActiveMark(-1);
          if (now && now.onDragIndex) now.onDragIndex(null);
          if (now && now.codexWipeDropped) now.codexWipeDropped.current = false;
          draggingRef.current = false;
          if (track && track.setAttribute) track.setAttribute("data-dragging", "0");
          setDragging(false);
          deformRelax();
          if (now) now.cancelLandNotify();

          if (now) {
            now.beginSettle(
              pctOfIndex(now.index, now.count),
              0,
              undefined,
              held.moved ? pct : undefined
            );
          }
        }

        function swallow(event) {
          event.stopPropagation();
        }

        function onKeyDown(event) {
          var now = latestRef.current;
          if (!now) return;

          if (event.key === "Enter" || event.key === " " || event.key === "Spacebar") {
            event.preventDefault();
            event.stopPropagation();
            return;
          }
          var step = 0;
          var pageStep = now.count > 4 ? 2 : 1;
          if (event.key === "ArrowLeft" || event.key === "ArrowDown") step = -1;
          else if (event.key === "ArrowRight" || event.key === "ArrowUp") step = 1;
          else if (event.key === "PageDown") step = -pageStep;
          else if (event.key === "PageUp") step = pageStep;
          else if (event.key === "Home") step = -now.index;
          else if (event.key === "End") step = now.topIndex - now.index;
          if (step === 0) return;
          event.preventDefault();
          event.stopPropagation();
          var next = Math.max(0, Math.min(now.topIndex, now.index + step));

          now.onPick(next);
          now.landAt(next);
        }

        track.addEventListener("pointerdown", onPointerDown);
        track.addEventListener("pointermove", onPointerMove);
        track.addEventListener("pointerup", onPointerUp);
        track.addEventListener("pointercancel", onPointerCancel);
        track.addEventListener("click", swallow);
        track.addEventListener("mousedown", swallow);
        track.addEventListener("mouseup", swallow);
        track.addEventListener("keydown", onKeyDown);
        return function () {
          clearPressRaf(press);
          track.removeEventListener("pointerdown", onPointerDown);
          track.removeEventListener("pointermove", onPointerMove);
          track.removeEventListener("pointerup", onPointerUp);
          track.removeEventListener("pointercancel", onPointerCancel);
          track.removeEventListener("click", swallow);
          track.removeEventListener("mousedown", swallow);
          track.removeEventListener("mouseup", swallow);
          track.removeEventListener("keydown", onKeyDown);
        };
      }, []);

      var travelPx = Math.max(0, width - knobW);
      var knobPx = (knobW / 2) + travelPx * shownPct;

      var fillPx = fillEndsAtCenter(viewSettings) ? knobPx : knobW + travelPx * shownPct;
      var geom = fillPx.toFixed(3) + "px";

      var isMosaic = liveSettings.railStyle === "mosaic";
      var isWave = isMosaic && liveSettings.mosaicForm === "wave";
      var isCodex = liveSettings.railStyle === "codex";
      var isCodexMobius = isCodex && liveSettings.codexForm === "mobius";
      var isHarness = liveSettings.railStyle === "harness";
      var atTopNow = count > 1 && shownIndex >= topIndex;
      var codexTop = isCodex && atTopNow && !snapping;

      var codexGoRef = React.useRef(false);

      var landedTop = atTopNow && !dragging && (!snapping || codexGoRef.current);
      React.useEffect(function () {
        if ((!atTopNow || dragging) && codexGoRef.current) {
          if (dragging) codexWipeDroppedRef.current = true;
          codexGoRef.current = false;
        }
        if (codexFxRef.current && codexFxRef.current.refresh) codexFxRef.current.refresh();
      }, [atTopNow, dragging]);

      var codexLayers = null;
      if (isCodex) {
        var codexMaxEl = React.createElement(
          "div",
          { key: "codex-max", ref: codexMaxRef, className: "dem-codex", "aria-hidden": "true" },
          React.createElement(
            "div",
            { className: "dem-codex-grad" },
            isCodexMobius ? React.createElement("div", { ref: codexMaxFlowRef, className: "dem-codex-grad-flow" }) : null,
          ),
          React.createElement("div", { className: "dem-codex-mesh dem-codex-mesh--violet" }),
          React.createElement("div", { className: "dem-codex-mesh dem-codex-mesh--blue" }),
          React.createElement("div", { className: "dem-codex-mesh dem-codex-mesh--lavender" }),
          React.createElement("div", { className: "dem-codex-mesh dem-codex-mesh--white" }),
          !isCodexMobius ? React.createElement("div", { className: "dem-codex-dust" },
            React.createElement("canvas", { ref: codexDustCanvasRef, className: "dem-codex-dust-canvas" })) : null,
          !isCodexMobius ? React.createElement("div", {
            key: "wipe",
            ref: codexWipeRef,
            className: "dem-codex-wipe",
            "data-run": codexGoRef.current ? "1" : landedTop ? (burstArmedRef.current ? "static" : "hold") : "0",
          }) : null,
        );
        if (isCodexMobius) {
          codexLayers = [
            React.createElement(
              "div",
              { key: "codex-purple", ref: codexPurpleRef, className: "dem-codex-purple", "aria-hidden": "true" },
              React.createElement(
                "div",
                { className: "dem-codex-purple-grad" },
                React.createElement("div", { ref: codexPurpleFlowRef, className: "dem-codex-grad-flow" }),
              ),
              React.createElement("div", { ref: codexCloudDeepRef, className: "dem-codex-pcloud dem-codex-pcloud--deep" }),
              React.createElement("div", { ref: codexCloudOrchidRef, className: "dem-codex-pcloud dem-codex-pcloud--orchid" }),
              React.createElement("div", { ref: codexCloudSheenRef, className: "dem-codex-pcloud dem-codex-pcloud--sheen" }),
            ),
            codexMaxEl,
            React.createElement(
              "div",
              { key: "codex-mobius", className: "dem-codex-mobius-wrap", "aria-hidden": "true" },
              React.createElement("canvas", { ref: codexCanvasRef, className: "dem-codex-mobius-canvas" }),
            ),
          ];
        } else {
          codexLayers = codexMaxEl;
        }
      }

      markElsRef.current.length = count;
      var marks = [];
      for (var i = 0; i < count; i += 1) {
        var mPct = pctOfIndex(i, count);
        var mPx = (knobW / 2) + travelPx * mPct;
        (function (markIdx) {
          marks.push(React.createElement("i", {
            key: "m" + markIdx,
            ref: function (el) { markElsRef.current[markIdx] = el; },

            className: markIdx === barIndex ? "dem-mark dem-mark--bar" : "dem-mark",
            "data-active": activeMarkRef.current === markIdx ? "1" : "0",
            style: { left: mPx.toFixed(3) + "px", "--dem-mark-i": String(markIdx) },
          }));
        })(i);
      }

      var trackStyle = {
        "--dem-fill-tail-radius": fillTailRadiusOf(viewSettings) + "px",
        "--dem-track-radius": trackRadiusOf(viewSettings),
        "--dem-knob-size": viewSettings.knobSize + "px",
        "--dem-knob-w": knobW + "px",
        "--dem-knob-r": (knobW / 2) + "px",
        "--dem-knob-radius": knobRadiusOf(viewSettings),
        "--dem-knob-tail-inset": (viewSettings.knobShape === "blade"
          ? knobW - 1
          : knobW / 2 + TAIL_CUT_GUARD) + "px",
        "--dem-track-w": width > 0 ? width.toFixed(2) + "px" : "100%",
      };

      return React.createElement(
        React.Fragment,
        null,
        React.createElement("div", {
          className: "dem-glow-bounds",
          "data-knob-shape": viewSettings.knobShape,
          style: { "--dem-knob-size": trackStyle["--dem-knob-size"], "--dem-knob-w": trackStyle["--dem-knob-w"] },
        }, React.createElement(
          "div",
          {
            ref: trackRef,
            className: "dem-track",
            "data-live": "1",
            role: "slider",
            tabIndex: ready ? 0 : -1,
            "aria-label": "推理等级",
            "aria-valuemin": 0,
            "aria-valuemax": topIndex,
            "aria-valuenow": shownIndex,
            "aria-valuetext": levels[shownIndex] ? levels[shownIndex].name : "",
            "data-rail": viewSettings.railStyle,
            "data-mosaic-form": isMosaic ? viewSettings.mosaicForm : undefined,
            "data-codex-form": isCodex ? viewSettings.codexForm : undefined,
            "data-glass": viewSettings.glassMaterial ? "1" : "0",
            "data-knob-shape": viewSettings.knobShape,
            "data-ready": ready ? "1" : "0",
            "data-max": landedTop ? "1" : "0",
            "data-codex-top": codexTop ? "1" : undefined,

            "data-burst": burstActiveRef.current && (!isWave || (landedTop && viewSettings.burstStyle !== "ripple")) ? "1" : "0",
            "data-burst-style": viewSettings.burstStyle,
            "data-dragging": dragging ? "1" : "0",
            "data-snapping": snapping ? "1" : "0",
            "data-measured": measured && introDone ? "1" : "0",

            style: trackStyle,
          },
          React.createElement("div", { ref: bgRef, className: "dem-track-bg", "aria-hidden": "true" }),
          React.createElement(
            "div",
            { className: "dem-fill-clip", "aria-hidden": "true" },
            React.createElement("div", { ref: fillRef, className: "dem-fill", style: { width: geom } },
              isMosaic && viewSettings.mosaicForm === "classic"
                ? React.createElement("div", { className: "dem-fill-fade", "aria-hidden": "true" }) : null,
              isHarness ? React.createElement("div", { className: "dem-harness-flow", "aria-hidden": "true" }) : null,
              codexLayers,
            ),
          ),
          isMosaic ? React.createElement("div", { className: "dem-mosaic-clip", "aria-hidden": "true" },
            React.createElement("div", {
              ref: mosaicRef,
              className: "dem-mosaic",
              "aria-hidden": "true",
            })) : null,
          !isHarness ? React.createElement("div", { ref: flushClipRef, className: "dem-flush-clip", "aria-hidden": "true" },
            React.createElement("div", { className: "dem-flush" }),
          ) : null,
          React.createElement("div", { ref: fxRef, className: "dem-track-fx", "aria-hidden": "true" }),
          React.createElement("div", { ref: marksRef, className: "dem-marks", "aria-hidden": "true" }, marks),
          isHarness ? React.createElement("div", { ref: harnessLayerRef, className: "dem-harness-layer", "aria-hidden": "true" },
            React.createElement("canvas", { ref: harnessCanvasRef, className: "dem-harness-canvas" }),
          ) : null,
          isCodex ? React.createElement("div", {
            key: "fw",
            className: "dem-codex-fw",
            "aria-hidden": "true",
          }, React.createElement("canvas", { ref: codexFwCanvasRef, className: "dem-codex-fw-canvas" })) : null,
          React.createElement("div", {
            className: "dem-knob",
            ref: knobRef,
            "data-knob-shape": viewSettings.knobShape,
          }),
        )),
        isHarness ? React.createElement("div", { className: "dem-note-anchor", "aria-hidden": "true" },
          React.createElement("canvas", { ref: glyphCanvasRef }),
        ) : null,
        props.hint ? React.createElement("div", { className: "dem-hint", role: "status" }, props.hint) : null,
      );
    }

    /* ── 宿主桥：菜单扫描、档位文字着色、轨道挂载到 composer 卡片 ── */
    function createAccess(ctx, sessionId) {
      var listeners = new Set();
      var directory = null;
      var activeStore = null;
      var unsubscribe = null;
      var last = EMPTY_SNAPSHOT;
      var retryIndex = 0;
      var retryTimer = null;
      var notifyTimer = null;
      var closed = false;
      var lastLoadAt = 0;

      function notify() {
        var current = [];
        listeners.forEach(function (fn) { current.push(fn); });
        for (var i = 0; i < current.length; i += 1) {
          try { current[i](); } catch (err) {  }
        }
      }

      function scheduleNotify() {
        if (closed || notifyTimer !== null) return;
        notifyTimer = window.setTimeout(function () {
          notifyTimer = null;
          notify();
        }, 0);
      }

      function scheduleRetry() {
        if (closed || retryTimer !== null || retryIndex >= RETRY_DELAYS.length) return;
        var delay = RETRY_DELAYS[retryIndex];
        retryIndex += 1;
        retryTimer = window.setTimeout(function () {
          retryTimer = null;
          if (resolve() !== null) { notify(); return; }
          scheduleRetry();
        }, delay);
      }

      function resolve() {
        if (closed) return null;

        var fresh;
        try {
          fresh = ctx.modelDirectories.directoryFor(sessionId);
        } catch (err) {
          return directory;
        }
        if (!fresh || !fresh.store || typeof fresh.store.getSnapshot !== "function") return directory;

        if (directory !== null && fresh.store === activeStore) {
          directory = fresh;
          return directory;
        }
        if (unsubscribe !== null) {
          try { unsubscribe(); } catch (err) {  }
          unsubscribe = null;
        }
        directory = fresh;
        activeStore = fresh.store;

        last = EMPTY_SNAPSHOT;
        retryIndex = 0;

        lastLoadAt = 0;
        try {
          unsubscribe = typeof directory.store.subscribe === "function"
            ? directory.store.subscribe(notify)
            : null;
        } catch (err) {
          unsubscribe = null;
        }
        kickLoad();
        scheduleNotify();
        return directory;
      }

      function kickLoad() {
        if (closed || directory === null || typeof directory.load !== "function") return;
        var now = Date.now();
        if (now - lastLoadAt < 400) return;
        lastLoadAt = now;
        try {
          Promise.resolve(directory.load()).catch(function () {  });
        } catch (err) {}
      }

      function readStable() {
        if (closed) return EMPTY_SNAPSHOT;

        resolve();
        if (directory === null) scheduleRetry();
        if (directory !== null) {
          try {
            var value = directory.store.getSnapshot();
            if (value && typeof value === "object") {
              if (last === EMPTY_SNAPSHOT
                || (value.current && value.current.provider) !== (last.current && last.current.provider)
                || modelIdOf(value.current && value.current.model) !== modelIdOf(last.current && last.current.model)
                || effortValueOf(value.current && value.current.reasoningEffort) !== effortValueOf(last.current && last.current.reasoningEffort)
                || value.groups !== last.groups
                || value.status !== last.status
                || value.error !== last.error) {
                last = value;
              }
            }
          } catch (err) {}
        }
        return last;
      }

      return {
        getSnapshot: readStable,
        subscribe: function (listener) {
          if (closed) return function () {};
          resolve();
          if (directory === null) scheduleRetry();
          listeners.add(listener);
          return function () { listeners.delete(listener); };
        },
        select: function (payload) {
          resolve();
          if (directory === null || typeof directory.select !== "function") return null;
          return directory.select(payload);
        },
        destroy: function () {
          closed = true;
          if (retryTimer !== null) { window.clearTimeout(retryTimer); retryTimer = null; }
          if (notifyTimer !== null) { window.clearTimeout(notifyTimer); notifyTimer = null; }
          if (unsubscribe !== null) { try { unsubscribe(); } catch (err) {  } unsubscribe = null; }
          listeners.clear();
          directory = null;
          activeStore = null;
        },
      };
    }

    function findEffortRow(menu, levels, seat, currentModelId) {
      if (!menu || typeof menu.querySelectorAll !== "function") return null;
      var items = menu.querySelectorAll('button[role="menuitem"]');
      if (!items || items.length === 0) return null;
      for (var i = 0; i < items.length; i += 1) {
        var text = (items[i].textContent || "").trim().toLowerCase();
        for (var j = 0; j < EFFORT_ROW_LABELS.length; j += 1) {
          if (text.indexOf(EFFORT_ROW_LABELS[j].toLowerCase()) !== -1) return items[i];
        }
      }
      if (levels && levels.length > 0) {
        for (var k = 0; k < items.length; k += 1) {
          if (rowEffortIndex(items[k], levels) >= 0) return items[k];
        }
      }
      if (items.length === 2) {
        var firstText = (items[0].textContent || "").trim().toLowerCase();
        var seatText = seat ? (seat.textContent || "").trim().toLowerCase() : "";
        var modelNeedle = currentModelId ? String(currentModelId).toLowerCase() : "";
        var looksLikeModelMenu = firstText.indexOf("模型") !== -1
          || firstText.indexOf("model") !== -1
          || (modelNeedle.length > 0 && (firstText.indexOf(modelNeedle) !== -1 || seatText.indexOf(modelNeedle) !== -1));
        if (looksLikeModelMenu) return items[1];
      }
      return null;
    }

    var composers = new Map();
    var scanScheduled = false;
    var observer = null;
    var healTimer = null;

    function bumpResize() {
      try { window.dispatchEvent(new Event("resize")); } catch (err) {  }
    }

    function clearDisplayPick(entry, skipSync) {
      if (!entry) return;
      if (entry.displayClearTimer !== null) {
        window.clearTimeout(entry.displayClearTimer);
        entry.displayClearTimer = null;
      }
      entry.displayPick = null;
      if (!skipSync && entry.syncCard) entry.syncCard();
    }

    function setDisplayPick(entry, pick) {
      if (!entry) return;
      if (entry.displayClearTimer !== null) {
        window.clearTimeout(entry.displayClearTimer);
        entry.displayClearTimer = null;
      }
      entry.displayPick = pick || null;
    }

    function isMenuClosing(entry) {
      if (!entry || !entry.row || !entry.row.isConnected) return true;
      if (entry.seat && typeof entry.seat.getAttribute === "function"
        && entry.seat.getAttribute("aria-expanded") === "false") return true;
      var wrapper = typeof entry.row.closest === "function"
        ? entry.row.closest("[data-state]") : null;
      return !!(wrapper && typeof wrapper.getAttribute === "function"
        && wrapper.getAttribute("data-state") === "closed");
    }

    // directory.select publishes a busy state to every model-menu option.
    // Keep the choice local until the track leaves the menu, even mid-animation.
    function commitMenuPick(entry) {
      var pick = entry.pendingPick;
      if (!pick) return;
      entry.pendingPick = null;
      var access = entry.access;
      var snapshot = access.getSnapshot();
      var levels = levelsOf(snapshot);
      var pickIdx = indexOfLevel(levels, pick.levelId);
      if (!matchesPickModel(pick, snapshot) || pickIdx < 0) {
        clearDisplayPick(entry);
        return;
      }
      if (sameEffortId(explicitEffortId(snapshot), pick.levelId)) {
        clearDisplayPick(entry);
        return;
      }

      // Immediately hold the bottom chip text & tint across async host commit (including fast-close before onLand).
      setDisplayPick(entry, pick);
      paintEffortText(entry.card, levels, pickIdx, true, {
        allowPlaceholder: true,
        chipSeat: resolveChipSeat(entry),
        entry: entry,
      });

      var request = {};
      entry.selectionRequest = request;
      function finish(message) {
        if (entry.selectionRequest !== request) return;
        window.clearTimeout(request.timer);
        entry.selectionRequest = null;
        entry.selectionHint = message || null;
        if (message) {
          if (entry.displayPick === pick) clearDisplayPick(entry);
        } else if (entry.displayPick === pick && entry.displayClearTimer === null) {
          entry.displayClearTimer = window.setTimeout(function () {
            entry.displayClearTimer = null;
            if (entry.displayPick === pick) clearDisplayPick(entry);
          }, 1500);
        }
      }
      request.timer = window.setTimeout(function () { finish("档位写入超时，请核对当前档位"); }, COMMIT_DEADLINE_MS);
      function submit(includeEffort) {
        var payload = { provider: pick.provider, model: pick.model };
        if (includeEffort) payload.reasoningEffort = pick.levelId;
        var result;
        try { result = access.select(payload); }
        catch (err) { finish(String(err.message || err)); return; }
        if (result === null) { finish("模型目录不可用"); return; }
        Promise.resolve(result).then(function (outcome) {
          if (entry.selectionRequest !== request) return;
          if (!outcome || outcome.ok !== false) {
            finish(includeEffort ? null : "该模型不支持这个档位，已按默认档位切换");
            return;
          }
          var error = outcome.error || {};
          var message = String(error.message || error.code || "这一档没有写入成功");
          if (includeEffort && /does not support reasoning effort|UNSUPPORTED_REASONING_EFFORT/i.test(message)
            && !entry.pendingPick && matchesPickModel(pick, access.getSnapshot())) {
            submit(false);
          } else finish(message);
        }, function (err) { finish(String(err && err.message || err)); });
      }
      submit(true);
    }

    function matchesPickModel(pick, snapshot) {
      var current = snapshot && snapshot.current;
      return !!(pick && current && pick.provider === current.provider && pick.model === modelIdOf(current.model));
    }

    function teardownEntry(entry) {
      if (!entry) return;
      commitMenuPick(entry);
      var removed = false;

      try {
        if (entry.container !== null && entry.container.parentNode) {
          entry.container.parentNode.removeChild(entry.container);
          removed = true;
        }
      } catch (err) {  }
      if (entry.row === null) {
        entry.seat = null;
        entry.rowPlaceholder = null;
        entry.container = null;
        entry.setContainer(null);
        syncHealTimer();
        if (removed) bumpResize();
        return;
      }
      try {
        entry.row.style.height = entry.prevStyle.height;
        entry.row.style.flexWrap = entry.prevStyle.flexWrap;
        entry.row.style.paddingBlock = entry.prevStyle.paddingBlock;
        entry.row.style.backgroundColor = entry.prevStyle.backgroundColor;
      } catch (err) {  }
      var rowStillVisible = entry.row.isConnected;
      entry.row = null;
      entry.seat = null;
      entry.rowPlaceholder = null;
      entry.container = null;
      entry.setContainer(null);
      syncHealTimer();
      if (rowStillVisible) bumpResize();
    }

    function insideEffortOverlay(node, root) {
      var el = node && node.nodeType === 1 ? node : (node ? node.parentElement : null);
      while (el && el !== root) {
        if (typeof el.getAttribute === "function") {
          if (el.getAttribute("data-effort-bridge") === "1" || el.getAttribute("role") === "menu") return true;
        }
        el = el.parentElement;
      }
      return false;
    }

    function insideEffortBridgeOnly(node, root) {
      var el = node && node.nodeType === 1 ? node : (node ? node.parentElement : null);
      while (el && el !== root) {
        if (typeof el.getAttribute === "function" && el.getAttribute("data-effort-bridge") === "1") return true;
        el = el.parentElement;
      }
      return false;
    }

    function tintEffortText(root, snapshot, indexOverride, chipOnly, chipSeat) {
      if (!root || typeof document.createTreeWalker !== "function") return;
      var levels = levelsOf(snapshot);
      if (levels.length < 2) return;
      var liveIndex = typeof indexOverride === "number"
        && indexOverride >= 0 && indexOverride < levels.length
        ? indexOverride
        : indexOfLevel(levels, effectiveEffortId(snapshot));
      var hot = liveIndex === levels.length - 1;
      var hotLevel = hot ? levels[levels.length - 1] : null;
      var hotNameLower = hotLevel && typeof hotLevel.name === "string" ? hotLevel.name.trim().toLowerCase() : "";
      var hotIdLower = hotLevel && typeof hotLevel.id === "string" ? hotLevel.id.trim().toLowerCase() : "";

      var byLower = Object.create(null);
      for (var i = 0; i < levels.length; i += 1) {
        var lv = levels[i];
        if (!lv) continue;
        if (typeof lv.name === "string" && lv.name.trim()) byLower[lv.name.trim().toLowerCase()] = 1;
        if (typeof lv.id === "string" && lv.id.trim()) byLower[lv.id.trim().toLowerCase()] = 1;
      }
      var tintRgb = tintRgbCssOf();
      var useChipSeat = !!(chipOnly && chipSeat && chipSeat.isConnected
        && typeof chipSeat.contains === "function" && (!root.contains || root.contains(chipSeat)));
      var walker = document.createTreeWalker(useChipSeat ? chipSeat : root, NodeFilter.SHOW_TEXT, null);
      var node;
      while ((node = walker.nextNode())) {
        var text = (node.nodeValue || "").trim();
        var lower = text.toLowerCase();
        if (!lower || !byLower[lower]) continue;
        if (textInsideEditor(node, root)) continue;
        if (chipOnly) {
          if (insideEffortOverlay(node, root) || !textHasChipContext(node, root, byLower)) continue;
        } else if (insideEffortBridgeOnly(node, root)) {
          continue;
        }
        var host = node.parentElement;
        if (!host || !host.style) continue;

        if (hot && ((hotNameLower && lower === hotNameLower) || (hotIdLower && lower === hotIdLower))) {
          if (host.style.getPropertyValue("color") !== tintRgb
            || host.style.getPropertyPriority("color") !== "important") {
            host.style.setProperty("color", tintRgb, "important");
          }
        } else if (host.style.getPropertyValue("color")) {
          host.style.removeProperty("color");
        }
      }
    }

    var PLACEHOLDER_EFFORT_RE = /^(default|auto|none|unset|默认|自动)$/i;
    var PUNCT_ONLY_RE = /^[\s\u00a0\u200b>›»^⌃⌄▲▼▴▾·•:：\-—/]+$/;
    var replacedPlaceholders = typeof WeakMap === "function" ? new WeakMap() : null;
    var replacedPlaceholderCount = 0;

    function isEffortRowTitle(text) {
      var norm = (text || "").replace(/[\s\u00a0\u200b]+/g, " ").trim().toLowerCase();
      if (!norm) return false;
      for (var i = 0; i < EFFORT_ROW_LABELS.length; i += 1) {
        if (norm === EFFORT_ROW_LABELS[i].toLowerCase()) return true;
      }
      return false;
    }

    function isPlaceholderEffortText(text, entry) {
      var trimmed = (text || "").trim();
      if (!trimmed) return false;
      if (PLACEHOLDER_EFFORT_RE.test(trimmed)) return true;
      return !!(entry && entry.rowPlaceholder && trimmed.toLowerCase() === entry.rowPlaceholder);
    }

    function resolveChipSeat(entry) {
      if (!entry) return null;
      var card = entry.card;
      function valid(el) {
        if (!el || el.isConnected !== true) return false;
        if (card && typeof card.contains === "function" && !card.contains(el)) return false;
        return true;
      }
      if (valid(entry.seat)) return entry.seat;
      if (valid(entry.lastSeat)) return entry.lastSeat;
      return null;
    }

    function clearPlaceholderRecords(root) {
      if (!root || !replacedPlaceholders || replacedPlaceholderCount === 0
        || typeof document === "undefined" || typeof document.createTreeWalker !== "function") return;
      var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
      var node;
      while ((node = walker.nextNode())) {
        if (replacedPlaceholders.delete(node)) {
          replacedPlaceholderCount = Math.max(0, replacedPlaceholderCount - 1);
        }
      }
    }

    function restorePlaceholderText(root) {
      if (!root || !replacedPlaceholders || replacedPlaceholderCount === 0
        || typeof document === "undefined" || typeof document.createTreeWalker !== "function") return;
      var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
      var node;
      while ((node = walker.nextNode())) {
        var rec = replacedPlaceholders.get(node);
        if (!rec) continue;
        if ((node.nodeValue || "").trim() === rec.painted) {
          node.nodeValue = rec.raw;
          var host = node.parentElement;
          if (host && host.style && host.style.getPropertyValue("color")) {
            host.style.removeProperty("color");
          }
        }
        if (replacedPlaceholders.delete(node)) {
          replacedPlaceholderCount = Math.max(0, replacedPlaceholderCount - 1);
        }
      }
    }

    function paintEffortText(root, levels, index, chipOnly, opts) {
      if (!root || !levels || !levels.length || typeof document.createTreeWalker !== "function") return;
      if (index === null || index === undefined || index < 0 || index >= levels.length) return;
      var target = levels[index];
      if (!target || typeof target.name !== "string" || !target.name) return;
      var allowPlaceholder = !!(opts && opts.allowPlaceholder);
      var chipSeat = chipOnly && opts && opts.chipSeat ? opts.chipSeat : null;
      var optEntry = opts && opts.entry ? opts.entry : null;
      var useChipSeat = !!(chipSeat && chipSeat.isConnected && typeof chipSeat.contains === "function"
        && (!root.contains || root.contains(chipSeat)));
      var byLower = Object.create(null);
      for (var i = 0; i < levels.length; i += 1) {
        var lv = levels[i];
        if (!lv) continue;
        if (typeof lv.name === "string" && lv.name.trim()) byLower[lv.name.trim().toLowerCase()] = 1;
        if (typeof lv.id === "string" && lv.id.trim()) byLower[lv.id.trim().toLowerCase()] = 1;
      }
      var hot = index === levels.length - 1;
      var tintRgb = hot ? tintRgbCssOf() : "";
      function applyNode(textNode, asPlaceholder) {
        var curRaw = textNode.nodeValue || "";
        var curText = curRaw.trim();
        if (asPlaceholder && replacedPlaceholders) {
          var existing = replacedPlaceholders.get(textNode);
          if (!existing) {
            replacedPlaceholders.set(textNode, { raw: curRaw, painted: target.name });
            replacedPlaceholderCount += 1;
          } else existing.painted = target.name;
          if (!chipOnly && optEntry && curText) optEntry.rowPlaceholder = curText.toLowerCase();
        } else if (replacedPlaceholders && replacedPlaceholders.has(textNode)) {
          replacedPlaceholders.get(textNode).painted = target.name;
        }
        if (curText !== target.name) {
          var lead = curRaw.slice(0, curRaw.indexOf(curText));
          var tail = curRaw.slice(curRaw.indexOf(curText) + curText.length);
          textNode.nodeValue = lead + target.name + tail;
        }
        var host = textNode.parentElement;
        if (!host || !host.style) return;
        if (hot) {
          if (host.style.getPropertyValue("color") !== tintRgb
            || host.style.getPropertyPriority("color") !== "important") {
            host.style.setProperty("color", tintRgb, "important");
          }
        } else if (host.style.getPropertyValue("color")) {
          host.style.removeProperty("color");
        }
      }
      var walkRoot = useChipSeat ? chipSeat : root;
      var walker = document.createTreeWalker(walkRoot, NodeFilter.SHOW_TEXT, null);
      var node;
      var matchedCount = 0;
      var rowFallbackNode = null;
      while ((node = walker.nextNode())) {
        var raw = node.nodeValue || "";
        var text = raw.trim();
        var lower = text.toLowerCase();
        if (!lower) continue;
        if (textInsideEditor(node, root)) continue;
        if (chipOnly) {
          if (insideEffortOverlay(node, root)) continue;
          if (useChipSeat && !chipSeat.contains(node)) continue;
        } else if (insideEffortBridgeOnly(node, root)) {
          continue;
        }
        var isLevel = !!byLower[lower];
        var isPlaceholder = !isLevel && allowPlaceholder && isPlaceholderEffortText(text, optEntry);
        if (!isLevel && !isPlaceholder) {
          if (!chipOnly && allowPlaceholder && !isEffortRowTitle(text)
            && !PUNCT_ONLY_RE.test(text) && text.length <= 24) {
            rowFallbackNode = node;
          }
          continue;
        }
        if (chipOnly) {
          var ctxMap = byLower;
          if (isPlaceholder) {
            ctxMap = Object.create(null);
            ctxMap[lower] = 1;
          }
          if (!textHasChipContext(node, root, ctxMap)) continue;
        }
        matchedCount += 1;
        applyNode(node, isPlaceholder);
      }
      if (!chipOnly && allowPlaceholder && matchedCount === 0 && rowFallbackNode) {
        applyNode(rowFallbackNode, true);
      }
    }

    function paintEffortEverywhere(entry, levels, index, opts) {
      if (!entry) return;
      var allowPlaceholder = !!(opts && opts.allowPlaceholder);
      paintEffortText(entry.row, levels, index, false, {
        allowPlaceholder: allowPlaceholder,
        entry: entry,
      });
      paintEffortText(entry.card, levels, index, true, {
        allowPlaceholder: allowPlaceholder,
        chipSeat: resolveChipSeat(entry),
        entry: entry,
      });
    }

    function textInsideEditor(node, root) {
      var el = node && node.nodeType === 1 ? node : (node ? node.parentElement : null);
      while (el && el !== root) {
        var tag = String(el.tagName || "").toUpperCase();
        if (tag === "TEXTAREA" || tag === "INPUT" || el.isContentEditable === true) return true;
        if (typeof el.getAttribute === "function") {
          var editable = el.getAttribute("contenteditable");
          if (editable === "" || editable === "true" || editable === "plaintext-only") return true;
          if (el.getAttribute("role") === "textbox") return true;
        }
        el = el.parentElement;
      }
      return false;
    }

    function textHasChipContext(node, root, byLower) {
      var el = node.parentElement;
      while (el && el !== root) {
        var wholeLower = (el.textContent || "").replace(/\s+/g, " ").trim().toLowerCase();
        var endsWithLevel = false;
        for (var name in byLower) {
          var at = wholeLower.lastIndexOf(name);
          if (at > 0) {
            var tail = wholeLower.slice(at + name.length);
            if (/^[\s\u00a0\u200b^⌃⌄▲▼▴▾›»>…·•]*$/.test(tail)) { endsWithLevel = true; break; }
          }
        }
        if (endsWithLevel) {
          var control = typeof el.closest === "function"
            ? el.closest("button, [role='button'], a")
            : null;
          if (control && (control === root || (root.contains && root.contains(control)))) return true;
        }
        el = el.parentElement;
      }
      return false;
    }

    function mountEntry(entry, row, seat) {
      var prevStyle = {
        height: row.style.height,
        flexWrap: row.style.flexWrap,
        paddingBlock: row.style.paddingBlock,
        backgroundColor: row.style.backgroundColor,
      };
      var container = document.createElement("div");
      container.className = "dem-inline";
      container.setAttribute("data-effort-bridge", "1");

      row.style.height = "auto";
      row.style.flexWrap = "wrap";
      row.style.paddingBlock = "8px";

      row.style.backgroundColor = "transparent";
      row.appendChild(container);
      entry.row = row;
      entry.seat = seat || null;
      if (seat) entry.lastSeat = seat;
      entry.container = container;
      entry.prevStyle = prevStyle;
      entry.setContainer(container);

      try { tintEffortText(row, entry.access.getSnapshot()); } catch (err) {  }
      syncHealTimer();
      bumpResize();
    }

    function bridgeAlive(entry, row) {
      return !!entry && entry.row === row && !!entry.container
        && entry.container.isConnected === true && entry.container.parentNode === row;
    }

    function clipContainerToLayer(container, row) {
      if (!container || !row || typeof container.getBoundingClientRect !== "function") {
        return function () {};
      }
      var layer = row.closest ? row.closest('[role="menu"], [data-radix-popper-content-wrapper]') : null;
      if (!layer) layer = row.parentElement;
      if (!layer) return function () {};

      var raf = null;
      var lastClip = "";
      var lastRight = "";
      var lastBottom = "";
      function sync() {
        raf = null;
        if (!container.isConnected || !layer.isConnected) return;
        var cr = container.getBoundingClientRect();
        var lr = layer.getBoundingClientRect();
        if (!(cr.width > 0) || !(lr.width > 0)) return;

        var top = lr.top - cr.top;
        var right = cr.right - lr.right;
        var bottom = cr.bottom - lr.bottom;
        var left = lr.left - cr.left;
        // Even a clipping menu can have unused padding beyond the last stop.
        var border = parseFloat(window.getComputedStyle(layer).borderRightWidth) || 0;
        var glowRight = Math.max(0, -right - border).toFixed(2) + "px";
        // Keep the animated layer out of the next menu label, including on high DPI.
        var nextRow = row.nextElementSibling;
        var room = GLOW_PAD_Y;
        if (nextRow && typeof nextRow.getBoundingClientRect === "function") {
          var nextRect = nextRow.getBoundingClientRect();
          var padding = parseFloat(window.getComputedStyle(nextRow).paddingTop) || 0;
          if (nextRect.height > 0) room = Math.min(room, Math.max(4, nextRect.top + padding - cr.bottom - 1));
        }
        bottom = Math.max(bottom, -room);
        var glowBottom = room.toFixed(2) + "px";
        if (glowRight !== lastRight) {
          lastRight = glowRight;
          container.style.setProperty("--dem-glow-right", glowRight);
        }
        if (glowBottom !== lastBottom) {
          lastBottom = glowBottom;
          container.style.setProperty("--dem-glow-bottom", glowBottom);
        }
        var nextClip = "inset("
          + top.toFixed(2) + "px " + right.toFixed(2) + "px "
          + bottom.toFixed(2) + "px " + left.toFixed(2) + "px)";
        if (lastClip !== nextClip) {
          lastClip = nextClip;
          container.style.clipPath = nextClip;
        }
      }
      function schedule() {
        if (raf === null) raf = window.requestAnimationFrame(sync);
      }

      schedule();

      var ro = null;
      if (typeof window.ResizeObserver === "function") {
        ro = new window.ResizeObserver(schedule);
        ro.observe(layer);
        ro.observe(container);
        ro.observe(row);
      }
      window.addEventListener("resize", schedule);
      var settleTimer = window.setTimeout(schedule, 260);
      return function () {
        if (raf !== null) window.cancelAnimationFrame(raf);
        if (settleTimer !== null) window.clearTimeout(settleTimer);
        window.removeEventListener("resize", schedule);
        if (ro) { try { ro.disconnect(); } catch (err) {  } }
        if (container.style) {
          container.style.clipPath = "";
          container.style.removeProperty("--dem-glow-right");
          container.style.removeProperty("--dem-glow-bottom");
        }
      };
    }

    function shouldKeepMount(entry, row) {
      return !row && !!entry && !!entry.row && entry.row.isConnected === true;
    }

    function scanOnce() {
      composers.forEach(function (entry, card) {
        try {

          if (!card.isConnected) { entry.menuOpen = false; teardownEntry(entry); return; }
          var snap = entry.access.getSnapshot();
          var levels = levelsOf(snap);
          var currentModelId = modelIdOf(snap && snap.current && snap.current.model);

          var seats = card.querySelectorAll('button[aria-haspopup="menu"]');
          var row = null;
          var seat = null;
          var expanded = false;
          for (var si = 0; si < seats.length && !row; si += 1) {
            var menuId = seats[si].getAttribute("aria-controls");
            var candidate = menuId ? document.getElementById(menuId) : null;
            var found = findEffortRow(candidate, levels, seats[si], currentModelId);
            if (found && found.isConnected) {
              row = found;
              seat = seats[si];
              expanded = seats[si].getAttribute("aria-expanded") === "true";
            }
          }
          if (expanded && !entry.menuOpen) {

            pullHostSettings(false);
          }
          entry.menuOpen = expanded;
          if (!row) {

            if (shouldKeepMount(entry, row)) {
              if (entry.pendingPick && isMenuClosing(entry)) commitMenuPick(entry);
              return;
            }
            teardownEntry(entry);
            return;
          }

          if (levels.length < 2) { teardownEntry(entry); return; }

          if (bridgeAlive(entry, row)) {
            entry.seat = seat;
            if (seat) entry.lastSeat = seat;
            if (entry.pendingPick && isMenuClosing(entry)) commitMenuPick(entry);
            return;
          }
          teardownEntry(entry);
          mountEntry(entry, row, seat);
        } catch (err) {  }
      });
      syncHealTimer();
    }

    function scheduleScan() {
      if (scanScheduled) return;
      scanScheduled = true;
      window.requestAnimationFrame(function () {
        scanScheduled = false;
        scanOnce();
      });
    }

    function anyBridgeActive() {
      var active = false;
      composers.forEach(function (entry) {
        if (!active && entry && (entry.row !== null || entry.pendingPick !== null || entry.menuOpen)) {
          active = true;
        }
      });
      return active;
    }

    function syncHealTimer() {
      var needHeal = composers.size > 0 && (observer === null || anyBridgeActive());
      if (needHeal) {
        if (healTimer === null) {
          healTimer = window.setInterval(function () {
            if (composers.size === 0) {
              stopBridge();
              return;
            }
            if (observer !== null && !anyBridgeActive()) {
              syncHealTimer();
              return;
            }
            if (typeof document !== "undefined" && document.hidden) return;
            scheduleScan();
          }, 350);
        }
      } else if (healTimer !== null) {
        window.clearInterval(healTimer);
        healTimer = null;
      }
    }

    function mutationHasMenuAttr(records) {
      for (var i = 0; i < records.length; i += 1) {
        if (records[i].type === "attributes") return true;
      }
      return false;
    }

    function mutationOpensMenu(records) {
      for (var i = 0; i < records.length; i += 1) {
        var record = records[i];
        if (record.type === "attributes") {
          var target = record.target;
          if (target && typeof target.getAttribute === "function"
            && target.getAttribute("aria-expanded") === "true") return true;
          continue;
        }
        if (record.type !== "childList") continue;
        var recTarget = record.target;
        if (recTarget && recTarget.nodeType === 1 && typeof recTarget.getAttribute === "function") {
          var tRole = recTarget.getAttribute("role");
          if (tRole === "menu" || tRole === "menuitem") return true;
        }
        for (var j = 0; j < record.addedNodes.length; j += 1) {
          var node = record.addedNodes[j];
          if (!node || node.nodeType !== 1) continue;
          if (typeof node.getAttribute === "function") {
            var role = node.getAttribute("role");
            if (role === "menu"
              || (role === "menuitem" && String(node.tagName || "").toUpperCase() === "BUTTON")
              || (typeof node.hasAttribute === "function" && node.hasAttribute("data-radix-popper-content-wrapper"))) {
              return true;
            }
          } else if (typeof node.matches === "function" && node.matches(
            'button[role="menuitem"],[role="menu"],[data-radix-popper-content-wrapper]'
          )) {
            return true;
          }
          var hasChildEl = "firstElementChild" in node
            ? node.firstElementChild !== null
            : (!node.children || node.children.length > 0);
          if (hasChildEl && typeof node.querySelector === "function"
            && node.querySelector('[role="menu"],button[role="menuitem"]')) return true;
        }
      }
      return false;
    }

    function stopBridge(force) {
      if (force) {
        composers.forEach(function (entry) {
          try { teardownEntry(entry); } catch (err) {  }
          try { if (entry && entry.access) entry.access.destroy(); } catch (err) {  }
        });
        composers.clear();
      }
      if (composers.size > 0) return;
      if (healTimer !== null) {
        window.clearInterval(healTimer);
        healTimer = null;
      }
      if (observer !== null) {
        observer.disconnect();
        observer = null;
      }
    }

    function startBridge() {
      if (observer === null) {
        try {
          observer = new MutationObserver(function (records) {

            // Flush on menu close (exit animation or DOM removal) before the next click (e.g. Send),
            // without waiting for another frame or the periodic bridge scan.
            composers.forEach(function (entry) {
              if (entry.pendingPick && isMenuClosing(entry)) commitMenuPick(entry);
            });
            if (mutationOpensMenu(records)) {
              scanOnce();
            } else if (anyBridgeActive() || mutationHasMenuAttr(records)) {
              scheduleScan();
            }
          });
          observer.observe(document.documentElement, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ["aria-expanded", "aria-controls", "data-state"],
          });
        } catch (err) {
          observer = null;
        }
      }

      syncHealTimer();
      scheduleScan();
    }

    /* ── 对话内入口：ConnectedTrack 负责写入档位，SlotComponent 负责 React 插槽 ── */
    function ConnectedTrack(props) {
      var entry = props.entry;
      var access = entry.access;
      var state = React.useSyncExternalStore(access.subscribe, access.getSnapshot, access.getSnapshot);

      var levels = levelsOf(state);
      var liveIndex = indexOfLevel(levels, effectiveEffortId(state));
      var currentModelId = modelIdOf(state && state.current && state.current.model);
      var provider = state.current && state.current.provider;
      var preview = React.useRef(null);
      var hint = React.useRef(entry.selectionHint);

      useLayout(function () {
        entry.selectionHint = null;
        function save() { commitMenuPick(entry); }
        window.addEventListener("pagehide", save);
        return function () {
          window.removeEventListener("pagehide", save);
          save();
        };
      }, [entry]);

      React.useEffect(function () {
        return clipContainerToLayer(entry.container, entry.row);
      }, [entry, entry.container, entry.row]);

      useLayout(function () {
        if (!matchesPickModel(entry.pendingPick, state)) {
          entry.pendingPick = null;
          entry.draggingRow = false;
          entry.rowPlaceholder = null;
          preview.current = null;
        }
        if (entry.displayPick) {
          if (!matchesPickModel(entry.displayPick, state)
            || (sameEffortId(explicitEffortId(state), entry.displayPick.levelId) && !entry.pendingPick)) {
            clearDisplayPick(entry, true);
          }
        }
      }, [provider, currentModelId, state]);

      React.useEffect(function () {
        if (levels.length < 2) teardownEntry(entry);
      }, [levels.length, entry]);

      var seedIndex = liveIndex >= 0 ? liveIndex : Math.max(0, rowEffortIndex(entry.row, levels));
      var previewIndex = matchesPickModel(preview.current, state)
        ? indexOfLevel(levels, preview.current.levelId) : -1;
      var displayPickIndex = matchesPickModel(entry.displayPick, state)
        ? indexOfLevel(levels, entry.displayPick.levelId) : -1;
      var displayIndex = previewIndex >= 0
        ? previewIndex
        : (displayPickIndex >= 0 ? displayPickIndex : seedIndex);

      // Update menu row and bottom composer chip immediately once landed or committed,
      // while deferring directory.select until menu close to avoid busy-state menu flicker.
      useLayout(function () {
        function activeUserPickIdx() {
          var pIdx = matchesPickModel(preview.current, state)
            ? indexOfLevel(levels, preview.current.levelId) : -1;
          if (pIdx >= 0) return pIdx;
          var dIdx = matchesPickModel(entry.displayPick, state)
            ? indexOfLevel(levels, entry.displayPick.levelId) : -1;
          return dIdx >= 0 ? dIdx : -1;
        }
        var rowGuard = null;
        function refreshRowAndCard() {
          try {
            var pickedIdx = activeUserPickIdx();
            var hasExplicit = explicitEffortId(state) !== null;
            if (pickedIdx >= 0) {
              paintEffortText(entry.row, levels, pickedIdx, false, { allowPlaceholder: true, entry: entry });
            } else if (hasExplicit) {
              clearPlaceholderRecords(entry.row);
              paintEffortText(entry.row, levels, seedIndex, false);
            } else {
              restorePlaceholderText(entry.row);
              paintEffortText(entry.row, levels, seedIndex, false);
            }
            var cardIdx = matchesPickModel(entry.displayPick, state)
              ? indexOfLevel(levels, entry.displayPick.levelId) : -1;
            if (cardIdx >= 0) {
              paintEffortText(entry.card, levels, cardIdx, true, {
                allowPlaceholder: true,
                chipSeat: resolveChipSeat(entry),
                entry: entry,
              });
            } else if (entry.syncCard) {
              entry.syncCard();
            }
          } finally {
            if (rowGuard && typeof rowGuard.takeRecords === "function") rowGuard.takeRecords();
          }
        }
        refreshRowAndCard();
        if (entry.row && typeof MutationObserver === "function") {
          rowGuard = new MutationObserver(function (records) {
            if (entry.draggingRow) return;
            var relevant = false;
            for (var ri = 0; ri < records.length; ri += 1) {
              var rt = records[ri].target;
              if (entry.container && typeof entry.container.contains === "function" && entry.container.contains(rt)) continue;
              relevant = true;
              break;
            }
            if (relevant) refreshRowAndCard();
          });
          try {
            rowGuard.observe(entry.row, { childList: true, subtree: true, characterData: true });
          } catch (err) {
            rowGuard = null;
          }
        }
        var unsubSettings = subscribeSettings(refreshRowAndCard);
        return function () {
          if (rowGuard) { try { rowGuard.disconnect(); } catch (err) {  } }
          if (typeof unsubSettings === "function") unsubSettings();
        };
      }, [entry, state, seedIndex]);

      function onPick(index) {
        if (!levels[index] || !provider || !currentModelId) return;
        entry.pendingPick = { provider: provider, model: currentModelId, levelId: levels[index].id };
      }

      function onLand(index) {
        var pick = entry.pendingPick;
        if (!matchesPickModel(pick, state) || !levels[index] || pick.levelId !== levels[index].id) return;
        preview.current = pick;
        setDisplayPick(entry, pick);
        entry.draggingRow = false;
        paintEffortEverywhere(entry, levels, index, { allowPlaceholder: true });
      }

      if (levels.length < 2) return null;

      var model = modelOf(state);
      var defaultEffort = effortValueOf(model && model.reasoning && model.reasoning.defaultEffort);
      var defaultIndex = indexOfLevel(levels, defaultEffort);
      if (defaultIndex < 0) defaultIndex = levels.length > 1 ? 1 : -1;

      function onDragIndex(hoverIndex) {
        if (levels.length < 2) return;
        var activeHover = typeof hoverIndex === "number" && hoverIndex >= 0 && hoverIndex < levels.length;
        entry.draggingRow = activeHover;
        var landed = matchesPickModel(preview.current, state)
          ? indexOfLevel(levels, preview.current.levelId)
          : (matchesPickModel(entry.displayPick, state) ? indexOfLevel(levels, entry.displayPick.levelId) : -1);
        if (activeHover || landed >= 0) {
          var nextIdx = activeHover ? hoverIndex : landed;
          paintEffortText(entry.row, levels, nextIdx, false, { allowPlaceholder: true, entry: entry });
        } else if (explicitEffortId(state) === null) {
          restorePlaceholderText(entry.row);
        } else {
          paintEffortText(entry.row, levels, seedIndex, false);
        }
      }

      return React.createElement(EffortTrack, {
        key: JSON.stringify([provider, currentModelId]),
        levels: levels,
        index: displayIndex,
        defaultIndex: defaultIndex,
        indexReady: true,
        onPick: onPick,
        onLand: onLand,
        onDragIndex: onDragIndex,
        hint: hint.current,
      });
    }

    function SlotComponent(props) {
      var anchorRef = React.useRef(null);
      var entryRef = React.useRef(null);

      var _container = React.useState(null);
      var container = _container[0];
      var setContainer = _container[1];

      var ctx = props.__ctx;

      var sessionRef = React.useRef(null);
      if (typeof props.sessionId === "string" && props.sessionId.length > 0) {
        sessionRef.current = props.sessionId;
      }
      var sessionId = sessionRef.current;

      React.useEffect(function () {
        var el = anchorRef.current;
        if (!el || ctx === undefined || sessionId === null) return undefined;
        var card = typeof el.closest === "function" ? el.closest("[data-composer-card]") : null;
        if (!card) return undefined;
        var entry = {
          sessionId: sessionId,
          access: createAccess(ctx, sessionId),
          card: card,
          row: null,
          seat: null,
          lastSeat: null,
          rowPlaceholder: null,
          container: null,
          prevStyle: null,
          menuOpen: false,
          setContainer: setContainer,

          pendingPick: null,
          displayPick: null,
          displayClearTimer: null,
          draggingRow: false,
          syncCard: null,
          selectionRequest: null,
          selectionHint: null,
        };
        entryRef.current = entry;
        composers.set(card, entry);
        startBridge();
        scheduleScan();

        var tintTimer = null;
        var tintObserver = null;
        function paintEffortName() {
          try {
            var snap = entry.access.getSnapshot();
            var disp = entry.displayPick;
            var seat = resolveChipSeat(entry);
            if (disp) {
              if (!matchesPickModel(disp, snap)) {
                clearDisplayPick(entry, true);
              } else if (sameEffortId(explicitEffortId(snap), disp.levelId) && !entry.pendingPick) {
                clearDisplayPick(entry, true);
              } else {
                var dispLevels = levelsOf(snap);
                var dispIdx = indexOfLevel(dispLevels, disp.levelId);
                if (dispIdx >= 0) {
                  paintEffortText(card, dispLevels, dispIdx, true, {
                    allowPlaceholder: true,
                    chipSeat: seat,
                    entry: entry,
                  });
                  return;
                }
                clearDisplayPick(entry, true);
              }
            }
            var hasExplicit = explicitEffortId(snap) !== null;
            if (hasExplicit) clearPlaceholderRecords(card);
            else restorePlaceholderText(card);
            var snapLevels = levelsOf(snap);
            var snapIdx = indexOfLevel(snapLevels, effectiveEffortId(snap));
            if (snapLevels.length >= 2 && snapIdx >= 0) {
              paintEffortText(card, snapLevels, snapIdx, true, seat ? { chipSeat: seat } : undefined);
            } else {
              tintEffortText(card, snap, undefined, true, seat);
            }
          } finally {
            if (tintObserver && typeof tintObserver.takeRecords === "function") tintObserver.takeRecords();
          }
        }
        entry.syncCard = paintEffortName;
        function queueTint(records) {
          if (records && records.length) {
            var relevant = false;
            for (var ri = 0; ri < records.length; ri += 1) {
              var rt = records[ri].target;
              if (entry.container && typeof entry.container.contains === "function" && entry.container.contains(rt)) continue;
              if (!textInsideEditor(rt, card)) { relevant = true; break; }
            }
            if (!relevant) return;
          }
          if (!entry.row || !bridgeAlive(entry, entry.row)) scheduleScan();
          if (tintTimer !== null) {
            window.clearTimeout(tintTimer);
            tintTimer = null;
          }

          paintEffortName();
          if (!records) tintTimer = window.setTimeout(paintEffortName, 160);
        }
        paintEffortName();
        var tintUnsub = null;
        try { tintUnsub = entry.access.subscribe(queueTint); } catch (err) { tintUnsub = null; }
        var settingsTintUnsub = subscribeSettings(paintEffortName);
        if (typeof MutationObserver === "function") {
          tintObserver = new MutationObserver(queueTint);
          tintObserver.observe(card, { childList: true, subtree: true, characterData: true });
        }

        return function () {
          if (composers.get(card) === entry) composers.delete(card);
          teardownEntry(entry);
          entry.access.destroy();
          entryRef.current = null;
          if (tintTimer !== null) window.clearTimeout(tintTimer);
          if (entry.displayClearTimer !== null) {
            window.clearTimeout(entry.displayClearTimer);
            entry.displayClearTimer = null;
          }
          entry.displayPick = null;
          entry.lastSeat = null;
          entry.rowPlaceholder = null;
          entry.syncCard = null;
          if (tintObserver) tintObserver.disconnect();
          if (typeof tintUnsub === "function") tintUnsub();
          if (typeof settingsTintUnsub === "function") settingsTintUnsub();
          stopBridge();
        };
      }, [ctx, sessionId, setContainer]);

      return React.createElement(
        React.Fragment,
        null,
        React.createElement("span", {
          ref: anchorRef,
          "aria-hidden": "true",
          "data-dem-part": "anchor",
          style: { display: "none" },
        }),
        container !== null && entryRef.current !== null
          ? ReactDOM.createPortal(React.createElement(ConnectedTrack, { entry: entryRef.current }), container)
          : null,
      );
    }

    /* ── 插件详情页配置面板：预览、分组选项、样式卡片、重置 ── */
    var ACCENT_PRESETS = ["#4A84FF", "#7C6CFF", "#2BB6A8", "#F2784B", "#E8B33C", "#8B93A5"];

    var SHAPE_OPTIONS = [
      { value: "circle", label: "默认" },
      { value: "disc", label: "圆形" },
      { value: "rounded", label: "方" },
      { value: "pill", label: "胶囊" },
      { value: "blade", label: "细棒" },
    ];
    var SIZE_OPTIONS = [
      { value: 30, label: "30" },
      { value: 34, label: "34" },
    ];
    var KNOB_FILL_OPTIONS = [
      { value: "white", label: "白瓷" },
      { value: "tinted", label: "染色" },
      { value: "accent", label: "强调色" },
      { value: "frosted", label: "磨砂" },
    ];

    var PREVIEW_LEVELS = [
      { id: "preview-off", name: "Off" },
      { id: "preview-low", name: "Low" },
      { id: "preview-medium", name: "Medium" },
      { id: "preview-high", name: "High" },
      { id: "preview-max", name: "Max" },
    ];

    function segment(key, options, value, onPick) {
      return React.createElement(
        "div",
        { className: "dem-cfg-seg", key: key },
        options.map(function (opt) {
          return React.createElement(
            "button",
            {
              key: String(opt.value),
              type: "button",
              className: "dem-cfg-opt",
              "data-on": value === opt.value ? "1" : "0",
              onClick: function () { onPick(opt.value); },
            },
            opt.label,
          );
        }),
      );
    }

    function switchControl(key, checked, onChange, label) {
      return React.createElement("button", {
        key: key,
        type: "button",
        role: "switch",
        "aria-checked": checked ? "true" : "false",
        "aria-label": label || key,
        className: "dem-cfg-switch",
        "data-on": checked ? "1" : "0",
        onClick: function () { onChange(!checked); },
      });
    }

    function HexField(props) {
      var value = props.value;
      var onCommit = props.onCommit;
      var draftPair = React.useState(value);
      var draft = draftPair[0];
      var setDraft = draftPair[1];
      var editingPair = React.useState(false);
      var editing = editingPair[0];
      var setEditing = editingPair[1];

      React.useEffect(function () {
        if (!editing) setDraft(value);
      }, [value, editing]);

      var shown = editing ? draft : value;
      var trimmed = String(shown || "").trim();
      var valid = !!hexToRgb(trimmed);

      return React.createElement(
        "span",
        { className: "dem-cfg-color-wrap" },
        React.createElement("input", {
          type: "color",
          className: "dem-cfg-picker",
          title: props.pickerTitle || "选择颜色",
          "aria-label": props.pickerTitle || "选择颜色",
          value: value.toLowerCase(),
          onChange: function (event) {
            var next = String(event.target.value || "").trim();
            if (hexToRgb(next)) {
              var hex = rgbToHex(hexToRgb(next));
              setDraft(hex);
              onCommit(hex);
            }
          },
        }),
        React.createElement("input", {
          className: "dem-cfg-hex",
          value: shown,
          spellCheck: false,
          maxLength: 7,
          "aria-label": props.ariaLabel || "十六进制色值",
          "data-invalid": editing && trimmed.length > 0 && !valid ? "1" : "0",
          onFocus: function () {
            setDraft(value);
            setEditing(true);
          },
          onChange: function (event) {
            var raw = String(event.target.value || "");
            setDraft(raw);
            var rgb = hexToRgb(raw);
            if (rgb) onCommit(rgbToHex(rgb));
          },
          onBlur: function () {
            var rgb = hexToRgb(draft);
            if (rgb) {
              var hex = rgbToHex(rgb);
              onCommit(hex);
              setDraft(hex);
            } else {
              setDraft(value);
            }
            setEditing(false);
          },
          onKeyDown: function (event) {
            if (event.key === "Enter") {
              event.currentTarget.blur();
            } else if (event.key === "Escape") {
              setDraft(value);
              setEditing(false);
              event.currentTarget.blur();
            }
          },
        }),
      );
    }

    var GLYPH_MOSAIC_DOTS = [
      [10, 4, 0.22], [16, 12, 0.28], [22, 7, 0.36], [27, 2, 0.40],
      [31, 13, 0.48], [36, 6, 0.56], [41, 11, 0.64], [45, 3, 0.72],
      [49, 8, 0.80], [53, 14, 0.84], [57, 4, 0.90], [61, 10, 0.94],
    ];
    var GLYPH_CODEX_DOTS = [
      [14, 11, 0.45], [26, 6, 0.62], [39, 13, 0.72], [52, 7, 0.82],
      [64, 12, 0.88], [74, 5, 0.92], [82, 10, 1],
    ];
    var GLYPH_HARNESS_NODES = [
      [7, 10.2, 7, 0.34], [15, 9.6, 7.5, 0.52], [23, 10.6, 8, 0.66],
      [31, 11.4, 8.5, 0.76], [39, 10.0, 9, 0.84], [47, 7.0, 10.5, 0.92],
      [55, 4.5, 12.5, 1.0], [63, 6.8, 11, 0.95], [71, 12.8, 9.5, 0.88],
      [79, 12.2, 9, 0.92], [86, 10.2, 9.5, 0.96],
    ];

    function renderStyleGlyph(style) {
      var miniKnob = React.createElement("span", { key: "k", className: "dem-cfg-glyph-knob" });
      if (style === "codex") {
        return React.createElement(
          "div",
          { className: "dem-cfg-glyph dem-cfg-glyph--codex", "aria-hidden": "true" },
          GLYPH_CODEX_DOTS.map(function (d, i) {
            return React.createElement("i", {
              key: "c" + i,
              style: { left: d[0] + "%", top: d[1] + "px", opacity: d[2] },
            });
          }),
          miniKnob,
        );
      }
      if (style === "harness") {
        return React.createElement(
          "div",
          { className: "dem-cfg-glyph dem-cfg-glyph--harness", "aria-hidden": "true" },
          React.createElement(
            "svg",
            { className: "dem-cfg-glyph-line", viewBox: "0 0 100 20", preserveAspectRatio: "none" },
            React.createElement("path", {
              d: "M 7 10.2 Q 11 9.9 15 9.6 Q 19 10.1 23 10.6 Q 27 11.0 31 11.4 Q 35 10.7 39 10.0 Q 43 8.5 47 7.0 Q 51 5.75 55 4.5 Q 59 5.65 63 6.8 Q 67 9.8 71 12.8 Q 75 12.5 79 12.2 Q 83 11.2 86 10.2 L 92 10",
              fill: "none",
              stroke: "rgba(235,244,255,0.68)",
              strokeWidth: "1.35",
              strokeLinecap: "round",
              vectorEffect: "non-scaling-stroke",
            }),
          ),
          GLYPH_HARNESS_NODES.map(function (n, i) {
            return React.createElement("i", {
              key: "h" + i,
              style: {
                left: n[0] + "%",
                top: (n[1] - n[2] / 2).toFixed(2) + "px",
                height: n[2] + "px",
                opacity: n[3],
              },
            });
          }),
          miniKnob,
        );
      }
      return React.createElement(
        "div",
        { className: "dem-cfg-glyph dem-cfg-glyph--mosaic", "aria-hidden": "true" },
        React.createElement("span", { key: "w", className: "dem-cfg-glyph-wall" }),
        GLYPH_MOSAIC_DOTS.map(function (d, i) {
          return React.createElement("i", {
            key: "m" + i,
            style: { left: d[0] + "%", top: d[1] + "px", opacity: d[2] },
          });
        }),
        miniKnob,
      );
    }

    function sliderField(key, label, value, min, max, step, onChange, onRelease) {
      return React.createElement(
        "div",
        { className: "dem-cfg-slider-cell", key: key },
        React.createElement(
          "div",
          { className: "dem-cfg-slider-top" },
          React.createElement("span", { style: { color: "var(--dsw-alias-label-secondary,#667085)" } }, label),
          React.createElement("span", { className: "dem-cfg-value" }, value.toFixed(1) + "×"),
        ),
        React.createElement("input", {
          className: "dem-cfg-range",
          type: "range",
          min: String(min),
          max: String(max),
          step: String(step),
          "aria-label": label,
          value: String(value),
          onChange: function (event) { onChange(parseFloat(event.target.value)); },
          onPointerUp: onRelease || undefined,
          onKeyUp: onRelease ? function (event) {
            if (event.key === "Tab" || event.key === "Shift") return;
            onRelease();
          } : undefined,
        }),
      );
    }

    function summaryLine(current) {
      var meta = railMetaOf(current.railStyle, current.mosaicForm, current.codexForm);
      var shape = current.knobShape === "disc" ? "正圆"
        : current.knobShape === "rounded" ? "圆角方"
          : current.knobShape === "pill" ? "胶囊"
            : current.knobShape === "blade" ? "细棒" : "默认";
      var fill = current.knobFill === "tinted" ? "染色"
        : current.knobFill === "accent" ? "强调色"
          : current.knobFill === "frosted" ? "磨砂" : "白瓷";
      var motionPart = current.railStyle === "harness"
        ? "甩浪 " + current.burstIntensity.toFixed(1) + "×"
        : (current.burstStyle === "scan" ? "扫描线"
          : current.burstStyle === "shatter" ? "爆散"
            : current.burstStyle === "pulse" ? "呼吸" : "能量波")
          + " " + current.burstIntensity.toFixed(1) + "×";
      var styleLabel = current.railStyle === "mosaic" && current.mosaicForm === "wave"
        ? "马赛克 · 激光点阵"
        : (current.railStyle === "codex" && current.codexForm === "mobius"
          ? "霓虹 · 紫韵莫比乌斯"
          : meta.label);
      return styleLabel + " · 强调色 " + current.accent + " · " + fill + shape + " " + current.knobSize + "px"
        + " · " + motionPart
        + (current.dragMotion ? "" : " · 动效关")
        + (current.glassMaterial ? "" : " · 玻璃关");
    }

    function ConfigSection(props) {
      var view = props && props.view === "summary" ? "summary" : "page";
      var current = React.useSyncExternalStore(subscribeSettings, getSettings, getSettings);
      React.useEffect(function () {
        pullHostSettings(false);
      }, []);

      var previewIndexPair = React.useState(PREVIEW_LEVELS.length - 1);
      var previewIndex = previewIndexPair[0];
      var setPreviewIndex = previewIndexPair[1];
      var previewBgPair = React.useState("auto");
      var previewBg = previewBgPair[0];
      var setPreviewBg = previewBgPair[1];
      var previewBurstPair = React.useState(0);
      var previewBurstNonce = previewBurstPair[0];
      var setPreviewBurstNonce = previewBurstPair[1];
      var previewDemoPair = React.useState(0);
      var previewDemoNonce = previewDemoPair[0];
      var setPreviewDemoNonce = previewDemoPair[1];
      var previewTargetRef = React.useRef(null);
      var previewValRef = React.useRef(null);
      var previewBtnRefs = React.useRef([]);
      var maxIdx = PREVIEW_LEVELS.length - 1;
      var tintRgb = current.tintMode === "custom" ? current.tintColor : current.accent;

      function paintPreviewCaption(idx) {
        var safeIdx = Math.max(0, Math.min(maxIdx, typeof idx === "number" ? idx : previewIndex));
        var hot = safeIdx >= maxIdx;
        var valEl = previewValRef.current;
        if (valEl) {
          valEl.textContent = PREVIEW_LEVELS[safeIdx].name;
          valEl.setAttribute("data-hot", hot ? "1" : "0");
          valEl.style.color = hot ? tintRgb : "";
        }
        var btns = previewBtnRefs.current;
        for (var bi = 0; bi < PREVIEW_LEVELS.length; bi += 1) {
          if (btns[bi]) btns[bi].setAttribute("data-on", bi === safeIdx ? "1" : "0");
        }
      }

      React.useEffect(function () {
        if (view !== "summary") paintPreviewCaption(previewIndex);
      }, [view, previewIndex, tintRgb]);

      if (view === "summary") return React.createElement(React.Fragment, null, summaryLine(current));

      var meta = railMetaOf(current.railStyle, current.mosaicForm, current.codexForm);
      var firePreview = function () { setPreviewBurstNonce(function (v) { return v + 1; }); };
      var playPreview = function () {
        if (previewIndex < maxIdx) {
          previewTargetRef.current = maxIdx;
          setPreviewIndex(maxIdx);
          return;
        }
        firePreview();
      };
      var jumpPreviewLevel = function (idx) {
        previewTargetRef.current = idx;
        setPreviewIndex(idx);
      };

      var previewLevel = PREVIEW_LEVELS[Math.max(0, Math.min(maxIdx, previewIndex))];
      var previewHot = previewIndex >= maxIdx;

      var colorGroup = React.createElement(
        "div",
        { className: "dem-cfg-group", key: "group-color" },
        React.createElement(
          "div",
          { className: "dem-cfg-group-head" },
          React.createElement("span", { className: "dem-cfg-group-title" }, "色彩与材质"),
        ),
        React.createElement(
          "div",
          { className: "dem-cfg-row" },
          React.createElement("div", { className: "dem-cfg-label" }, "滑轨强调色"),
          React.createElement(
            "div",
            { className: "dem-cfg-swatches" },
            ACCENT_PRESETS.map(function (hex) {
              return React.createElement("button", {
                key: hex,
                type: "button",
                className: "dem-cfg-swatch",
                style: { background: hex, color: hex },
                title: hex,
                "data-on": current.accent.toUpperCase() === hex.toUpperCase() ? "1" : "0",
                onClick: function () { updateSettings({ accent: hex }); },
              });
            }),
            React.createElement(HexField, {
              value: current.accent,
              ariaLabel: "滑轨强调色 Hex",
              pickerTitle: "选择滑轨强调色",
              onCommit: function (hex) { updateSettings({ accent: hex }); },
            }),
          ),
        ),
        React.createElement(
          "div",
          { className: "dem-cfg-row" },
          React.createElement("div", { className: "dem-cfg-label" }, "最高档字符"),
          segment("tint-seg", [
            { value: "accent", label: "跟随强调色" },
            { value: "custom", label: "自定义" },
          ], current.tintMode, function (mode) { updateSettings({ tintMode: mode }); }),
          current.tintMode === "custom"
            ? React.createElement(HexField, {
              value: current.tintColor,
              ariaLabel: "最高档字符颜色 Hex",
              pickerTitle: "选择最高档字符颜色",
              onCommit: function (hex) { updateSettings({ tintMode: "custom", tintColor: hex }); },
            })
            : React.createElement("button", {
              type: "button",
              className: "dem-cfg-swatch",
              style: { background: tintRgb, color: tintRgb },
              title: "点击切到自定义颜色",
              "data-on": "0",
              onClick: function () {
                var order = ACCENT_PRESETS.indexOf(current.tintColor.toUpperCase());
                var next = ACCENT_PRESETS[(order + 1) % ACCENT_PRESETS.length];
                updateSettings({ tintMode: "custom", tintColor: next });
              },
            }),
        ),
        React.createElement(
          "div",
          { className: "dem-cfg-switches" },
          React.createElement(
            "div",
            { className: "dem-cfg-tile" },
            React.createElement(
              "div",
              { className: "dem-cfg-tile-copy" },
              React.createElement("span", { className: "dem-cfg-tile-title" }, "拖拽弹性形变"),
              React.createElement("span", { className: "dem-cfg-tile-sub" }, "端点外拉与纵向 Q 弹回缩"),
            ),
            switchControl("motion-switch", current.dragMotion, function (on) {
              updateSettings({ dragMotion: on });
              if (on) setPreviewDemoNonce(function (v) { return v + 1; });
            }, "拖拽弹性形变"),
          ),
          React.createElement(
            "div",
            { className: "dem-cfg-tile" },
            React.createElement(
              "div",
              { className: "dem-cfg-tile-copy" },
              React.createElement("span", { className: "dem-cfg-tile-title" }, "液态玻璃材质"),
              React.createElement("span", { className: "dem-cfg-tile-sub" }, "柔和折射镜面与边缘厚度"),
            ),
            switchControl("glass-switch", current.glassMaterial, function (on) {
              updateSettings({ glassMaterial: on });
            }, "液态玻璃材质"),
          ),
        ),
      );

      var knobGroup = React.createElement(
        "div",
        { className: "dem-cfg-group", key: "group-knob" },
        React.createElement(
          "div",
          { className: "dem-cfg-group-head" },
          React.createElement("span", { className: "dem-cfg-group-title" }, "滑块几何"),
          React.createElement("span", { className: "dem-cfg-section-sub" }, "轨道圆角随滑块轮廓联动"),
        ),
        React.createElement(
          "div",
          { className: "dem-cfg-row" },
          React.createElement("div", { className: "dem-cfg-label" }, "滑块形状"),
          segment("shape-seg", SHAPE_OPTIONS, current.knobShape, function (shape) { updateSettings({ knobShape: shape }); }),
        ),
        React.createElement(
          "div",
          { className: "dem-cfg-split" },
          React.createElement(
            "div",
            { className: "dem-cfg-split-item" },
            React.createElement("div", { className: "dem-cfg-label" }, "滑块大小"),
            segment("size-seg", SIZE_OPTIONS, current.knobSize, function (size) { updateSettings({ knobSize: size }); }),
          ),
          React.createElement(
            "div",
            { className: "dem-cfg-split-item" },
            React.createElement("div", { className: "dem-cfg-label" }, "滑块填充"),
            segment("fill-seg", KNOB_FILL_OPTIONS, current.knobFill, function (fill) { updateSettings({ knobFill: fill }); }),
          ),
        ),
      );

      var motionChildren = [
        React.createElement(
          "div",
          { className: "dem-cfg-group-head", key: "m-head" },
          React.createElement("span", { className: "dem-cfg-group-title" }, meta.label + "动效"),
          React.createElement("span", { className: "dem-cfg-section-sub" }, meta.tag),
        ),
      ];

      if (current.railStyle === "mosaic") {
        motionChildren.push(
          React.createElement(
            "div",
            { className: "dem-cfg-row", key: "mosaic-form" },
            React.createElement("div", { className: "dem-cfg-label" }, "粒子形态"),
            segment("mosaic-form-seg", [
              { value: "classic", label: "经典粒子墙" },
              { value: "wave", label: "激光点阵" },
            ], current.mosaicForm, function (form) {
              updateSettings({ mosaicForm: form });
              playPreview();
            }),
          ),
        );
      } else if (current.railStyle === "codex") {
        motionChildren.push(
          React.createElement(
            "div",
            { className: "dem-cfg-row", key: "codex-form" },
            React.createElement("div", { className: "dem-cfg-label" }, "霓虹形态"),
            segment("codex-form-seg", [
              { value: "classic", label: "流光星尘" },
              { value: "mobius", label: "紫韵莫比乌斯" },
            ], current.codexForm, function (form) {
              updateSettings({ codexForm: form });
              playPreview();
            }),
          ),
        );
        if (current.codexForm === "mobius") {
          motionChildren.push(
            React.createElement(
              "div",
              { className: "dem-cfg-row", key: "codex-morph-feel" },
              React.createElement("div", { className: "dem-cfg-label" }, "汇聚手感"),
              segment("codex-feel-seg", [
                { value: "flow", label: "丝滑合流" },
                { value: "spiral", label: "引力旋入" },
                { value: "snap", label: "利落锁轨" },
              ], current.codexMorphFeel, function (feel) {
                updateSettings({ codexMorphFeel: feel });
                playPreview();
              }),
            ),
          );
          motionChildren.push(
            React.createElement(
              "div",
              { className: "dem-cfg-row", key: "codex-mobius-bg" },
              React.createElement("div", { className: "dem-cfg-label" }, "满档背景"),
              segment("codex-bg-seg", [
                { value: "classic", label: "纯净深紫" },
                { value: "nebula", label: "星云微星" },
                { value: "astrolabe", label: "星云星轨" },
              ], current.codexMobiusBg, function (bg) {
                updateSettings({ codexMobiusBg: bg });
                if (previewIndex < maxIdx) jumpPreviewLevel(maxIdx);
              }),
            ),
          );
        }
      }

      if (meta.hasBurstStyle) {
        motionChildren.push(
          React.createElement(
            "div",
            { className: "dem-cfg-row", key: "burst-style" },
            React.createElement("div", { className: "dem-cfg-label" }, "点亮样式"),
            segment("bstyle-seg", [
              { value: "ripple", label: "能量波" },
              { value: "scan", label: "扫描线" },
              { value: "shatter", label: "爆散" },
              { value: "pulse", label: "呼吸" },
            ], current.burstStyle, function (style) {
              updateSettings({ burstStyle: style });
              playPreview();
            }),
          ),
        );
      }

      motionChildren.push(
        React.createElement(
          "div",
          { className: "dem-cfg-sliders", key: "burst-sliders" },
          sliderField(
            "intensity",
            current.railStyle === "harness" ? "甩浪幅度" : "点亮强度",
            current.burstIntensity,
            0.4,
            1.8,
            0.1,
            function (v) { updateSettings({ burstIntensity: v }); },
            current.railStyle === "harness" ? playPreview : null,
          ),
          sliderField(
            "speed",
            current.railStyle === "harness" ? "波动速度" : "点亮速度",
            current.burstSpeed,
            0.6,
            1.4,
            0.1,
            function (v) { updateSettings({ burstSpeed: v }); },
          ),
        ),
      );

      if (current.railStyle === "harness") {
        motionChildren.push(React.createElement("div", { className: "dem-cfg-divider", key: "hn-div" }));
        motionChildren.push(
          React.createElement(
            "div",
            { className: "dem-cfg-row", key: "harness-notes" },
            React.createElement("div", { className: "dem-cfg-label" }, "波峰符号"),
            segment("harness-note-seg", [
              { value: "off", label: "关" },
              { value: "notes", label: "音符" },
              { value: "starlight", label: "星辰" },
              { value: "energy", label: "闪电" },
              { value: "ocean", label: "雪花" },
              { value: "sakura", label: "樱花" },
              { value: "playful", label: "蝶舞" },
              { value: "custom", label: "自定义" },
            ], current.harnessNoteStyle, function (style) {
              updateSettings({ harnessNoteStyle: style, harnessNotes: style !== "off" });
              if (style !== "off") playPreview();
            }),
          ),
        );
        if (current.harnessNoteStyle === "custom") {
          motionChildren.push(
            React.createElement(
              "div",
              { className: "dem-cfg-row", key: "harness-note-custom" },
              React.createElement("div", { className: "dem-cfg-label" }, "自定义"),
              React.createElement("input", {
                type: "text",
                className: "dem-cfg-emoji",
                maxLength: 32,
                value: current.harnessNoteCustom,
                placeholder: "输入 1~8 个 Emoji 或符号",
                "aria-label": "自定义波峰符号",
                onChange: function (e) {
                  updateSettings({ harnessNoteCustom: e.target.value, harnessNoteStyle: "custom", harnessNotes: true });
                },
              }),
              React.createElement("button", {
                type: "button",
                className: "dem-cfg-chip",
                onClick: function () {
                  updateSettings({ harnessNoteCustom: "\uD83D\uDC31 \uD83D\uDC3E \uD83D\uDC99 \u2728", harnessNoteStyle: "custom", harnessNotes: true });
                  playPreview();
                },
              }, "猫爪"),
              React.createElement("button", {
                type: "button",
                className: "dem-cfg-chip",
                onClick: function () {
                  updateSettings({ harnessNoteCustom: "\uD83D\uDE80 \uD83E\uDE90 \u2604\uFE0F \u2728", harnessNoteStyle: "custom", harnessNotes: true });
                  playPreview();
                },
              }, "星际"),
              React.createElement("button", {
                type: "button",
                className: "dem-cfg-chip",
                onClick: function () {
                  updateSettings({ harnessNoteCustom: "\uD83D\uDC8E \uD83D\uDCA0 \u2744\uFE0F", harnessNoteStyle: "custom", harnessNotes: true });
                  playPreview();
                },
              }, "晶钻"),
            ),
          );
        }
      }

      if (meta.hasScatter) {
        motionChildren.push(React.createElement("div", { className: "dem-cfg-divider", key: "sc-div" }));
        motionChildren.push(
          React.createElement(
            "div",
            { className: "dem-cfg-row", key: "scatter-mode" },
            React.createElement("div", { className: "dem-cfg-label" }, "粒子越界"),
            segment("scatter-seg", [
              { value: "off", label: "关" },
              { value: "top", label: "仅最高档" },
              { value: "all", label: "全档位" },
            ], current.scatterMode, function (mode) {
              updateSettings({ scatterMode: mode });
              if (mode === "all") jumpPreviewLevel(Math.max(0, maxIdx - 1));
              if (mode === "top") jumpPreviewLevel(maxIdx);
            }),
          ),
        );
        if (current.scatterMode !== "off") {
          motionChildren.push(
            React.createElement(
              "div",
              { className: "dem-cfg-row", key: "scatter-style" },
              React.createElement("div", { className: "dem-cfg-label" }, "越界动画"),
              segment("scatter-style-seg", [
                { value: "spray", label: "飞沫" },
                { value: "drift", label: "飘散" },
                { value: "fall", label: "坠落" },
                { value: "tide", label: "潮汐" },
              ], current.scatterStyle, function (style) { updateSettings({ scatterStyle: style }); }),
            ),
          );
          motionChildren.push(
            React.createElement(
              "div",
              { className: "dem-cfg-sliders", key: "scatter-amount" },
              sliderField(
                "scatter-amt",
                "越界幅度",
                current.scatterAmount,
                0.4,
                2.4,
                0.1,
                function (v) { updateSettings({ scatterAmount: v }); },
              ),
            ),
          );
        }
      } else if (current.railStyle === "harness") {
        motionChildren.push(
          React.createElement(
            "div",
            { className: "dem-cfg-note", key: "harness-note" },
            "Off 休眠静止 · 低/中档慢速轻晃 · 切入 Max 甩出大波浪，停留期间高频波动并每隔数秒自发余甩。",
          ),
        );
      } else if (current.railStyle === "codex" && current.codexForm === "mobius") {
        motionChildren.push(
          React.createElement(
            "div",
            { className: "dem-cfg-note", key: "codex-mobius-note" },
            "低/中/高档紫云与星尘左移随档提速 · 切入 Max 无缝合流为晶钻 \u221E 莫比乌斯环；支持三种汇聚手感与三种满档背景（纯净深紫 / 星云微星 / 星云星轨）。",
          ),
        );
      }

      var motionGroup = React.createElement(
        "div",
        { className: "dem-cfg-group", key: "group-motion" },
        motionChildren,
      );

      return React.createElement(
        "div",
        { className: "dem-cfg" },

        React.createElement(
          "div",
          { className: "dem-cfg-head" },
          React.createElement(
            "div",
            { className: "dem-cfg-head-copy" },
            React.createElement(
              "div",
              { className: "dem-cfg-title-row" },
              React.createElement("span", { className: "dem-cfg-title" }, "轨道外观"),
              React.createElement("span", { className: "dem-cfg-badge" }, meta.label + " · " + meta.tag),
            ),
            React.createElement("div", { className: "dem-cfg-desc" }, "实时同步所有对话菜单 · 仅改视觉，不改动模型真实档位"),
          ),
          React.createElement("button", {
            type: "button",
            className: "dem-cfg-reset",
            onClick: function () { resetSettings(); },
          }, "恢复默认"),
        ),

        React.createElement(
          "div",
          { className: "dem-cfg-preview", "data-bg": previewBg },
          React.createElement(
            "div",
            { className: "dem-cfg-preview-head" },
            React.createElement(
              "div",
              { className: "dem-cfg-preview-status" },
              React.createElement("span", { className: "dem-cfg-preview-label" }, "推理等级"),
              React.createElement("span", {
                ref: previewValRef,
                className: "dem-cfg-preview-value",
                "data-hot": previewHot ? "1" : "0",
                style: previewHot ? { color: tintColorOf(current) } : null,
              }, previewLevel ? previewLevel.name : ""),
              React.createElement(
                "div",
                { className: "dem-cfg-bg-seg", role: "group", "aria-label": "预览档位" },
                PREVIEW_LEVELS.map(function (lvl, idx) {
                  return React.createElement("button", {
                    key: lvl.id,
                    ref: function (el) { previewBtnRefs.current[idx] = el; },
                    type: "button",
                    className: "dem-cfg-bg-btn",
                    "data-on": previewIndex === idx ? "1" : "0",
                    onClick: function () { jumpPreviewLevel(idx); },
                  }, lvl.name);
                }),
              ),
            ),
            React.createElement(
              "div",
              { className: "dem-cfg-preview-tools" },
              React.createElement(
                "div",
                { className: "dem-cfg-bg-seg", role: "group", "aria-label": "预览底板" },
                [
                  { value: "auto", label: "跟随" },
                  { value: "light", label: "浅底" },
                  { value: "dark", label: "深底" },
                ].map(function (item) {
                  return React.createElement("button", {
                    key: item.value,
                    type: "button",
                    className: "dem-cfg-bg-btn",
                    "data-on": previewBg === item.value ? "1" : "0",
                    onClick: function () { setPreviewBg(item.value); },
                  }, item.label);
                }),
              ),
              React.createElement("button", {
                type: "button",
                className: "dem-cfg-play",
                onClick: playPreview,
              }, meta.playLabel),
            ),
          ),
          React.createElement(
            "div",
            { className: "dem-cfg-preview-stage" },
            React.createElement(EffortTrack, {
              levels: PREVIEW_LEVELS,
              index: previewIndex,
              defaultIndex: 2,
              indexReady: true,
              onPick: function (next) { previewTargetRef.current = next; },
              onLand: function (next) {
                if (previewTargetRef.current !== null && next !== previewTargetRef.current) return;
                paintPreviewCaption(next);
                setPreviewIndex(next);
              },
              onDragIndex: function (hoverIdx) {
                paintPreviewCaption(typeof hoverIdx === "number" ? hoverIdx : previewIndex);
              },
              onCancelPick: function () { paintPreviewCaption(previewIndex); },
              hint: null,
              landMs: PREVIEW_LAND_MS,
              softParticleEdge: true,
              demoNonce: previewDemoNonce,
              burstNonce: previewBurstNonce,
            }),
          ),
          React.createElement(
            "div",
            { className: "dem-cfg-preview-foot" },
            React.createElement("span", { className: "dem-cfg-note" }, meta.hint),
            React.createElement("span", { className: "dem-cfg-note" }, "改完立即生效，无需重启"),
          ),
        ),

        React.createElement(
          "div",
          { className: "dem-cfg-styles-wrap" },
          React.createElement(
            "div",
            { className: "dem-cfg-section-bar" },
            React.createElement("span", { className: "dem-cfg-section-title" }, "轨道风格"),
            React.createElement("span", { className: "dem-cfg-section-sub" }, meta.summary),
          ),
          React.createElement(
            "div",
            { className: "dem-cfg-styles", role: "radiogroup", "aria-label": "轨道风格" },
            RAIL_STYLES.map(function (styleKey) {
              var item = railMetaOf(styleKey, current.mosaicForm, current.codexForm);
              var active = current.railStyle === styleKey;
              return React.createElement(
                "button",
                {
                  key: styleKey,
                  type: "button",
                  role: "radio",
                  "aria-checked": active ? "true" : "false",
                  className: "dem-cfg-style-card",
                  "data-on": active ? "1" : "0",
                  onClick: function () {
                    updateSettings({ railStyle: styleKey });
                    if (previewIndex < maxIdx) {
                      jumpPreviewLevel(maxIdx);
                    } else {
                      firePreview();
                    }
                  },
                },
                renderStyleGlyph(styleKey),
                React.createElement(
                  "div",
                  { className: "dem-cfg-style-top" },
                  React.createElement("span", { className: "dem-cfg-style-name" }, item.label),
                  React.createElement("i", { className: "dem-cfg-style-dot", "aria-hidden": "true" }),
                ),
                React.createElement("span", { className: "dem-cfg-style-tag" }, item.tag),
              );
            }),
          ),
        ),

        colorGroup,
        knobGroup,
        motionGroup,
      );
    }

    /* ── 插件接线：样式注入与插槽注册 ── */
    var inject = ["slots", "sessions", "modelDirectories", "remote", "remote.session"];

    function installStyles() {
      try {
        var selector = 'style[data-plugin="' + PACKAGE_ID + '"]';
        var existing = document.querySelector(selector);
        if (existing) {
          if (existing.textContent !== CSS) existing.textContent = CSS;
          return existing;
        }
        var style = document.createElement("style");
        style.dataset.plugin = PACKAGE_ID;
        style.textContent = CSS;
        document.head.appendChild(style);
        return style;
      } catch (err) {

        return null;
      }
    }

    function apply(ctx) {
      function setupRuntime() {
        var styleEl = installStyles();
        syncThemeVars();
        var unbindSync = bindSettingsSync();
        pullHostSettings(true);
        return function () {
          try { unbindSync(); } catch (err) {  }
          try { stopBridge(true); } catch (err) {  }
          try { clearThemeVars(); } catch (err) {  }
          try {
            if (styleEl && styleEl.parentNode && styleEl.textContent === CSS) {
              styleEl.parentNode.removeChild(styleEl);
            }
          } catch (err) {  }
        };
      }
      if (ctx && typeof ctx.effect === "function") {
        ctx.effect(setupRuntime);
      } else {
        setupRuntime();
      }
      try {
        ctx.slots.inject(SLOT_NAME, function () {
          return ctx.slots.register(
            {
              name: SLOT_NAME,
              id: ENTRY_ID,
              order: ENTRY_ORDER,
              label: function () { return "Effort mosaic"; },
              inject: function (sessionId) { return { sessionId: sessionId }; },
            },
            function Slot(props) {
              return React.createElement(SlotComponent, Object.assign({}, props, { __ctx: ctx }));
            },
          );
        });
      } catch (err) {
        try { console.error("[" + PACKAGE_ID + "] 插槽注册失败，控件不会出现：", err); } catch (e) {  }
      }

      try {
        ctx.slots.inject("plugins.bundle.config", function () {
          return ctx.slots.register(
            { name: "plugins.bundle.config", key: PACKAGE_ID },
            function ConfigSlot(props) {
              return React.createElement(ConfigSection, props);
            },
          );
        });
      } catch (err) {
        try { console.error("[" + PACKAGE_ID + "] 版式面板注册失败：", err); } catch (e) {  }
      }
    }

    var exports = { apply: apply, inject: inject };

    if (typeof globalThis === "object" && globalThis.__DEM_TEST_HOOK__ === true) {
      exports.__internals = {
        CSS: CSS,
        paletteOf: paletteOf,
        cellColor: cellColor,
        knobWidthOf: knobWidthOf,
        knobRadiusOf: knobRadiusOf,
        trackRadiusOf: trackRadiusOf,
        knobSurfaceOf: knobSurfaceOf,
        neonGradientOf: neonGradientOf,
        neonMeshVarsOf: neonMeshVarsOf,
        purplePaletteOf: purplePaletteOf,
        harnessColorsOf: harnessColorsOf,
        scatterPose: scatterPose,

        createRailLoop: createRailLoop,
        createMosaicEngine: createMosaicEngine,
        createMosaicWave: createMosaicWave,
        createCodexMobiusEngine: createCodexMobiusEngine,
        createCodexFxEngine: createCodexFxEngine,
        normalizeSettings: normalizeSettings,
        updateSettings: updateSettings,
        getSettings: getSettings,
        subscribeSettings: subscribeSettings,
        resetSettings: resetSettings,
        syncThemeVars: syncThemeVars,
        clearThemeVars: clearThemeVars,
        createHarnessEngine: createHarnessEngine,
        paintEffortText: paintEffortText,
        paintEffortEverywhere: paintEffortEverywhere,
        restorePlaceholderText: restorePlaceholderText,
        clearPlaceholderRecords: clearPlaceholderRecords,
        tintEffortText: tintEffortText,
        commitMenuPick: commitMenuPick,
        isMenuClosing: isMenuClosing,
        explicitEffortId: explicitEffortId,
        effectiveEffortId: effectiveEffortId,
        startBridge: startBridge,
        stopBridge: stopBridge,
        composers: composers,
        mutationOpensMenu: mutationOpensMenu,
        scanOnce: scanOnce,
        SlotComponent: SlotComponent,
        EffortTrack: EffortTrack,
      };
    }

    return exports;
  },
});

