/**
 * dsh-effort-mosaic — 客户端半边
 *
 * 把 DSH 官方模型菜单里的「推理等级」那一行，换成三条可切换的交互式滑轨：
 *   · 马赛克（mosaic）：经典粒子墙支持越界，激光点阵只在最高档的轨道内点亮
 *   · 霓虹（codex）：平涂强调色 + 最高档蓝紫软擦除渐变 + 滑块火星 + 24 颗双层闪烁星尘
 *   · 编排（harness）：DSH 超椭圆节点光链，低/中档慢速轻晃，最高档甩出大波浪、波峰甩出音符 + 高频波动与不定时余甩
 *
 * ── 档位从哪来（这是本插件与"固定档位"版本的根本区别）────────────
 *   读：`ctx.modelDirectories.directoryFor(sessionId)` → `store.getSnapshot()`
 *       → `groups[].models[].reasoning.efforts` = 当前模型**真实声明**的档位表
 *   写：`directory.select({ provider, model, reasoningEffort })`（官方同一个写入口）
 *   订：`store.subscribe()` + `React.useSyncExternalStore`
 *   所以换模型、改模型配置、切会话，档位数量与名字都会实时跟着变。
 *
 * ── 官方锚点（全部是语义属性，不是哈希 class）────────────
 *   席：`button[aria-haspopup="menu"][aria-expanded="true"][aria-controls]`
 *   菜单：`document.getElementById(aria-controls)`
 *   行：菜单里 `button[role="menuitem"]` 的第 2 个（根面板恰好只有「模型 / 推理等级」两行）
 *   归属：从自己的插槽锚点向上找 `[data-composer-card]`，确保只动**自己这个** composer 的菜单
 *   任何一步认不出 → 什么都不做（fail-open），官方菜单保持原样。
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

    /** 官方那一行的中英文案（优先按文案与档位内容识别，避免多插件共存时误接管无关菜单）。 */
    var EFFORT_ROW_LABELS = ["推理等级", "思考强度", "Effort", "Reasoning", "Thinking"];

    /* ── 几何 ────────────────────────────────────────────────────────── */
    /** 轨道高度。旋钮直径与它相同 —— 一个"管子里的球"，圆永远是完整的圆。 */
    var TRACK_HEIGHT = 30;
    /** 非正圆滑块的轨道圆角（px）：半径取轨道高的一半，但用和默认档相同的
     *  `superellipse(1.5)` 收肩。这样轨道既不是 8px 那样过小，也不再是整条胶囊；
     *  正圆（disc）仍保留完整胶囊 999px，不改原来的圆形观感。 */
    var TRACK_CORNER_SQUIRCLE = TRACK_HEIGHT / 2;

    /* ── 粒子墙参数：逐项沿用初始定稿 ────────────────── */
    /** 行数。定稿是 30px 轨道 / CELL 5 = 6 行，6 行严丝合缝铺满轨道。 */
    var ROWS = 6;
    /** 横向格子边长 = 轨道高度 / 行数，保证 6 行严丝合缝铺满轨道。 */
    var CELL = TRACK_HEIGHT / ROWS;
    /**
     * 位移场指数 `amp = pow((d - D0) / (1 - D0), p)`。
     * 定稿是 2.2，但那个幂让刚出静止区的方块位移不到 1px，"看起来静止"的一段
     * 会一路撑到轨道右侧 12% 左右，和设定的 2% 对不上。
     * 改成线性（1.0）：一出静止区就立刻有肉眼可见的位移，
     * 视觉静止区收敛到 1.3%–2.4%，与 2% 的设置一致。
     */
    var AMP_POWER = 1.0;
    /**
     * 静止区：`d = 1 - gx/w` 落在这段里就是贴网格的死墙。
     * 取 0.02，不是定稿的 0.10 —— 0.10 是**几何**上的十分之一，但刚出静止区的格子
     * `amp` 只有零点零几、位移不到一个格子，加上淡入那几帧几乎透明，眼睛看到的静止区
     * 会一路撑到三分之一。压到 0.02、位移系数提到 0.42，"看起来静止"的那段
     * 收敛到轨道右侧的十分之一左右。
     */
    var STILL_ZONE = 0.02;
    /** 定稿 `if (drift > gx + CELL*3) drift = gx + CELL*3` 的硬封顶，方块不越左边界。 */
    var MAX_DRIFT_CELLS = 3;
    /** 定稿 `drift = amp * w * 0.35`：漂移量占**填充宽度**的比例。
     *  提到 0.40：静止区边上那几格要一出来就有肉眼可见的位移，否则"墙"的边界
     *  永远比参数里的比例宽一大截。 */
    var DRIFT_SPAN = 0.42;
    /* ── 松手吸附 ──────────────────────────────────────────────────
       滑块从松手位置滑到目标档用一条**临界阻尼**曲线，而不是 CSS 过渡：
       CSS 过渡的初速恒为 0，指针还在动的时候松手会明显"顿"一下；
       而之前 `data-snapping` 又把 transition 关掉，等于瞬移。两者都生硬。
       闭式解 x(t) = to + (A + B·t)·e^(−ωt)，A = from − to、B = v0 + ωA：
       初速 v0 直接接住松手前的指针速度，所以"滑一下松手"是一条顺的延长线。 */
    var SETTLE_OMEGA = 20;      /* 1/s，20 ≈ 0.28s 基本落位，比原来的 22 稍慢一点，回弹不再"一把收死" */
    /* 拖动形变：跟手用指数追随，松手回弹用二阶弹簧。
       原来回弹只是把每帧 lerp 从 0.34 降到 0.18，既没有时间基准，也没有惯性；
       松手那一帧会突然变慢，尾巴能拖到 0.6s。改成欠阻尼弹簧，
       约 0.35–0.5s 收敛，并保留一次可见的回弹；ω 和 ζ 都往下调，
       让回缩先"松"一下，而不是从拉伸直接一把收平。 */
    var DEFORM_FOLLOW = 28;
    var DEFORM_OMEGA = 18;
    var DEFORM_ZETA = 0.55;
    /** 判定"点击"还是"拖动"的横向阈值（px）：小于它抬起就算点击。 */
    var TAP_SLOP = 5;
    /**
     * 实心滑块收口向左让出的安全距离（px）。
     *
     * 填充/粒子的竖切原本切在滑块圆心。静止时白色旋钮能盖住，但拖动形变时
     * 旋钮会 scale（轨道另有轻微 skew），右上 / 右下角比填充的竖切口更早收进去，填充的
     * 顶边 / 底边就会在旋钮右侧露出两小截蓝线。把切口往左退 8px，切口永远
     * 藏在旋钮本体下面。细棒比带高窄，切口直接贴左缘，见 `syncTail` 的单独处理。
     */
    var TAIL_CUT_GUARD = 8;
    /* 点击 / 键盘换档的视觉落位时间：对话界面保持原来的 300ms；
       预览卡原来为了早一点改字压到 240ms，但 240ms 落在 `.dem-knob` 的
       `.3s` 过渡中段，字符先跳、滑块还在走，看起来像"点完又弹一下"。
       预览单独回到 300ms，等滑块真正收口再切字；对话轨道不读这个值。 */
    var CLICK_LAND_MS = 300;
    var PREVIEW_LAND_MS = 300;
    /** 视觉提交后再让出至少两帧，确保文字 / 描边已经 paint，再进宿主桥。 */
    var SILENT_COMMIT_GUARD_MS = 34;
    /* ── 飞沫越界（「粒子越界 = 开」时生效）─────────────────────────────
       效果 = 一部分方块脱离轨道、向外飞散并缩小淡出，越往左逃得越多。
       这几个数按定稿 D 版（飞沫）定，改之前先看 README 第 3 条。 */
    /** 右侧死区（占填充宽度的比例）：这一段是严丝合缝的墙，一格都不飞。 */
    var SCATTER_DEAD = 0.10;
    /** 逃逸比例 = FLOOR + GAIN × sc；sc 在死区右端是 0、最左端是 1。 */
    var SCATTER_FLOOR = 0.03;
    var SCATTER_GAIN = 0.72;
    /** 逃逸距离里"年龄"的占比：0.45 = 刚起飞的也在 45% 处，不会挤在轨道边上。 */
    var SCATTER_AGE_MIN = 0.45;
    /** 逃逸距离（单位：轨道高）。真机上再乘面板里的「越界幅度」：
        `1.0×` = 最远处飞出约一个轨道高（30px）。 */
    var SCATTER_REACH = 1.0;
    /** 飞得最远时缩到 0.5 倍：飞沫靠"变小"表达纵深，不靠拉伸。 */
    var SCATTER_SHRINK = 0.5;
    /**
     * 定稿 `speedBase = 0.0022 + lv * 0.040` 是 60fps 下每帧的 life 增量。
     * 这里换算成 **life/秒**（×60），运行时只乘真实 `dt` 秒；不再按帧计数，
     * 60/120/165Hz 都是同一套时间轴。
     */
    var SPEED_BASE = 0.132;
    /** `lv` 已归一化到 0–1；每 1.0 档位增加 2.4 life/s。 */
    var SPEED_PER_LEVEL = 2.4;
    /** 定稿里 burstPower 每 60fps 帧衰减 0.05；换算成每秒衰减 3.0。 */
    var BURST_DECAY_PER_SEC = 3.0;
    /** 淡出陡度 `op = 1 - fadeAmt * life^2.4`。 */
    var FADE_POWER = 2.4;
    /** 定稿 `if (life < 0.09) op *= life/0.09` 的重生淡入。 */
    var FADE_IN_SPAN = 0.09;

    /* ── 主题：所有颜色都锚在 DSH 真实存在的别名令牌上 ──────────────────
     * 下面每个令牌都在 `D:\DSH\resources\app.asar` 里查到了成对定义，
     * 浅色主题 / 深色主题各一套（例如 `--dsw-alias-card-fill` 浅色是
     * `--dsw-static-neutral-50` 近白、深色是 `--dsw-static-neutral-850` 深灰）：
     *   --dsw-alias-bg-base          底色：浅色 bluish-00 白 / 深色 bluish-950 近黑
     *   --dsw-alias-card-fill        卡片填充：浅色 neutral-50 / 深色 neutral-850
     *   --dsw-alias-border-l1        一级描边：浅色 rgba(0,0,0,.04) / 深色 rgba(255,255,255,.06)
     *   --dsw-alias-label-primary    主文字：浅色 bluish-1000 / 深色 bluish-50
     *   --dsw-alias-interactive-bg-hover  悬停：浅色 rgba(38,49,72,.06) / 深色 rgba(255,255,255,.08)
     *
     * **配色边界**：只有「背景板」跟随 DSH，滑轨自身不跟。
     *   · 背景板 —— 包住轨道的那块面板由 DSH 官方画，底色是 `--dsw-alias-card-fill`
     *     （浅色 neutral-50 近白 / 深色 neutral-850 深灰）。插件侧一个不透明底色
     *     都不设，所以深色主题下那块面板自动变深，浅色主题下自动变白。
     *   · 滑轨、粒子、旋钮 —— **固定用定稿那套蓝白**。跟着主题走就等于换了一套
     *     视觉：深色主题下整条轨道会被压暗、旋钮会变成一个黑洞，那不是定稿。
     *   · 只有中性的东西（轨道凹槽、刻度点）才吃 `--dsw-alias-*` 令牌。
     * ------------------------------------------------------------------ */
    /** 强调色由设置项决定，取色一律从当前强调色派生（填充色阶走 `paletteOf()` 混白 +
     *  浅端色相漂移，霓虹 / 编排走 `accentRolesOf()` 的四角色色），
     *  因此这里不保存任何写死的色阶常量。默认 #4A84FF 例外：一律走定稿字面值。 */

    /* ── 宿主写入窗口 ────────────────────────────────────────────────── */
    var COMMIT_DEADLINE_MS = 10000;
    var RETRY_DELAYS = [60, 240, 540, 960, 1500, 3000, 3000];

    /* ═════════════════════ 自定义版式（插件详情页里那块配置）═════════════════════
     *
     * 这块面板挂在 `plugins.bundle.config` 上，key 就是包名，所以它只会出现在
     * 「插件 → dsh-effort-mosaic → 详情」这一个页面的描述下方。
     *
     * 默认值 = 定稿值。**不改任何一项时，渲染结果与定稿逐像素一致** ——
     * 面板只是把原本写死的几处颜色/几何提成了可调项，而不是换了一套视觉。
     *
     * 存 localStorage：DSH 的 client 跑在固定 origin 下，重开客户端仍然在。
     * 没有 localStorage（离线冒烟测试）时退化成内存态，绝不抛错。
     * ------------------------------------------------------------------ */
    var SETTINGS_KEY = "dsh-effort-mosaic:settings:v1";

    /** 形状与质感的合法取值。放在最前面：`normalizeSettings` 初始化时就要用。 */
    var SHAPES = ["circle", "disc", "rounded", "pill", "blade"];
    var FILLS = ["white", "tinted", "accent", "frosted"];
    /**
     * 轨道风格 —— 三套并存的独立视觉与动效体系：
     *   mosaic   马赛克：经典粒子墙 / 激光点阵，仅经典形态支持越界
     *   codex    霓虹：平涂强调色 + 最高档蓝紫软擦除 + 滑块火星 + 24 颗双层闪烁星尘
     *   harness  编排：DSH 超椭圆节点光链，低/中档轻晃待命，最高档切入大甩浪 + 高频波动与不定时余甩
     */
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
    function railMetaOf(style, mosaicForm) {
      if (style === "mosaic" && mosaicForm === "wave") return WAVE_META;
      return RAIL_META[style] || RAIL_META.mosaic;
    }
    /**
     * 最高档点亮样式 —— 这是**整套动效**的选择，不是强度参数：
     *   ripple  能量波：光从旋钮向左铺开 + 整条轨道外发光（定稿版）
     *   scan    扫描线：一条亮带从左向右（旋钮方向）扫过，其余压暗
     *   shatter 爆散：粒子瞬间被甩开一次，填充层过曝回弹，没有光晕铺开
     *   pulse   呼吸：整条轨道按两次呼吸节律明暗，旋钮光环跟着收放
     */
    var BURST_STYLES = ["ripple", "scan", "shatter", "pulse"];
    /** 越界的触发范围：关 / 仅最高档 / 全档位。 */
    var SCATTER_MODES = ["off", "top", "all"];
    /** 越界动画：飞沫 / 飘散 / 坠落 / 潮汐。
     *  四套的包络一样（右 1/10 不动、越左越散），差在"飞出去之后怎么动"。 */
    var SCATTER_STYLES = ["spray", "drift", "fall", "tide"];
    /** 编排波峰符号样式：关 / 默认音符 / 5 套彩色 Emoji 预设 / 自定义。 */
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
      /** 轨道风格：mosaic 马赛克粒子墙（默认，含粒子越界）/ codex 霓虹 / harness 编排节点甩浪。 */
      railStyle: "mosaic",
      /** classic 经典粒子墙 / wave 激光点阵，仅最高档播放且不越界。 */
      mosaicForm: "classic",
      /** 拖拽形变：开 = 端点外拉 / 中段纵向拖动时有弹性形变；关 = 轨道和滑块始终保持原尺寸。 */
      dragMotion: true,
      /** 液态玻璃材质：开 = 背景折射 / 上缘镜面 / 底缘厚度；关 = 扁平轨道。 */
      glassMaterial: true,
      /** 滑轨强调色：填充渐变最右端、粒子最深处、点亮光晕，三处同源。 */
      accent: "#4A84FF",
      /** 最高档字符颜色。"accent" = 跟着强调色走；"custom" = 用 tintColor。 */
      tintMode: "accent",
      tintColor: "#4A84FF",
      /** 滑块形状：circle 默认超椭圆 / disc 正圆 / rounded 圆角方 / pill 胶囊 / blade 细棒。 */
      knobShape: "circle",
      /** 滑块直径（px）：30 / 34。30 = 轨道高，是定稿原值；34 是"珠子比管子大"。
          下限即轨道高，旧配置里更小的尺寸会被夹回 30。 */
      knobSize: 30,
      /** 滑块质感：white 白瓷（定稿）/ tinted 染色玻璃 / accent 强调色珠 / frosted 磨砂。 */
      knobFill: "white",
      /** 点亮强度倍率：0.4 – 1.8。1 = 定稿原值。 */
      burstIntensity: 1,
      /** 点亮衰减速度倍率：0.6 – 1.4。1 = 定稿原值，越大越短促。 */
      burstSpeed: 1,
      /** 最高档点亮样式（整套动效）：ripple / scan / shatter / pulse。 */
      burstStyle: "ripple",
      /** 粒子越界：off 关 / top 仅最高档（默认）/ all 全档位。
       *  只在开的时候有"右侧 1/10 静墙、越往左逃得越多"那套扩散。 */
      scatterMode: "top",
      /** 越界幅度倍率：0.4 – 2.4。1.0× ≈ 一个轨道高（30px）的逃逸距离。 */
      scatterAmount: 1.6,
      /** 越界动画：spray 飞沫 / drift 飘散 / fall 坠落 / tide 潮汐。 */
      scatterStyle: "spray",
      /** 编排专属：波峰符号。harnessNotes 保留作旧配置兼容；实际样式由 harnessNoteStyle / harnessNoteCustom 决定。 */
      harnessNotes: true,
      harnessNoteStyle: "notes",
      harnessNoteCustom: "\uD83D\uDC31 \uD83D\uDC3E \uD83D\uDC99 \u2728",
    };

    /** CSS 里色阶混白的比例，照抄定稿那五段渐变推导出来的。 */
    var FILL_STOPS = [0.84, 0.674, 0.475, 0.21, 0];
    /**
     * 换强调色时，填充渐变浅端向「邻色」漂移的倍数（乘邻色色相差）。
     * 纯混白只有明度在变、色带是一条单色相的灰阶；加一点色相漂移后，
     * 浅端 → 强调色这一段才有了方向感。末档是强调色本身，漂移为 0。
     */
    var FILL_DRIFT = [0.28, 0.18, 0.08, 0, 0];

    /**
     * 定稿那五段渐变的原值，以及由它反推出来的粒子两端色。
     * **默认强调色下直接返回这一组**：混白公式在个别通道上会差 1–4 个色阶
     * （比如高光该是 241,247,255，按比例混出来是 242,246,255），
     * 而「不改设置时与定稿一模一样」是硬约束，所以默认走字面值，只有换了
     * 强调色才走派生。 */
    var DESIGNER_STOPS = ["#E2ECFE", "#C4D8FD", "#A0BCFB", "#7097F9", "#4A84FF"];
    var DESIGNER_LEFT = [226, 236, 254];
    var DESIGNER_RIGHT = [74, 132, 255];
    var DESIGNER_HIGHLIGHT = [241, 247, 255];

    /** 霓虹原版粒子用的伪随机：同一个 index 永远得到同一个值，重渲染不会跳。 */
    function codexRand(a, t) {
      var r = 43758.5453 * Math.sin((a + 1) * 12.9898 + 78.233 * t);
      return r - Math.floor(r);
    }

    /* 霓虹的双层视差星尘（16 颗远景针尖微星 + 8 颗前景光晕亮星）与滑块火星均为静态参数，
       模块加载时建一次，避免拖动或重渲染时反复创建节点与 style 对象。 */
    var CODEX_DUST = (function () {
      var out = [];
      for (var i = 0; i < 16; i += 1) {
        var microDur = 3.6 + 2.4 * codexRand(i, 7);
        out.push(React.createElement("i", {
          key: "m" + i,
          className: "dem-codex-star--micro",
          style: {
            "--y": (14 + 72 * codexRand(i, 23)).toFixed(1) + "%",
            "--sz": (0.85 + 0.50 * codexRand(i, 12)).toFixed(2) + "px",
            "--dur": microDur.toFixed(2) + "s",
            "--delay": (-microDur * codexRand(i, 5)).toFixed(2) + "s",
            "--tw": (2.0 + 2.2 * codexRand(i, 11)).toFixed(2) + "s",
            "--td": (-3.0 * codexRand(i, 13)).toFixed(2) + "s",
          },
        }));
      }
      for (var j = 0; j < 8; j += 1) {
        var sparkDur = 2.3 + 1.6 * codexRand(j + 40, 7);
        out.push(React.createElement("i", {
          key: "s" + j,
          className: "dem-codex-star--spark",
          style: {
            "--y": (18 + 64 * codexRand(j + 40, 23)).toFixed(1) + "%",
            "--sz": (1.35 + 0.55 * codexRand(j + 40, 12)).toFixed(2) + "px",
            "--dur": sparkDur.toFixed(2) + "s",
            "--delay": (-sparkDur * codexRand(j + 40, 5)).toFixed(2) + "s",
            "--tw": (1.7 + 1.6 * codexRand(j + 40, 11)).toFixed(2) + "s",
            "--td": (-2.5 * codexRand(j + 40, 13)).toFixed(2) + "s",
          },
        }));
      }
      return out;
    })();

    var CODEX_SPARKS = (function () {
      var out = [];
      for (var i = 0; i < 18; i += 1) {
        out.push(React.createElement("i", {
          key: "f" + i,
          style: {
            "--a": (i / 18 * 360 - 90 + (codexRand(i, 31) - 0.5) * 12).toFixed(1) + "deg",
            "--r": (16 + 22 * codexRand(i, 17)).toFixed(0) + "px",
            "--fd": (0.75 + 0.35 * codexRand(i, 19)).toFixed(2) + "s",
            "--d": (codexRand(i, 23) * 0.06).toFixed(3) + "s",
            "--sz": (2.8 + codexRand(i, 29) * 2.4).toFixed(1) + "px",
          },
        }));
      }
      return out;
    })();

    /* 霓虹最高档的深空基底色标与四团蓝白紫丝绸极光原色（默认 #4A84FF 精准字面值）。 */
    var NEON_STOPS = [
      [0, "#2F5BFF"], [32, "#4A42F6"], [66, "#591BF0"], [100, "#6C22F8"],
    ];
    var NEON_MESH_BASE = {
      b1: "#2A82FF", b2: "#4CA2FF",
      w1: "#CCE2FF", w2: "#A8A0FF",
      l1: "#D8B8FF", l2: "#A670FF",
      v1: "#5410F0", v2: "#7224FC",
    };
    /* 编排（Harness）深海蓝→饱和强调色→冰青实底色阶（默认 #4A84FF 精准字面值）。
       冰青端原本 #7EB8FF，在深色卡上已经接近白、整条轨道右半看着发淡，
       压到 #6AA6FA：还留着"越靠滑块越亮"的那口气，但不再是白。 */
    var HARNESS_BASE = {
      deep: "#15348A",
      mid: "#2C66EB",
      bright: "#6AA6FA",
    };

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

    /* ── 强调色的四个「角色」色 ────────────────────────────────────────────
     *
     * 霓虹四云 / 底渐变 / 编排三色都按角色取色，而不是把默认蓝紫色板整体平移：
     *
     *   main   主色  强调色自己的色相，饱和与明度拉进可读带
     *   second 邻色  主色 ±45°，方向取离「黄绿浑浊带 70°–150°」更远的一侧
     *   hi     高光  固定 L 0.90 的近白冰带，带一点邻色色相
     *   deep   深底  主色往邻色方向压暗的深底
     *
     * 旧做法只算三个数（色相差 / 饱和比例 / 明度偏移）并**原样套到每一个颜色上**：
     * 邻色永远锁死在主色 +52°，橙的邻色掉进黄绿浑浊带、变成橄榄绿；低饱和强调色下
     * 四团云被同一个比例压成一片灰；极亮 / 极暗强调色下高光与深底被夹到同一明度，
     * 层次塌成一块平色。默认色走字面值绕过了这条路，所以只有换色才暴露。
     * ------------------------------------------------------------------ */

    /** 到「黄绿浑浊带」中心 110° 的角距：越大越干净。 */
    function muddyBandDist(deg) {
      return Math.abs(((deg - 110 + 540) % 360) - 180);
    }

    /** 角色色 {h:0–360, s:0–1, l:0–1} → RGB 数组。 */
    function roleRgb(c) {
      var h = ((c.h % 360) + 360) % 360;
      return hslToRgb(h / 360, clamp01(c.s), clamp01(c.l));
    }

    /** 角色内部的明度 / 饱和夹取（越界就贴边，不回落默认值）。 */
    function roleClamp(v, lo, hi) {
      return v < lo ? lo : v > hi ? hi : v;
    }

    /* 角色只跟强调色有关，而编排画布每帧都要取一次：单条缓存即可。 */
    var rolesCache = null;

    /** 默认强调色返回 null（调用方直接走定稿字面值）。 */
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
        l: 0.90,
      };
      var deep = {
        h: h + off * 0.7,
        s: roleClamp(main.s * 0.92, 0.34, 0.95),
        l: roleClamp(main.l - 0.26, 0.20, 0.34),
      };
      rolesCache = { hex: hex, off: off, main: main, second: second, hi: hi, deep: deep };
      return rolesCache;
    }

    /** 在 HSL 里只转色相（明度 / 饱和不动）：填充浅端向邻色漂移用。 */
    function driftHueRgb(rgb, deg) {
      if (!deg) return rgb;
      var hsl = rgbToHsl(rgb);
      var nh = (hsl[0] + deg / 360) % 1;
      if (nh < 0) nh += 1;
      return hslToRgb(nh, hsl[1], hsl[2]);
    }

    /**
     * 霓虹底渐变。默认 #4A84FF 严格使用原始字面值；换色后是
     * 「主色 → 邻色」的四段同向流动，明度略微上扬，色相不再锁死在默认蓝紫。
     */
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

    /**
     * 派生四团丝绸极光云对应的 RGB 字符串：b 主色团 / w 高光冰带 /
     * l 邻色团 / v 深底团（默认 #4A84FF 精准走字面原值）。
     */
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
      out.w2 = roleRgb({ h: hi.h, s: hi.s, l: 0.84 }).join(",");
      out.l1 = roleRgb({ h: s2.h, s: s2.s, l: roleClamp(s2.l + 0.20, 0, 0.82) }).join(",");
      out.l2 = roleRgb({ h: s2.h, s: s2.s, l: roleClamp(s2.l + 0.08, 0, 0.72) }).join(",");
      out.v1 = roleRgb(dp).join(",");
      out.v2 = roleRgb({ h: dp.h, s: dp.s, l: roleClamp(dp.l + 0.10, 0, 0.52) }).join(",");
      return out;
    }

    /** 派生编排（Harness）深底 / 主控 / 高光三色 RGB（默认 #4A84FF 精准走字面原值）。 */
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

    /**
     * 霓虹点亮强度和速度真正生效的地方。
     * 之前这两项只喂给了马赛克粒子引擎（burstPower）和外层光晕，霓虹自己的
     * 四套 filter 动画写死时长/峰值，所以面板上拖了也没反应。
     * 强度 1.0 → 原设计值；速度 1.0 → 原时长，越大越快。
     */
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

    /** 把 accent 按比例混白 —— 定稿那五段渐变全部由主蓝混白得到。 */
    function mixWhite(rgb, amount) {
      return [
        rgb[0] + (255 - rgb[0]) * amount,
        rgb[1] + (255 - rgb[1]) * amount,
        rgb[2] + (255 - rgb[2]) * amount,
      ];
    }

    /**
     * 由强调色派生出整套滑轨配色。默认 accent = #4A84FF 时，
     * 这里算出来的五个色标与定稿写死的 `#e2ecfe / #c4d8fd / #a0bcfb / #7097f9 / #4a84ff` 一致。
     */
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
      /* 旧存档没有这两个键：默认开启，升级后手感 / 材质不变；只有显式 false 才关闭。 */
      out.dragMotion = src.dragMotion === false ? false : true;
      out.glassMaterial = src.glassMaterial === false ? false : true;
      out.accent = hexToRgb(src.accent) ? rgbToHex(hexToRgb(src.accent)) : DEFAULT_SETTINGS.accent;
      out.tintMode = src.tintMode === "custom" ? "custom" : "accent";
      out.tintColor = hexToRgb(src.tintColor) ? rgbToHex(hexToRgb(src.tintColor)) : DEFAULT_SETTINGS.tintColor;
      out.knobShape = SHAPES.indexOf(src.knobShape) === -1
        ? DEFAULT_SETTINGS.knobShape : src.knobShape;
      /* 兼容旧配置：范围 30–34；UI 只提供 30 / 34，旧存档或宿主写入的
         中间值按 30–34 保留，避免轨道高度和填充在旧值上溢出。 */
      out.knobSize = Math.round(clampNum(src.knobSize, 30, 34, DEFAULT_SETTINGS.knobSize));
      out.knobFill = FILLS.indexOf(src.knobFill) === -1
        ? DEFAULT_SETTINGS.knobFill : src.knobFill;
      out.burstIntensity = clampNum(src.burstIntensity, 0.4, 1.8, DEFAULT_SETTINGS.burstIntensity);
      out.burstSpeed = clampNum(src.burstSpeed, 0.6, 1.4, DEFAULT_SETTINGS.burstSpeed);
      out.burstStyle = BURST_STYLES.indexOf(src.burstStyle) === -1
        ? DEFAULT_SETTINGS.burstStyle : src.burstStyle;
      /* 三态越界；缺省 = 仅最高档。 */
      out.scatterMode = SCATTER_MODES.indexOf(src.scatterMode) === -1 ? DEFAULT_SETTINGS.scatterMode : src.scatterMode;
      out.scatterAmount = clampNum(src.scatterAmount, 0.4, 2.4, DEFAULT_SETTINGS.scatterAmount);
      out.scatterStyle = SCATTER_STYLES.indexOf(src.scatterStyle) === -1 ? "spray" : src.scatterStyle;
      /* 编排波峰符号：兼容旧存档的 harnessNotes 布尔值（false → off，缺省 → notes）。 */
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

    /**
     * 滑块宽度 = 高度 × 该形状的宽高比。
     * 默认是**正方形**的超椭圆（宽 = 高，圆角顶满 50%，由 corner-shape 收肩）；
     * 正圆是 50% 正圆；胶囊横向拉长；细棒收窄。
     * 几何公式一律按**宽度**算，所以这些形状下 `(100% - 宽度)` 才是真正可滑动的行程。
     */
    function knobWidthOf(snap) {
      var size = snap.knobSize;
      /* 默认档 = 正方形：宽高都取 knobSize，圆角顶满 50%，再交给
         `corner-shape: superellipse(1.5)` 把四角收成超椭圆肩线。 */
      if (snap.knobShape === "pill") return size * 1.6;
      if (snap.knobShape === "blade") return size * 0.42;
      return size;
    }

    /**
     * 非整圆形状的本地圆角，单位 px；正圆 / 胶囊 / 细棒返回 null，取整圆半径。
     * 默认「超椭圆」是正方形、半径 0.5 直径，再由 `corner-shape` 决定肩线；
     * 「方」收到 0.06，只剩一点圆角，和默认不再像同一个形状。
     */
    function knobCornerOf(snap) {
      /* 默认是超椭圆，不是普通圆角矩形：半径顶满 50%，四角由
         `corner-shape: superellipse(1.5)` 收成连续肩线。
         「方」再收到 0.06，几乎只在角上留一点圆；「圆形」由独立的 50% CSS 规则锁死。 */
      if (snap.knobShape === "circle") return Math.round(snap.knobSize * 0.5);
      if (snap.knobShape === "rounded") return Math.round(snap.knobSize * 0.06);
      return null;
    }

    /**
     * 滑块描边宽度：所有旋钮统一 1px 细描边。
     * 「滑块内缘」和「收口半径」都要减它 —— 填充与粒子墙必须止于内缘，
     * 否则会顶到那圈半透明外边上，看起来就是轨道从滑块里穿出去。
     */
    var KNOB_BORDER_WIDTH = 1;

    /** 圆角：默认超椭圆 / 方 取各自的本地圆角；正圆 / 胶囊 / 细棒吃满高度。 */
    function knobRadiusOf(snap) {
      var corner = knobCornerOf(snap);
      return corner === null ? "999px" : corner + "px";
    }

    /**
     * 轨道圆角：按滑块自己的圆角率走，而不是所有非圆形统一 15px。
     * - 圆形（disc）保持满胶囊 999px，不动；
     * - 默认（circle）保持 15px + superellipse(1.5)，不动；
     * - 方（rounded）取滑块本体的 6% 圆角（30 / 34 两档取整后都是 2px）；
     * - 胶囊 / 细棒取滑块短边的一半（胶囊 30/2 = 15px，细棒 12.6/2 = 6.3px）。
     * 这样轨道外轮廓和滑块外轮廓是同一套曲率，切换形状时不会出现
     * “滑块很方、轨道仍然是大胶囊”的错位。
     */
    function trackRadiusOf(snap) {
      if (snap.knobShape === "disc") return "999px";
      if (snap.knobShape === "circle") return TRACK_CORNER_SQUIRCLE + "px";
      if (snap.knobShape === "rounded") return knobCornerOf(snap) + "px";
      var shortSide = Math.min(TRACK_HEIGHT, knobWidthOf(snap));
      return (Math.round(shortSide / 2 * 10) / 10) + "px";
    }

    /** 圆 / 超椭圆的填充到圆心为止，右侧竖直切齐，由滑块本体盖住接缝。 */
    function fillEndsAtCenter(snap) {
      return snap.knobShape === "disc" || snap.knobShape === "circle";
    }

    /**
     * 填充 / 粒子墙的右端圆角。
     *
     * 必须取**滑块外缘的半径**，不能取内缘（外缘减描边）：
     * 填充在最高档会铺到滑块右缘，若填充的圆角比滑块小 1px，滑块的
     * 右上 / 右下圆角外侧就会露出两个 1px 的橙色直角——就是"色轨直角"。
     */
    function fillTailRadiusOf(snap) {
      var knobW = knobWidthOf(snap);
      var corner = knobCornerOf(snap);
      var outer = corner === null ? Math.min(knobW, snap.knobSize) / 2 : corner;
      return Math.max(0, outer);
    }

    /**
     * 轨道**可见带**的高度（填充层 / 粒子层 / 轨道凹槽都用它）。
     *
     * 取"轨道高"和"滑块高"的较小值：滑块比轨道大（34px）时保持 30px，
     * 那是"珠子比管子大"，管子不该跟着撑大；等于轨道高时三者齐平。
     * 目前只有 30 / 34 两档，这个值恒为 30 —— 保留通用写法是为了让
     * 填充与粒子层永远不越过凹槽轮廓。
     */
    function bandHeightOf(snap) {
      return Math.min(TRACK_HEIGHT, snap.knobSize);
    }

    /**
     * 旋钮描边颜色。
     *
     * 白瓷（white）必须是**中性**的：它只是白球边缘的一圈收口，不该跟着强调色走。
     * 以前取 `pal.stops[0]`，默认蓝强调色下是浅蓝、看不出问题；换成红/橙强调色，
     * 这圈就变成浅橙红，贴着白球边缘，看起来就像轨道颜色从滑块边缘渗出来。
     * 染色 / 强调色珠 / 磨砂的描边仍按各自色阶走 —— 那是刻意的同色质感。
     */
    function knobRingOf(snap, pal) {
      if (snap.knobFill === "accent") return pal.stops[3];
      if (snap.knobFill === "tinted") return pal.stops[2];
      if (snap.knobFill === "frosted") return "#c3cad6";
      return "#dde3ec";
    }

    /**
     * 四种质感的背景。都用一层竖向渐变 + 一层内高光把"球"撑起来 ——
     * 纯平涂的圆片在深色卡片上就是一颗塑料贴纸，没有体积感。
     */
    function knobSurfaceOf(snap, pal) {
      var a = pal.accent;
      if (snap.knobFill === "accent") {
        /* 强调色珠：从浅蓝压到强调色再到深一档，整颗是"实心玻璃珠"，
           和只染了淡淡一层色的 tinted 拉开明度差。 */
        return "linear-gradient(180deg," + pal.stops[1] + " 0%,"
          + a + " 52%,"
          + pal.stops[3] + " 100%)";
      }
      if (snap.knobFill === "tinted") {
        /* 染色：整颗铺满中段蓝，不是只在下缘带一点色。 */
        return "linear-gradient(180deg," + pal.stops[0] + " 0%,"
          + pal.stops[1] + " 40%,"
          + pal.stops[2] + " 100%)";
      }
      if (snap.knobFill === "frosted") {
        /* 磨砂是"哑光灰白"，不是又一颗白球：中灰底 + 很少的蓝调，
           和纯白球放在一起能一眼分出冷暖和明度。 */
        return "linear-gradient(180deg,#f1f3f7 0%,#dfe4ec 52%,#cbd2dd 100%)";
      }
      /* 白瓷：定稿本来就是纯白，保留略微的下沉渐变让边缘不发飘。 */
      return "linear-gradient(180deg,#ffffff 0%,#ffffff 58%,#f2f6ff 100%)";
    }

    /** 内高光 + 内阴影的强度：白瓷最亮，染色玻璃次之，强调色珠最弱（避免整颗发光）。 */
    function knobSheenOf(snap) {
      if (snap.knobFill === "accent") return "inset 0 1px 1px rgba(255,255,255,.55),inset 0 -2px 4px rgba(12,24,60,.22)";
      /* 磨砂：高光要摊开、要软，锐利的一条亮线会立刻变回玻璃。 */
      if (snap.knobFill === "frosted") return "inset 0 1px 3px rgba(255,255,255,.99),inset 0 -8px 12px rgba(148,166,196,.20)";
      return "inset 0 1px 1px rgba(255,255,255,.95),inset 0 -2px 3px rgba(20,40,90,.10)";
    }

    var settings = normalizeSettings(null);
    /** 当前强调色派生出的整套滑轨配色（粒子色阶用它，每帧都在读）。 */
    var palette = paletteOf(settings.accent);
    /**
     * 配色版本号。方块背景只在"走过一整格"时才重写，所以换强调色后静止墙
     * 会一直保留旧颜色（橙色轨道里躺着一片蓝方块）。tick 里比对版本号，
     * 一换色就把所有格子的底色重刷一遍。
     */
    var paletteVersion = 0;
    var settingsListeners = new Set();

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
      } catch (err) {
        /* 隐私模式 / 配额满：内存态继续生效，不打断用户 */
      }
    }

    /* ── 宿主设置通道（跨上下文）──────────────────────────────────────
     *
     * 对话里的轨道和「插件详情页」里的配置面板不是同一个运行时上下文：它们连
     * localStorage 都不共享。面板把 `knobShape: "disc"` 写进自己那份存储，轨道那边
     * 读到的还是空，于是永远按「默认」渲染 —— 表现为“面板选了圆形，滑块还是圆角矩形”，
     * 重启也不会变。
     *
     * 两边唯一共同能够到的就是宿主进程，所以设置以宿主那份内存 + 一条很小的 HTTP 路由
     * 作为共同事实（`lib/index.js` 注册 /effort-mosaic/settings）：
     *   · 面板改设置 → POST 补丁，宿主按自己的白名单合并；
     *   · 轨道每次挂载 / 读取前 GET 一次，拿到就立刻按新形状画。
     *
     * 客户端不维护字段白名单：补丁交给宿主过滤，字段增删只改 `lib/index.js` 一处。
     * 路由不可用（离线、精简 profile、宿主没这条路由）时整段静默失败，退回 localStorage。
     */
    var HOST_SETTINGS_URL = "/effort-mosaic/settings";
    var hostPullSeq = 0;
    var lastHostPullAt = 0;

    /** 把宿主那份设置合并进来（异步、失败静默）。force=true 跳过节流。 */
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
              /* 宿主那份还是空的（本次启动后第一个来问的上下文）。
                 只有**本地确实存过设置**的上下文才拿它当初值：配置面板写过盘，
                 它就是把用户选择推给宿主的那一方；从没写过盘的轨道不抢这个位置，
                 免得把默认值推上去盖掉面板里的选择。 */
              if (readStoredSettings()) pushHostSettings(settings);
              return;
            }
            var mergedHost = Object.assign({}, settings, data);
            if (data.harnessNotes === false && !Object.prototype.hasOwnProperty.call(data, "harnessNoteStyle")) {
              mergedHost.harnessNoteStyle = "off";
            }
            var next = normalizeSettings(mergedHost);
            if (JSON.stringify(next) === JSON.stringify(settings)) return;
            settings = next;
            persistSettings(settings);
            syncThemeVars();
            notifyLocalSettings();
          })
          .catch(function () { /* 路由不可用：保持本地值 */ });
      } catch (err) { /* 环境没有 fetch：忽略 */ }
    }

    /** 把一份补丁推给宿主（异步、失败静默）。 */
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
        }).catch(function () { /* 路由不可用：本地已经生效 */ });
      } catch (err) { /* 环境没有 fetch：忽略 */ }
    }

    /** 读当前生效的设置：localStorage（宿主那份由 pullHostSettings 合并进来）。 */
    function readEffectiveSettings() {
      return readStoredSettings();
    }

    /** 只通知**本实例**的订阅者；跨实例由下面的事件转发。 */
    function notifyLocalSettings() {
      var current = [];
      settingsListeners.forEach(function (fn) { current.push(fn); });
      for (var i = 0; i < current.length; i += 1) {
        try { current[i](); } catch (err) { /* 单个订阅者抛错不影响其它 */ }
      }
    }

    /** 同一页面内跨模块实例广播设置变化的事件名。 */
    var SETTINGS_EVENT = "dsh-effort-mosaic:settings";

    /**
     * 设置变了：先通知本实例，再广播给同页面的其它实例。
     *
     * 这份客户端代码在同一个页面里可能被装配不止一次（composer 槽位一条、
     * 插件详情页里的配置面板一条），每个实例都有一份自己的闭包 `settings`。
     * 只通知本实例的话，面板里改成「圆形」只会落在面板那一份里，对话里的轨道
     * 仍然按旧的「默认」渲染 —— 这正是“面板高亮着圆形，滑块还是圆角矩形”。
     */
    function notifySettings() {
      notifyLocalSettings();
      try {
        if (typeof window !== "undefined" && typeof window.dispatchEvent === "function"
          && typeof window.CustomEvent === "function") {
          window.dispatchEvent(new window.CustomEvent(SETTINGS_EVENT));
        }
      } catch (err) { /* 离线测试没有 window，忽略 */ }
    }

    /** 从落盘值重读，并把本实例的渲染状态推到最新（其它实例广播 / 其它文档写入时调用）。 */
    function reloadSettingsFromStorage() {
      settings = normalizeSettings(readEffectiveSettings());
      syncThemeVars();
      notifyLocalSettings();
    }

    /** 改一项或几项：合并 → 推给宿主 → 落盘 → 通知。返回新的整份设置。 */
    function updateSettings(patch) {
      settings = normalizeSettings(Object.assign({}, settings, patch));
      /* 推给宿主，让对话里的轨道（另一个上下文）也能读到这次改动。 */
      pushHostSettings(patch);
      persistSettings(settings);
      syncThemeVars();
      notifySettings();
      return settings;
    }

    function resetSettings() {
      /* 恢复默认：把整份默认值推给宿主，避免宿主里还留着旧的形状。 */
      settings = normalizeSettings(null);
      pushHostSettings(settings);
      persistSettings(settings);
      syncThemeVars();
      notifySettings();
      return settings;
    }

    /** 面板与轨道共用同一个订阅接口（useSyncExternalStore 要求快照身份稳定）。 */
    function subscribeSettings(listener) {
      settingsListeners.add(listener);
      return function () { settingsListeners.delete(listener); };
    }

    function getSettings() {
      return settings;
    }

    /** 最高档字符实际用的颜色：accent 模式下跟着强调色一起变。 */
    function tintColorOf(snap) {
      var s = snap || settings;
      return s.tintMode === "custom" ? s.tintColor : s.accent;
    }

    /**
     * 把派生色写到 documentElement 的 CSS 变量上。
     * 轨道 CSS 全部吃这些变量，所以改一次颜色不需要重建任何组件。
     */
    function syncThemeVars() {
      try {
        var pal = paletteOf(settings.accent);
        palette = pal;
        paletteVersion += 1;
        var root = document.documentElement;
        if (!root || !root.style || typeof root.style.setProperty !== "function") return;
        root.style.setProperty("--dem-accent", pal.accent);
        root.style.setProperty("--dem-c1", pal.stops[0]);
        root.style.setProperty("--dem-c2", pal.stops[1]);
        root.style.setProperty("--dem-c3", pal.stops[2]);
        root.style.setProperty("--dem-c4", pal.stops[3]);
        root.style.setProperty("--dem-accent-rgb", pal.rgb.join(","));
        var knobW = knobWidthOf(settings);
        root.style.setProperty("--dem-knob-size", settings.knobSize + "px");
        root.style.setProperty("--dem-knob-w", knobW + "px");
        root.style.setProperty("--dem-knob-r", (knobW / 2) + "px");
        /* 霓虹填充用 `calc(100% - inset)` 反推竖切位置。只有细棒退到左缘，
           默认 / 正圆 / 圆角方 / 胶囊都切圆心 —— 填充必须铺到滑块下方。
           实心形状再额外退 TAIL_CUT_GUARD，避免形变时旋钮角上露出填充边；
           细棒则贴左缘收口，避免色轨与细棒之间留一条暗缝。 */
        var tailInset = settings.knobShape === "blade" ? knobW - 1
          : knobW / 2 + TAIL_CUT_GUARD;
        root.style.setProperty("--dem-knob-tail-inset", tailInset + "px");
        root.style.setProperty("--dem-knob-radius", knobRadiusOf(settings));
        /* 凹槽、填充、粒子层统一用同一条可见带高度（min(轨道高, 滑块高)）。
           当前只有 30 / 34 两档，带高恒为 30px，三者与凹槽轮廓严格重合。 */
        var bandH = bandHeightOf(settings);
        root.style.setProperty("--dem-fill-h", bandH + "px");
        root.style.setProperty("--dem-band-inset", ((TRACK_HEIGHT - bandH) / 2) + "px");
        /* 填充右端圆角 = 滑块外缘半径：最高档填充铺到滑块右缘时，
           圆角比滑块小 1px 就会从右上 / 右下露出直角。 */
        var tailRadius = fillTailRadiusOf(settings);
        root.style.setProperty("--dem-fill-tail-radius", Math.max(0, tailRadius) + "px");
        root.style.setProperty("--dem-neon-gradient", neonGradientOf(settings.accent));
        var nm = neonMeshVarsOf(settings.accent);
        root.style.setProperty("--dem-neon-b1", nm.b1);
        root.style.setProperty("--dem-neon-b2", nm.b2);
        root.style.setProperty("--dem-neon-w1", nm.w1);
        root.style.setProperty("--dem-neon-w2", nm.w2);
        root.style.setProperty("--dem-neon-l1", nm.l1);
        root.style.setProperty("--dem-neon-l2", nm.l2);
        root.style.setProperty("--dem-neon-v1", nm.v1);
        root.style.setProperty("--dem-neon-v2", nm.v2);
        root.style.setProperty("--dem-neon-speed", String(clampNum(settings.burstSpeed, 0.6, 1.4, DEFAULT_SETTINGS.burstSpeed)));
        var hc = harnessColorsOf(settings.accent);
        root.style.setProperty("--dem-harness-deep", hc.deepStr);
        root.style.setProperty("--dem-harness-mid", hc.midStr);
        root.style.setProperty("--dem-harness-bright", hc.brightStr);
        var nb = neonBurstVarsOf(settings);
        root.style.setProperty("--dem-neon-peak-ripple", nb.ripple);
        root.style.setProperty("--dem-neon-peak-scan", nb.scan);
        root.style.setProperty("--dem-neon-peak-shatter", nb.shatter);
        root.style.setProperty("--dem-neon-peak-pulse", nb.pulse);
        root.style.setProperty("--dem-neon-dur-ripple", nb.durRipple);
        root.style.setProperty("--dem-neon-dur-scan", nb.durScan);
        root.style.setProperty("--dem-neon-dur-shatter", nb.durShatter);
        root.style.setProperty("--dem-neon-dur-pulse", nb.durPulse);
        root.style.setProperty("--dem-knob-fill", knobSurfaceOf(settings, pal));
        root.style.setProperty("--dem-knob-sheen", knobSheenOf(settings));
        /* 描边颜色跟着质感走：白瓷=中性边、染色=浅蓝边、强调色=蓝边、磨砂=灰边，交给 inset 阴影绘制。 */
        var ringWidth = KNOB_BORDER_WIDTH + "px";
        var ringColor = knobRingOf(settings, pal);
        root.style.setProperty("--dem-knob-ring-w", ringWidth);
        root.style.setProperty("--dem-knob-ring", ringColor);
        /* 外圈护栏用同一个中性色：白瓷就是 #dde3ec，染色 / 强调色珠跟自己的描边色。 */
        root.style.setProperty("--dem-knob-guard", ringColor);
        root.style.setProperty("--dem-burst-alpha", String(0.5 * settings.burstIntensity));
        root.style.setProperty("--dem-glow-alpha", String(0.45 * settings.burstIntensity));
        /* 越界裁切区不要按“模式开启”就常驻 420px：这里只留 0，真正的裁切高度由马赛克引擎
           按当前 escAmt 与散开幅度写回各自的 .dem-track（见 createMosaicEngine）。 */
        root.style.setProperty("--dem-scatter-clip", "0px");
      } catch (err) {
        /* 变量写失败就退回 CSS 里的兜底字面值 */
      }
    }

    var ROOT_THEME_VARS = [
      "--dem-accent", "--dem-c1", "--dem-c2", "--dem-c3", "--dem-c4", "--dem-accent-rgb",
      "--dem-knob-size", "--dem-knob-w", "--dem-knob-r", "--dem-knob-tail-inset",
      "--dem-knob-radius", "--dem-fill-h", "--dem-band-inset", "--dem-fill-tail-radius",
      "--dem-neon-gradient", "--dem-neon-speed",
      "--dem-neon-b1", "--dem-neon-b2", "--dem-neon-w1", "--dem-neon-w2",
      "--dem-neon-l1", "--dem-neon-l2", "--dem-neon-v1", "--dem-neon-v2",
      "--dem-harness-deep", "--dem-harness-mid", "--dem-harness-bright",
      "--dem-neon-peak-ripple", "--dem-neon-peak-scan", "--dem-neon-peak-shatter", "--dem-neon-peak-pulse",
      "--dem-neon-dur-ripple", "--dem-neon-dur-scan", "--dem-neon-dur-shatter", "--dem-neon-dur-pulse",
      "--dem-knob-fill", "--dem-knob-sheen",
      "--dem-knob-ring-w", "--dem-knob-ring", "--dem-knob-guard",
      "--dem-burst-alpha", "--dem-glow-alpha", "--dem-scatter-clip",
    ];

    function clearThemeVars() {
      try {
        var root = typeof document !== "undefined" ? document.documentElement : null;
        if (!root || !root.style || typeof root.style.removeProperty !== "function") return;
        for (var i = 0; i < ROOT_THEME_VARS.length; i += 1) {
          root.style.removeProperty(ROOT_THEME_VARS[i]);
        }
      } catch (err) { /* 忽略 */ }
    }

    /* 初始值从磁盘恢复；拿不到就用默认（不在此处注册全局监听，交由 apply 的 ctx.effect 管理卸载）。 */
    settings = normalizeSettings(readStoredSettings());
    palette = paletteOf(settings.accent);

    /**
     * 绑定跨实例 / 跨文档 / 跨 webContents 的设置同步监听，并返回清理函数。
     * 由 `apply(ctx)` 挂进 Cordis 的 `ctx.effect`，确保 HMR 重载或禁用插件时完整回收。
     */
    function bindSettingsSync() {
      if (typeof window === "undefined" || typeof window.addEventListener !== "function") {
        return function () {};
      }
      function onLocalEvent() { reloadSettingsFromStorage(); }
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

    /* ════════════════════════════ 样式 ════════════════════════════ */

    /**
     * 收口遮罩：把「填充层 / 粒子层」的右端裁到滑块边缘，而不是一个固定半圆。
     *
     * 实心滑块（默认 / 正圆 / 圆角方 / 胶囊 / 细棒）只需要一条竖切：切在**滑块圆心**。
     * 圆心左侧的填充会铺到滑块下面，但被不透明的滑块本体盖住；圆心右侧一律不画。
     * 这样圆角方钮的左下 / 左上圆角不会再把填充露出来 —— 那圈红边就是这么来的。
     */
    var SOLID_TAIL_MASK =
      "linear-gradient(90deg,#000 0 calc(var(--dem-fill-tail-x,100%) - .5px),"
      + "rgba(0,0,0,0) calc(var(--dem-fill-tail-x,100%) + .5px))";

    /**
     * 左端收口：和整条轨道的外圆角共用同一个半径。
     *
     * 旧版把左端做成半径 = 带高一半的半圆（胶囊端帽），只适配正圆档；
     * 现在非圆形滑块的轨道改成 15px 超椭圆圆角，粒子墙也必须跟着收同样的形状，
     * 否则左上 / 左下会露出一块比轨道更圆或更方的粒子。
     *
     * 这里用「右侧竖切 + 上下两个角圆 + 左中段竖条」四层并集，得到任意半径的
     * 左圆角；正圆档有效半径仍是 15px，结果与原来的胶囊端帽一致。
     * 为什么必须有：越界模式要放开纵向裁切（方块要能飞出轨道上下边），
     * 于是 `.dem-mosaic-clip` 不能再靠 `border-radius + overflow:hidden` 裁端帽。
     * 少了这层，贴着左端的方块就从圆角区域探出去。
     *
     * 它挂在 `.dem-mosaic`（内层）而不是裁切层：两层遮罩相乘，
     * 于是左端按轨道圆角裁、右端按 TAIL_MASK 的滑块内缘裁，中间仍然上下自由。
     */
    var HEAD_CUT = "min(var(--dem-track-radius,999px),calc(var(--dem-fill-h," + TRACK_HEIGHT + "px) / 2))";
    var HEAD_MASK =
      "linear-gradient(90deg,rgba(0,0,0,0) 0 calc(" + HEAD_CUT + " - .5px),"
      + "#000 calc(" + HEAD_CUT + " + .5px)),"
      + "linear-gradient(180deg,rgba(0,0,0,0) 0 calc(" + HEAD_CUT + " - .5px),"
      + "#000 calc(" + HEAD_CUT + " + .5px) calc(100% - " + HEAD_CUT + " + .5px),"
      + "rgba(0,0,0,0) calc(100% - " + HEAD_CUT + " + .5px)),"
      + "radial-gradient(circle at " + HEAD_CUT + " " + HEAD_CUT + ","
      + "#000 calc(" + HEAD_CUT + " - 1px),rgba(0,0,0,0) " + HEAD_CUT + "),"
      + "radial-gradient(circle at " + HEAD_CUT + " calc(100% - " + HEAD_CUT + "),"
      + "#000 calc(" + HEAD_CUT + " - 1px),rgba(0,0,0,0) " + HEAD_CUT + ")";

    var CSS = [
      /* 注入进官方那一行的容器：折行到第二行并铺满整行。
         背景**必须透明** —— 这一块的底色归 DSH 官方菜单卡片
         （`--dsw-alias-card-fill`：浅色近白 / 深色 neutral-850）。
         插件若在这里自己画白底，深色主题下就会露出一条白块。
         clip-path 是 clipContainerToLayer 量到浮层之前的兜底：轨道带 2px 上外边距，
         底部多放 2px，轨道上下各留 14px，外发光不会先在底边被截断。 */
      ".dem-inline{box-sizing:border-box;flex-basis:100%;width:100%;min-width:0;background:transparent;"
        + "clip-path:inset(-12px 0 -14px 0)}",
      /* 组件返回 null / 档位从有到无时，容器里没有子节点；不要让它继续占一行高度。 */
      ".dem-inline:empty{display:none}",
      ".dem-track{--dem-track-radius:" + TRACK_CORNER_SQUIRCLE + "px;--dem-slot-bg:var(--dsw-alias-border-l1,color-mix(in srgb,var(--dsw-alias-label-primary,#0f1115) 8%,transparent));"
        + "position:relative;box-sizing:border-box;height:" + TRACK_HEIGHT + "px;margin:2px 0 0;"
        + "border-radius:var(--dem-track-radius,999px);"
        /* 轨道本体的底色 / 玻璃全部放到 `::before`，这样端点形变时**整条轨道**
           （包括空槽）一起被拉长/压扁；元素本身只留透明底和指针命中区。
           原来底色留在元素上，形变只发生在伪元素，上下拉时就会看到一条不动的深色底。 */
        + "background:transparent;"
        + "padding:var(--dem-band-inset,0px) 0;background-clip:content-box;"
        + "cursor:pointer;touch-action:none;user-select:none;-webkit-user-select:none;overflow:visible;"
        + "transition:box-shadow .5s ease}",
      /* 兜底 15px；实际轨道圆角由 React 的 trackStyle 按滑块形状写入
         `--dem-track-radius`（默认 15px、方 2px、胶囊 15px、细棒 6.3px、圆形 999px）。
         变量写在轨道本体上，`::before/::after` 与填充 / 光带都继承同一份。 */
      ".dem-track[data-knob-shape='disc']{--dem-track-radius:999px}",
      /* 玻璃壳：负责整条轨道材质和拖动形变，不参与布局。
         形变锚点由 `--dem-rail-origin-x` 指定（和色带右缘是同一个点），
         所以拖动时玻璃、色带与刻度从同一个锚点一起伸展/回弹，滑块圆心和轨道端点都不漂。 */
      ".dem-track::before{content:'';position:absolute;inset:var(--dem-band-inset,0px) 0;border-radius:inherit;"
        + "pointer-events:none;z-index:0;"
        /* 苹果式液态玻璃：透镜感来自“折射/厚度”，不是一圈均匀白边。
           底色只借环境色和一点冷调；高光集中在上缘和左端受光处，底缘用暗面收厚度。 */
        + "background:"
        + "radial-gradient(120% 200% at 100% 50%,rgba(var(--dem-accent-rgb,74,132,255),.10) 0%,"
        + "rgba(var(--dem-accent-rgb,74,132,255),0) 56%),"
        + "linear-gradient(180deg,rgba(255,255,255,.035) 0%,rgba(255,255,255,.008) 24%,"
        + "rgba(8,14,26,.02) 70%,rgba(255,255,255,.018) 100%),"
        + "color-mix(in srgb,var(--dem-slot-bg) 52%,transparent);"
        /* 去掉上沿硬白发丝线，仅保留底部柔和内收与外部落影，保持干净无边线的通透玻璃体。 */
        + "box-shadow:inset 0 -5px 9px -7px rgba(8,14,26,.10),"
        + "0 6px 16px rgba(8,14,26,.14),0 1px 3px rgba(8,14,26,.08);"
        + "backdrop-filter:blur(22px) saturate(1.65) brightness(1.02);"
        + "-webkit-backdrop-filter:blur(22px) saturate(1.65) brightness(1.02);"
        + "transform-origin:var(--dem-rail-origin-x,var(--dem-rail-base-origin,50%)) 50%;"
        + "transform:translate3d(0,var(--dem-rail-ty,0px),0) scaleX(var(--dem-rail-sx,1)) scaleY(var(--dem-rail-sy,1))"
        + " skewX(var(--dem-rail-skew,0deg)) skewY(var(--dem-rail-skew-y,0deg));"
        + "will-change:transform;"
        + "transition:box-shadow .42s ease}",
      ".dem-track[data-dragging='1']::before{transition:box-shadow .2s ease}",
      /* 液态玻璃罩：压在色带和粒子上方、旋钮下方。
         只留左上受光处一枚柔和镜面弧与最高档外发光（去掉上下发丝白线与白条）；
         基础态两层透明 shadow 比点亮态更宽更散，退场时先向外撑开再柔缓淡出。 */
      ".dem-track::after{content:'';position:absolute;inset:var(--dem-band-inset,0px) 0;border-radius:inherit;"
        + "pointer-events:none;z-index:2;"
        + "background:"
        + "radial-gradient(26% 165% at 10% -52%,rgba(255,255,255,.14) 0%,"
        + "rgba(255,255,255,.035) 42%,rgba(255,255,255,0) 72%);"
        + "box-shadow:0 0 0 4px rgba(var(--dem-accent-rgb,74,132,255),0),"
        + "0 0 28px 6px rgba(var(--dem-accent-rgb,74,132,255),0);"
        + "opacity:1;"
        + "transition:box-shadow 2.2s cubic-bezier(.4,0,.2,1);"
        + "transform:translate3d(0,var(--dem-rail-ty,0px),0) scaleX(var(--dem-rail-sx,1)) scaleY(var(--dem-rail-sy,1))"
        + " skewX(var(--dem-rail-skew,0deg)) skewY(var(--dem-rail-skew-y,0deg));"
        + "transform-origin:var(--dem-rail-origin-x,var(--dem-rail-base-origin,50%)) 50%;"
        + "will-change:transform,box-shadow}",
      /* 玻璃材质关闭：去掉折射、镜面、厚度与染色，只留一块扁平轨道。
         只清掉静态材质；最高档的 accent 外发光挂在本伪元素上，不受影响。 */
      ".dem-track[data-glass='0']::before{background:"
        + "color-mix(in srgb,var(--dem-slot-bg) 58%,var(--dsw-alias-card-fill,#141922));"
        + "box-shadow:inset 0 0 0 1px var(--dsw-alias-border-l1,rgba(255,255,255,.10)),"
        + "0 1px 2px rgba(8,14,26,.10);"
        + "backdrop-filter:none;-webkit-backdrop-filter:none}",
      ".dem-track[data-glass='0']::after{background:none}",
      ".dem-track[data-glass='0'] .dem-fill::after{display:none}",
      ".dem-track:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,#4a84ff);outline-offset:2px}",
      /* 色带/粒子统一形变的外壳：只裁横向，纵向放行。
         色带围绕右缘缩放时左端会向外扩；左侧按轨道宽留 10%（最大形变 7%），
         不管菜单多宽都不会先被裁掉。右侧贴住滑块，不额外裁掉收口。 */
      ".dem-fill-clip{position:absolute;left:0;top:var(--dem-band-inset,0px);width:100%;height:var(--dem-fill-h," + TRACK_HEIGHT + "px);"
        + "pointer-events:none;z-index:1;clip-path:inset(-18px 0 -18px -10%)}",
      /* 填充层：粒子墙的彩色底，右端随旋钮一起长。
         定稿是「渐变 + 两层细密像素格纹」——格纹不能省，少了那两层底纹整条
         轨道会变成一块光滑渐变，跟定稿的像素质地完全不是一回事。
         五个色标全部由强调色混白派生（`syncThemeVars` 写入），括号里是定稿原值兜底。 */
      /* 右端不再是"固定半圆"：交给 TAIL_MASK 按滑块内缘裁（见上面的说明）。
         这里仍保留右端圆角，只是半径跟着滑块走 —— 遮罩没生效时（变量缺失）也能少露一截。 */
      ".dem-fill{position:absolute;left:0;top:50%;height:var(--dem-fill-h,30px);"
        /* 填充的收口按**自身宽度**反推，不依赖 track 上由 rAF 写入的像素值：
           首帧 / 重渲染 / 粒子墙还没跑起来时也不会退化成 100% 露出右缘色线。
           inset 已含实心滑块的 TAIL_CUT_GUARD，切在滑块圆心左侧 8px；
           细棒则贴左缘收口，不留暗缝。track 上的同名变量只给粒子裁切层用。 */
        + "--dem-fill-tail-x:calc(100% - var(--dem-knob-tail-inset,15px));"
        + "transform:translate3d(0,calc(-50% + var(--dem-rail-ty,0px)),0) scaleX(var(--dem-rail-sx,1)) scaleY(var(--dem-fill-sy,1))"
        + " skewX(var(--dem-rail-skew,0deg)) skewY(var(--dem-rail-skew-y,0deg));"
        + "transform-origin:var(--dem-rail-origin-x,var(--dem-rail-base-origin,100%)) 50%;"
        + "border-radius:var(--dem-track-radius,999px) var(--dem-fill-tail-radius,15px)"
        + " var(--dem-fill-tail-radius,15px) var(--dem-track-radius,999px);"
        + "overflow:hidden;pointer-events:none;"
        /* 宽度也带一条过渡：外部写回档位（换模型代、设置面板改形状）时填充和滑块一起走。
           拖动 / 吸附期间这条会被下面两条规则关掉，那两段是逐帧写死的。 */
        + "transition:width .3s cubic-bezier(.22,1,.36,1);"
        + "-webkit-mask-image:" + SOLID_TAIL_MASK + ";"
        + "mask-image:" + SOLID_TAIL_MASK + ";"
        + "background:"
        + "repeating-linear-gradient(90deg,rgba(255,255,255,.20) 0 .6px,transparent .6px 5px),"
        + "repeating-linear-gradient(180deg,rgba(20,50,110,.13) 0 .6px,transparent .6px 5px),"
        + "linear-gradient(90deg,var(--dem-c1,#e2ecfe) 0%,var(--dem-c2,#c4d8fd) 26%,var(--dem-c3,#a0bcfb) 58%,var(--dem-c4,#7097f9) 86%,var(--dem-accent,#4a84ff) 100%)}",
      /* 色带内层只留柔和的底部内收阴影，去掉上下白边线与斜条反光。 */
      ".dem-fill::after{content:'';position:absolute;inset:0;border-radius:inherit;pointer-events:none;"
        + "background:none;"
        + "box-shadow:inset 0 -6px 10px -8px rgba(8,20,48,.22);"
        + "opacity:.72}",
      /* 左端融合层：定稿 `.fill` 带 `mask-image: linear-gradient(90deg,transparent 0%,#000 16%)`，
         最左 1/6 是从轨道底色里"长"出来的，所以定稿的浅色头一点也不刺眼。
         这里不能照抄那条 mask —— DSH 深色卡上 transparent 会挖出深灰缺口（轨道最左像空了一块）。
         改成一枚覆盖层：从**轨道底色本身**（--dem-slot-bg，与 .dem-track 的 background 同源）
         渐隐到透明，宽度占填充的 16%。浅色主题下等效定稿的 16% 淡入，
         深色主题下是"深色渐入浅蓝"，既没有硬缺口，也不会一上来就铺满纯白。 */
      ".dem-fill-fade{position:absolute;left:0;top:0;bottom:0;width:16%;pointer-events:none;"
        + "background:linear-gradient(90deg,var(--dem-slot-bg,rgba(150,160,175,.18)) 0%,rgba(0,0,0,0) 100%)}",
      /* 填充层的遮罩只负责右端收口，**不含左端渐隐**：定稿那条淡出是针对白底卡片调的，
         同样一条放到 DSH 的深色卡片上会变成一条深灰缺口，看着就是"轨道最左边空了一块"。
         所以渐隐只留在粒子层。 */
      /* 粒子层：独立于填充层，允许飞出轨道上下边界。
         宽度由 rAF 每帧写成"滑块真实右缘"，再用 clip-path 只裁左右、放行上下。
         **这里不能挂 mask 做左端渐隐**：mask 默认 `mask-clip:border-box`，会把
         飞出 30px 轨道的方块一起裁掉 —— 越界就永远看不见。渐隐改成逐格 opacity
         （在 tick 里按 x 算），左端看起来一样是化的。 */
      ".dem-mosaic{position:absolute;left:0;top:0;height:var(--dem-fill-h," + TRACK_HEIGHT + "px);width:0;"
        + "overflow:visible;pointer-events:none;"
        + "transform:translate3d(0,var(--dem-rail-ty,0px),0) scaleX(var(--dem-rail-sx,1)) scaleY(var(--dem-fill-sy,1))"
        + " skewX(var(--dem-rail-skew,0deg)) skewY(var(--dem-rail-skew-y,0deg));"
        + "transform-origin:var(--dem-rail-origin-x,var(--dem-rail-base-origin,100%)) 50%;"
        /* 左端按轨道当前圆角裁（见 HEAD_MASK），右端由外层裁切层的 TAIL_MASK 兜住。
           高度取 `--dem-fill-h`（= 可见带高）而不是写死 30：旋钮比轨道小时带子会变矮，
           粒子层若还是 30px 就会比凹槽顶边高出一截，外轮廓出现阶梯缺口。 */
        + "-webkit-mask-clip:no-clip;mask-clip:no-clip;"
        + "-webkit-mask-image:" + HEAD_MASK + ";mask-image:" + HEAD_MASK + ";"
        /* 右边界再由粒子层**自己**裁一刀：它的宽度就是填充宽度（= 滑块右缘），
           clip-path 相对自身，不依赖 track 上由 rAF 写入的 `--dem-fill-tail-x`。
           预览首帧、粒子墙尚未 syncTail 时也不会漏出方块；上下仍放行越界，只收右。 */
        + "clip-path:inset(calc(-1 * var(--dem-scatter-clip,0px))"
        + " var(--dem-knob-tail-inset,15px)"
        + " calc(-1 * var(--dem-scatter-clip,0px)) 0)}",
      /* 裁切层（外形 + 右端）：
         粒子层自己是个矩形，`inset()` 只有轴对齐四条边，不会跟着轨道收圆。
         这一层恒等于**可见带**，负责两件事：
           1. 挂 TAIL_MASK —— 方块与填充共用同一条收口曲线，右边界止于滑块内缘；
           2. 越界关闭时 `clip-path` 由 JS 每帧收成 `inset(0)`。
         **这里必须是 `overflow:visible`**：最高档的"越界"就是方块要飞出轨道上下边，
         设成 hidden 会把整套飞出动画裁掉（试过一版，fly 全没了）。
         上边界"齐不齐"由粒子层的盒子决定 —— 它的 `top/height` 已经和可见带对齐，
         越界关掉时方块根本不动，轮廓自然是一条直线；越界打开时锯齿是设计本身。 */
      ".dem-mosaic-clip{position:absolute;left:0;top:var(--dem-band-inset,0px);width:100%;height:var(--dem-fill-h," + TRACK_HEIGHT + "px);"
        + "pointer-events:none;overflow:visible;z-index:1;"
        /* 横向只允许形变向左侧扩展 10% 轨道宽；右侧保持收口，
           纵向额外放 8px 给拖动 scaleY 的伸展，越界动画本身仍由 `.dem-mosaic`
           自己的 clip-path 决定。 */
        + "clip-path:inset(calc(-1 * var(--dem-scatter-clip,0px) - 12px) 0 calc(-1 * var(--dem-scatter-clip,0px) - 12px) -10%);"
        /* `mask-clip:no-clip` 是关键：默认 border-box 会把越界（飞出轨道）的方块裁掉。
           设成 no-clip 之后，遮罩仍然按滑块弧线收口，但不再限制绘制范围。 */
        + "-webkit-mask-clip:no-clip;mask-clip:no-clip;"
        + "-webkit-mask-image:" + SOLID_TAIL_MASK + ";"
        + "mask-image:" + SOLID_TAIL_MASK + "}",
      /* 单格：颜色由 JS 直接写（定稿色阶），不参与任何主题混合。
         transform-origin 钉在左上角 —— 开启"越界扩散"后方块会被放大，
         如果按中心缩放，位置基准会跟着漂，整片粒子会缓慢错位。
         不再给数百个 5px 格子全员加 will-change：整面墙已在 .dem-mosaic 单合成层内，
         省去 360–800 个独立 GPU 子图层的显存与合成开销。 */
      ".dem-cell{position:absolute;left:0;top:0;transform-origin:0 0;border-radius:0}",
      /* 激光点阵只替换填充的纹理和粒子层。玻璃罩、滑块、刻度和两端遮罩仍由原轨道负责。 */
      /* 普通档沿用滑块同步的填充宽度，只有点阵层在最高档才显示。 */
      ".dem-track[data-mosaic-form='wave'] .dem-fill{background:rgba(var(--dem-accent-rgb,74,132,255),.32)}",
      /* 点亮时连同填充内阴影一起隐藏，左端直接露出轨道自身的玻璃或扁平空槽。 */
      ".dem-track[data-wave-on] .dem-fill{visibility:hidden}",
      ".dem-track[data-mosaic-form='wave']:not([data-wave-on]) .dem-mosaic-clip{visibility:hidden}",
      ".dem-wave{position:absolute;left:0;top:0;pointer-events:none;"
        + "mask-image:linear-gradient(90deg,transparent 10%,white 28%)}",
      ".dem-track[data-wave-on] .dem-marks{opacity:0;transition:opacity .53s linear}",
      /* 首次打开浮窗就在最高档：量宽首帧直接隐去刻度，避免 0.53s 渐隐把左端默认竖条与圆点闪出来。 */
      ".dem-track[data-mosaic-form='wave'][data-max='1'][data-measured='0'] .dem-marks,"
        + ".dem-track[data-wave-on][data-measured='0'] .dem-marks{opacity:0;transition:none}",
      /* 刻度容器：与轨道玻璃壳共享同一组 `--dem-rail-*` 弹性形变与锚点，
         端点横拉、纵向拉扯与弹簧回弹时所有挡位圆点与默认竖条都像蚀刻在玻璃内部一样同步跟随。 */
      ".dem-marks{position:absolute;inset:var(--dem-band-inset,0px) 0;pointer-events:none;z-index:3;"
        + "transform-origin:var(--dem-rail-origin-x,var(--dem-rail-base-origin,50%)) 50%;"
        + "transform:translate3d(0,var(--dem-rail-ty,0px),0) scaleX(var(--dem-rail-sx,1)) scaleY(var(--dem-rail-sy,1))"
        + " skewX(var(--dem-rail-skew,0deg)) skewY(var(--dem-rail-skew-y,0deg));"
        + "will-change:transform}",
      /* 刻度：严格用定稿原值 —— 圆点 #64789C、竖条 #92A4C2（蓝灰），不跟主题。
         拖动经过档位中点时给对应刻度轻度放大与提亮，提供即时过档反馈。 */
      ".dem-mark{position:absolute;top:50%;width:4px;height:4px;margin:-2px 0 0 -2px;border-radius:50%;"
        + "background:#64789C;pointer-events:none;"
        + "transition:transform .14s ease,background-color .14s ease,box-shadow .14s ease}",
      ".dem-mark--bar{width:3px;height:12px;margin:-6px 0 0 -1.5px;border-radius:1px;"
        + "background:#92A4C2}",
      ".dem-mark[data-active='1']{transform:scale(1.5);background:var(--dem-accent,#4a84ff);"
        + "box-shadow:0 0 6px rgba(var(--dem-accent-rgb,74,132,255),.55)}",
      ".dem-mark--bar[data-active='1']{transform:scaleX(1.3) scaleY(1.18)}",
      /* 旋钮：默认直径 = 轨道高度，纯白（定稿里就是白圆钮），不跟主题走。
         定稿还给了 1px #DFEAFD 描边 + 一层柔和投影，少了它圆钮会显得发飘。
         投影用中性深色而不是原来的蓝灰：霓虹轨道是整条蓝底，蓝灰影会沿着
         圆边染出一圈"轨道色渗出"的假象。尺寸 / 形状 / 填充 / 描边都提到 CSS 变量。 */
      ".dem-knob{position:absolute;top:50%;left:var(--dem-knob-x,0px);width:var(--dem-knob-w,30px);height:var(--dem-knob-size,30px);"
        + "margin:calc(var(--dem-knob-size,30px) * -0.5) 0 0 calc(var(--dem-knob-r,15px) * -1);box-sizing:border-box;z-index:4;"
        /* 位置也用 left，不用 translate：填充宽度走的是 width，两者必须同一条布局/绘制路径，
           否则旋钮在合成层先动、填充还在主线程重排，视觉上就是"色轨追不上滑块"。 */
        /* 描边交给 inset 阴影：border 是边框绘制器单独栅格化的，压在渐变填充上会留一道
           1px 浅缝（圆边抗锯齿不连续）；inset 阴影与背景同层，圆边才干净。 */
        + "border:0;"
        /* 形变时别把圆头也一起拉成椭圆。半径先按“形变后的短边一半”求视觉圆心，
           再除以各自的 scale 换算回未变换的本地坐标；transform 放大后圆头仍是圆头。
           圆角方保留自己的 10px 圆角，不会被拉成胶囊。 */
        + "--dem-knob-cap-r:min(var(--dem-knob-radius,999px),"
        + "calc(var(--dem-knob-w,30px) * var(--dem-knob-sx,1) * 0.5),"
        + "calc(var(--dem-knob-size,30px) * var(--dem-knob-sy,1) * 0.5));"
        + "border-radius:calc(var(--dem-knob-cap-r) / var(--dem-knob-sx,1))"
        + " / calc(var(--dem-knob-cap-r) / var(--dem-knob-sy,1));"
        + "background:var(--dem-knob-fill,#ffffff);"
        + "box-shadow:inset 0 0 0 var(--dem-knob-ring-w,1px) var(--dem-knob-ring,#dfeafd),"
        + "var(--dem-knob-sheen,inset 0 1px 1px rgba(255,255,255,.95)),"
        /* 外圈只留 1px 中性护栏，吸收白钮抗锯齿与填充的混色。
           不再叠第二圈 2px 浅灰：那圈在深色预览卡上会显成一圈浅色环，
           看起来像滑块外面套了光圈。 */
        + "0 0 0 1px var(--dem-knob-guard,#dde3ec),"
        + "0 2px 8px rgba(8,14,26,.18),0 1px 2px rgba(8,14,26,.10);"
        /* 拖动形变只改 transform，不动 left / margin。
           transform-origin 固定在圆心，所以无论横向拉长还是纵向压扁，滑块中心锚点都不变。
           滑块只做轴向 scale，不做 skew：圆心锚点上的 skewY 会把圆头剪成
           “左低右高”的斜片，像旋钮被扭了一下，不是软体被拉住。 */
        + "transform-origin:50% 50%;"
        + "transform:translate3d(0,var(--dem-knob-ty,0px),0) scaleX(var(--dem-knob-sx,1)) scaleY(var(--dem-knob-sy,1));"
        + "will-change:auto;"
        + "pointer-events:none;"
        /* 非拖动/非吸附时（比如模型代切换、外部写回档位）才走这条 CSS 过渡。
           吸附本身由 rAF 逐帧驱动，见 `beginSettle`；那段会临时把这条关掉。 */
        + "transition:left .3s cubic-bezier(.22,1,.36,1)}",
      /* 正圆档：直径、宽高、圆心、圆角四件事全部由 `--dem-knob-size` 直接决定，
         不再经过 `--dem-knob-w` / `--dem-knob-r`（那两个是给**非正圆形状**算宽度用的）。
         只锁 border-radius 是不够的：50% 作用在非正方形盒子上会得到一个椭圆 ——
         只要 `--dem-knob-w` 因为任何原因（切形状的那一帧、样式变量写失败）还停在上一个
         形状的宽度，例如胶囊的 48px，"圆形"就会渲染成 48×30 的横向椭圆。
         拖动形变由 `deformTo` 的 lockCircle 锁住，这里只管静态几何。 */
      ".dem-track[data-knob-shape='disc'] .dem-knob,"
        + ".dem-knob[data-knob-shape='disc']{"
        + "width:var(--dem-knob-size,30px);height:var(--dem-knob-size,30px);"
        + "margin-left:calc(var(--dem-knob-size,30px) * -0.5);"
        + "border-radius:50%!important}",
      /* 首次量宽的那一帧：width 还是 0，旋钮/填充先落在最左端；紧随其后的测量修正
         不能被当成换档过渡播出来。等这一帧画完（data-measured 翻 1）才恢复缓动。 */
      ".dem-track[data-measured='0'] .dem-knob,.dem-track[data-measured='0'] .dem-fill{transition:none}",
      /* 目录快照还没给出真实档位时，整条轨道先不显示。否则会先画在 0 档，
         等快照回来再滑到正确档位 —— 就是"每次打开浮层从最左端起步"的另一半根因。
         同时把高度收成 0：只设 opacity 会留下一块 30px 的空白占位，
         模型切换 / 索引未解析时看起来就是"轨道消失但菜单多了一块洞"。 */
      ".dem-track[data-ready='0']{opacity:0;pointer-events:none;height:0;margin-top:0;margin-bottom:0;padding-top:0;padding-bottom:0}",
      /* 拖动时旋钮与填充都关掉缓动，否则手感会黏。 */
      ".dem-track[data-dragging='1'] .dem-knob,.dem-track[data-dragging='1'] .dem-fill{transition:none}",
      /* 拖动时旋钮提到独立合成层；填充无需额外处理。 */
      /* 只在真正拖动时把旋钮提到独立合成层；点击换档走 left 过渡，
         一旦常驻 will-change，Disc 的圆形层会在目标位置先留下半透明“灰圆”占位。
         拖动本身由 rAF 每帧写 transform，提层不影响手感。 */
      ".dem-track[data-dragging='1'] .dem-knob{will-change:transform}",
      /* 吸附阶段位置由 `beginSettle` 的 rAF 逐帧写，再叠一层 CSS transition 就是双重缓动，
         滑块和填充的插值曲线不同会互相追不上 —— 这一段两边都直接跟数值走。 */
      ".dem-track[data-snapping='1'] .dem-knob,.dem-track[data-snapping='1'] .dem-fill{transition:none}",
      /* 最高档的光晕走伪元素：box-shadow 要留给轨道本体做外发光，两者共用会互相覆盖。
         进入保持快（点亮要跟手），退出不是单纯把 opacity 拉长：
         光晕一边向四周扩，一边变淡，边界先软掉再消失；比固定尺寸硬淡出更自然。
         轨道和滑块用同一条 2.2s 退场曲线，最高档收尾才是一整块光在退。
         光晕盒子与滑块等大（inset:0）：box-shadow 只画在盒子外缘，盒子外扩时滑块边缘到
         外扩边之间会空出一圈暗槽，看起来就是套在滑块外、不贴合的框；扩散量同步加 4px，外缘范围不变。 */
      ".dem-knob::after{content:'';position:absolute;inset:0;border-radius:inherit;"
        + "box-shadow:0 0 22px 11px rgba(var(--dem-accent-rgb,74,132,255),var(--dem-burst-alpha,.5));"
        + "opacity:0;transform:scale(1.06);pointer-events:none;"
        + "transition:opacity 2.2s cubic-bezier(.4,0,.2,1),"
        + "transform 2.2s cubic-bezier(.4,0,.2,1)}",
      ".dem-track[data-burst='1'] .dem-knob::after{opacity:1;transform:scale(1);"
        + "transition:opacity .16s ease-out,transform .16s ease-out}",
      /* 吸附落位的那一下缩放脉冲不再走 CSS 动画：它要发生在**吸附结束**的时刻，
         而 CSS 只能从类名变化时开始播，改档速度稍快就会和上一轮撞在一起。
         现在由 `popKnob()` 在曲线收敛后用 WAAPI 播（scale 1 → 1.014 → 1，260ms），
         每次落位都是独立的一下，不会叠。 */
      /* 能量光：从旋钮向左铺开（Ultracode burst）。固定用强调色系，两种主题下都"亮"。 */
      /* 轨道为了粒子越界必须 overflow:visible；扫描线的亮带却不能越界，
         单独套一层圆角裁切壳，只裁光带，不碰粒子。
         这个壳也要跟玻璃/色带共用同一组 rail transform：最高档点亮时
         轨道会被 scale / skew，光带如果留在这层未变换的矩形里，就会
         出现“轨道已经变形、光却还停在原矩形”的错位。 */
      ".dem-flush-clip{position:absolute;inset:var(--dem-band-inset,0px) 0;"
        + "border-radius:var(--dem-track-radius,999px);overflow:hidden;pointer-events:none;z-index:1;"
        + "transform:translate3d(0,var(--dem-rail-ty,0px),0) scaleX(var(--dem-rail-sx,1)) scaleY(var(--dem-rail-sy,1))"
        + " skewX(var(--dem-rail-skew,0deg)) skewY(var(--dem-rail-skew-y,0deg));"
        + "transform-origin:var(--dem-rail-origin-x,var(--dem-rail-base-origin,100%)) 50%;"
        + "will-change:transform}",
      ".dem-flush{position:absolute;inset:0;border-radius:var(--dem-track-radius,999px);pointer-events:none;opacity:0;"
        + "background:radial-gradient(115% 170% at 100% 50%,rgba(255,255,255,.94) 0%,"
        + "rgba(var(--dem-accent-rgb,74,132,255),.34) 26%,rgba(var(--dem-accent-rgb,74,132,255),0) 64%)}",
      /* 点亮：描边和光晕必须挂在**会跟随形变的玻璃罩**上。
         只改同一组两层外发光 shadow list 的半径与 alpha，进入 .16s 跟手，
         退出沿用基础规则的 2.2s：先保持亮度，再向外撑开并渐隐。 */
      ".dem-track[data-burst='1']::after{box-shadow:"
        + "0 0 0 1px rgba(var(--dem-accent-rgb,74,132,255),var(--dem-glow-alpha,.45)),"
        + "0 0 20px 2px rgba(var(--dem-accent-rgb,74,132,255),var(--dem-glow-alpha,.45));"
        + "transition-duration:.16s;transition-timing-function:ease-out}",
      /* ── 样式一：ripple 能量波（定稿版）—— 光从旋钮向左铺开 + 填充亮度脉冲 ── */
      ".dem-track[data-burst='1'][data-burst-style='ripple'] .dem-flush{transform-origin:100% 50%;"
        + "animation:demFlush .8s cubic-bezier(.22,1,.36,1) forwards}",
      ".dem-track[data-burst='1'][data-burst-style='ripple'] .dem-fill{animation:demGlow .75s ease-out}",
      "@keyframes demFlush{0%{opacity:0;transform:scaleX(.035)}16%{opacity:.6}64%{opacity:.3}100%{opacity:0;transform:scaleX(1)}}",
      "@keyframes demGlow{0%{filter:brightness(1) saturate(1)}26%{filter:brightness(1.25) saturate(1.12)}100%{filter:brightness(1) saturate(1)}}",
      /* ── 样式二：scan 扫描线 —— 一条亮带掠过整条轨道，露出的粒子被瞬时提亮 ── */
      ".dem-track[data-burst='1'][data-burst-style='scan'] .dem-flush{clip-path:inset(0 round var(--dem-track-radius,999px));"
        + "background:linear-gradient(90deg,transparent 0%,rgba(255,255,255,.95) 7%,"
        + "rgba(255,255,255,.45) 20%,transparent 42%);"
        + "transform-origin:100% 50%;animation:demScan .95s cubic-bezier(.2,.75,.25,1) forwards}",
      ".dem-track[data-burst='1'][data-burst-style='scan'] .dem-fill,"
        + ".dem-track[data-burst='1'][data-burst-style='scan'] .dem-wave{animation:demScanGlow .95s ease-out}",
      "@keyframes demScan{0%{opacity:0;transform:translateX(64%) scaleX(.42)}10%{opacity:1}"
        + "70%{opacity:.55}100%{opacity:0;transform:translateX(-82%) scaleX(.42)}}",
      "@keyframes demScanGlow{0%{filter:brightness(1)}34%{filter:brightness(1.18) saturate(1.08)}100%{filter:brightness(1) saturate(1)}}",
      /* ── 样式三：shatter 爆散 —— 过曝一下再回弹，没有光的铺开，靠粒子自己甩出去 ── */
      ".dem-track[data-burst='1'][data-burst-style='shatter'] .dem-fill,"
        + ".dem-track[data-burst='1'][data-burst-style='shatter'] .dem-wave{animation:demShatter .6s ease-out}",
      "@keyframes demShatter{0%{filter:brightness(1) saturate(1)}14%{filter:brightness(1.45) saturate(1.25)}"
        + "46%{filter:brightness(.96) saturate(.95)}100%{filter:brightness(1) saturate(1)}}",
      /* ── 样式四：pulse 呼吸 —— 光从滑块（右端）向左漫开，两次起伏，慢，不能喘 ── */
      ".dem-track[data-burst='1'][data-burst-style='pulse'] .dem-flush{"
        + "background:radial-gradient(125% 100% at 100% 50%,rgba(255,255,255,.88) 0%,"
        + "rgba(255,255,255,.38) 40%,transparent 80%);"
        + "transform-origin:100% 50%;animation:demPulseSweep 2.4s cubic-bezier(.4,0,.3,1) forwards}",
      ".dem-track[data-burst='1'][data-burst-style='pulse'] .dem-fill,"
        + ".dem-track[data-burst='1'][data-burst-style='pulse'] .dem-wave{animation:demPulse 2.4s ease-in-out}",
      ".dem-track[data-burst='1'][data-burst-style='pulse'] .dem-knob::after{"
        + "animation:demPulseHalo 2.4s ease-in-out forwards}",
      "@keyframes demPulseSweep{0%{opacity:0;transform:scaleX(.05)}22%{opacity:.6;transform:scaleX(.56)}"
        + "46%{opacity:.28;transform:scaleX(.84)}68%{opacity:.55;transform:scaleX(1)}"
        + "100%{opacity:0;transform:scaleX(1)}}",
      "@keyframes demPulse{0%{filter:brightness(1)}20%{filter:brightness(1.18)}38%{filter:brightness(1.01)}"
        + "60%{filter:brightness(1.12)}100%{filter:brightness(1)}}",
      "@keyframes demPulseHalo{0%{opacity:.15;transform:scale(.97)}22%{opacity:.6;transform:scale(1.03)}"
        + "38%{opacity:.22;transform:scale(.99)}68%{opacity:.5;transform:scale(1.02)}100%{opacity:.15;transform:scale(1)}}",
      /* ── 轨道风格 霓虹：蓝白紫全轨丝绸交融 + 软擦除 + 双层闪烁星尘 ─────────────
         平涂强调色轨道；最高档切入深空蓝紫基底与四团交融游走的蓝白紫丝绸极光，
         由一块 96px 软边强调色盖板向左擦开，同时在滑块脚下炸一圈火星，
         叠 24 颗双层视差闪烁星尘由右向左漂过。
         **这一套没有粒子越界** —— 越界是 mosaic 风格独有的能力。 */
      /* 霓虹填充也必须套收口遮罩：之前为了平涂蓝底把 mask 关掉，填充一直铺到
         滑块外缘，白色圆钮的抗锯齿边会和蓝底混出一条彩边；最高档还会多出 1px
         轨道外溢。这里用填充自身宽度反推圆心，CSS 过渡期间也能跟着滑块走。 */
      ".dem-track[data-rail='codex'] .dem-fill{"
        + "--dem-fill-tail-x:calc(100% - var(--dem-knob-tail-inset,var(--dem-knob-r,15px)));"
        + "border-radius:var(--dem-track-radius,999px) var(--dem-fill-tail-radius,15px)"
        + " var(--dem-fill-tail-radius,15px) var(--dem-track-radius,999px);"
        + "background:var(--dem-accent,#4a84ff)}",
      ".dem-track[data-rail='codex'] .dem-fill-fade{display:none}",
      ".dem-track[data-rail='codex'] .dem-mosaic-clip{display:none}",
      /* 霓虹的点亮：四套同名样式，但都轻一档 —— 紫渐变的亮度天花板比浅蓝低得多，
         mosaic 那组 1.55 倍的峰值放上来会直接烧成白块。这里最高 1.2，且不加饱和。 */
      "@keyframes demCodexRipple{0%{filter:brightness(1)}"
        + "30%{filter:brightness(var(--dem-neon-peak-ripple,1.1))}100%{filter:brightness(1)}}",
      "@keyframes demCodexScan{0%{filter:brightness(1)}"
        + "45%{filter:brightness(var(--dem-neon-peak-scan,1.12))}100%{filter:brightness(1)}}",
      "@keyframes demCodexShatter{0%{filter:brightness(1)}"
        + "14%{filter:brightness(var(--dem-neon-peak-shatter,1.14))}"
        + "48%{filter:brightness(.98)}100%{filter:brightness(1)}}",
      "@keyframes demCodexPulse{0%{filter:brightness(1)}20%{filter:brightness(var(--dem-neon-peak-pulse,1.1))}38%{filter:brightness(1.01)}"
        + "60%{filter:brightness(calc(1 + (var(--dem-neon-peak-pulse,1.1) - 1) * .8))}"
        + "100%{filter:brightness(1)}}",
      ".dem-track[data-rail='codex'][data-burst='1'][data-burst-style='ripple'] .dem-fill{"
        + "animation:demCodexRipple var(--dem-neon-dur-ripple,.9s) cubic-bezier(.33,.06,.36,1)}",
      ".dem-track[data-rail='codex'][data-burst='1'][data-burst-style='scan'] .dem-fill{"
        + "animation:demCodexScan var(--dem-neon-dur-scan,1s) cubic-bezier(.33,.06,.36,1)}",
      ".dem-track[data-rail='codex'][data-burst='1'][data-burst-style='shatter'] .dem-fill{"
        + "animation:demCodexShatter var(--dem-neon-dur-shatter,.8s) ease-out}",
      ".dem-track[data-rail='codex'][data-burst='1'][data-burst-style='pulse'] .dem-fill{"
        + "animation:demCodexPulse var(--dem-neon-dur-pulse,2.4s) ease-in-out}",
      ".dem-track[data-rail='codex'] .dem-codex{position:absolute;inset:0;border-radius:inherit;overflow:hidden;"
        + "pointer-events:none;opacity:0;transition:opacity .46s cubic-bezier(.4,0,.2,1) .16s}",
      ".dem-track[data-rail='codex'][data-max='1'] .dem-codex{opacity:1;"
        + "transition:opacity .34s cubic-bezier(.3,.1,.3,1) .06s}",
      /* 霓虹最高档常驻柔和紫蓝氛围光晕（不干扰 data-burst='1' 瞬时点亮，且保留同构两层 shadow 平滑退场）。
         模糊半径原本 22px 还带 2px 扩散，深色卡上会糊成一片紫雾、看上去像轨道颜色外散了；
         收成贴边的一圈薄光：模糊 14px、不扩散，灯管轮廓留着，边缘不再发毛。 */
      ".dem-track[data-rail='codex'][data-max='1']:not([data-burst='1'])::after{"
        + "box-shadow:0 0 0 1px rgba(var(--dem-neon-v1,84,16,240),.22),"
        + "0 0 14px 0 rgba(var(--dem-neon-v1,84,16,240),.24);"
        + "transition-duration:.38s;transition-timing-function:ease-out}",
      ".dem-track[data-rail='codex'] .dem-codex-grad{position:absolute;inset:0;"
        + "background:var(--dem-neon-gradient,"
        + "linear-gradient(90deg,#2F5BFF 0%,#4A42F6 32%,#591BF0 66%,#6C22F8 100%))}",
      /* 蓝白紫全轨丝绸交融极光：四团超大柔雾云（钴蓝 / 珠光冰白 / 薰衣草紫 / 深王紫）
         以非公倍数周期（8.6s / 6.6s / 10.4s / 7.8s）纯 GPU 合成游走与舒展，
         彼此渗透交融、绝不机械循环；离开最高档或减弱动效时自动暂停。 */
      ".dem-track[data-rail='codex'] .dem-codex-mesh{position:absolute;inset:-95% -42%;pointer-events:none;z-index:1;"
        + "will-change:transform,opacity;animation-play-state:paused}",
      ".dem-track[data-rail='codex'] .dem-codex-mesh--blue{"
        + "background:radial-gradient(38% 115% at 24% 52%,"
        + "rgba(var(--dem-neon-b1,42,130,255),.96) 0%,"
        + "rgba(var(--dem-neon-b2,76,162,255),.78) 38%,"
        + "rgba(var(--dem-neon-b2,76,162,255),.24) 66%,rgba(var(--dem-neon-b1,42,130,255),0) 85%);"
        + "animation:demCodexSilkBlue calc(8.6s / var(--dem-neon-speed,1)) ease-in-out infinite;"
        + "animation-play-state:paused}",
      /* 冰白这团是"丝绸高光"的主笔，但原来的 .64 / .52 叠满 33% 宽度，
         中段明度会被抬到 87% 以上 —— 看上去就是"白里透紫"的一整片，而不是蓝紫里的一道高光。
         压到 .40 / .32 / .17：高光还在，底色的蓝紫重新露出来。 */
      ".dem-track[data-rail='codex'] .dem-codex-mesh--white{"
        + "background:radial-gradient(33% 106% at 32% 48%,"
        + "rgba(232,240,255,.40) 0%,"
        + "rgba(var(--dem-neon-w1,204,226,255),.32) 28%,"
        + "rgba(var(--dem-neon-w2,168,160,255),.17) 56%,rgba(var(--dem-neon-w2,168,160,255),0) 80%);"
        + "animation:demCodexSilkWhite calc(6.6s / var(--dem-neon-speed,1)) cubic-bezier(.45,.05,.55,.95) infinite;"
        + "animation-play-state:paused}",
      /* 薰衣草紫同样偏白（#D8B8FF 明度 86%），和冰白一起把中段抬成淡紫。
         压低它的覆盖强度，让饱和的钴蓝与深王紫重新主导，紫色只作为交叠层次。 */
      ".dem-track[data-rail='codex'] .dem-codex-mesh--lavender{"
        + "background:radial-gradient(34% 102% at 56% 56%,"
        + "rgba(var(--dem-neon-l1,216,184,255),.56) 0%,"
        + "rgba(var(--dem-neon-l2,166,112,255),.36) 40%,rgba(var(--dem-neon-l2,166,112,255),0) 78%);"
        + "animation:demCodexSilkLavender calc(10.4s / var(--dem-neon-speed,1)) ease-in-out infinite;"
        + "animation-play-state:paused}",
      ".dem-track[data-rail='codex'] .dem-codex-mesh--violet{"
        + "background:radial-gradient(36% 116% at 78% 48%,"
        + "rgba(var(--dem-neon-v1,84,16,240),.94) 0%,"
        + "rgba(var(--dem-neon-v2,114,36,252),.56) 46%,rgba(var(--dem-neon-v1,84,16,240),0) 78%);"
        + "animation:demCodexSilkViolet calc(7.8s / var(--dem-neon-speed,1)) ease-in-out infinite;"
        + "animation-play-state:paused}",
      ".dem-track[data-rail='codex'][data-max='1'] .dem-codex-mesh{animation-play-state:running}",
      "@keyframes demCodexSilkBlue{0%,100%{transform:translate3d(-14%,5%,0) scaleX(.92) rotate(-3deg);opacity:.92}"
        + "50%{transform:translate3d(32%,-6%,0) scaleX(1.28) rotate(3deg);opacity:1}}",
      "@keyframes demCodexSilkWhite{0%,100%{transform:translate3d(-16%,-4%,0) scaleX(.86) skewX(-20deg);opacity:.76}"
        + "50%{transform:translate3d(28%,4%,0) scaleX(1.24) skewX(-8deg);opacity:.90}}",
      "@keyframes demCodexSilkLavender{0%,100%{transform:translate3d(20%,6%,0) scaleX(.96) skewX(14deg);opacity:.80}"
        + "50%{transform:translate3d(-26%,-6%,0) scaleX(1.26) skewX(-12deg);opacity:.98}}",
      "@keyframes demCodexSilkViolet{0%,100%{transform:translate3d(14%,-3%,0) scaleX(.96);opacity:.86}"
        + "50%{transform:translate3d(-22%,3%,0) scaleX(1.22);opacity:1}}",
      ".dem-track[data-rail='codex'] .dem-codex-wipe{position:absolute;top:0;bottom:0;left:0;right:-96px;z-index:3;"
        + "pointer-events:none;transform:translateX(-100%);will-change:transform;"
        + "background:linear-gradient(90deg,"
        + "var(--dem-accent,#4a84ff) 0 calc(100% - 96px),"
        + "color-mix(in srgb,var(--dem-accent,#4a84ff) 84%,transparent) calc(100% - 70px),"
        + "color-mix(in srgb,var(--dem-accent,#4a84ff) 56%,transparent) calc(100% - 46px),"
        + "color-mix(in srgb,var(--dem-accent,#4a84ff) 26%,transparent) calc(100% - 22px),"
        + "rgba(0,0,0,0) 100%)}",
      /* 进：蓝色盖板向左退场，蓝白紫丝绸与星尘由右向左漫出来 */
      ".dem-track[data-rail='codex'] .dem-codex-wipe[data-run='1']{animation:demCodexWipeIn .98s cubic-bezier(.36,.04,.3,1) .05s both}",
      /* 出：同一块盖板原路擦回来，强调色从左盖回去 —— 比整层淡出柔和得多 */
      ".dem-track[data-rail='codex'] .dem-codex-wipe[data-run='0']{animation:demCodexWipeOut .7s cubic-bezier(.4,0,.28,1) both}",
      ".dem-track[data-rail='codex'] .dem-codex-wipe[data-run='static']{animation:none;transform:translateX(-100%)}",
      /* 进入最高档、还没点火：盖板先停在满覆盖位置，等 fireBurst 切到 1 再向左退，刚好只擦一次。 */
      ".dem-track[data-rail='codex'] .dem-codex-wipe[data-run='hold']{animation:none;transform:translateX(0)}",
      "@keyframes demCodexWipeIn{from{transform:translateX(0)}to{transform:translateX(-100%)}}",
      "@keyframes demCodexWipeOut{from{transform:translateX(-100%)}to{transform:translateX(0)}}",
      ".dem-track[data-rail='codex'] .dem-codex-dust{position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:2;"
        + "-webkit-mask-image:linear-gradient(90deg,transparent 0%,#000 6%,#000 94%,transparent 100%);"
        + "mask-image:linear-gradient(90deg,transparent 0%,#000 6%,#000 94%,transparent 100%)}",
      /* 每颗星尘是一个与轨道等宽的空壳，星点挂在 right:0 外侧；漂流与闪烁均只改 transform/opacity 走合成层。 */
      ".dem-track[data-rail='codex'] .dem-codex-dust i{position:absolute;inset:0;display:block;will-change:transform;"
        + "animation:demCodexDust calc(var(--dur,4.6s) / var(--dem-neon-speed,1)) linear var(--delay,0s) infinite;"
        + "animation-play-state:paused}",
      ".dem-track[data-rail='codex'] .dem-codex-dust i::before{content:'';position:absolute;left:100%;top:var(--y,50%);"
        + "width:var(--sz,1.1px);height:var(--sz,1.1px);border-radius:50%;background:#fff;"
        + "transform:translate(-50%,-50%);animation-play-state:paused}",
      ".dem-track[data-rail='codex'] .dem-codex-dust i.dem-codex-star--micro::before{"
        + "box-shadow:0 0 2px rgba(215,210,255,.65);"
        + "animation:demCodexTwinkle var(--tw,2.4s) ease-in-out var(--td,0s) infinite;animation-play-state:paused}",
      ".dem-track[data-rail='codex'] .dem-codex-dust i.dem-codex-star--spark::before{"
        + "box-shadow:0 0 3.5px .5px rgba(255,255,255,.82),0 0 6px 1px rgba(196,174,255,.52);"
        + "animation:demCodexSpark var(--tw,2s) ease-in-out var(--td,0s) infinite;animation-play-state:paused}",
      ".dem-track[data-rail='codex'][data-max='1'] .dem-codex-dust i,"
        + ".dem-track[data-rail='codex'][data-max='1'] .dem-codex-dust i::before{animation-play-state:running}",
      "@keyframes demCodexDust{from{transform:translateX(0)}to{transform:translateX(-105%)}}",
      "@keyframes demCodexTwinkle{0%,100%{opacity:.24;transform:translate(-50%,-50%) scale(.74)}"
        + "50%{opacity:.96;transform:translate(-50%,-50%) scale(1.08)}}",
      "@keyframes demCodexSpark{0%,100%{opacity:.32;transform:translate(-50%,-50%) scale(.7)}"
        + "45%{opacity:1;transform:translate(-50%,-50%) scale(1.16)}}",
      ".dem-track[data-rail='codex'] .dem-codex-fw{position:absolute;inset:0;pointer-events:none;z-index:4}",
      ".dem-track[data-rail='codex'] .dem-codex-fw i{position:absolute;top:50%;left:var(--bx,100%);width:var(--sz,3px);"
        + "height:var(--sz,3px);border-radius:50%;opacity:0;will-change:transform,opacity;"
        + "background:radial-gradient(circle,rgba(255,255,255,.95),"
        + "color-mix(in srgb,var(--dem-accent,#4a84ff) 62%,white));"
        + "box-shadow:0 0 6px color-mix(in srgb,var(--dem-accent,#4a84ff) 68%,transparent)}",
      ".dem-track[data-rail='codex'] .dem-codex-fw[data-go='1'] i{animation:demCodexFw var(--fd,.9s) cubic-bezier(.16,.84,.44,1) var(--d,0s) both}",
      "@keyframes demCodexFw{0%{opacity:0;transform:translate(-50%,-50%) rotate(var(--a)) translateX(0) scale(.4)}"
        + "8%{opacity:1;transform:translate(-50%,-50%) rotate(var(--a)) translateX(2px) scale(1)}"
        + "70%{opacity:.85}100%{opacity:0;transform:translate(-50%,-50%) rotate(var(--a)) translateX(var(--r,22px)) scale(.25)}}",
      /* ── 轨道风格 编排（Harness）：深海蓝丝绸实底 + 节点即刻度 + 极光波幕 + 拨弦甩浪与音符 ──
         彻底告别半透明发虚底色与异物灰刻度：填充层改用扎实深邃的同源实底并叠流动丝绸底层晕；
         隐藏传统 `.dem-marks`，由 Canvas 按档位段数精准等分节点，将每个档位与默认档融入原生超椭圆主节点。 */
      /* 编排的深蓝实底：深段要占住大半条轨道才有「深海」的分量。
         原先把主色放在 42%、强调色放在 78%，中段往后一路亮到接近天蓝，
         整条轨道看过去偏白、偏淡。现在深底撑到 52%、强调色推到 86%，
         只有紧挨滑块那一小段才是亮的。 */
      ".dem-track[data-rail='harness'] .dem-fill{"
        + "background:"
        /* 旧内核不认 color-mix 时，整条 background 声明会被丢掉，先给一条纯 mid
           的等价兜底（略亮一点，但不会缺底）。 */
        + "linear-gradient(90deg,"
        + "rgb(var(--dem-harness-mid,44,102,235)) 0%,"
        + "rgb(var(--dem-harness-mid,44,102,235)) 34%,"
        + "var(--dem-accent,#4a84ff) 84%,"
        + "rgb(var(--dem-harness-bright,106,166,250)) 100%);"
        /* 换成「平台 + 抬升」：左端一整段是和 mid 同色的平铺，不再从最暗的
           deep 起步。原来那条 deep→bright 的长坡本身跨 140 多档，canvas 幕布
           一从第一个节点叠上去，坡上就多一个斜率拐点，看着就是色阶。
           现在左端是平的，幕布那点提亮落在平台上也不会拐。 */
        + "background:"
        + "linear-gradient(90deg,"
        + "color-mix(in srgb,rgb(var(--dem-harness-deep,21,52,138)) 52%,"
        + "rgb(var(--dem-harness-mid,44,102,235))) 0%,"
        + "color-mix(in srgb,rgb(var(--dem-harness-deep,21,52,138)) 52%,"
        + "rgb(var(--dem-harness-mid,44,102,235))) 34%,"
        + "var(--dem-accent,#4a84ff) 84%,"
        + "rgb(var(--dem-harness-bright,106,166,250)) 100%)}",
      ".dem-track[data-rail='harness'] .dem-harness-flow{position:absolute;inset:-80% -40%;pointer-events:none;"
        + "background:"
        + "radial-gradient(34% 115% at 36% 48%,rgba(var(--dem-harness-bright,106,166,250),.56) 0%,"
        + "rgba(var(--dem-accent-rgb,74,132,255),.18) 46%,rgba(var(--dem-accent-rgb,74,132,255),0) 78%),"
        + "radial-gradient(30% 105% at 74% 52%,rgba(226,244,255,.38) 0%,rgba(226,244,255,0) 72%);"
        + "will-change:transform,opacity;"
        + "animation:demHarnessSilk calc(7.2s / var(--dem-neon-speed,1)) ease-in-out infinite;"
        + "animation-play-state:paused}",
      ".dem-track[data-rail='harness'][data-max='1'] .dem-harness-flow{animation-play-state:running}",
      "@keyframes demHarnessSilk{0%,100%{transform:translate3d(-16%,-4%,0) scaleX(.90) skewX(-16deg);opacity:.82}"
        + "50%{transform:translate3d(20%,4%,0) scaleX(1.22) skewX(-8deg);opacity:1}}",
      /* 最高档外发光：不再画那圈 1px 硬描边，只留一圈柔光。
         层数必须和基础态对齐（第一层留一个全透明的 0 0 0 1px，第二层才是光晕）——
         两边层数不同时浏览器无法在 box-shadow 列表之间插值，进/出会直接跳变，
         看起来就是"描边突然出现又突然消失"。进入时 .38s 跟手，退出落回 2.2s 慢淡。 */
      ".dem-track[data-rail='harness'][data-max='1']:not([data-burst='1'])::after{"
        + "box-shadow:0 0 0 1px rgba(var(--dem-accent-rgb,74,132,255),0),"
        + "0 0 15px 0 rgba(var(--dem-accent-rgb,74,132,255),.24);"
        + "transition-duration:.38s;transition-timing-function:ease-out}",
      ".dem-track[data-rail='harness'] .dem-fill-fade{display:none}",
      ".dem-track[data-rail='harness'][data-burst='1'] .dem-fill{animation:none}",
      ".dem-track[data-rail='harness'] .dem-marks{display:none}",
      /* 玻璃罩的左上受光原本是「左端一枚孤立白斑」（26% × 165% at 10% -52%）。
         深蓝实底上这片白比上下缘亮得多，左缘的玻璃厚度看着比上下宽一截，
         轨道左端与色轨之间的间距就显得和上下不一致。
         编排改成只压在上缘的一条水平匀光：水平方向完全均匀（左右对称，左端不再有孤斑），
         竖直方向很快淡掉 —— 不能用大半径的径向光，那等于整条轨道蒙一层白，蓝色会被抬亮一档。 */
      ".dem-track[data-rail='harness']::after{"
        + "background:linear-gradient(180deg,rgba(255,255,255,.075) 0%,"
        + "rgba(255,255,255,.02) 34%,rgba(255,255,255,0) 62%)}",
      ".dem-harness-layer{position:absolute;left:0;right:0;top:-50px;bottom:-50px;"
        + "pointer-events:none;z-index:3;"
        + "transform:translate3d(0,var(--dem-rail-ty,0px),0) scaleX(var(--dem-rail-sx,1)) scaleY(var(--dem-fill-sy,1))"
        + " skewX(var(--dem-rail-skew,0deg)) skewY(var(--dem-rail-skew-y,0deg));"
        + "transform-origin:var(--dem-rail-origin-x,var(--dem-rail-base-origin,100%)) 50%}",
      ".dem-harness-canvas{display:block;width:100%;height:100%}",
      ".dem-hint{margin-top:6px;font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary,#6b7280)}",
      /* ── 插件详情页里的自定义版式面板（顶置实时预览 + 三栏风格卡片 + 分组参数）──
         全部消费宿主 `--dsw-alias-*` 令牌并带浅色安全兜底，深 / 浅主题自然融入。 */
      ".dem-cfg{"
        + "box-sizing:border-box;display:flex;flex-direction:column;gap:14px;"
        + "min-width:0;max-width:100%;"
        + "padding:16px;border:1px solid var(--dsw-alias-border-l1,#dfe6f0);border-radius:16px;"
        + "background:var(--dsw-alias-card-fill,#ffffff);box-shadow:0 1px 2px rgba(16,24,40,.06);"
        + "font-size:13px;line-height:20px;color:var(--dsw-alias-label-primary,#172033)}",
      ".dem-cfg-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap}",
      ".dem-cfg-head-copy{display:flex;flex-direction:column;gap:2px;min-width:0}",
      ".dem-cfg-title-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}",
      ".dem-cfg-title{font-size:15px;font-weight:650;letter-spacing:.01em}",
      ".dem-cfg-badge{padding:1px 8px;border-radius:999px;font-size:11px;line-height:17px;font-weight:600;"
        + "color:var(--dem-accent,#4a84ff);"
        + "background:color-mix(in srgb,var(--dem-accent,#4a84ff) 12%,transparent);"
        + "border:1px solid color-mix(in srgb,var(--dem-accent,#4a84ff) 26%,transparent)}",
      ".dem-cfg-desc{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary,#667085)}",
      /* 顶置实时预览取景框：宽裕上下留白兼顾「编排」大甩浪与「马赛克」越界粒子 */
      ".dem-cfg-preview{box-sizing:border-box;max-width:100%;padding:14px 16px 12px;border-radius:14px;overflow:hidden;"
        + "background:color-mix(in srgb,var(--dem-accent,#4a84ff) 4%,var(--dsw-alias-bg-base,#f5f8fd));"
        + "border:1px solid var(--dsw-alias-border-l1,#d9e4f2);"
        + "box-shadow:inset 0 1px 0 color-mix(in srgb,var(--dsw-alias-label-primary,#ffffff) 4%,transparent)}",
      ".dem-cfg-preview[data-bg='light']{"
        + "--dsw-alias-label-primary:#172033;--dsw-alias-label-secondary:#667085;"
        + "--dsw-alias-card-fill:#ffffff;--dsw-alias-border-l1:#d9e4f2;"
        + "--dsw-alias-interactive-bg-hover:#eaf0f8;"
        + "background:linear-gradient(180deg,#f8fbff 0%,#edf3fb 100%);"
        + "border-color:#d9e4f2;box-shadow:inset 0 1px 0 #ffffff;color:#172033}",
      ".dem-cfg-preview[data-bg='dark']{"
        + "--dsw-alias-label-primary:#eef2fb;--dsw-alias-label-secondary:#94a3b8;"
        + "--dsw-alias-card-fill:#161b26;--dsw-alias-border-l1:rgba(255,255,255,.10);"
        + "--dsw-alias-interactive-bg-hover:rgba(255,255,255,.08);"
        + "background:linear-gradient(180deg,#1a202e 0%,#121722 100%);"
        + "border-color:rgba(255,255,255,.10);box-shadow:inset 0 1px 0 rgba(255,255,255,.06);color:#eef2fb}",
      ".dem-cfg-preview-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}",
      ".dem-cfg-preview-status{display:inline-flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0}",
      ".dem-cfg-preview-label{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary,#667085)}",
      ".dem-cfg-preview-value{font-size:13px;line-height:18px;font-weight:600;min-width:46px;"
        + "font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-primary,#172033)}",
      ".dem-cfg-preview-value[data-hot='1']{font-weight:700}",
      ".dem-cfg-preview-tools{display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap}",
      ".dem-cfg-bg-seg{display:inline-flex;padding:2px;border-radius:8px;gap:1px;"
        + "background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.06))}",
      ".dem-cfg-bg-btn{appearance:none;border:0;background:transparent;cursor:pointer;"
        + "padding:2px 8px;border-radius:6px;font-size:11px;line-height:16px;"
        + "color:var(--dsw-alias-label-secondary,#667085);transition:background .15s ease,color .15s ease}",
      ".dem-cfg-bg-btn:hover{color:var(--dsw-alias-label-primary,#172033)}",
      ".dem-cfg-bg-btn[data-on='1']{background:var(--dsw-alias-card-fill,#ffffff);"
        + "color:var(--dsw-alias-label-primary,#172033);font-weight:600;box-shadow:0 1px 2px rgba(8,14,26,.10)}",
      ".dem-cfg-preview-stage{position:relative;min-height:46px;padding:22px 0 16px}",
      ".dem-cfg-preview-stage .dem-track{width:100%;max-width:100%;margin:0;cursor:grab}",
      ".dem-cfg-preview[data-bg='light'] .dem-cfg-preview-stage .dem-track{--dem-slot-bg:#c8d7e9}",
      ".dem-cfg-preview[data-bg='dark'] .dem-cfg-preview-stage .dem-track{--dem-slot-bg:rgba(255,255,255,.12)}",
      ".dem-cfg-preview-stage .dem-track:active{cursor:grabbing}",
      ".dem-cfg-preview-foot{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;"
        + "padding-top:8px;border-top:1px solid color-mix(in srgb,var(--dsw-alias-border-l1,#d9e4f2) 70%,transparent)}",
      ".dem-cfg-play{appearance:none;border:1px solid color-mix(in srgb,var(--dem-accent,#4a84ff) 38%,var(--dsw-alias-border-l1,rgba(0,0,0,.12)));"
        + "background:color-mix(in srgb,var(--dem-accent,#4a84ff) 12%,var(--dsw-alias-card-fill,transparent));"
        + "color:var(--dsw-alias-label-primary,#172033);font-size:11px;font-weight:600;line-height:16px;"
        + "padding:4px 11px;border-radius:8px;cursor:pointer;"
        + "transition:background .16s ease,border-color .16s ease,transform .12s ease}",
      ".dem-cfg-play:hover{border-color:var(--dem-accent,#4a84ff);"
        + "background:color-mix(in srgb,var(--dem-accent,#4a84ff) 20%,var(--dsw-alias-card-fill,transparent))}",
      ".dem-cfg-play:active{transform:scale(.97)}",
      /* 三栏风格卡片：用纯 CSS 微缩图形一眼区分 马赛克 / 霓虹 / 编排 */
      ".dem-cfg-styles-wrap{display:flex;flex-direction:column;gap:8px;min-width:0}",
      ".dem-cfg-section-bar{display:flex;align-items:baseline;justify-content:space-between;gap:8px;flex-wrap:wrap}",
      ".dem-cfg-section-title{font-size:12px;font-weight:600;color:var(--dsw-alias-label-primary,#172033);letter-spacing:.01em}",
      ".dem-cfg-section-sub{font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary,#667085)}",
      ".dem-cfg-styles{display:grid;grid-template-columns:repeat(auto-fit,minmax(136px,1fr));gap:8px;min-width:0}",
      ".dem-cfg-style-card{appearance:none;position:relative;display:flex;flex-direction:column;gap:8px;text-align:left;"
        + "padding:10px 11px;border-radius:12px;cursor:pointer;min-width:0;"
        + "border:1px solid var(--dsw-alias-border-l1,#dfe6f0);"
        + "background:color-mix(in srgb,var(--dsw-alias-bg-base,#f8fafc) 55%,var(--dsw-alias-card-fill,#ffffff));"
        + "color:var(--dsw-alias-label-primary,#172033);"
        + "transition:border-color .16s ease,background .16s ease,box-shadow .16s ease}",
      ".dem-cfg-style-card:hover{border-color:color-mix(in srgb,var(--dem-accent,#4a84ff) 45%,var(--dsw-alias-border-l1,#cbd5e1))}",
      ".dem-cfg-style-card[data-on='1']{"
        + "border-color:var(--dem-accent,#4a84ff);"
        + "background:color-mix(in srgb,var(--dem-accent,#4a84ff) 9%,var(--dsw-alias-card-fill,#ffffff));"
        + "box-shadow:0 0 0 1px color-mix(in srgb,var(--dem-accent,#4a84ff) 32%,transparent)}",
      ".dem-cfg-style-top{display:flex;align-items:center;justify-content:space-between;gap:6px}",
      ".dem-cfg-style-name{font-size:13px;font-weight:600;line-height:18px}",
      ".dem-cfg-style-dot{width:7px;height:7px;border-radius:50%;flex:0 0 7px;"
        + "background:var(--dsw-alias-border-l1,rgba(128,140,160,.3));transition:background .16s ease,box-shadow .16s ease}",
      ".dem-cfg-style-card[data-on='1'] .dem-cfg-style-dot{background:var(--dem-accent,#4a84ff);"
        + "box-shadow:0 0 8px rgba(var(--dem-accent-rgb,74,132,255),.7)}",
      ".dem-cfg-style-tag{font-size:11px;line-height:15px;color:var(--dsw-alias-label-secondary,#667085)}",
      ".dem-cfg-glyph{position:relative;height:20px;margin:2px 0;border-radius:10px;overflow:hidden;"
        + "background:color-mix(in srgb,var(--dsw-alias-border-l1,rgba(128,140,160,.2)) 65%,transparent)}",
      ".dem-cfg-glyph-knob{position:absolute;right:2px;top:50%;width:16px;height:16px;margin-top:-8px;"
        + "border-radius:6px;background:linear-gradient(180deg,#ffffff 0%,#edf3ff 100%);"
        + "box-shadow:0 1px 4px rgba(8,14,26,.34),inset 0 0 0 1px rgba(255,255,255,.85);z-index:3;pointer-events:none}",
      ".dem-cfg-glyph--mosaic{background:"
        + "linear-gradient(90deg,color-mix(in srgb,var(--dem-accent,#4a84ff) 6%,transparent) 0%,"
        + "color-mix(in srgb,var(--dem-accent,#4a84ff) 24%,transparent) 42%,"
        + "color-mix(in srgb,var(--dem-accent,#4a84ff) 64%,transparent) 74%,var(--dem-accent,#4a84ff) 100%)}",
      ".dem-cfg-glyph-wall{position:absolute;top:0;bottom:0;right:8px;width:44%;pointer-events:none;"
        + "background:"
        + "repeating-linear-gradient(90deg,rgba(255,255,255,.26) 0 1px,transparent 1px 4px),"
        + "repeating-linear-gradient(180deg,rgba(15,35,88,.22) 0 1px,transparent 1px 4px),"
        + "linear-gradient(90deg,color-mix(in srgb,var(--dem-c2,#c4d8fd) 40%,transparent) 0%,var(--dem-accent,#4a84ff) 100%);"
        + "-webkit-mask-image:linear-gradient(90deg,transparent 0%,#000 32%,#000 100%);"
        + "mask-image:linear-gradient(90deg,transparent 0%,#000 32%,#000 100%)}",
      ".dem-cfg-glyph--mosaic i{position:absolute;display:block;width:4px;height:4px;border-radius:0;"
        + "background:color-mix(in srgb,var(--dem-accent,#4a84ff) 72%,var(--dem-c2,#c4d8fd));"
        + "box-shadow:0 0 3px rgba(var(--dem-accent-rgb,74,132,255),.4)}",
      ".dem-cfg-glyph--codex{background:"
        + "radial-gradient(42% 130% at 32% 48%,rgba(232,240,255,.58) 0%,"
        + "rgba(var(--dem-neon-w1,204,226,255),.38) 36%,transparent 76%),"
        + "var(--dem-neon-gradient,linear-gradient(90deg,#2F5BFF,#591BF0,#6C22F8))}",
      ".dem-cfg-glyph--codex i{position:absolute;display:block;width:2.6px;height:2.6px;border-radius:50%;"
        + "background:#ffffff;box-shadow:0 0 5px rgba(255,255,255,.85)}",
      ".dem-cfg-glyph--harness{overflow:visible;background:linear-gradient(90deg,"
        + "rgb(var(--dem-harness-deep,21,52,138)) 0%,"
        + "rgb(var(--dem-harness-mid,44,102,235)) 46%,"
        + "var(--dem-accent,#4a84ff) 80%,"
        + "rgb(var(--dem-harness-bright,106,166,250)) 100%)}",
      ".dem-cfg-glyph-line{position:absolute;inset:0;width:100%;height:100%;overflow:visible;pointer-events:none;z-index:1;"
        + "filter:drop-shadow(0 0 2px rgba(var(--dem-accent-rgb,74,132,255),.85))}",
      ".dem-cfg-glyph--harness i{position:absolute;display:block;width:3.5px;margin-left:-1.75px;border-radius:2px;"
        + "background:rgba(246,250,255,.95);box-shadow:0 0 5px rgba(var(--dem-accent-rgb,74,132,255),.8);z-index:2}",
      /* 分组参数卡片 */
      ".dem-cfg-group{display:flex;flex-direction:column;gap:10px;min-width:0;max-width:100%;"
        + "padding:12px 14px;border-radius:12px;"
        + "border:1px solid var(--dsw-alias-border-l1,#e4eaf3);"
        + "background:color-mix(in srgb,var(--dsw-alias-bg-base,#f8fafc) 50%,var(--dsw-alias-card-fill,#ffffff))}",
      ".dem-cfg-group-head{display:flex;align-items:baseline;justify-content:space-between;gap:8px;flex-wrap:wrap}",
      ".dem-cfg-group-title{font-size:11px;font-weight:650;letter-spacing:.06em;text-transform:uppercase;"
        + "color:var(--dsw-alias-label-secondary,#667085)}",
      ".dem-cfg-row{display:flex;align-items:center;gap:10px;flex-wrap:wrap;min-width:0;max-width:100%;min-height:28px}",
      ".dem-cfg-label{flex:0 0 72px;font-size:12px;color:var(--dsw-alias-label-secondary,#667085);white-space:nowrap}",
      ".dem-cfg-split{display:flex;align-items:center;gap:14px;flex-wrap:wrap;min-width:0}",
      ".dem-cfg-split-item{display:inline-flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0}",
      /* 双列开关磁贴 */
      ".dem-cfg-switches{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:8px;min-width:0}",
      ".dem-cfg-tile{display:flex;align-items:center;justify-content:space-between;gap:10px;min-width:0;"
        + "padding:8px 10px;border-radius:10px;border:1px solid var(--dsw-alias-border-l1,#e4eaf3);"
        + "background:var(--dsw-alias-card-fill,#ffffff)}",
      ".dem-cfg-tile-copy{display:flex;flex-direction:column;gap:1px;min-width:0}",
      ".dem-cfg-tile-title{font-size:12px;font-weight:500;line-height:17px;color:var(--dsw-alias-label-primary,#172033)}",
      ".dem-cfg-tile-sub{font-size:11px;line-height:15px;color:var(--dsw-alias-label-secondary,#667085)}",
      ".dem-cfg-switch{position:relative;flex:0 0 36px;width:36px;height:20px;padding:0;border:0;border-radius:999px;"
        + "background:var(--dsw-alias-border-l1,#d0d8e6);cursor:pointer;"
        + "transition:background .18s ease,box-shadow .18s ease}",
      ".dem-cfg-switch::after{content:'';position:absolute;left:2px;top:2px;width:16px;height:16px;"
        + "border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(8,14,26,.28);"
        + "transition:transform .18s cubic-bezier(.32,.72,.36,1)}",
      ".dem-cfg-switch[data-on='1']{background:var(--dem-accent,#4a84ff);"
        + "box-shadow:0 0 0 1px color-mix(in srgb,var(--dem-accent,#4a84ff) 58%,transparent)}",
      ".dem-cfg-switch[data-on='1']::after{transform:translateX(16px)}",
      ".dem-cfg-switch:focus-visible{outline:2px solid var(--dsw-focus-ring-color,#4a84ff);outline-offset:2px}",
      ".dem-cfg-swatches{display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0;max-width:100%}",
      ".dem-cfg-swatch{position:relative;flex:0 0 22px;width:22px;height:22px;padding:0;border-radius:50%;"
        + "border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.12));cursor:pointer;"
        + "box-shadow:0 1px 2px rgba(15,25,50,.10);transition:transform .16s ease,box-shadow .16s ease}",
      ".dem-cfg-swatch:hover{transform:translateY(-1px);box-shadow:0 3px 8px rgba(15,25,50,.18)}",
      ".dem-cfg-swatch[data-on='1']{box-shadow:0 0 0 2px var(--dsw-alias-card-fill,#ffffff),0 0 0 4px currentColor}",
      ".dem-cfg-color-wrap{display:inline-flex;align-items:center;gap:6px;min-width:0;max-width:100%}",
      ".dem-cfg-picker{position:relative;flex:0 0 24px;width:24px;height:24px;padding:0;border-radius:50%;"
        + "border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.14));background:transparent;cursor:pointer;overflow:hidden}",
      ".dem-cfg-picker::-webkit-color-swatch-wrapper{padding:0}",
      ".dem-cfg-picker::-webkit-color-swatch{border:0;border-radius:50%}",
      ".dem-cfg-hex{width:88px;flex:0 1 88px;min-width:0;height:26px;padding:0 8px;box-sizing:border-box;border-radius:7px;"
        + "border:1px solid var(--dsw-alias-border-l1,#d0d8e6);"
        + "background:var(--dsw-alias-bg-base,#ffffff);"
        + "color:var(--dsw-alias-label-primary,#172033);font-size:12px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;"
        + "outline:none;text-transform:uppercase}",
      ".dem-cfg-hex:focus{border-color:var(--dem-accent,#4a84ff)}",
      ".dem-cfg-hex[data-invalid='1']{border-color:#ef4444}",
      ".dem-cfg-emoji{width:168px;flex:1 1 168px;min-width:120px;max-width:260px;height:26px;padding:0 8px;"
        + "box-sizing:border-box;border-radius:7px;border:1px solid var(--dsw-alias-border-l1,#d0d8e6);"
        + "background:var(--dsw-alias-bg-base,#ffffff);color:var(--dsw-alias-label-primary,#172033);"
        + "font-size:13px;outline:none}",
      ".dem-cfg-emoji:focus{border-color:var(--dem-accent,#4a84ff)}",
      ".dem-cfg-chip{appearance:none;border:1px solid var(--dsw-alias-border-l1,#d0d8e6);"
        + "background:var(--dsw-alias-card-fill,#ffffff);color:var(--dsw-alias-label-primary,#172033);"
        + "border-radius:7px;padding:2px 8px;font-size:11px;line-height:18px;cursor:pointer;"
        + "transition:border-color .15s ease,background .15s ease}",
      ".dem-cfg-chip:hover{border-color:var(--dem-accent,#4a84ff)}",
      ".dem-cfg-seg{display:inline-flex;max-width:100%;flex-wrap:wrap;padding:2px;border-radius:9px;gap:2px;"
        + "background:var(--dsw-alias-interactive-bg-hover,#f1f5fa)}",
      ".dem-cfg-opt{appearance:none;border:0;background:transparent;cursor:pointer;"
        + "padding:3px 10px;border-radius:7px;font-size:12px;line-height:18px;"
        + "color:var(--dsw-alias-label-secondary,#667085);transition:background .16s ease,color .16s ease}",
      ".dem-cfg-opt:hover{color:var(--dsw-alias-label-primary,#172033)}",
      ".dem-cfg-opt[data-on='1']{"
        + "background:color-mix(in srgb,var(--dsw-alias-card-fill,#ffffff) 90%,var(--dem-accent,#4a84ff) 10%);"
        + "color:var(--dsw-alias-label-primary,#172033);font-weight:600;"
        + "box-shadow:0 0 0 1px color-mix(in srgb,var(--dem-accent,#4a84ff) 40%,var(--dsw-alias-border-l1,#c3d7f6)),"
        + "0 1px 2px rgba(15,25,50,.08)}",
      /* 双列滑块区 */
      ".dem-cfg-sliders{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px 14px;min-width:0}",
      ".dem-cfg-slider-cell{display:flex;flex-direction:column;gap:5px;min-width:0}",
      ".dem-cfg-slider-top{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px}",
      ".dem-cfg-range{appearance:none;width:100%;height:4px;border-radius:2px;outline:none;cursor:pointer;"
        + "background:linear-gradient(90deg,var(--dem-accent,#4a84ff) 0%,"
        + "color-mix(in srgb,var(--dem-accent,#4a84ff) 26%,transparent) 100%)}",
      ".dem-cfg-range::-webkit-slider-thumb{appearance:none;width:14px;height:14px;border-radius:50%;"
        + "background:var(--dem-knob-fill,#fff);border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.14));"
        + "box-shadow:0 1px 3px rgba(15,25,50,.24);cursor:grab}",
      ".dem-cfg-value{font-size:12px;font-variant-numeric:tabular-nums;"
        + "color:var(--dsw-alias-label-secondary,#667085)}",
      ".dem-cfg-divider{height:1px;background:var(--dsw-alias-border-l1,rgba(0,0,0,.08));margin:2px 0}",
      ".dem-cfg-reset{appearance:none;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.12));"
        + "background:transparent;cursor:pointer;padding:4px 10px;border-radius:8px;font-size:12px;line-height:18px;"
        + "color:var(--dsw-alias-label-secondary,#667085);transition:color .16s ease,border-color .16s ease}",
      ".dem-cfg-reset:hover{color:var(--dsw-alias-label-primary,#172033);border-color:var(--dem-accent,#4a84ff)}",
      ".dem-cfg-note{font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary,#667085)}",
      /* DSH 的全局样式给 `*, ::before, ::after` 写了
         `corner-shape: var(--dsw-corner-shape)`（当前是 superellipse(1.5)）。
         `corner-shape` 不继承，而是每个元素各自套一条规则；所以即使
         `.dem-knob` 的 `border-radius` 算出来是 50%，浏览器仍会把圆角画成
         “超椭圆”，视觉上就是圆角矩形。宣传页没有这层宿主 CSS，才会出现
         “宣传图的圆是真圆、真实滑块不是圆”的差异。
         轨道是自绘几何，必须显式恢复经典圆角；只写 `.dem-knob` 不够，
         `::before/::after` 也会各自命中全局规则。 */
      ".dem-track,.dem-track::before,.dem-track::after,"
        + ".dem-track *,.dem-track *::before,.dem-track *::after"
        + "{corner-shape:round}",
      /* 默认档不是普通圆角矩形：半径顶满 50% 后，用 DSH 同一档
         `superellipse(1.5)` 把四角收成超椭圆肩线；「圆形」则强制经典圆角，
         保证 50% 就是真圆。这两条必须压在上一段的 `*` 覆盖之上，
         否则默认档会被当成正圆、圆形档也失去区分。 */
      ".dem-track[data-knob-shape='circle'] .dem-knob,"
        + ".dem-track[data-knob-shape='circle'] .dem-knob::after"
        + "{corner-shape:superellipse(1.5)}",
      ".dem-track[data-knob-shape='disc'] .dem-knob,"
        + ".dem-track[data-knob-shape='disc'] .dem-knob::after"
        + "{corner-shape:round}",
      /* 默认（超椭圆方形）才是 15px + `superellipse(1.5)`；圆形是经典圆，
         方 / 胶囊 / 细棒与各自滑块一样回归经典圆角，不再套超椭圆。 */
      ".dem-track[data-knob-shape='circle'],"
        + ".dem-track[data-knob-shape='circle']::before,"
        + ".dem-track[data-knob-shape='circle']::after,"
        + ".dem-track[data-knob-shape='circle'] .dem-fill,"
        + ".dem-track[data-knob-shape='circle'] .dem-fill::after,"
        + ".dem-track[data-knob-shape='circle'] .dem-flush-clip,"
        + ".dem-track[data-knob-shape='circle'] .dem-flush,"
        + ".dem-track[data-knob-shape='circle'] .dem-codex"
        + "{corner-shape:superellipse(1.5)}",
      ".dem-track[data-knob-shape='blade'] .dem-fill{"
        + "--dem-fill-tail-x:100%;"
        + "-webkit-mask-image:none;mask-image:none;"
        + "clip-path:inset(0 1px 0 0)}",
      /* 圆 / 超椭圆的填充到圆心竖切，并沿滑块圆周挖掉被滑块盖住的那一块：
         色轨左缘正好贴住滑块轮廓，不会在圆形上下两角露出蓝色小角，
         也不会提前收窄（那会在接缝处留下深色缺口）。
         挖孔圆心必须用**填充自己的右缘** `100%`，而不是轨道上由 rAF 写入的
         `--dem-knob-x`：填充宽度和滑块 `left` 走同一条 .3s 曲线，右缘永远
         同步；这样点击、快速连点、菜单重开、变量被 React 收掉都不会出现
         “遮罩停在旧位置、在色轨上挖出一个黑圆”的中间帧。 */
      ".dem-track[data-knob-shape='circle'] .dem-fill,"
        + ".dem-track[data-knob-shape='disc'] .dem-fill{"
        + "--dem-fill-tail-x:100%;--dem-fill-tail-radius:0;"
        + "-webkit-mask-image:radial-gradient(circle calc(var(--dem-knob-size,30px) / 2) at 100% 50%,"
        + "transparent 0 calc(var(--dem-knob-size,30px) / 2 - .5px),#000 calc(var(--dem-knob-size,30px) / 2));"
        + "mask-image:radial-gradient(circle calc(var(--dem-knob-size,30px) / 2) at 100% 50%,"
        + "transparent 0 calc(var(--dem-knob-size,30px) / 2 - .5px),#000 calc(var(--dem-knob-size,30px) / 2))}",
      ".dem-cfg-swatch,.dem-cfg-picker,.dem-cfg-switch,.dem-cfg-switch::after,"
        + ".dem-cfg-style-dot,.dem-cfg-glyph--codex i,.dem-cfg-range::-webkit-slider-thumb{corner-shape:round}",
      "@media (prefers-reduced-motion:reduce){"
        + ".dem-track[data-wave-on] .dem-marks{transition:none}"
        + ".dem-knob,.dem-fill,.dem-mark{transition-duration:0s}"
        + ".dem-track[data-rail='codex'] .dem-codex-mesh,"
        + ".dem-track[data-rail='codex'] .dem-codex-dust i,"
        + ".dem-track[data-rail='codex'] .dem-codex-dust i::before,"
        + ".dem-track[data-rail='codex'] .dem-codex-fw[data-go='1'] i,"
        + ".dem-track[data-rail='codex'] .dem-codex-wipe,"
        + ".dem-track[data-rail='harness'] .dem-harness-flow,"
        + ".dem-track[data-burst='1'] .dem-flush,"
        + ".dem-track[data-burst='1'] .dem-wave,"
        + ".dem-track[data-burst='1'] .dem-fill,"
        + ".dem-track[data-burst='1'] .dem-knob::after{animation:none!important}"
        /* 擦除不播，但四个状态仍要落在各自的静止位：已点亮 = 盖板退场露出渐变，
           未点亮 / 待点火 = 盖板满覆盖。少了这两条，animation:none 会退回基础样式。 */
        + ".dem-track[data-rail='codex'] .dem-codex-wipe[data-run='1'],"
        + ".dem-track[data-rail='codex'] .dem-codex-wipe[data-run='static']{transform:translateX(-100%)}"
        + ".dem-track[data-rail='codex'] .dem-codex-wipe[data-run='0'],"
        + ".dem-track[data-rail='codex'] .dem-codex-wipe[data-run='hold']{transform:translateX(0)}}",
    ].join("");

    /* ════════════════════════ 纯函数（可离线断言）════════════════════════ */

    var EMPTY_SNAPSHOT = Object.freeze({
      current: null,
      groups: [],
      status: "idle",
      error: null,
    });

    /** 当前模型 id：目录正常给字符串；兼容少数把 current.model 给成对象的宿主。 */
    function modelIdOf(value) {
      if (typeof value === "string") return value.trim();
      if (value && typeof value === "object") {
        if (typeof value.id === "string") return value.id.trim();
        if (typeof value.value === "string") return value.value.trim();
      }
      return "";
    }

    /** 在目录快照里找到当前模型条目（groups[].models[]）。 */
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
          /* provider 目录项正常时优先取同一分组；目录正在重建、
             分组 id 暂时对不上时，至少按模型 id 找到唯一候选。 */
          if (group.id === current.provider) return model;
          if (fallback === null) fallback = model;
        }
      }
      return fallback;
    }

    /**
     * 当前模型**真实声明**的档位表。这就是"档位跟着模型走"的唯一事实源：
     * 模型没有声明 reasoning.efforts 时返回空数组 —— 此时不注入任何控件。
     */
    function levelsOf(state) {
      var model = modelOf(state);
      var efforts = model && model.reasoning && Array.isArray(model.reasoning.efforts) ? model.reasoning.efforts : [];
      var out = [];
      for (var i = 0; i < efforts.length; i += 1) {
        var effort = efforts[i];
        /* 目录里通常是 { id, name }；少数适配器会直接给字符串。
           两种都归一成同一种档位对象，避免"有档位但读不出来"。 */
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

    /** 当前**生效**的档位 id：显式设置优先，否则回落到模型的 defaultEffort。
        DSH 会把"跟随模型默认"写成 `default` / `auto`，这不是一个真实档位 id；
        如果直接拿它去 levels 里找下标，就会得到 -1，轨道进入"未就绪"状态并留下
        一块空白占位。这里先把这类占位值当作"未显式设置"，再落回 defaultEffort。 */
    function effectiveEffortId(state) {
      var current = state && state.current;
      var explicit = effortValueOf(current && current.reasoningEffort);
      var model = modelOf(state);
      var levels = levelsOf(state);
      var explicitIsLevel = indexOfLevel(levels, explicit) >= 0;
      /* `none` 也可能是模型真实声明的档位；只有它不在当前档位表里时，
         才把 default / auto / none 当成"跟随默认"的占位值。 */
      var placeholder = /^(default|auto|none)$/i.test(explicit) && !explicitIsLevel;
      var fallback = effortValueOf(model && model.reasoning && model.reasoning.defaultEffort);
      if (!placeholder && explicit.length > 0) {
        /* 切模型时 current.reasoningEffort 可能还留着上一个模型的 id。
           这个 id 在新模型的 efforts 里不存在时不能直接拿去定位，
           否则会得到 -1，轨道再次变成空白；优先回到新模型的默认档。 */
        if (levels.length === 0 || explicitIsLevel) return explicit;
      }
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

    /** 官方菜单行里那段当前档位名（`推理等级 … Max`）是打开浮层时最早可用的
        事实源：目录快照偶尔晚一拍，但这一行已经是真实值。用它给轨道一个正确
        的初始落点，避免 `liveIndex=-1` 时先回退到 0 档。 */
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
        /* 有些宿主把标题和值渲染在同一个文本节点里：`推理等级 Default`
           或 `Effort: Default`。去掉标题前缀后再做一次精确匹配。 */
        for (var li = 0; li < EFFORT_ROW_LABELS.length; li += 1) {
          var label = normalize(EFFORT_ROW_LABELS[li]);
          if (text.indexOf(label) === 0) {
            candidates.push(normalize(text.slice(label.length).replace(/^[：:·\-—\s]+/, "")));
          }
        }
        /* 值后面常跟展开箭头 / 分隔符；把整段拆成独立 token 再匹配，
           避免 `Max` 被 `Maximum` 这类更长文案误命中。 */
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

    function clamp01(value) {
      if (!(value > 0)) return 0;
      return value > 1 ? 1 : value;
    }

    /** 档位下标 → 轨道百分比。只有一档时**直接拉满**（那一档就是"最大"）。 */
    function pctOfIndex(index, count) {
      if (count <= 0) return 0;
      if (count === 1) return 1;
      var safe = Math.max(0, Math.min(count - 1, index));
      return safe / (count - 1);
    }

    /** 轨道百分比 → 最近档位下标。 */
    function indexOfPct(pct, count) {
      if (count <= 1) return 0;
      return Math.max(0, Math.min(count - 1, Math.round(clamp01(pct) * (count - 1))));
    }

    /** 确定性伪随机（重渲染不跳变，可离线断言）。 */
    function hash01(a, b) {
      var n = a * 374761393 + b * 668265263;
      n = (n ^ (n >> 13)) * 1274126177;
      n = n ^ (n >> 16);
      return ((n >>> 0) % 100000) / 100000;
    }

    /**
     * 一格的基色（定稿 `colorAt(x, w)` 的等价实现）。
     *
     * 定稿的 `t` 是 `x / w` —— 分母是**当前填充宽度**，不是整条轨道宽度，
     * 所以同一块轨道在 20% 档和 100% 档下取到的色阶不一样，永远是从填充区左端
     * 浅蓝渐变到旋钮处纯蓝。抖动用 `Math.random()`，所以方块每移动 CELL 就会换一次
     * 明暗，这正是定稿那种"像素砖在变"的活感。
     */
    function cellColor(x, w) {
      var t = w <= 0 ? 0 : clamp01(x / w);
      var pal = palette;
      if (Math.random() < 0.06) {
        return "rgb(" + clampByte(pal.highlight[0]) + "," + clampByte(pal.highlight[1]) + "," + clampByte(pal.highlight[2]) + ")";
      }
      /* 砖块与底色的关系：**乘性明度差**，不是在底色上加一个绝对抖动。
         旧做法 `n = ±14` 在浅色底（226,236,254）上只有 6% 的差，方块的色和底下填充
         的渐变色几乎一模一样 —— 整条轨道看着就是一条光滑渐变，粒子糊成一片。
         改成乘 0.80–1.06：浅色端差 ~±18、深色端差 ~±12，相对差恒定，
         从浅蓝到纯蓝整段都能看出砖缝，色相不动（只压明度）。 */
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

    /**
     * 粒子每秒推进速度（life/s）。最高档的顶部提速是**稳定值**：`topBoost` 从 0.82 档位
     * 平滑抬到最高档 2.6×（点亮强度越高抬得越多），`burstPower` 只额外叠 0.06× 入口轻抬，
     * 因此它在 0.3 秒内衰减完也不会把最高档打回基础速度。
     *
     * @param {number} lv 0–1 的连续档位
     * @param {number} intensity 点亮强度 0.4–1.8
     * @param {number} power 入口 burstPower 0–1.9
     * @returns {number} 每秒速度（life/s）
     */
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

    /**
     * 某一格在位移场里的振幅：0 = 严丝合缝钉在网格上、绝对静止。
     *
     * 与定稿一致，`w` 是**填充宽度**：`d = 1 - gx/w`，紧贴旋钮处 d→0。
     * 所以无论档位在哪，墙都贴着旋钮，而不是贴着轨道最右端。
     */
    function ampOf(gx, w) {
      if (w <= 0) return 0;
      var d = 1 - gx / w;
      if (d <= STILL_ZONE) return 0;
      return Math.pow((d - STILL_ZONE) / (1 - STILL_ZONE), AMP_POWER);
    }

    /* ── 越界动画（只在最高思考档位触发）────────────────────────────────
       四套共用同一条包络：右侧 `SCATTER_DEAD` 以内是严丝合缝的墙，越往左逃得越多。
       区别只在"飞出去之后怎么动"：
         spray 飞沫 —— 随机逃逸，缩到一半、按距离变淡（定稿 D 版，默认）
         drift 飘散 —— 不缩小，被横向的风带着摆，越老越淡
         fall  坠落 —— 向下的多、向上的少，像从轨道边上掉下去
         tide  潮汐 —— 逃逸量随全局时间起伏，一波一波涌出去
       返回 { dy, scale, opMul }：dy 是纵向偏移（px，已含幅度），
       opMul 是乘到原不透明度上的系数。纯函数，离线可断言。 */
    /**
     * 单格的"逃逸进度" 0..1：
     * `escAmt` 是全局强度（进最高档 0→1、退档 1→0，指数逼近），
     * 这里按它离旋钮的远近错峰 —— 越靠左（sc 越大）起势越晚，
     * 于是进档是一道从滑块向左推的波，退档反过来，不会整片同时跳。
     */
    function scatterLocal(escAmt, sc) {
      /* 先线性夹取，再 smoothstep：线性版在 local 刚离开 0、刚触到 1 的两个点上
         斜率是断的（位移看着像"卡"一下才开始/停下）。smoothstep 两端导数为 0，
         起势和落位都是渐入渐出。错峰量 0.34，波前更清楚。 */
      var t = Math.max(0, Math.min(1, (escAmt - sc * 0.34) / 0.66));
      return t * t * (3 - 2 * t);
    }

    /**
     * 越界裁切高度：按当前散开幅度算，不再用固定的 420px。
     *
     * 420px 是“绝对不裁”的保险值，但它会让 `.dem-mosaic-clip` 在**任何**
     * 开启扩散的菜单里都变成一块大十倍的绘制区；即使档位很低、escAmt=0，
     * 那块透明区域也一直挂在合成层上。面板重开时这一层要先栅格化，
     * 看起来就是“开了扩散以后面板要晚一拍才出来”。
     *
     * 实际最大位移 = 轨道高 × SCATTER_REACH × scatterAmount，fall 再乘 1.3；
     * 这里按 1.35 倍 + 10px 余量取整，再夹到 24–140px，既够飞也不铺张。
     */
    function scatterClipOf(s) {
      var amt = s && isFinite(s.scatterAmount) ? s.scatterAmount : DEFAULT_SETTINGS.scatterAmount;
      var reach = TRACK_HEIGHT * SCATTER_REACH * amt;
      var clip = Math.ceil(reach * 1.35 + 10);
      return Math.max(24, Math.min(140, clip));
    }

    function scatterPose(style, sc, life, cell, amount, waveT) {
      /* 幅度兜底：`amount` 不是有限数时用默认值 —— 否则 dy = NaN，
         `translate3d` 整条作废，格子会僵在原点（见 tick 里的"有限性兜底"）。 */
      var amt = isFinite(amount) ? amount : DEFAULT_SETTINGS.scatterAmount;
      var reach = TRACK_HEIGHT * SCATTER_REACH * amt;
      if (style === "drift") {
        var ed = sc * (0.35 + 0.65 * life);
        var sway = Math.sin(waveT * 1.7 + cell.gx * 0.08 + cell.gy * 0.35);
        return { dy: cell.dir * cell.jit * reach * ed * (0.82 + 0.3 * sway), scale: 1, opMul: 1 - 0.4 * ed };
      }
      if (style === "fall") {
        /* 像"掉下去"：纵向按 life² 加速（起手慢、越掉越快），且绝大多数朝下，
           朝上的只有三成幅度 —— 否则和飞沫看不出区别。 */
        var ef = sc * (0.20 + 0.80 * life * life);
        /* 用每格固定的 `esc` 而不是每轮重掷的 `dir` 来定方向：
           94% 朝下、6% 朝上，一眼就能和"飞沫"分开。 */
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

    /** paint 之前执行副作用。宿主 React 自带 useLayoutEffect，不再做降级回退。 */
    var useLayout = React.useLayoutEffect;

    /**
     * 吸附曲线（纯函数，`t` 单位秒）：从 `from` 滑到 `to`，初速 `v0`（pct/秒）。
     *
     * 临界阻尼的闭式解，不积分、不看帧率 —— 掉帧时同一时刻的位置照样对得上：
     *   x(t) = to + (A + B·t)·e^(−ωt)，A = from − to，B = v0 + ω·A
     *
     * `v0` 的夹取是这段动画的关键：
     *   · 朝目标的分量超过 ω·|A| 就会冲过档位再荡回来 —— 那是弹跳，不是吸附，
     *     所以夹在临界速度以内（超过的部分本来就该由"落位"吃掉，而不是让滑块飞过去）；
     *   · 背离目标的初速保留（指尖甩反了要能"被接住"再回来），同样按临界值封顶。
     *
     * `omega` 可缺省：拖动松手吸附用 20（跟住指尖的势头）；点击 / 键盘换档
     * 不跑这条曲线，直接走 `.dem-knob / .dem-fill` 的 CSS 过渡。
     */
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

    /* ════════════════════════ 轨道动效引擎（公共循环 + 分风格实现）════════════════════════ */

    /**
     * 公共动效循环壳：马赛克与编排共用同一套生命周期：
     *   · IntersectionObserver 离开视口时自动停帧，回到视口立刻续跑；
     *   · document.hidden 时跳过 onFrame（rAF 仍照常排队，后台标签页由浏览器自行暂停或节流）；
     *   · prefers-reduced-motion: reduce 下只绘制一帧静态画面，靠 refresh() 按需重绘。
     * 霓虹风格纯走 GPU CSS 动画，不占用 rAF 循环。
     */
    function createRailLoop(observeTarget, onFrame) {
      var rafId = null;
      var lastTs = 0;
      var alive = true;
      var visible = true;
      var io = null;

      function prefersReducedMotion() {
        try {
          return typeof window.matchMedia === "function"
            && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        } catch (err) {
          return false;
        }
      }

      if (observeTarget && typeof IntersectionObserver === "function") {
        try {
          io = new IntersectionObserver(function (entries) {
            var entry = entries[entries.length - 1];
            visible = !!(entry && entry.isIntersecting);
            if (visible && alive && rafId === null) {
              lastTs = 0;
              rafId = window.requestAnimationFrame(tick);
            }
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
        /* 首次同步绘制用 performance.now()，紧随其后的 rAF 时间戳可能仍是该帧开始时刻。 */
        var dt = lastTs === 0 ? 0 : Math.max(0, Math.min(48, ts - lastTs));
        lastTs = ts;
        var reduced = prefersReducedMotion();
        /* 不在最高档的激光点阵可主动休眠，换档或拖动的 refresh 会再唤醒。 */
        var idle = !document.hidden && onFrame(dt, reduced) === false;
        if (reduced || idle) {
          rafId = null;
          return;
        }
        rafId = window.requestAnimationFrame(tick);
      }

      /* 同步跑第一帧：保证首帧 paint 即为最终画面，冷启动不闪烁。 */
      tick(typeof performance !== "undefined" ? performance.now() : Date.now());

      return {
        refresh: function () {
          if (!alive || !visible || rafId !== null) return;
          lastTs = 0;
          rafId = window.requestAnimationFrame(tick);
        },
        destroy: function () {
          alive = false;
          if (io !== null) {
            try { io.disconnect(); } catch (err) { /* 忽略 */ }
            io = null;
          }
          if (rafId !== null) {
            window.cancelAnimationFrame(rafId);
            rafId = null;
          }
        },
      };
    }

    /* 激光点阵源自 youqisibun/dsh-claude-effort-slider 的深色 paintDither。
       Copyright (c) 2026 youqisibun，MIT，见 LICENSE。 */
    function laserHash(a, b, c) {
      var h = (a | 0) * 374761393 + (b | 0) * 668265263 + (c | 0) * 1274126177;
      h = (h ^ (h >>> 13)) * 1274126177;
      h = h ^ (h >>> 16);
      return ((h >>> 0) % 100000) / 100000;
    }

    function ditherAlphaAt(x, w, col, row) {
      /* 参考的网格是**铺满整条轨道**的：左端只是暗，不是没有格子。 */
      var t = clamp01(x / Math.max(1, w));
      var ramp = 0.92 + 0.08 * t;
      var jitter = 0.25 + 0.75 * laserHash(col, row, 7);
      return clamp01(ramp * jitter);
    }
    /** 画一个圆角方块（像素底/面共用）。 */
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
    function valueNoise(col, row, timeSec, speed, seed) {
      var tt = timeSec * speed + laserHash(col, row, seed) * 17;
      var step = Math.floor(tt);
      var f = tt - step;
      var e = f * f * (3 - 2 * f);
      var a = laserHash(col, row, (step % 997) + seed * 11);
      var b = laserHash(col, row, ((step + 1) % 997) + seed * 11);
      return a + (b - a) * e;
    }

    function paintLaser(ctx, w, h, timeSec, rgb) {
      var progress = Math.min(1, timeSec / 1.6);
      var k = 1 - progress;
      var wash = ctx.createLinearGradient(0, 0, w, 0);
      var tint = "rgba(" + rgb.join(",") + ",";
      wash.addColorStop(0, tint + "0)");
      wash.addColorStop(clamp01(k - 0.08), tint + "0)");
      wash.addColorStop(clamp01(k + 0.18), tint + "0.3)");
      wash.addColorStop(1, tint + "0.75)");
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = wash;
      ctx.fillRect(0, 0, w, h);
      function lighten(amount) {
        return "rgb(" + rgb.map(function (v) {
          return Math.round(v + (255 - v) * amount);
        }).join(",") + ")";
      }
      var baseColor = lighten(0.60);
      var peakColor = lighten(0.72);
      var rows = ROWS;
      var cell = h / rows;
      var cols = Math.ceil(w / cell);
      for (var col = 0; col < cols; col += 1) {
        var x = col * cell;
        var t = clamp01(x / Math.max(1, w));
        /* 从右到左一条连续的坡道：左边只是更暗、更稀，不是另一套动画，
           所以波传过去时能和尾部自然衔接，不会有接缝。 */
        var fade = clamp01((t - 0.02) / 0.48);
        for (var row = 0; row < rows; row += 1) {
          var base = ditherAlphaAt(x, w, col, row);
          if (base < 0.05) continue;
          /* 进度条式推进：一条波前从右往左退，格子过了波前才亮，
             只在边缘留 ±2.5% 的参差，不破坏整体的扫描感。 */
          var front = 1 - progress;
          var edgeJit = (laserHash(col, row, 31) - 0.5) * 0.05;
          if (t < front + edgeJit) continue;
          var appear = 0.35 + 0.65 * clamp01((t - front - edgeJit) / 0.04);
          /* 每一行各自一条波，但**一律向左**：波峰数、速度、相位按行随机，
             行与行之间不同步；尾部不另做动画，直接由同一条坡道衰减出来。
             注意：相位里**不能**掺每格的随机量 —— 那会让相邻格子的峰值先后颠倒，
             看上去就成了“有的脉冲往右走”。随机只加在形状/幅度/有无上。 */
          var rowWaves = 3 + Math.floor(laserHash(0, row, 47) * 5);
          var rowSpeed = 5.0 + 10.0 * laserHash(0, row, 43);
          var rowPhase = laserHash(0, row, 53) * Math.PI * 2;
          /* 第二列波：不同波长，但**相速度与第一列相同**（ω∝N），
             两列叠起来只是把图案搅得更随机，整体仍然刚性向左平移，不会互相追尾。 */
          var rowWaves2 = 2 + Math.floor(laserHash(0, row, 61) * 4);
          var rowSpeed2 = rowSpeed * (rowWaves2 / rowWaves);
          var rowPhase2 = laserHash(0, row, 71) * Math.PI * 2;
          var u1 = ((t * rowWaves * Math.PI * 2 + timeSec * rowSpeed + rowPhase) / (Math.PI * 2)) % 1;
          if (u1 < 0) u1 += 1;
          var u2 = ((t * rowWaves2 * Math.PI * 2 + timeSec * rowSpeed2 + rowPhase2) / (Math.PI * 2)) % 1;
          if (u2 < 0) u2 += 1;
          /* 彗星形脉冲：前缘陡、向右拖尾；指数按格随机只改“形状”，峰值时刻仍由相位决定 */
          var p1 = Math.pow(1 - u1, 2.6 + 3.4 * laserHash(col, row, 17));
          var p2 = Math.pow(1 - u2, 3.4);
          /* 两列取较大值会把整体亮度抬高，乘 0.85 压回来，保留“少数格子亮”的对比 */
          var pulse = Math.max(p1, p2 * (0.55 + 0.45 * laserHash(col, row, 19))) * 0.85;
          /* 越靠左越稀、越暗，但仍是连续的：没有"火尾专用"的缺格规则 */
          var flick = valueNoise(col, row, timeSec, 1.5, 5);
          var gap = (0.6 + 0.4 * clamp01((flick - (1 - fade) * 0.5) / 0.3));
          var vis = clamp01((t - 0.2) / 0.18);
          var ghost = 0.06 * clamp01((flick - 0.5) / 0.5) * (1 - vis);
          var baseAlpha = 0.04 + 0.96 * vis + ghost;
          var gridAlpha = clamp01(base * baseAlpha * gap * appear * 1.15 * (0.9 + 0.1 * laserHash(col, row, 29)));
          if (gridAlpha < 0.008) continue;
          var y = row * cell;
          var size = cell * 0.72; /* 深色：块占格 72% */
          ctx.globalAlpha = Math.min(1, gridAlpha * 0.55);
          ctx.fillStyle = baseColor;
          fillRoundRect(ctx, x + 0.5, y + 0.5, size, size, 1.1);
          /* 上层白色只跟着动画走：波峰经过时变白，推进前沿也会闪白 */
          var whiteAmt = clamp01(pulse * (0.35 + 0.65 * t)) * (0.55 + 0.45 * laserHash(col, row, 71));
          if (progress < 0.999) {
            /* 推进前沿：白色像素逐个冒出来（每格有各自的强度），铺满后接回脉冲 */
            var flash = clamp01(1 - (t - front) / 0.16) * (0.55 + 0.45 * laserHash(col, row, 73));
            whiteAmt = Math.max(whiteAmt, flash);
          }
          if (whiteAmt > 0.03) {
            ctx.globalAlpha = Math.min(1, gridAlpha * (0.1 + 0.72 * whiteAmt));
            ctx.fillStyle = peakColor;
            fillRoundRect(ctx, x + 0.5, y + 0.5, size, size, 0.7);
          }
        }
      }
      ctx.globalAlpha = 1; /* 收尾复位，避免影响下一帧的底晕 */
    }

    function createMosaicWave(opts) {
      var host = opts.host;
      var track = opts.trackEl;
      var bandH = bandHeightOf(settings);
      var canvas = document.createElement("canvas");
      var ctx = canvas.getContext("2d");
      if (!ctx) return null;
      /* 切换形态时清除经典粒子墙留下的越界裁切范围。 */
      track.style.setProperty("--dem-scatter-clip", "0px");
      host.style.overflow = "hidden";
      host.style.clipPath = "";
      canvas.className = "dem-wave";
      canvas.width = Math.ceil(opts.width * 2);
      canvas.height = bandH * 2;
      canvas.style.width = opts.width + "px";
      canvas.style.height = bandH + "px";
      host.appendChild(canvas);
      ctx.setTransform(canvas.width / opts.width, 0, 0, 2, 0, 0);
      var atEndNow = opts.burstArmedRef.current && opts.lvRef.current >= 0.9995;
      /* 打开菜单或重建引擎时本来就在最高档：直接进入常驻流动态（progress = 1），
         与霓虹的 data-run="static" 保持一致，不再重播 1.6s 从右向左的入场推进。 */
      var seconds = atEndNow ? 1.6 : 0;
      var staticAccent = null;

      var active = atEndNow;
      if (active) track.setAttribute("data-wave-on", "1");
      var lastWidth = "";
      var loop = createRailLoop(track, function (dt, reduced) {
        /* 点击时档位会先变化，拖动时又可能尚未提交档位。必须已点亮且确实到达端头。 */
        var atEnd = opts.burstArmedRef.current && opts.lvRef.current >= 0.9995;
        if (atEnd !== active) {
          active = atEnd;
          seconds = 0;
          if (active) {
            track.setAttribute("data-wave-on", "1");
          } else {
            track.removeAttribute("data-wave-on");
            ctx.clearRect(0, 0, canvas.width, canvas.height);
          }
        }
        if (!active) return false;
        var geom = opts.geomRef();
        if (!geom) return;
        var widthText = opts.fillWidthRef(geom).toFixed(2) + "px";
        if (widthText !== lastWidth) {
          host.style.width = lastWidth = widthText;
        }
        opts.tailSync(geom);
        if (reduced && seconds === 1.6 && staticAccent === settings.accent) return;
        staticAccent = reduced ? settings.accent : null;
        seconds = reduced ? 1.6 : seconds + dt / 1000;
        paintLaser(ctx, opts.width, bandH, seconds, hexToRgb(settings.accent));
      });
      return {
        refresh: loop.refresh,
        triggerBurst: function () {
          seconds = 0;
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          loop.refresh();
        },
        destroy: function () {
          loop.destroy();
          track.removeAttribute("data-wave-on");
          host.removeChild(canvas);
        },
      };
    }

    /**
     * 风格一：马赛克粒子墙引擎。
     * 在 host 里铺一面 cols × ROWS 的方块墙，按位移场 + 越界包络驱动：
     *   · 分母是填充宽度 `w`，墙永远紧贴旋钮；
     *   · 越往左越早脱离网格漂移/淡出，开启粒子越界时可冲出上下边界。
     */
    function createMosaicEngine(opts) {
      var host = opts.host;
      var width = opts.width;
      var lvRef = opts.lvRef;
      var fillWidthRef = opts.fillWidthRef;
      var burstPowerRef = opts.burstPowerRef;
      var tailSync = opts.tailSync;
      var topRef = opts.topRef;
      var softEdge = opts.softEdge;
      var geomRef = opts.geomRef;

      var cols = Math.max(4, Math.floor(width / CELL));
      var cells = [];
      var trackEl = opts.trackEl || (host.closest ? host.closest(".dem-track") : null);
      var lastClipPad = -1;
      var lastHostWidth = "";
      var lastOverflow = "";
      var lastClipPath = "";
      var escAmt = 0;
      var waveT = Math.random() * 4;
      var warnedNonFinite = false;

      var scatterOnAtMount = settings.scatterMode === "all"
        || (settings.scatterMode === "top" && (!topRef || topRef.current === true));
      if (scatterOnAtMount) escAmt = 1;

      while (host.firstChild) host.removeChild(host.firstChild);
      var frag = typeof document.createDocumentFragment === "function"
        ? document.createDocumentFragment()
        : host;

      var bandH = bandHeightOf(settings);
      var edgePad = bandH >= TRACK_HEIGHT ? 1 : 0;
      var cellH = (bandH - edgePad * 2) / ROWS;
      for (var gy = 0; gy < ROWS; gy += 1) {
        for (var gx = 0; gx < cols; gx += 1) {
          var el = document.createElement("i");
          el.className = "dem-cell";
          el.style.width = CELL.toFixed(2) + "px";
          el.style.height = cellH.toFixed(2) + "px";
          el.style.opacity = "0";
          cells.push({
            el: el,
            gx: gx * CELL,
            gy: edgePad + gy * cellH,
            life: hash01(gx + 1, gy + 3),
            jit: 0.45 + hash01(gx + 5, gy + 7) * 0.55,
            dir: hash01(gx + 9, gy + 11) < 0.5 ? -1 : 1,
            esc: hash01(gx + 13, gy + 17),
            cx: -999,
            op: -1,
            ver: -1,
            tf: "",
            out: false,
            placed: false,
          });
          frag.appendChild(el);
        }
      }
      if (frag !== host) host.appendChild(frag);

      var loop = createRailLoop(trackEl || host, function (dt) {
        var geom = geomRef ? geomRef() : null;
        var w = fillWidthRef(geom);
        if (!isFinite(w) || w < 0) w = 0;
        var widthText = w.toFixed(2);
        if (widthText !== lastHostWidth) {
          lastHostWidth = widthText;
          host.style.width = widthText + "px";
        }
        if (tailSync) tailSync(geom);

        var scatterMode = settings.scatterMode;
        var scattered = scatterMode === "all"
          || (scatterMode === "top" && (!topRef || topRef.current === true));
        var escTarget = scattered ? 1 : 0;
        var escTau = scattered ? 0.24 : 0.17;
        var escStep = 1 - Math.exp(-Math.min(50, dt) / 1000 / escTau);
        escAmt += (escTarget - escAmt) * escStep;
        if (Math.abs(escTarget - escAmt) < 0.002) escAmt = escTarget;

        var openBox = escAmt > 0.01;
        var clipPad = openBox ? scatterClipOf(settings) : 0;
        if (clipPad !== lastClipPad) {
          lastClipPad = clipPad;
          if (trackEl && trackEl.style && typeof trackEl.style.setProperty === "function") {
            trackEl.style.setProperty("--dem-scatter-clip", clipPad + "px");
          }
        }
        var overflow = openBox ? "visible" : "hidden";
        if (overflow !== lastOverflow) {
          lastOverflow = overflow;
          host.style.overflow = overflow;
        }
        var clipPath = openBox
          ? "inset(-" + clipPad + "px var(--dem-knob-tail-inset,15px) -" + clipPad + "px 0px)"
          : "inset(0px var(--dem-knob-tail-inset,15px) 0px 0px)";
        if (clipPath !== lastClipPath) {
          lastClipPath = clipPath;
          host.style.clipPath = clipPath;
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

        for (var i = 0; i < cells.length; i += 1) {
          var c = cells[i];
          if (w < CELL || c.gx > (softEdge ? w : w - CELL)) {
            if (c.op !== 0) { c.op = 0; c.el.style.opacity = "0"; }
            continue;
          }

          var amp = ampOf(c.gx, w);
          if (amp <= 0) {
            if (c.op !== 1) { c.op = 1; c.el.style.opacity = "1"; }
            if (c.out || !c.placed) {
              c.out = false;
              c.placed = true;
              var wallTf = "translate3d(" + c.gx.toFixed(2) + "px," + c.gy.toFixed(2) + "px,0)";
              c.tf = wallTf;
              c.el.style.transform = wallTf;
            }
            if (c.cx < -90 || c.ver !== paletteVersion) {
              c.cx = c.gx;
              c.ver = paletteVersion;
              c.el.style.background = cellColor(c.gx, w);
            }
            continue;
          }

          c.out = true;
          c.life += speedBase * (0.2 + 0.8 * amp) * dtSec;
          if (c.life >= 1) {
            c.life -= 1;
            c.dir = Math.random() < 0.5 ? -1 : 1;
            c.jit = 0.45 + Math.random() * 0.55;
          }

          var drift = amp * w * DRIFT_SPAN;
          if (drift > c.gx + CELL * MAX_DRIFT_CELLS) drift = c.gx + CELL * MAX_DRIFT_CELLS;
          var x = c.gx - drift * c.life;

          var y = c.gy;
          var scale = 1;
          var ex = 0;
          var poseMul = 1;
          if (escAmt > 0 && w > 0) {
            var dEdge = 1 - c.gx / w;
            var sc = dEdge <= SCATTER_DEAD
              ? 0
              : Math.pow((dEdge - SCATTER_DEAD) / (1 - SCATTER_DEAD), 1.1);
            if (sc > 0 && c.esc < SCATTER_FLOOR + SCATTER_GAIN * sc) {
              var local = scatterLocal(escAmt, sc);
              if (local > 0) {
                var pose = scatterPose(settings.scatterStyle, sc, c.life, c, settings.scatterAmount, waveT);
                ex = sc * local;
                y = c.gy + pose.dy * local;
                scale = 1 - (1 - pose.scale) * local;
                poseMul = pose.opMul;
                x -= (c.esc - 0.5) * 12 * ex;
              }
            }
          }

          var fadeAmt = Math.min(1, amp * 4.5);
          var op = 1 - fadeAmt * Math.pow(c.life, FADE_POWER);
          if (c.life < FADE_IN_SPAN) op *= c.life / FADE_IN_SPAN;
          var edge = w > 0 ? Math.min(1, Math.max(0, x) / (0.18 * w)) : 1;
          op *= ex > 0 ? edge + (1 - edge) * 0.85 : edge;
          if (ex > 0) op *= poseMul;
          if (x < 0) op = ex > 0 ? op * Math.max(0, 1 + x / 2) : 0;

          var badX = !isFinite(x);
          var badY = !isFinite(y);
          if (badX) { x = c.gx; c.cx = -999; }
          if (badY) { y = c.gy; c.cx = -999; }
          if ((badX || badY) && !warnedNonFinite && typeof console !== "undefined") {
            warnedNonFinite = true;
            try {
              console.warn("[" + PACKAGE_ID + "] 粒子位移出现非有限值", {
                gx: c.gx, gy: c.gy, w: w, amount: settings.scatterAmount, style: settings.scatterStyle,
              });
            } catch (err) { /* 忽略 */ }
          }
          if (!isFinite(scale) || scale <= 0) scale = 1;
          if (!isFinite(op)) op = 0;

          if (Math.abs(op - c.op) > 0.02) { c.op = op; c.el.style.opacity = op.toFixed(2); }
          if (Math.abs(x - c.cx) > CELL || c.ver !== paletteVersion) {
            c.cx = x;
            c.ver = paletteVersion;
            c.el.style.background = cellColor(x, w);
          }
          var tf = "translate3d(" + x.toFixed(1) + "px," + y.toFixed(1) + "px,0)"
            + (scale !== 1 ? " scale(" + scale.toFixed(2) + ")" : "");
          if (c.tf !== tf) {
            c.tf = tf;
            c.el.style.transform = tf;
          }
        }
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
          while (host.firstChild) host.removeChild(host.firstChild);
        },
      };
    }

    /** 兼容无 CanvasRenderingContext2D.roundRect 的旧内核：绘一颗超椭圆/圆角节点。 */
    function fillPillRect(ctx, x, y, w, h, r) {
      var rad = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
      ctx.beginPath();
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
      ctx.fill();
    }

    /**
     * 风格三：编排（Harness）节点甩浪引擎。
     * 以 DSH 标志性的超椭圆节点队列 + 平滑二次贝塞尔光链表达编排节奏：
     *   · 未激活区：休眠静止；
     *   · 低 / 中档：慢速轻微柔晃（约 1.1 rad/s，±0.75–1.3px），有呼吸感但不抢眼；
     *   · Max 最高档：切入瞬间由滑块甩出大波浪并回弹翻涌向左；
     *     停留期间波动频率提至约 5 倍，且每隔 2.5–4.6s（随速度缩放）不定时自发余甩。
     */
    /**
     * 风格三：编排（Harness）Canvas 超椭圆节点光链引擎。
     * 融合方案 B1（节点即刻度、无内竖杠）+ 极光丝绸波幕 + 拖动拨弦 + 波峰甩出的音符：
     *   · 按档位段数精确等分节点网格，每个档位（含默认档）严丝合缝落在主控锚点节点正中心；
     *   · 低/中档慢速柔晃 + 拖动实时拨弦传导；切入 Max 瞬间大甩浪 + 极光波幕 + 波峰甩出的音符。
     */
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
        } catch (err) { /* 降级 Array.from */ }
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

    /* 离屏贴图缓存：每个符号/Emoji 按当前高亮色只烘焙一次到 64×64 离屏 Canvas，
       动画热路径只做 ctx.drawImage，彻底消除彩色 Emoji 每帧 shadowBlur + fillText 卡顿。 */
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

    function createHarnessEngine(opts) {
      var canvas = opts.canvas;
      var trackEl = opts.trackEl;
      var lvRef = opts.lvRef;
      var topRef = opts.topRef;
      var draggingRef = opts.draggingRef;
      var geomRef = opts.geomRef;
      var countRef = opts.countRef;
      var defaultIndexRef = opts.defaultIndexRef;
      var activeMarkRef = opts.activeMarkRef;

      var phase = Math.random() * 6.28;
      var isMaxAtMount = !!(topRef && topRef.current === true);
      var maxMotion = isMaxAtMount ? 1 : 0;
      var whips = [];
      var notes = [];
      var knobBloom = 0;
      var dragImpulse = 0;

      function nextAmbientDelay() {
        var sp = clampNum(settings.burstSpeed, 0.6, 1.4, DEFAULT_SETTINGS.burstSpeed);
        return (2.5 + Math.random() * 2.1) / sp;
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

      function traceSpline(ctx, pts, anchorX, midY) {
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (var p = 0; p < pts.length - 1; p += 1) {
          var cur = pts[p];
          var nxt = pts[p + 1];
          ctx.quadraticCurveTo(cur.x, cur.y, (cur.x + nxt.x) * 0.5, (cur.y + nxt.y) * 0.5);
        }
        var lastPt = pts[pts.length - 1];
        ctx.quadraticCurveTo(lastPt.x, lastPt.y, anchorX, midY);
      }

      var loop = createRailLoop(trackEl || canvas, function (dt, reduced) {
        if (!canvas || typeof canvas.getContext !== "function") return;
        var cw = canvas.clientWidth || (trackEl ? trackEl.clientWidth : 0);
        var ch = canvas.clientHeight || (TRACK_HEIGHT + 48);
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

        /* Max 档待机时不定时触发余甩（减弱动画模式下不自动发射） */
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
        /* 关掉波峰符号后立刻清空在飞的，避免"关了还飘一会儿"。 */
        var notePack = harnessNotePackOf(settings);
        if (notePack.length === 0 && notes.length > 0) notes.length = 0;
        for (var ni = notes.length - 1; ni >= 0; ni -= 1) {
          var note = notes[ni];
          note.life += dtSec;
          note.rot += note.spin * dtSec;
          var sway = Math.sin(note.life * note.swayFreq + note.swayPhase) * note.swayAmp;
          note.x += (note.vx + sway) * dtSec;
          note.y += note.vy * dtSec;
          note.vy *= 0.975;
          if (reduced || note.life >= note.maxLife) notes.splice(ni, 1);
        }

        var geom = geomRef ? geomRef() : null;
        var lv = isFinite(lvRef.current) ? clamp01(lvRef.current) : 0;
        var knobW = knobWidthOf(settings);
        var knobLeft = geom && isFinite(geom.left) ? geom.left : Math.max(0, (cw - knobW) * lv);
        var knobRight = geom && isFinite(geom.right) ? geom.right : Math.min(cw, knobLeft + knobW);
        var activeEdge = Math.max(0, knobLeft - 2);
        var midY = ch * 0.5;
        var rgb = palette.rgb;
        var rgbStr = rgb[0] + "," + rgb[1] + "," + rgb[2];
        var hc = harnessColorsOf(settings.accent);
        var brStr = hc.brightStr;
        var whipGain = (atTop || lv >= 0.96) ? 1 : Math.max(0.28, maxMotion);

        /* 按当前档位数将有效行程等分为整数子格（约 13.5px），让每个档位严格命中节点正中心 */
        var cnt = countRef && countRef.current > 1 ? countRef.current : 4;
        var defIdx = defaultIndexRef && typeof defaultIndexRef.current === "number" ? defaultIndexRef.current : 1;
        var hoverIdx = activeMarkRef && typeof activeMarkRef.current === "number" ? activeMarkRef.current : -1;
        var travel = Math.max(0, cw - knobW);
        var startX = knobW * 0.5;
        var segs = Math.max(1, cnt - 1);
        var subs = Math.max(3, Math.round((travel / segs) / 13.5));
        var totalNodes = segs * subs;

        var activePts = [];

        /* 1. 休眠节点（方案 B1 纯实心主控锚点层级，无内竖杠）+ 激活节点轨迹计算 */
        for (var idx = 0; idx <= totalNodes; idx += 1) {
          var nx = startX + (totalNodes > 0 ? (travel * idx) / totalNodes : 0);
          var isDetent = (idx % subs === 0);
          var dIdx = isDetent ? Math.round(idx / subs) : -1;
          var isDef = dIdx === defIdx;
          var isHovered = hoverIdx >= 0 && dIdx === hoverIdx;

          if (nx > knobRight + 2) {
            var dw = isDef ? 5.8 : isDetent ? 5.2 : 4.6;
            var dh = isHovered ? 16.0 : isDef ? 15.5 : isDetent ? 12.2 : 8.4;
            ctx.save();
            if (isHovered || isDef) {
              ctx.shadowColor = "rgba(" + brStr + "," + (isHovered ? "0.85" : "0.42") + ")";
              ctx.shadowBlur = isHovered ? 8 : 5;
            }
            if (isHovered) {
              ctx.fillStyle = "rgba(226,239,255,0.96)";
            } else if (isDef) {
              ctx.fillStyle = "rgba(" + rgbStr + ",0.58)";
            } else if (isDetent) {
              ctx.fillStyle = "rgba(" + rgbStr + ",0.38)";
            } else {
              ctx.fillStyle = "rgba(" + rgbStr + ",0.21)";
            }
            fillPillRect(ctx, nx - dw * 0.5, midY - dh * 0.5, dw, dh, dw * 0.46);
            ctx.restore();
            continue;
          }
          if (nx > activeEdge) continue; /* 旋钮本体下方跳过，不透出半透明边缘 */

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

            /* 拖动拨弦波纹传导 */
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

            /* 甩浪波峰甩出音符：被波峰带起后顺着波的传播方向横向甩向左，
               竖直只做小幅上抛；出生点收拢在波峰附近，才拉得出一条轨迹。 */
            if (notePack.length > 0 && peakSpawn > 0.52 && Math.random() < 0.16 && notes.length < 10) {
              var pickedGlyph = settings.harnessNoteStyle === "notes"
                ? (Math.random() > 0.45 ? "\u266A" : "\u266B")
                : notePack[Math.floor(Math.random() * notePack.length)];
              notes.push({
                x: nx + (Math.random() - 0.5) * 16,
                y: midY + dy + (dy < 0 ? -1 : 1) * (4 + Math.random() * 8),
                vx: -95 - Math.random() * 75,
                vy: (dy < 0 ? -1 : 1) * (14 + Math.random() * 20),
                life: 0,
                maxLife: 0.85 + Math.random() * 0.5,
                note: pickedGlyph,
                mono: isMonoNoteGlyph(pickedGlyph),
                size: 14 + Math.random() * 5,
                rot: (Math.random() - 0.5) * 0.5,
                spin: (Math.random() - 0.5) * 0.5,
                swayAmp: 2 + Math.random() * 2,
                swayFreq: 3.5 + Math.random() * 1.5,
                swayPhase: Math.random() * Math.PI * 2,
              });
            }
          }

          var baseW = isDef ? 5.8 : isDetent ? 5.2 : 4.8;
          var baseH = isDef ? 14.5 : isDetent ? 11.8 : 8.8;
          activePts.push({
            x: nx,
            y: midY + dy,
            w: baseW + Math.min(2.0, energy * 1.4),
            h: baseH + stretch + (isHovered ? 3.5 : 0),
            alpha: edgeL * Math.min(1, 0.68 + norm * 0.28 + energy * 0.34 + (isDetent ? 0.08 : 0)),
            energy: energy,
            edgeL: edgeL,
            isHovered: isHovered,
          });
        }

        /* 2. 极光丝绸波幕 + 主二次贝塞尔光丝 */
        if (activePts.length > 0) {
          var lastPt = activePts[activePts.length - 1];
          var anchorX = Math.max(lastPt.x, knobLeft + 1);

          /* 2a. 方案 B 极光丝绸波幕：沿主光丝曲线向轨道下缘铺开柔和冰青幕布 */
          var rg = ctx.createLinearGradient(0, midY - 18, 0, midY + 15);
          rg.addColorStop(0, "rgba(225,244,255," + (0.11 + maxMotion * 0.08).toFixed(2) + ")");
          rg.addColorStop(0.55, "rgba(" + brStr + "," + (0.07 + maxMotion * 0.05).toFixed(2) + ")");
          rg.addColorStop(1, "rgba(" + rgbStr + ",0)");
          ctx.save();
          traceSpline(ctx, activePts, anchorX, midY);
          ctx.lineTo(anchorX, midY + 14);
          ctx.lineTo(activePts[0].x, midY + 14);
          ctx.closePath();
          ctx.fillStyle = rg;
          ctx.fill();
          ctx.restore();

          /* 2b. 主光丝：柔和亮青外晕 + 冰白丝芯 */
          ctx.save();
          traceSpline(ctx, activePts, anchorX, midY);
          ctx.lineCap = "round";
          var ag = ctx.createLinearGradient(0, 0, Math.max(1, anchorX), 0);
          ag.addColorStop(0, "rgba(" + rgbStr + ",0)");
          ag.addColorStop(0.24, "rgba(" + rgbStr + "," + (0.35 + maxMotion * 0.25).toFixed(2) + ")");
          ag.addColorStop(1, "rgba(" + brStr + "," + (0.65 + maxMotion * 0.28).toFixed(2) + ")");
          ctx.strokeStyle = ag;
          ctx.lineWidth = 2.8 + maxMotion * 0.7;
          ctx.stroke();

          var lg = ctx.createLinearGradient(0, 0, Math.max(1, anchorX), 0);
          lg.addColorStop(0, "rgba(255,255,255,0)");
          lg.addColorStop(0.20, "rgba(235,244,255," + (0.45 + maxMotion * 0.26).toFixed(2) + ")");
          lg.addColorStop(1, "rgba(255,255,255," + (0.78 + maxMotion * 0.22).toFixed(2) + ")");
          ctx.strokeStyle = lg;
          ctx.lineWidth = 1.5 + maxMotion * 0.45;
          ctx.shadowColor = "rgba(" + brStr + ",0.90)";
          ctx.shadowBlur = 5 + maxMotion * 6;
          ctx.stroke();
          ctx.restore();
        }

        /* 3. 甩浪发射时，在滑块左缘补一记柔和光晕脉冲 */
        if (knobBloom > 0.02 && activeEdge > 4 && isFinite(knobLeft) && isFinite(midY)) {
          var br = 16 + knobBloom * 14;
          var bg = ctx.createRadialGradient(knobLeft, midY, 1, knobLeft, midY, br);
          bg.addColorStop(0, "rgba(245,250,255," + (0.58 * knobBloom).toFixed(2) + ")");
          bg.addColorStop(0.45, "rgba(" + brStr + "," + (0.36 * knobBloom).toFixed(2) + ")");
          bg.addColorStop(1, "rgba(" + rgbStr + ",0)");
          ctx.fillStyle = bg;
          ctx.fillRect(knobLeft - br, midY - br, br * 2, br * 2);
        }

        /* 4. 绘制激活超椭圆节点与浪峰高光 */
        for (var a = 0; a < activePts.length; a += 1) {
          var pt = activePts[a];
          if (!isFinite(pt.x) || !isFinite(pt.y)) continue;
          if (pt.energy > 0.07 || pt.isHovered) {
            var eGlow = pt.energy + (pt.isHovered ? 0.55 : 0);
            var glowR = 9 + eGlow * 10;
            var gg = ctx.createRadialGradient(pt.x, pt.y, 1, pt.x, pt.y, glowR);
            gg.addColorStop(0, "rgba(242,249,255," + Math.min(0.68, eGlow * 0.52 * pt.edgeL).toFixed(2) + ")");
            gg.addColorStop(0.5, "rgba(" + brStr + "," + Math.min(0.48, eGlow * 0.40 * pt.edgeL).toFixed(2) + ")");
            gg.addColorStop(1, "rgba(" + rgbStr + ",0)");
            ctx.fillStyle = gg;
            ctx.fillRect(pt.x - glowR, pt.y - glowR, glowR * 2, glowR * 2);
          }
          var rx = pt.x - pt.w * 0.5;
          var ry = pt.y - pt.h * 0.5;
          var rr = Math.min(pt.w * 0.48, 3.2);
          /* 激活节点用冷蓝白而不是纯白：纯白 (250,253,255) 在深蓝底上一排排铺开，
             整条轨道会被这些点撑得发白、丢掉"深海"的分量；改成与主色同族的浅蓝白，
             既保留点亮的亮度差，也让蓝底重新成为主色。 */
          ctx.fillStyle = "rgba(222,236,255," + pt.alpha.toFixed(2) + ")";
          fillPillRect(ctx, rx, ry, pt.w, pt.h, rr);
          ctx.strokeStyle = "rgba(" + rgbStr + "," + ((pt.isHovered ? 0.65 : 0.34) * pt.edgeL).toFixed(2) + ")";
          ctx.lineWidth = pt.isHovered ? 1.15 : 0.8;
          ctx.stroke();
        }

        /* 5. 波峰甩出的符号 / Emoji（走 64×64 离屏贴图缓存，避免彩色 Emoji 每帧 shadowBlur + fillText 掉帧） */
        if (notes.length > 0) {
          ctx.save();
          for (var nk = 0; nk < notes.length; nk += 1) {
            var nt = notes[nk];
            if (!isFinite(nt.x) || !isFinite(nt.y)) continue;
            var na = Math.max(0, 1 - nt.life / nt.maxLife);
            var sprite = getHarnessGlyphSprite(nt.note, nt.mono, brStr);
            ctx.save();
            ctx.translate(nt.x, nt.y);
            ctx.rotate(nt.rot);
            if (sprite) {
              var drawW = nt.size * 2;
              ctx.globalAlpha = na;
              ctx.drawImage(sprite, -drawW * 0.5, -drawW * 0.5, drawW, drawW);
            } else {
              ctx.textAlign = "center";
              ctx.textBaseline = "middle";
              ctx.font = (nt.mono ? "600 " : "") + nt.size.toFixed(1)
                + (nt.mono ? "px 'Segoe UI Symbol','Segoe UI',serif" : "px 'Segoe UI Emoji','Apple Color Emoji','Noto Color Emoji',sans-serif");
              ctx.globalAlpha = na;
              ctx.fillStyle = "rgba(252,254,255,0.99)";
              ctx.fillText(nt.note, 0, 0);
            }
            ctx.restore();
          }
          ctx.restore();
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
          if (canvas && typeof canvas.getContext === "function") {
            var ctx = canvas.getContext("2d");
            if (ctx) ctx.clearRect(0, 0, canvas.width || 0, canvas.height || 0);
          }
        },
      };
    }

    /* ════════════════════════ 轨道组件 ════════════════════════ */

    /**
     * 一条滑轨。档位数量、名字全部来自外部传入的 levels —— 本组件不认识任何固定档位。
     */
    function EffortTrack(props) {
      var levels = props.levels;
      var count = levels.length;
      var index = Math.max(0, Math.min(count - 1, props.index));
      /* 订阅版式设置：改"点亮样式"要立刻换到对应动画，不能等下次重渲染。 */
      var liveSettings = React.useSyncExternalStore(subscribeSettings, getSettings, getSettings);
      /**
       * 渲染用的设置 = 内存里那一份（`liveSettings`）。
       * 这里不能再拿 localStorage 覆盖：宿主通道拉回来的值由 `pullHostSettings` 同步进来。
       */
      var viewSettings = liveSettings;
      var viewSettingsRef = React.useRef(viewSettings);
      viewSettingsRef.current = viewSettings;

      var trackRef = React.useRef(null);
      var mosaicRef = React.useRef(null);
      var harnessCanvasRef = React.useRef(null);
      var fillRef = React.useRef(null);
      var engineRef = React.useRef(null);
      var markElsRef = React.useRef([]);
      var activeMarkRef = React.useRef(-1);

      /* 拖动状态走 state 驱动 data-dragging；拖动和吸附途中的每帧连续位置
         放进 livePctRef 并直接写 DOM，避免高刷屏上每秒 60–165 次整组件 React 重渲染。 */
      var _drag = React.useState(false);
      var dragging = _drag[0];
      var setDragging = _drag[1];
      var draggingRef = React.useRef(false);
      draggingRef.current = dragging;

      var livePctRef = React.useRef(null);

      /* 乐观档位：松手瞬间先把旋钮落到目标档，不等宿主空闲回写。 */
      var _localIdx = React.useState(null);
      var localIndex = _localIdx[0];
      var setLocalIndex = _localIdx[1];

      /* 吸附中：`snapping` 只用来在这段动画里关掉 knob / fill 的 CSS 过渡
         （两套曲线同时存在会互相追，滑块和填充错位）。位置本身由 rAF 逐帧直写 DOM。 */
      var _snap = React.useState(false);
      var snapping = _snap[0];
      var setSnapping = _snap[1];
      /** 正在跑的吸附：{ raf, from, to, v0, t0 }。同一时刻只允许一条。 */
      var settleRef = React.useRef(null);
      var settleEndRafRef = React.useRef(null);
      /* 最近一次指针采样（位置 + 时间戳）：松手时用它算初速，让吸附接着指尖的势头。 */
      var lastMoveRef = React.useRef(null);

      /* 拉到最高档时给粒子一次轻抬速（定稿 `burstPower`）：值是强度 × 1.9 或强度，
         按 **每秒 3.0** 衰减（`BURST_DECAY_PER_SEC`，再乘面板的点亮速度）；它只叠加
         0.06× 的小抬速，顶部速度由 `topBoost` 稳定托住，所以不会很快掉回基础速度。 */
      var burstPowerRef = React.useRef(0);

      var _useState = React.useState(0);
      var width = _useState[0];
      var setWidth = _useState[1];
      var widthRef = React.useRef(width);
      widthRef.current = width;
      /* 首帧量宽之前 width=0，旋钮会被算到最左端（left≈14px）；useLayout 量到真实
         宽度后改成真实档位，而 `.dem-knob` 的 `transition:left .3s` 会把这次
         **测量修正**当成一次正常换档播放出来 —— 每次打开菜单都从最左划到档位。
         这里用 data-ready 先隐藏轨道，等真实档位和宽度都到位后再显形；显形后的
         第一帧仍用 data-measured=0 关过渡，下一帧才恢复动画。 */
      var _measured = React.useState(false);
      var measured = _measured[0];
      var setMeasured = _measured[1];
      /* 首帧的“档位已就绪”闸门：目录快照可能比轨道挂载晚一拍，这时 index 只能
         回退到 0。先隐藏整条轨道，等真实档位到位后一次性显示在正确位置；
         可见后的第一帧仍关过渡，下一帧才恢复，避免 0 → 档位被当成换档动画播。 */
      var _introDone = React.useState(false);
      var introDone = _introDone[0];
      var setIntroDone = _introDone[1];

      var _burst = React.useState(false);
      var burst = _burst[0];
      var setBurst = _burst[1];

      /* 霓虹风格的动效序号：每点亮一次 +1，用它当 key 让擦除和烟花重新挂载重播。 */
      var _codexSeq = React.useState(0);
      var codexSeq = _codexSeq[0];
      var setCodexSeq = _codexSeq[1];

      var topIndex = count - 1;
      /* 显示用的档位与位置：拖动/吸附中读 livePctRef（和 DOM 直写同源，中途若触发重渲染不跳变），
         其余时候跟乐观档位 / 后端档位。 */
      var shownIndex = localIndex !== null ? Math.max(0, Math.min(topIndex, localIndex)) : index;
      var shownPct = livePctRef.current !== null ? livePctRef.current : pctOfIndex(shownIndex, count);
      /* 事件处理器绑在挂载时（[] 依赖），读到的是闭包里的旧 state；
         吸附起点必须读"此刻真实显示的位置"，所以每帧同步一份到 ref。 */
      var shownPctRef = React.useRef(shownPct);
      shownPctRef.current = shownPct;
      var landMs = typeof props.landMs === "number" && props.landMs >= 0
        ? props.landMs
        : CLICK_LAND_MS;
      /* 定稿的 `lv` 是 `range.value / 100` —— **0–1 的连续值**，不是档位序号。
         拖动途中它连续变大，松手停在某档，速度因此是随位置平滑变化的。
         这里直接用显示位置，语义和定稿一致；最高档就是 1。
         注意它必须在这个位置定义：放到前面会读到 undefined，被兜成 0，速度永远最低档。 */
      var lvRef = React.useRef(0);
      lvRef.current = isFinite(shownPct) ? Math.max(0, Math.min(1, shownPct)) : 0;

      /* 后端回读的档位一变，就把显示权交回 props；写回失败回滚时也靠它复位。 */
      var prevPropIndexRef = React.useRef(index);
      React.useEffect(function () {
        if (prevPropIndexRef.current === index) return;
        prevPropIndexRef.current = index;
        setLocalIndex(null);
      }, [index]);

      /* 尺寸变化 → 重建墙面网格（格子边长固定，列数随宽度变）。
         量宽在 layout 阶段做；量到有效宽度时同步打开 measured，
         不再等 useEffect 的下一帧。建墙本身也在 layout 阶段完成，
         用 DocumentFragment 压住插入成本，保证首次打开就是最终画面。 */
      useLayout(function () {
        var track = trackRef.current;
        if (!track) return undefined;
        function measure() {
          /* 用布局宽度，不用 getBoundingClientRect：菜单弹层打开时通常还带着
             一次 scale 入场动画，rect 会把缩放后的宽度量进来，轨道就会先窄一截。
             clientWidth 不受 transform 影响，菜单还在放大时也能拿到最终布局宽度。 */
          var w = track.clientWidth;
          if (!(w > 0) && typeof track.getBoundingClientRect === "function") {
            w = track.getBoundingClientRect().width;
          }
          /* 先落宽度，再开闸：万一环境不做批处理，也不会先渲染一帧
             “measured=true 但 width 还是 0”的轨道，把旋钮闪到最左边。 */
          setWidth(function (prev) { return Math.abs(prev - w) < 1 ? prev : w; });
          if (w > 0) setMeasured(true);
        }
        measure();
        if (typeof ResizeObserver !== "function") return undefined;
        var ro = new ResizeObserver(measure);
        ro.observe(track);
        return function () { ro.disconnect(); };
      }, []);

      /* indexReady 由 ConnectedTrack 传入：目录里已经有真实档位（或用户刚点了一档）
         才允许轨道显形。显形后等一帧再开 CSS 过渡，这样第一帧的落位不会动。 */
      var indexReady = props.indexReady !== false;
      var ready = measured && indexReady;
      React.useEffect(function () {
        if (!ready || introDone) return undefined;
        var raf = window.requestAnimationFrame(function () { setIntroDone(true); });
        return function () {
          if (raf) window.cancelAnimationFrame(raf);
        };
      }, [ready, introDone]);

      /* 墙宽每帧直读滑块真实渲染位置（不按 pct 预推），.3s 缓动途中粒子墙也紧贴滑块。 */
      var knobRef = React.useRef(null);
      /* ── 端点形变 ─────────────────────────────────────────────────────
         只写 CSS 变量，不碰 left / width / 填充几何：
           · 滑块 transform-origin 固定在圆心 → 拉长/压扁时中心锚点不动；
           · 轨道玻璃壳、色带、粒子层都吃同一组 `--dem-rail-*`，围绕滑块
             右缘/圆心做同一方向的拉伸，轨道和色轨不会再各动各的；
           · 横向只有滑块越过 0 / 1 端点继续外拉才触发；中段横向拖动完全静止；
             纵向则由按下点位移触发，中段上下拖也能拉伸。
         形变值由 rAF 平滑追目标；松手或回到中段后回弹到 1。 */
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
      function writeDeform(s) {
        var track = trackRef.current;
        if (!track || !track.style || typeof track.style.setProperty !== "function") return;
        track.style.setProperty("--dem-knob-sx", s.knobSx.toFixed(4));
        track.style.setProperty("--dem-knob-sy", s.knobSy.toFixed(4));
        track.style.setProperty("--dem-knob-ty", s.knobTy.toFixed(2) + "px");
        /* 轨道玻璃壳、玻璃罩、刻度层、填充、粒子、编排光链共用同一组值，且锚点统一；
           所以空槽、挡位刻度、色轨与光链会像一整块软体玻璃一起形变回弹。 */
        track.style.setProperty("--dem-rail-sx", s.railSx.toFixed(4));
        track.style.setProperty("--dem-rail-sy", s.railSy.toFixed(4));
        track.style.setProperty("--dem-rail-ty", s.railTy.toFixed(2) + "px");
        /* 色带 / 粒子层不能比滑块更高：横向拉伸时滑块会被压扁，若色带仍按
           railSy 缩放，就会在滑块上下各露出一条蓝色边。取两者的较小值，
           色带始终收在滑块可见高度以内；竖向拉伸时滑块更高，色带维持轨道
           本身的高度，也不会撑出轨道。 */
        track.style.setProperty("--dem-fill-sy", Math.min(s.knobSy, s.railSy).toFixed(4));
        track.style.setProperty("--dem-rail-skew", s.railSkewX.toFixed(3) + "deg");
        track.style.setProperty("--dem-rail-skew-y", s.railSkewY.toFixed(3) + "deg");
        /* 端点形变锚在**滑块这一侧的轨道端点**：
           左端锚轨道左缘，右端锚滑块右缘；玻璃和色带都从这里向轨道内侧伸展，
           这样轨道不会越过滑块，色带也不会和玻璃脱开。 */
        if (!s.edge) {
          track.style.removeProperty("--dem-rail-origin-x");
        } else {
          track.style.setProperty(
            "--dem-rail-origin-x",
            s.edge < 0 ? "0px" : "var(--dem-rail-base-origin)"
          );
        }
      }
      var DEFORM_KEYS = ["knobSx", "knobSy", "knobTy", "railSx", "railSy", "railSkewX", "railSkewY", "railTy"];
      function stepDeform(stamp) {
        var d = deformRef.current;
        var now = typeof stamp === "number" ? stamp : Date.now();
        var dt = d.last > 0 ? (now - d.last) / 1000 : 0.016;
        if (!(dt > 0)) dt = 0.016;
        /* 上限 33ms：后台标签页回来时不追一帧几千像素的形变，直接按 30fps 一帧算。 */
        dt = Math.min(0.033, Math.max(0.001, dt));
        d.last = now;
        var t = d.target;
        var c = d.current;
        var v = d.velocity;
        var still = true;
        var i, key, accel;
        if (d.active) {
          /* 拖动跟手：指数追随，不受帧率影响。 */
          var follow = 1 - Math.exp(-DEFORM_FOLLOW * dt);
          for (i = 0; i < DEFORM_KEYS.length; i += 1) {
            key = DEFORM_KEYS[i];
            c[key] += (t[key] - c[key]) * follow;
            v[key] = 0;
            if (Math.abs(t[key] - c[key]) > 0.001) still = false;
          }
        } else {
          /* 松手回弹：二阶欠阻尼弹簧，tension 在松手那一刻最大，
             先快后慢；不再靠逐帧 lerp 把回弹尾巴拖到 0.6s。 */
          var stiffness = DEFORM_OMEGA * DEFORM_OMEGA;
          var damping = 2 * DEFORM_ZETA * DEFORM_OMEGA;
          for (i = 0; i < DEFORM_KEYS.length; i += 1) {
            key = DEFORM_KEYS[i];
            accel = stiffness * (t[key] - c[key]) - damping * v[key];
            v[key] += accel * dt;
            c[key] += v[key] * dt;
            if (Math.abs(t[key] - c[key]) > 0.001 || Math.abs(v[key]) > 0.02) still = false;
          }
        }
        if (still) {
          d.current = deformCopy(t);
          d.velocity = deformZero();
          writeDeform(d.current);
          d.raf = null;
          d.last = 0;
          return;
        }
        writeDeform(c);
        d.raf = window.requestAnimationFrame(stepDeform);
      }
      function kickDeform() {
        var d = deformRef.current;
        if (d.raf === null) {
          d.last = 0;
          d.raf = window.requestAnimationFrame(stepDeform);
        }
      }
      /* `energy` 由橡皮筋阻尼曲线得出；`signY` 表示纵向拖拽方向（-1 向上、+1 向下、0 无）。 */
      function deformTo(energy, axisX, edgeSide, signX, signY) {
        /* 详情页关掉「拖拽动效」时，只保留滑块的跟手位移，不再产生任何形变。 */
        if (!settings.dragMotion) return;
        var d = deformRef.current;
        var e = clampNum(energy, 0.04, 1, 0.04);
        var ax = clamp01(axisX);
        var ay = 1 - ax;
        var sx = signX < 0 ? -1 : 1;
        var sy = signY < 0 ? -1 : signY > 0 ? 1 : 0;
        var edge = edgeSide < 0 ? -1 : edgeSide > 0 ? 1 : 0;
        /* 轨道横向拉伸按像素封顶（约 10px）：280px 菜单仍保持 3.5%（~9.8px），
           而在 600–900px 宽的详情页预览里不会按比例拉出 25–32px 把对侧顶出预览框。 */
        var wNow = widthRef.current || 280;
        var maxRailRatio = wNow > 0 ? Math.min(0.035, 10 / wNow) : 0.035;
        var railSx = 1 + maxRailRatio * e * ax - 0.02 * e * ay;
        /* 圆形留 0.72 的力度：能明显看出被拉住，松手回弹后仍是正圆。 */
        var knobScale = settings.knobShape === "disc" ? 0.72 : 1;
        d.active = true;
        d.current.edge = edge;
        /* 滑块与玻璃壳用同一个纵向位移，始终同心：最高档描边挂在玻璃罩上，
           位移不同步时上下一拉，滑块就会偏出描边框。“滑块更软”只靠 knobSy 比 railSy 大。 */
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
      /* 中段快拖速度拉伸：只作用于滑块做克制的体积守恒拉伸，轨道本体保持稳重不动。 */
      function deformVelocity(speedPctPerSec) {
        if (!settings.dragMotion || settleReduceMotion()) return;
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
      /* 过档轻触感：跨过档位中点时给滑块注入一记 2.4% 体积微脉冲，与当前形变弹簧自然融合。 */
      function deformDetent() {
        if (!settings.dragMotion || settleReduceMotion()) return;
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
        /* 松手从静止开始算张力：手停下来再松，不应该继承“拖动跟手”的伪速度。 */
        d.velocity = deformZero();
        d.last = 0;
        kickDeform();
      }
      /* 回到中段/降速后只在仍处于主动拉扯态（d.active）时切入回弹一次；
         已在弹簧回弹途中不再重复 reset velocity/last，避免慢拖时打断弹簧或过档微弹。 */
      function deformRelaxIfActive() {
        var d = deformRef.current;
        if (!d.active) return;
        deformRelax();
      }
      function cancelDeform() {
        var d = deformRef.current;
        if (d.raf !== null) {
          window.cancelAnimationFrame(d.raf);
          d.raf = null;
        }
        d.active = false;
        d.velocity = deformZero();
        d.last = 0;
      }
      /* 新一次按下前先把形变拍回中性，随后再量轨道矩形：
         否则量到的是上一次回弹中的变形尺寸，端点拉出量会自己追自己、抖成波浪。 */
      function deformReset() {
        var d = deformRef.current;
        if (d.raf !== null) {
          window.cancelAnimationFrame(d.raf);
          d.raf = null;
        }
        d.active = false;
        d.current = deformNeutral();
        d.target = deformNeutral();
        d.velocity = deformZero();
        d.last = 0;
        writeDeform(d.current);
      }
      /* 面板里把「拖拽动效」关掉时，如果手还停在轨道上，立刻回到原尺寸，
         不等下一次 pointermove —— 否则残留的拉伸会一直挂到松手。 */
      React.useEffect(function () {
        if (!liveSettings.dragMotion) deformReset();
      }, [liveSettings.dragMotion]);
      /**
       * 滑块的实时几何（相对轨道左上角）：
       *   right —— 内缘右边界，填充/粒子墙的宽度就取它；
       *   cx    —— 圆心，收口遮罩的竖切位置；
       *   r     —— 内缘半径，收口遮罩的圆盘半径。
       * 三个值同源，所以"填充右端 / 粒子右端 / 遮罩曲线"任何时候都是同一条轮廓，
       * 缓动途中也不会各走各的。
       */
      /* 同一帧里 `syncTail` 和 `fillWidthOf` 各读一次滑块/轨道矩形；
         缓存 4ms 能把常规调用压到一次，且让 tick 里两次读取共用同一份几何
         （读几何发生在写样式之前，避免写完宽度后又强制一次布局）。 */
      var geomCacheRef = React.useRef(null);
      var knobGeomOf = function () {
        var now = typeof performance !== "undefined" && typeof performance.now === "function"
          ? performance.now()
          : Date.now();
        var cached = geomCacheRef.current;
        if (cached && now - cached.at < 4) return cached.value;
        var value = readKnobGeom();
        geomCacheRef.current = { at: now, value: value };
        return value;
      };

      function readKnobGeom() {
        var knob = knobRef.current, track = trackRef.current;
        if (!knob || !track) return null;
        var curSettings = viewSettingsRef.current || settings;
        var bw = KNOB_BORDER_WIDTH;
        var layoutW, layoutH, cx, trackH;
        /* 优先读同属 CSS 布局坐标系的 offsetLeft / offsetWidth：
           Radix 菜单弹层带入场 scale 动画时，getBoundingClientRect 返回的是缩放后的
           视口像素，与未缩放的 offsetWidth 混用会导致首帧粒子墙宽与收口偏位。
           offsetLeft 直接给出未受父级/自身 transform 影响的本地坐标，且在 .3s left 过渡中实时更新。 */
        if (knob.offsetParent === track && typeof knob.offsetLeft === "number" && knob.offsetWidth > 0) {
          layoutW = knob.offsetWidth;
          layoutH = knob.offsetHeight || curSettings.knobSize;
          cx = knob.offsetLeft + layoutW / 2;
          trackH = track.clientHeight || TRACK_HEIGHT;
        } else if (typeof knob.getBoundingClientRect === "function" && typeof track.getBoundingClientRect === "function") {
          var kr = knob.getBoundingClientRect();
          var tr = track.getBoundingClientRect();
          if (!kr || !tr || !kr.width) return null;
          layoutW = knob.offsetWidth || kr.width;
          layoutH = knob.offsetHeight || kr.height;
          cx = kr.left + kr.width / 2 - tr.left;
          trackH = track.clientHeight || tr.height || TRACK_HEIGHT;
        } else {
          return null;
        }
        var left = cx - layoutW / 2;
        var right = left + layoutW;
        /* 圆角矩形的收口半径要跟着**滑块自己的圆角**走，不能一律取 min(w,h)/2：
           正圆/胶囊按高度取半圆，默认圆角矩形和「方」取各自的本地圆角。 */
        var corner = knobCornerOf(curSettings);
        var shapeR = corner === null ? Math.min(layoutW, layoutH) / 2 : corner;
        /* 细棒这类**比带高还窄**的滑块：竖切要退到滑块左缘，
           否则填充会以 30px 的高度直着一刀切在棒子中线上，棒子两侧露出一截方角。 */
        var cut = layoutW + 0.5 < trackH ? layoutW / 2 : 0;
        return {
          left: Math.max(0, left),
          right: Math.max(0, right - bw),
          cx: cx,
          cut: cut,
          r: Math.max(0, shapeR - bw),
        };
      }
      var fillWidthOf = function (g) {
        var geom = g || knobGeomOf();
        /* 粒子墙/填充的宽度锚点取滑块内缘右边界（不是圆心）：墙的静止死区
           按整条色轨的 `SCATTER_DEAD` 比例算，才不会因为填充缩短而在视觉上多出一截静墙。 */
        return geom ? geom.right : 0;
      };
      /* 收口遮罩的尾端位置/半径：写回轨道元素，供马赛克粒子裁切层继承。
         始终从 viewSettingsRef 读取最新形状与尺寸，避免 rAF 闭包在面板切换形状后写回旧值。 */
      var tailXRef = React.useRef("");
      var tailRRef = React.useRef("");
      var syncTail = function (geom) {
        var track = trackRef.current;
        var g = geom || knobGeomOf();
        if (!track || !g || !track.style || typeof track.style.setProperty !== "function") return;
        var curSettings = viewSettingsRef.current || settings;
        /* 只有马赛克粒子裁切层读 track 上的像素收口变量；霓虹与编排的填充均由自身宽度反推。 */
        if (curSettings.railStyle !== "mosaic") return;
        var dpr = Math.min(3, Math.max(1, window.devicePixelRatio || 1));
        var guard = curSettings.knobShape === "blade" ? -1 : TAIL_CUT_GUARD;
        var cutX = Math.max(0, g.cx - (g.cut || 0) - guard);
        var cx = (Math.round(cutX * dpr) / dpr).toFixed(2) + "px";
        var r = (Math.round(fillTailRadiusOf(curSettings) * 2) / 2).toFixed(2) + "px";
        if (cx !== tailXRef.current) {
          tailXRef.current = cx;
          track.style.setProperty("--dem-fill-tail-x", cx);
        }
        if (r !== tailRRef.current) {
          tailRRef.current = r;
          track.style.setProperty("--dem-fill-tail-radius", r);
        }
      };
      /* 短 rAF 只负责马赛克轨的 `--dem-fill-tail-x` 在点击 .3s 过渡期间逐帧跟住滑块。 */
      var fillTailRafRef = React.useRef(0);
      var followFillTail = function (ms) {
        if ((viewSettingsRef.current || settings).railStyle !== "mosaic") return;
        if (fillTailRafRef.current) window.cancelAnimationFrame(fillTailRafRef.current);
        var startedAt = performance.now();
        var step = function () {
          syncTail();
          if (performance.now() - startedAt < ms) {
            fillTailRafRef.current = window.requestAnimationFrame(step);
          } else {
            fillTailRafRef.current = 0;
          }
        };
        syncTail();
        fillTailRafRef.current = window.requestAnimationFrame(step);
      };
      useLayout(function () {
        syncTail();
        if (engineRef.current && engineRef.current.refresh) engineRef.current.refresh();
      });
      React.useEffect(function () {
        return function () {
          if (fillTailRafRef.current) window.cancelAnimationFrame(fillTailRafRef.current);
        };
      }, []);
      /* 墙宽不再预存：每一帧都由 fillWidthOf 直接读滑块的真实右缘。 */
      var knobW = knobWidthOf(viewSettings);
      /* 预览专用：边缘格子不做整格淘汰，交给 TAIL_MASK 连续裁切。
         正式轨道不传，仍走原来的整格边界。 */
      var softParticleEdge = !!props.softParticleEdge;

      /* 每次挂载都向宿主拉一次版式设置：面板可能在另一个上下文里改过形状/尺寸，
         这里拿到的才是最新那份。失败静默，保持本地值。 */
      React.useEffect(function () {
        pullHostSettings(true);
      }, []);

      /* 是否在**最高档**：越界动画只在这一档出现。用 ref 传进引擎，
         档位一变引擎下一帧就能读到，不用重建墙。 */
      var atTopRef = React.useRef(false);
      atTopRef.current = count > 1 && shownIndex >= topIndex;
      /* 首次打开就在最高档时展示常驻画面。后续从低档切上来时等落位再播入场。 */
      var burstArmedRef = React.useRef(count > 1 && index >= count - 1);
      var barIndex = typeof props.defaultIndex === "number"
        && props.defaultIndex >= 0 && props.defaultIndex < count
        ? props.defaultIndex
        : (count > 1 ? 1 : -1);
      var countRef = React.useRef(count);
      countRef.current = count;
      var defaultIndexRef = React.useRef(barIndex);
      defaultIndexRef.current = barIndex;

      /* 按当前轨道风格挂载对应动效引擎（paint 前完成首帧绘制）：
         · mosaic  → 经典 DOM 粒子墙或仅在最高档绘制的 Canvas 激光点阵
         · harness → Canvas 超椭圆节点光链与甩浪引擎
         · codex   → 纯 GPU CSS 动画，无需 JS 循环 */
      useLayout(function () {
        if (width <= 0) return undefined;
        var style = liveSettings.railStyle;
        var engine = null;
        if (style === "mosaic") {
          var host = mosaicRef.current;
          if (!host) return undefined;
          syncTail();
          var createParticles = liveSettings.mosaicForm === "wave" ? createMosaicWave : createMosaicEngine;
          engine = createParticles({
            host: host,
            trackEl: trackRef.current,
            width: width,
            lvRef: lvRef,
            fillWidthRef: fillWidthOf,
            burstPowerRef: burstPowerRef,
            burstArmedRef: burstArmedRef,
            tailSync: syncTail,
            topRef: atTopRef,
            softEdge: softParticleEdge,
            geomRef: knobGeomOf,
          });
        } else if (style === "harness") {
          var canvas = harnessCanvasRef.current;
          if (!canvas) return undefined;
          engine = createHarnessEngine({
            canvas: canvas,
            trackEl: trackRef.current,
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
      }, [width, count, liveSettings.railStyle, liveSettings.mosaicForm, softParticleEdge]);

      /* 点亮动作：先清再下一帧开，保证同名动画能重播（定稿也是 remove + void offsetWidth
         + add 这一套）。burstArmed 负责去重 —— "进入最高档"这件事会被拖拽和档位回读重复
         触发，没有这个标记就只能亮第一次。 */
      var burstTimerRef = React.useRef(null);
      var burstRafRef = React.useRef(null);
      /* 拖动途中贴到端头会立刻 fireBurst，但那一刻 dragging 还是 true：霓虹的入场
         资格（codexGo）会被渲染守卫清掉，而擦除层在 data-max='0' 下本来也不可见。
         于是松手后 burstArmed 已置位、不会再排队补一次 —— 表现就是"拖到最右端再松手，
         擦除入场丢失"。这里记一笔，松手仍落在最高档时只重播擦除（不重放烟花）。 */
      var codexWipeDroppedRef = React.useRef(false);
      /* 点击换档走 CSS 过渡，落位时间由这条定时器兜底（过渡被系统打断也能点亮）。 */
      var landTimerRef = React.useRef(null);
      /* 视觉落位通知（改官方字符 / 写乐观档位），和点亮定时器分开：
         点亮是装饰，字符是事实；两者不能互相顶掉。 */
      var landNotifyTimerRef = React.useRef(null);
      /* 卸载时清点亮定时器（否则它会在组件消失后再 setState 一次）。
         **必须留在声明 burstTimerRef 的这个组件里。** 曾把这几行写进
         ConnectedTrack 的卸载清理，那边没有这个变量 → React 卸载轨道时抛
         ReferenceError → 提交阶段出错把整棵子树卸掉，症状就是"关一次浮窗，
         再打开滑轨永久消失"。 */
      React.useEffect(function () {
        return function () {
          mountedRef.current = false;
          if (burstRafRef.current !== null) {
            window.cancelAnimationFrame(burstRafRef.current);
            burstRafRef.current = null;
          }
          if (burstTimerRef.current !== null) {
            window.clearTimeout(burstTimerRef.current);
            burstTimerRef.current = null;
          }
          if (landTimerRef.current !== null) {
            window.clearTimeout(landTimerRef.current);
            landTimerRef.current = null;
          }
          if (landNotifyTimerRef.current !== null) {
            window.clearTimeout(landNotifyTimerRef.current);
            landNotifyTimerRef.current = null;
          }
          cancelDeform();
        };
      }, []);
      /**
       * 点亮等落位。切到最高档时，滑块要滑 0.24–0.34s 才真的到端点；
       * 以前在"松手/点击"那一刻就爆，动画先跑完、滑块才到 —— 看着像动画和滑块无关。
       * 现在只打一个标记，由 `beginSettle` 在**曲线收敛那一帧**播（见 `armBurstOnLand`）。
       */
      var burstPendingRef = React.useRef(false);
      var mountedRef = React.useRef(false);
      function armBurstOnLand() {
        burstPendingRef.current = true;
      }
      /** 只重播霓虹擦除入场：拖动途中已经点过火（烟花已放），松手时补的只是被守卫清掉的那一层。 */
      function replayCodexWipe() {
        if (settings.railStyle !== "codex") return;
        codexWipeDroppedRef.current = false;
        setCodexSeq(function (v) { return v + 1; });
        setCodexGo(true);
      }
      function fireBurst() {
        /* 霓虹：重播蓝紫软擦除 + 滑块烟花；马赛克 / 编排：交给各自引擎触发点亮脉冲或大甩浪。 */
        if (settings.railStyle === "codex") {
          setCodexSeq(function (v) { return v + 1; });
          setCodexGo(true);
        }
        if (engineRef.current && engineRef.current.triggerBurst) {
          engineRef.current.triggerBurst();
        }
        if (burstRafRef.current !== null) {
          window.cancelAnimationFrame(burstRafRef.current);
          burstRafRef.current = null;
        }
        if (burstTimerRef.current !== null) {
          window.clearTimeout(burstTimerRef.current);
          burstTimerRef.current = null;
        }
        setBurst(false);
        burstRafRef.current = window.requestAnimationFrame(function () {
          burstRafRef.current = null;
          if (!mountedRef.current) return;
          setBurst(true);
          var holdMs = settings.burstStyle === "pulse" ? 2600 : 900;
          if (settings.railStyle === "codex") {
            var nb = neonBurstVarsOf(settings);
            var key = "dur" + settings.burstStyle.charAt(0).toUpperCase() + settings.burstStyle.slice(1);
            holdMs = Math.round(parseFloat(nb[key] || nb.durRipple) * 1000) + 160;
          } else if (settings.railStyle === "harness") {
            var sp = clampNum(settings.burstSpeed, 0.6, 1.4, DEFAULT_SETTINGS.burstSpeed);
            holdMs = Math.round(1040 / sp);
          }
          burstTimerRef.current = window.setTimeout(
            function () {
              burstTimerRef.current = null;
              if (mountedRef.current) setBurst(false);
            },
            holdMs,
          );
        });
      }

      /* ── 详情页预览的演示钩子（正式轨道不传这两个 prop，行为完全不变）──
         burstNonce：点"播放"或切点亮样式时，在预览里重放一次当前点亮动画。
         demoNonce：开启 / 重播拖拽动效时，让预览自己拉一下端点、再上下拉伸，
         用户不用真的按住也能看见"形变开 / 关"的差别。 */
      var previewBurstNonce = props.burstNonce || 0;
      var previewDemoNonce = props.demoNonce || 0;
      useLayout(function () {
        if (!previewBurstNonce) return;
        fireBurst();
      }, [previewBurstNonce]);
      React.useEffect(function () {
        if (!previewDemoNonce || !settings.dragMotion || settleReduceMotion()) return undefined;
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

      /** 落位那一帧兑现"等落位再点亮"的标记（由 beginSettle 的收尾分支调用）。 */
      function flushPendingBurst() {
        if (!burstPendingRef.current) return;
        burstPendingRef.current = false;
        burstArmedRef.current = true;
        fireBurst();
      }

      /** 点击换档是 CSS 过渡（.3s），没有 rAF 收尾；用同名时长兜底点亮。 */
      function scheduleBurstOnLand() {
        if (landTimerRef.current !== null) window.clearTimeout(landTimerRef.current);
        landTimerRef.current = window.setTimeout(function () {
          landTimerRef.current = null;
          if (!mountedRef.current || !atTopRef.current) return;
          flushPendingBurst();
        }, 330);
      }

      /* ══════════════════════ 无感引擎：视觉落位通知 ══════════════════════
         滑块到位的同一帧，先把官方挡位字符切成目标档位；宿主的同步桥
         `access.select` 再交给 ConnectedTrack 排到渲染空闲后执行。
         鼠标拖拽的落位由 `beginSettle` 的收敛帧触发，点击 / 键盘由
         `CLICK_LAND_MS` 定时器触发 —— 两条路径共用 `notifyLand()`。 */
      function notifyLand(targetIndex) {
        var now = latestRef.current;
        if (!now || !now.onLand) return;
        try { now.onLand(targetIndex); } catch (err) { /* 视觉提交失败不影响滑动 */ }
      }
      function cancelLandNotify() {
        if (landNotifyTimerRef.current !== null) {
          window.clearTimeout(landNotifyTimerRef.current);
          landNotifyTimerRef.current = null;
        }
      }
      /** 已经在目标上 / 减弱动画：落位和 onPick 同一调用栈，推到下一个 task 再通知，
          保证 ConnectedTrack 已经把 pending levelId 记下来。 */
      function notifyLandSoon(targetIndex) {
        cancelLandNotify();
        landNotifyTimerRef.current = window.setTimeout(function () {
          landNotifyTimerRef.current = null;
          if (!mountedRef.current) return;
          notifyLand(targetIndex);
        }, 0);
      }
      function scheduleLandNotify(targetIndex) {
        cancelLandNotify();
        if (settleReduceMotion()) {
          notifyLandSoon(targetIndex);
          return;
        }
        landNotifyTimerRef.current = window.setTimeout(function () {
          landNotifyTimerRef.current = null;
          if (!mountedRef.current) return;
          notifyLand(targetIndex);
        }, landMs);
      }

      /* 进入最高档就点亮一次。关键是**滑块真的到了端点才爆** ——
         拖动途中指针已到 0.97 以上时滑块也在端头，那一下可以立刻触发；
         但"点击/松手后还要滑一段"的情况必须等落位，否则动画会走在滑块前面。 */
      React.useEffect(function () {
        if (count < 2) return;
        var firstPaint = !mountedRef.current;
        mountedRef.current = true;
        if (shownIndex === topIndex) {
          /* 打开时本来就是最高档，不凭空闪一下，但要置位，离开再回来才爆。 */
          if (firstPaint) { burstArmedRef.current = true; return; }
          /* 正在滑过去（或已排队等落位）：交给 beginSettle / scheduleBurstOnLand。 */
          if (settleRef.current !== null || burstPendingRef.current) return;
          if (!burstArmedRef.current) {
            if (draggingRef.current || settleReduceMotion()) {
              burstArmedRef.current = true;
              fireBurst();
            } else {
              /* 外部切档（预览快捷按钮 / 宿主回写）走 .3s CSS 过渡，等滑块滑到位再点亮或甩浪。 */
              burstPendingRef.current = true;
              scheduleBurstOnLand();
            }
          }
        } else {
          burstArmedRef.current = false;
          burstPendingRef.current = false;
          if (landTimerRef.current !== null) {
            window.clearTimeout(landTimerRef.current);
            landTimerRef.current = null;
          }
        }
      }, [shownIndex, count, topIndex]);

      /* ══════════════════════ 吸附（松手 / 键盘换档）══════════════════════
         之前这段是 CSS：`left .82s cubic-bezier(.25,.86,.18,1.02)`，可 `data-snapping`
         又把 transition 关掉了 —— 松手瞬间滑块其实是**瞬移**到档位的，只叠了一个
         0.82s 的缩放脉冲，观感是"啪"一下、然后干等脉冲演完（这就是"生硬、卡顿"）。
         而真正走 CSS 过渡的那条路径（|Δpct| ≤ 0.005 的少数情况）初速恒为 0，
         指针还在动时松手必然顿一下。

         现在：位置由 rAF 按 `settleAt()` 的临界阻尼曲线逐帧写，初速取松手前的指针速度。
         慢速松手 = 稳稳滑过去；甩到档位附近 = 接着势头收住；两种都不会在起点顿。 */

      function settleReduceMotion() {
        try {
          return typeof window.matchMedia === "function"
            && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        } catch (err) { return false; }
      }

      function cancelSettle() {
        var s = settleRef.current;
        if (s && s.raf !== null) window.cancelAnimationFrame(s.raf);
        settleRef.current = null;
        if (settleEndRafRef.current !== null) {
          window.cancelAnimationFrame(settleEndRafRef.current);
          settleEndRafRef.current = null;
        }
      }

      /** 落位脉冲：停稳那一下给旋钮一点接触感。用 WAAPI 是为了每次都能重播。 */
      function popKnob() {
        var knob = knobRef.current;
        if (!knob || typeof knob.animate !== "function" || settleReduceMotion()) return;
        try {
          knob.animate([
            { transform: "scale(1)" },
            { transform: "scale(1.014)", offset: 0.34 },
            { transform: "scale(1)" },
          ], { duration: 260, easing: "cubic-bezier(.25,.82,.36,1)" });
        } catch (err) { /* 老环境没有 WAAPI：不弹也不影响吸附 */ }
      }

      /** 逐帧直写滑块与填充位置（不触发 React 重渲染），拖动与吸附全程零 reconcile。 */
      function writeVisualPct(targetPct, keepLive) {
        if (!isFinite(targetPct)) return;
        var clamped = clamp01(targetPct);
        livePctRef.current = keepLive ? clamped : null;
        shownPctRef.current = clamped;
        lvRef.current = clamped;
        var w = widthRef.current;
        if (!(w > 0)) return;
        var curSettings = viewSettingsRef.current || settings;
        var kw = knobWidthOf(curSettings);
        var travelPx = Math.max(0, w - kw);
        var knobPx = kw / 2 + travelPx * clamped;
        var fillPx = fillEndsAtCenter(curSettings) ? knobPx : kw + travelPx * clamped;
        var knob = knobRef.current;
        var fill = fillRef.current;
        var track = trackRef.current;
        if (knob && knob.style && knob.style.setProperty) {
          knob.style.setProperty("--dem-knob-x", knobPx.toFixed(3) + "px");
        }
        if (fill && fill.style) fill.style.width = fillPx.toFixed(3) + "px";
        if (track && track.style && track.style.setProperty) {
          track.style.setProperty("--dem-rail-base-origin", fillPx.toFixed(3) + "px");
        }
        geomCacheRef.current = null;
        if (keepLive && curSettings.railStyle === "mosaic") syncTail();
        if (engineRef.current && engineRef.current.refresh) engineRef.current.refresh();
      }

      /** 拖动经过档位中点时直接切换对应刻度的高亮属性（不触发 React 重渲染）。 */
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

      /**
       * 从当前显示位置滑到 `to`（0..1）。`v0` = 指针速度（pct/秒），可缺省。
       * `omega` 缺省 20（拖动松手吸附）；点击 / 键盘换档走 `landByCss`，不经过这里。
       * `fromOverride` = 松手瞬间的指针位置，先同步把 `data-snapping` 置 1 并定住起点，避免闪烁。
       */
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
        /* 已经在目标上（松手位置正好落在档位）：位置不动，但要给一次接触反馈，
           否则"点了没反应"—— 这正好也是用户最容易误判的地方。
           这一帧仍保持 data-snapping=1，等最终 `left` 提交后再放开过渡；
           否则上一次渲染的旧位置会被 `.3s` 过渡慢慢追到档位，看起来就是
           "已经到档了、松手后又往右补一段"。 */
        var reduceMotion = settleReduceMotion();
        if (reduceMotion || Math.abs(to - from) < 0.0006) {
          /* 这一帧必须显式把 data-snapping 挂上：否则上一次渲染的旧位置
             会带着 `.3s` 过渡追到档位，看起来就是"已经到档了、松手后又往右补一段"。 */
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
        /* 直接同步写 DOM：React 的 state 要等下一次 render 才落到属性上，而第一帧 rAF
           可能比那次 render 更早。属性晚一步，第一帧的 `left` 就会走 CSS 过渡，
           滑块先"软一下"再被逐帧覆盖 —— 正是要消掉的那种顿。 */
        var s = { raf: null, from: from, to: to, v0: v0, omega: omega, t0: t0, notified: false };
        settleRef.current = s;
        /* 收尾时间跟着角频率走：ω 越小尾越长，用固定的 0.42s 硬截会在长轨道上
           剩几个像素没走完就"啪"地贴上目标。9.5/ω ≈ 9.5 个时间常数，残余 < 0.05%。 */
        var maxT = Math.min(0.62, 9.5 / (isFinite(s.omega) && s.omega > 0 ? s.omega : SETTLE_OMEGA));

        function step(now) {
          if (settleRef.current !== s) return;          /* 被新的吸附顶掉 */
          var t = Math.max(0, (now - s.t0) / 1000);
          var x = settleAt(s.from, s.to, s.v0, t, s.omega);
          /* 走到目标 1% 以内就算"视觉上到位"：临界阻尼的尾巴很长（ω=18 要 0.53s 才
             数学收敛，但 0.37s 时偏差已经不到 2px）。点亮在这里兑现，
             既不会抢在滑块前面，也不会让人干等那截看不见的尾巴。 */
          var tol = Math.max(0.0015, Math.abs(s.from - s.to) * 0.01);
          if (!s.notified && Math.abs(x - s.to) <= tol) {
            s.notified = true;
            notifyLand(indexOfPct(s.to, count));
          }
          if (burstPendingRef.current) {
            /* 三种轨道共用同一条落位手感：点亮 / 擦除 / 甩浪统一在"行程 1%"处兑现，
               滑块随后走完临界阻尼的尾巴；调手感只改这一处，三种轨道同步生效。 */
            if (Math.abs(x - s.to) <= tol) flushPendingBurst();
          }
          if (t >= maxT || (t >= 0.09 && Math.abs(x - s.to) < 0.0004)) {
            settleRef.current = null;
            writeVisualPct(s.to, false);
            popKnob();
            if (!s.notified) {
              s.notified = true;
              notifyLand(indexOfPct(s.to, count));
            }
            /* 兜底：极端情况下没触发 1% 判定（比如行程极小），收尾时也兑现。 */
            flushPendingBurst();
            /* 先让最终位置在 data-snapping=1 下提交，下一帧再恢复 CSS 过渡：
               否则残余的亚像素会被 `.3s` 过渡重新播一遍。 */
            settleEndRafRef.current = window.requestAnimationFrame(function () {
              settleEndRafRef.current = null;
              if (mountedRef.current && settleRef.current === null) mark(false);
            });
            return;
          }
          writeVisualPct(x, true);
          s.raf = window.requestAnimationFrame(step);
        }
        s.raf = window.requestAnimationFrame(step);
      }

      /**
       * 点击 / 键盘换档：不再跑弹簧曲线，直接让 `.dem-knob` / `.dem-fill` 的
       * CSS `left / width .3s` 从**当前 DOM 位置**滑到最近档位。
       */
      function writeTargetPct(targetPct) {
        writeVisualPct(targetPct, false);
      }

      function landByCss(target) {
        cancelSettle();
        cancelLandNotify();
        setActiveMark(-1);
        livePctRef.current = null;
        setSnapping(false);
        var track = trackRef.current;
        if (track && track.setAttribute) {
          track.setAttribute("data-snapping", "0");
          track.setAttribute("data-dragging", "0");
        }
        draggingRef.current = false;
        setDragging(false);
        writeTargetPct(pctOfIndex(target, count));
        /* 马赛克轨的收口只按真实滑块几何逐帧跟随；圆形挖孔已是 fill 自身 100%。 */
        followFillTail(landMs + 80);
        setLocalIndex(target);
        if (target === topIndex && count > 1 && !burstArmedRef.current) {
          burstPendingRef.current = true;
          scheduleBurstOnLand();
        } else if (target !== topIndex) {
          burstPendingRef.current = false;
          if (landTimerRef.current !== null) {
            window.clearTimeout(landTimerRef.current);
            landTimerRef.current = null;
          }
        }
        /* 视觉落位与 .3s CSS 过渡对齐；字符和轨道同一帧切换。 */
        scheduleLandNotify(target);
      }

      /* 卸载时把还在跑的吸附停掉，别让 rAF 往已卸载的组件里 setState。 */
      React.useEffect(function () {
        return function () { cancelSettle(); };
      }, []);

      /**
       * 轨道压在官方 `button[role="menuitem"]` 里面。拖拽产生的 pointerdown / click
       * 只要冒泡到那个按钮，官方就把菜单切进「Off / Low / High / Max」文字子面板 ——
       * 这就是"一拖就跳走"的原因。
       *
       * React 的合成事件帮不上忙：它的监听器挂在更外层的 root 容器上，在轨道上
       * `stopPropagation` 拦不住官方直接绑在按钮上的原生监听器。所以这里整段改用
       * **原生监听器 + 冒泡阶段 stopPropagation**，把事件拦死在轨道这一层。
       */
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
        landByCss: landByCss,
        onLand: props.onLand,
        cancelLandNotify: cancelLandNotify,
        writeVisualPct: writeVisualPct,
        setActiveMark: setActiveMark,
        dropPendingBurst: function () {
          burstPendingRef.current = false;
          codexWipeDroppedRef.current = false;
          if (landTimerRef.current !== null) {
            window.clearTimeout(landTimerRef.current);
            landTimerRef.current = null;
          }
        },
        burstArmed: burstArmedRef,
        beginSettle: beginSettle,
        cancelSettle: cancelSettle,
        lastMove: lastMoveRef,
        deformTo: deformTo,
        deformVelocity: deformVelocity,
        deformDetent: deformDetent,
        deformRelax: deformRelax,
        deformRelaxIfActive: deformRelaxIfActive,
        deformReset: deformReset,
      };

      React.useEffect(function () {
        var track = trackRef.current;
        if (!track) return undefined;

        /**
         * 指针 → 轨道百分比。端点严格内切：pct=0 时滑块左缘贴 0，
         * pct=1 时右缘贴轨道宽，不再用之前的 +2 / −1 让端点各出界 1px。
         */
        function pctAt(clientX, baseRect) {
          var rect = baseRect || track.getBoundingClientRect();
          var knob = knobWidthOf(settings);
          var radius = knob / 2;
          var span = rect.width - knob;
          if (!(span > 0)) return 0;
          return clamp01((clientX - rect.left - radius) / span);
        }

        /**
         * 端点外的“拉出量”（px）。只有滑块已经被拽到 0 / 1 之后继续往外拉，
         * 才有资格让轨道做**横向**形变；中段横向移动都返回 0。
         * 纵向由调用方按按下点位移另行计算，这里只负责端点外的纵向越界。
         */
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
          var x = overLeft + overRight;
          var y = overTop + overBottom;
          return {
            x: x,
            y: y,
            left: overLeft,
            right: overRight,
            top: overTop,
            bottom: overBottom,
          };
        }

        /* 指针速度（pct/秒）：松手瞬间用它当吸附的初速。
           采样间隔太长（>140ms，指针停过）就当作 0 —— 那种情况本来也没有"势头"。 */
        function pointerSpeed(pct, stamp) {
          var now = latestRef.current;
          var lm = now && now.lastMove ? now.lastMove.current : null;
          if (!lm) return 0;
          var dt = stamp - lm.t;
          if (!(dt > 0) || dt > 140) return 0;
          return (pct - lm.pct) / dt * 1000;
        }

        function sample(pct, stamp) {
          var now = latestRef.current;
          if (now && now.lastMove) now.lastMove.current = { pct: pct, t: stamp };
        }

        /* 拖动途中真的贴到最右端 → 立刻点亮，不等松手。
           不能用"最近档位 == 最高档"来判（4 档时 pct ≥ 0.833 就算 Max，
           滑块离端头还有一整格的空档就开始播动画了）。
           也不能用 0.97：272px 行程上 3% 还有 8px，烟花会先炸、滑块再往右追，
           看起来就是"已经到档位了还在动"。这里只认磁吸后的精确端头。 */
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
            /* 指针离开端头：这一轮拖动点过的火作废，松手时按常规排队重新点亮。 */
            if (now.codexWipeDropped) now.codexWipeDropped.current = false;
          }
        }

        /* 一次按压的现场：起点、按下时的滑块位置、是否已越过拖动阈值。
           按下**不移动滑块** —— "先跳到指针、再滑回来"就是回弹感的来源。 */
        var press = null;

        function onPointerDown(event) {
          if (event.button !== undefined && event.button !== 0) return;
          event.stopPropagation();
          event.preventDefault();
          /* preventDefault 连默认的聚焦一起挡了，键盘操作要自己补回来。 */
          try { track.focus({ preventScroll: true }); } catch (err) { track.focus(); }
          try { track.setPointerCapture(event.pointerId); } catch (err) { /* 捕获失败也能拖 */ }
          var now = latestRef.current;
          /* 上一次吸附还在跑就被按住了：停掉 rAF，但**保留** livePctRef ——
             滑块停在当前视觉位置，不当场跳回目标档，下一次滑动从这里接着走。
             同时丢掉"等落位点亮"的标记：这一轮已经被打断，不该在别处补放。 */
          if (now) { now.cancelSettle(); now.dropPendingBurst(); if (now.cancelPendingPick) now.cancelPendingPick(); now.deformReset(); now.cancelLandNotify(); }
          /* 这次按压的基准矩形必须在中性形变下量，之后端点外拉不再重新量，
             玻璃壳被 scale 时不会反过来把“拉出量”改小、造成自己抖自己。 */
          press = {
            x: event.clientX,
            y: event.clientY,
            from: shownPctRef.current,
            moved: false,
            lastHover: -1,
            rect: track.getBoundingClientRect(),
          };
        }

        function onPointerMove(event) {
          if (!press) return;
          event.stopPropagation();
          var pct = pctAt(event.clientX, press.rect);
          var now = latestRef.current;
          if (!press.moved) {
            /* 阈值按**平面距离**算，不只看横向：上下拖同样能越过 5px 起拖；
               横向值仍只由 clientX 决定。 */
            var fromDownX = event.clientX - press.x;
            var fromDownY = event.clientY - press.y;
            if (Math.sqrt(fromDownX * fromDownX + fromDownY * fromDownY) < TAP_SLOP) return;
            /* 越过阈值才算拖动：同步关掉 CSS 过渡再直写首帧像素，避免第一像素带缓动滞后。 */
            press.moved = true;
            draggingRef.current = true;
            if (track && track.setAttribute) track.setAttribute("data-dragging", "1");
            setDragging(true);
          }
          var prevPct = shownPctRef.current;
          if (now && now.writeVisualPct) now.writeVisualPct(pct, true);
          if (engineRef.current && engineRef.current.injectDrag) {
            engineRef.current.injectDrag(pct - prevPct);
          }
          var moveSpeed = pointerSpeed(pct, event.timeStamp);
          sample(pct, event.timeStamp);
          checkTop(pct);
          /* 拖动经过档位中点时：实时点亮目标刻度 + 过档微弹触感 + 乐观预览行内档位名（不触发宿主写入）。 */
          if (now && now.count > 1) {
            var hoverIdx = indexOfPct(pct, now.count);
            if (hoverIdx !== press.lastHover) {
              if (press.lastHover !== -1 && now.deformDetent) now.deformDetent();
              press.lastHover = hoverIdx;
              if (now.setActiveMark) now.setActiveMark(hoverIdx);
              if (now.onDragIndex) now.onDragIndex(hoverIdx);
            }
          }
          /* 横向形变由端点外拉驱动，阻力走橡皮筋非线性曲线（不撞 30px 硬墙）；
             纵向按按下点偏移并保留上下方向感；中段快拖时给滑块克制的体积守恒速度拉伸。 */
          if (now && now.deformTo) {
            var pull = edgePullOf(event.clientX, event.clientY, press.rect);
            var dyFromDown = event.clientY - press.y;
            var vTravel = Math.abs(dyFromDown);
            var hTravel = Math.abs(event.clientX - press.x);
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
              var edge = axisX > 0.15 ? side : 0;
              now.deformTo(
                Math.max(0.04, energy),
                axisX,
                edge,
                side,
                signY
              );
            } else if (now.deformVelocity) {
              now.deformVelocity(moveSpeed);
            } else if (now.deformRelaxIfActive) {
              now.deformRelaxIfActive();
            }
          }
        }

        function onPointerUp(event) {
          if (!press) return;
          event.stopPropagation();
          var held = press;
          press = null;
          try { track.releasePointerCapture(event.pointerId); } catch (err) { /* 已释放 */ }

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

          if (!held.moved) {
            /* ── 点击 ────────────────────────────────────────────────
               只做一件事：判定离指针最近的档位，滑块从当前位置用 CSS 过渡平滑滑过去。
               不走弹簧曲线，所以没有末段收尾、也不会在档位前顿一下。 */
            var tapTo = indexOfPct(pct, now.count);
            now.landByCss(tapTo);
            now.onPick(tapTo);
            return;
          }

          var target = indexOfPct(pct, now.count);
          var speed = pointerSpeed(pct, event.timeStamp);

          /* 先判定端头点亮 / 排队落位点亮，再起吸附：避免 pct 落在 (0.9994, 0.9995) 时
             beginSettle 走 <0.0006 快路径提前收尾导致排队点亮永远无法兑现。 */
          checkTop(pct);
          /* 拖动途中贴到端头已经点过火，但那一层擦除被"还在拖动"的守卫清掉了：
             松手仍落在最高档就只补播擦除（烟花不重放），否则这次入场就彻底丢了。 */
          var wipeDropped = !!(now.codexWipeDropped && now.codexWipeDropped.current);
          if (now.codexWipeDropped) now.codexWipeDropped.current = false;
          if (target === now.topIndex && wipeDropped) now.replayCodexWipe();
          else if (target === now.topIndex && !now.burstArmed.current) now.armBurstOnLand();
          else if (target > 0 && target < now.topIndex && engineRef.current && engineRef.current.triggerSettle) {
            engineRef.current.triggerSettle(0.38);
          }
          now.onPick(target);
          /* 起吸附（同步设置 data-snapping=1 与 livePctRef），再清拖动态、再落档位。 */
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
          /* 被系统打断（来电、切窗口）：平滑弹回当前真实档位，避免滑块与文字/宿主脱节。 */
          if (now) {
            now.beginSettle(
              pctOfIndex(now.index, now.count),
              0,
              undefined,
              held.moved ? pct : undefined
            );
          }
        }

        /* 点开官方子面板的触发器，一律在轨道这一层吃掉。 */
        function swallow(event) {
          event.stopPropagation();
        }

        function onKeyDown(event) {
          var now = latestRef.current;
          if (!now) return;
          /* 轨道嵌在 Radix <button role="menuitem"> 内：聚焦滑轨时按 Enter / Space
             必须拦住，否则会冒泡触发外层菜单项跳进官方文字子面板。 */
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
          /* 键盘换档和点击走同一条 CSS 过渡：离散操作不需要指尖初速，
             平滑移到最近档位即可。 */
          now.landByCss(next);
          now.onPick(next);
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

      /* **宽度与位置全部用 JS 算成像素值**，不再让 CSS 用 calc 二次推导。
         之前 calc 里套了 `100%`（相对轨道 content box）和三个 var，任何一环
         取值不同（border、padding、变量没写上）都会让填充悄悄变宽，
         而滑块的 left 用的是另一条式子 —— 两条式子一错位就是"轨道超出滑块"。
         现在两个值同源：填充右端 = 滑块圆心 + 内缘半径，端点严格内切。 */
      var travelPx = Math.max(0, width - knobW);
      var knobPx = (knobW / 2) + travelPx * shownPct;
      /* 圆 / 超椭圆：填充到圆心竖切，右半边由白色滑块盖住，接缝不缩边、不露角。 */
      var fillPx = fillEndsAtCenter(viewSettings) ? knobPx : knobW + travelPx * shownPct;
      var geom = fillPx.toFixed(3) + "px";
      var knobPos = knobPx.toFixed(3) + "px";

      /* ── 风格分支 ────────────────────────────────────────────────
         mosaic   马赛克粒子墙（含粒子越界）
         codex    霓虹平涂 + 满档蓝白紫丝绸交融极光 + 软擦除 + 火星与双层闪烁星尘
         harness  编排超椭圆节点光链 + 轻晃待命 + 满档大甩浪与高频余甩 */
      var isMosaic = liveSettings.railStyle === "mosaic";
      var isWave = isMosaic && liveSettings.mosaicForm === "wave";
      var isCodex = liveSettings.railStyle === "codex";
      var isHarness = liveSettings.railStyle === "harness";
      var atTopNow = count > 1 && shownIndex >= topIndex;
      /* 霓虹的入场只播一次：真的"从别处切到最高档"才置 true，
         直接打开菜单时本来就是最高档，不该再扫一遍。 */
      var _codexGo = React.useState(false);
      var codexGo = _codexGo[0];
      var setCodexGo = _codexGo[1];
      /* 索引已经是最高档，但滑块可能还在吸附/拖动途中 —— 必须区分，
         否则烟花和变色会抢在滑块到位之前开演；一旦收尾 1% 已点火（codexGo=true），
         保持 landedTop 为真，不让最后一帧收尾把刚点亮的擦除打断。 */
      var landedTop = atTopNow && !dragging && (!snapping || codexGo);
      React.useEffect(function () {
        if ((!atTopNow || dragging) && codexGo) {
          /* 拖动途中点亮的火被这条守卫清掉：记一笔，松手落在最高档时补播擦除。 */
          if (dragging) codexWipeDroppedRef.current = true;
          setCodexGo(false);
        }
      }, [atTopNow, dragging, codexGo]);

      var codexLayers = null;
      if (isCodex) {
        codexLayers = React.createElement(
          "div",
          { className: "dem-codex", "aria-hidden": "true" },
          React.createElement("div", { className: "dem-codex-grad" }),
          React.createElement("div", { className: "dem-codex-mesh dem-codex-mesh--violet" }),
          React.createElement("div", { className: "dem-codex-mesh dem-codex-mesh--blue" }),
          React.createElement("div", { className: "dem-codex-mesh dem-codex-mesh--lavender" }),
          React.createElement("div", { className: "dem-codex-mesh dem-codex-mesh--white" }),
          React.createElement("div", { className: "dem-codex-dust" }, CODEX_DUST),
          /* key 换一次 = 重新挂载 = 擦除动画从头播一遍；盖板置顶，退场时同时揭开丝绸极光与星尘 */
          React.createElement("div", {
            key: "wipe" + codexSeq,
            className: "dem-codex-wipe",
            "data-run": codexGo ? "1" : landedTop ? (burstArmedRef.current ? "static" : "hold") : "0",
          }),
        );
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
            /* 12px 竖条标出模型真实声明的 defaultEffort（未声明时回落第 2 档），其余为 4px 圆点。 */
            className: markIdx === barIndex ? "dem-mark dem-mark--bar" : "dem-mark",
            "data-active": activeMarkRef.current === markIdx ? "1" : "0",
            style: { left: mPx.toFixed(3) + "px" },
          }));
        })(i);
      }

      /* 首帧兜底：效果还没跑起来时遮罩也要裁在滑块内（之后每帧由 rAF 覆写）。
         不声明这两项、只靠 rAF，挂载后的第一帧会露出"整条轨道冲过滑块"的样子。
         预览卡例外：它的 `--dem-fill-tail-x` 完全交给 syncTail 每帧读真实滑块；
         React 渲染时若写成目标档位，点击那一下遮罩会先跳到目标、下一帧才被
         rAF 拉回，马赛克粒子右缘会闪一帧。霓虹的 `.dem-fill` 用自身宽度算收口，
         不吃轨道上这条变量，所以只有粒子轨能看见这个闪。 */
      var trackStyle = {
        "--dem-fill-tail-radius": fillTailRadiusOf(viewSettings) + "px",
        /* 轨道圆角按当前滑块形状计算，写在轨道本体上；fill / 光带 / 粒子都继承这一份。 */
        "--dem-track-radius": trackRadiusOf(viewSettings),
        /* 滑块几何写在**轨道自己身上**，而不是只依赖 :root 那一份。
           :root 上的同名变量只在“设置变更”的那一刻写一次；轨道一旦由另一个模块实例
           渲染（配置面板 / 对话两条装配线）、或者跨页同步晚了一步，它就会读到上一份
           尺寸与圆角 —— 表现正是“面板里选了圆形，滑块还是圆角矩形”。
           轨道自带的这份永远和它这一次渲染的 data-knob-shape 同源。 */
        "--dem-knob-size": viewSettings.knobSize + "px",
        "--dem-knob-w": knobW + "px",
        "--dem-knob-r": (knobW / 2) + "px",
        "--dem-knob-radius": knobRadiusOf(viewSettings),
        "--dem-knob-tail-inset": (viewSettings.knobShape === "blade"
          ? knobW - 1
          : knobW / 2 + TAIL_CUT_GUARD) + "px",
        /* 锚点默认落在色带右缘；端点形变时由引擎按方向改写：
           左端锚轨道左缘、右端锚这里。玻璃和色带共用同一个变量。 */
        "--dem-rail-base-origin": geom,
      };
      if (!softParticleEdge) {
        /* 首帧也按实心滑块的收口让位，避免挂载第一帧就露出右缘色线；
           细棒贴左缘，不能套 8px 的安全距离，否则一挂载就有暗缝。 */
        var initialGuard = viewSettings.knobShape === "blade" ? -1 : TAIL_CUT_GUARD;
        var initialCut = Math.max(0, knobPx - (viewSettings.knobShape === "blade" ? knobW / 2 : 0) - initialGuard);
        trackStyle["--dem-fill-tail-x"] = initialCut.toFixed(3) + "px";
      }

      /* 正圆档的宽高 / 圆心 / 圆角由上面那条 `[data-knob-shape='disc']` CSS 规则接管；
         这里不再每次渲染都往旋钮上重写 width / height / margin / borderRadius。
         Disc 特有的这些内联几何在点击换档时会和 CSS 过渡同时触发样式重算，
         真实机器上会闪出一颗半透明的灰色圆形占位块（pill / blade 没有这份内联，所以不闪）。
         只保留位置变量，和所有形状走同一条布局路径。 */
      var knobStyle = { "--dem-knob-x": knobPos };

      return React.createElement(
        React.Fragment,
        null,
        React.createElement(
          "div",
          {
            ref: trackRef,
            className: "dem-track",
            role: "slider",
            tabIndex: ready ? 0 : -1,
            "aria-label": "推理等级",
            "aria-valuemin": 0,
            "aria-valuemax": topIndex,
            "aria-valuenow": shownIndex,
            "aria-valuetext": levels[shownIndex] ? levels[shownIndex].name : "",
            "data-rail": viewSettings.railStyle,
            "data-mosaic-form": isMosaic ? viewSettings.mosaicForm : undefined,
            "data-glass": viewSettings.glassMaterial ? "1" : "0",
            "data-knob-shape": viewSettings.knobShape,
            "data-ready": ready ? "1" : "0",
            "data-max": landedTop ? "1" : "0",
            /* 点阵的能量波已由粒子自身实现，避免再叠一层整轨白光。 */
            "data-burst": burst && (!isWave || (landedTop && viewSettings.burstStyle !== "ripple")) ? "1" : "0",
            "data-burst-style": viewSettings.burstStyle,
            "data-dragging": dragging ? "1" : "0",
            "data-snapping": snapping ? "1" : "0",
            "data-measured": measured && introDone ? "1" : "0",
            /* 遮罩变量统一由上面的 trackStyle 给出；预览卡不写 tail-x，
               留给 syncTail 按真实滑块位置每帧写。 */
            style: trackStyle,
          },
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
          !isHarness ? React.createElement("div", { className: "dem-flush-clip", "aria-hidden": "true" },
            React.createElement("div", { className: "dem-flush" }),
          ) : null,
          React.createElement("div", { className: "dem-marks", "aria-hidden": "true" }, marks),
          isHarness ? React.createElement("div", { className: "dem-harness-layer", "aria-hidden": "true" },
            React.createElement("canvas", { ref: harnessCanvasRef, className: "dem-harness-canvas" }),
          ) : null,
          isCodex ? React.createElement("div", {
            key: "fw" + codexSeq,
            className: "dem-codex-fw",
            "aria-hidden": "true",
            "data-go": codexGo ? "1" : "0",
            style: { "--bx": knobPos },
          }, CODEX_SPARKS) : null,
          React.createElement("div", {
            className: "dem-knob",
            ref: knobRef,
            "data-knob-shape": viewSettings.knobShape,
            style: knobStyle,
          }),
        ),
        props.hint ? React.createElement("div", { className: "dem-hint", role: "status" }, props.hint) : null,
      );
    }

    /* ═════════════════ 官方目录访问（每会话一个，永不抛错）═════════════════ */

    /**
     * `directoryFor(sessionId)` 在会话作用域/绑定就绪前**按设计抛错**，而且目录实例
     * 可能被重建（换模型代 / 连接重置）。所以每次读写都重新解析，解析失败就退避重试；
     * 订阅只在一次成功解析后建立。
     */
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
          try { current[i](); } catch (err) { /* 单个订阅者抛错不影响其它 */ }
        }
      }

      /* 目录换代本身也要通知 React：新 store 可能已经带着完整快照，
         如果只依赖它后续的 subscribe 回调，轨道会一直停在旧档位 / 空白占位上。 */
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
        /* 解析失败时保留旧目录，下次读写会再试。 */
        var fresh;
        try {
          fresh = ctx.modelDirectories.directoryFor(sessionId);
        } catch (err) {
          return directory;
        }
        if (!fresh || !fresh.store || typeof fresh.store.getSnapshot !== "function") return directory;
        /* 有些宿主在换模型代时只换 directory 包装对象、store 还是同一个；
           这种情况不要重新订阅、也不要清空快照，否则会白闪一下空白。 */
        if (directory !== null && fresh.store === activeStore) {
          directory = fresh;
          return directory;
        }
        if (unsubscribe !== null) {
          try { unsubscribe(); } catch (err) { /* 退订失败不影响新订阅 */ }
          unsubscribe = null;
        }
        directory = fresh;
        activeStore = fresh.store;
        /* 换代后旧快照里的 current / groups 不再可信；先清空，
           等新 store 的 load 回调回来再重新判定档位和轨道。 */
        last = EMPTY_SNAPSHOT;
        retryIndex = 0;
        /* 不要沿用旧目录的加载节流时间：刚打开菜单就切模型时，
           旧目录的 load 可能还在 400ms 窗口内，新目录会被误跳过，
           一直停在空快照上。 */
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
          Promise.resolve(directory.load()).catch(function () { /* 失败原因由 store 的 error 字段呈现 */ });
        } catch (err) {
          /* load 同步抛：交给 store 状态 */
        }
      }

      /** 同一份快照对象身份必须稳定，否则 useSyncExternalStore 会判定"每帧都变"。 */
      function readStable() {
        if (closed) return EMPTY_SNAPSHOT;
        /* 每次读都重新解析：换模型代 / 连接重置后目录实例会换，
           只认第一次拿到的旧目录会把整条轨道留在旧模型上或直接空掉。 */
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
          } catch (err) {
            /* 保留上一次快照，绝不把渲染打崩 */
          }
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
        directory: function () { return resolve(); },
        select: function (payload) {
          resolve();
          if (directory === null || typeof directory.select !== "function") return null;
          return directory.select(payload);
        },
        destroy: function () {
          closed = true;
          if (retryTimer !== null) { window.clearTimeout(retryTimer); retryTimer = null; }
          if (notifyTimer !== null) { window.clearTimeout(notifyTimer); notifyTimer = null; }
          if (unsubscribe !== null) { try { unsubscribe(); } catch (err) { /* 忽略 */ } unsubscribe = null; }
          listeners.clear();
          directory = null;
          activeStore = null;
        },
      };
    }

    /* ════════════════════════ 官方菜单桥 ════════════════════════ */

    /**
     * 在菜单里找「推理等级」那一行：
     *   1. 优先按多语言文案标签精确匹配（多插件往 `conversation.input.model.options`
     *      插入额外菜单项时也能准确命中，不误伤其它 2 项菜单）；
     *   2. 次选按行内文本是否包含当前模型声明的档位名匹配；
     *   3. 仅在根菜单恰好 2 项且首项明显是模型行（或触发器包含当前模型名）时兜底取第 2 项。
     */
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
      try { window.dispatchEvent(new Event("resize")); } catch (err) { /* 官方自己也会重测 */ }
    }

    function teardownEntry(entry) {
      if (!entry) return;
      var removed = false;
      /* 即使 row 已经在宿主重建时被换掉，也要把旧容器从它原来的父节点摘掉；
         否则会留下一个空 .dem-inline，行高仍是被 mountEntry 加高过的 8px 内边距。 */
      try {
        if (entry.container !== null && entry.container.parentNode) {
          entry.container.parentNode.removeChild(entry.container);
          removed = true;
        }
      } catch (err) { /* 容器可能已被官方一起销毁 */ }
      if (entry.row === null) {
        entry.container = null;
        entry.setContainer(null);
        if (removed) bumpResize();
        return;
      }
      try {
        entry.row.style.height = entry.prevStyle.height;
        entry.row.style.flexWrap = entry.prevStyle.flexWrap;
        entry.row.style.paddingBlock = entry.prevStyle.paddingBlock;
        entry.row.style.backgroundColor = entry.prevStyle.backgroundColor;
      } catch (err) { /* 行已不在 */ }
      entry.row = null;
      entry.container = null;
      entry.setContainer(null);
      bumpResize();
    }

    /**
     * 官方菜单行右侧那个档位值（`推理等级 … Max`）、以及输入框胶囊里的档位名，
     * 都由官方渲染成中性色。插件只做一件事：**当前生效档位是最高档时**，
     * 把那段文字染成品牌蓝 —— 蓝色在这里是"拉满"的信号。
     * 靠文本精确匹配 `levels` 里声明的名字，标题、模型名一律不动。
     */
    function tintEffortText(root, snapshot, indexOverride, chipOnly) {
      if (!root || typeof document.createTreeWalker !== "function") return;
      var levels = levelsOf(snapshot);
      if (levels.length < 2) return;
      var liveIndex = typeof indexOverride === "number"
        && indexOverride >= 0 && indexOverride < levels.length
        ? indexOverride
        : indexOfLevel(levels, effectiveEffortId(snapshot));
      var hot = liveIndex === levels.length - 1;
      var hotName = hot && levels[levels.length - 1] ? levels[levels.length - 1].name : "";
      /* 档位名来自模型目录，内容不可控；用无原型表，避免名字恰好是
         "__proto__" / "constructor" 时污染原型、把无关文字也染色。 */
      var byName = Object.create(null);
      for (var i = 0; i < levels.length; i += 1) {
        if (levels[i] && typeof levels[i].name === "string" && levels[i].name) byName[levels[i].name] = 1;
      }
      var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
      var node;
      while ((node = walker.nextNode())) {
        var text = (node.nodeValue || "").trim();
        if (!text || !byName[text]) continue;
        if (textInsideEditor(node, root)) continue;
        if (chipOnly && !textHasChipContext(node, root, byName)) continue;
        var host = node.parentElement;
        if (!host) continue;
        /* 只给**当前最高档**那一段文字上蓝；不能把卡片里其它档位名
           （例如刚切到新模型后行里显示的 Medium）也一起染蓝。 */
        if (hot && hotName && text === hotName) host.style.setProperty("color", tintColorOf(), "important");
        else if (host.style.getPropertyValue("color")) host.style.removeProperty("color");
      }
    }

    /**
     * 无感引擎的"视觉提交"：在滑块视觉落位的那一帧，直接把官方档位字符
     * 改成目标档位，不等宿主 snapshot 回写。只改文本节点本身，不动 React
     * 树、不触发面板重渲染，所以它不会把落位动画的第一帧堵住。
     *
     * 这是乐观写入：宿主若拒绝，`draft` 清空后的 effect 会用 liveIndex
     * 把文字和最高档颜色一起退回真实档位。
     */
    function paintEffortText(root, levels, index, chipOnly) {
      if (!root || !levels || !levels.length || typeof document.createTreeWalker !== "function") return;
      if (index === null || index === undefined || index < 0 || index >= levels.length) return;
      var target = levels[index];
      if (!target || typeof target.name !== "string" || !target.name) return;
      var byName = Object.create(null);
      for (var i = 0; i < levels.length; i += 1) {
        if (levels[i] && typeof levels[i].name === "string" && levels[i].name) byName[levels[i].name] = 1;
      }
      var hot = index === levels.length - 1;
      var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
      var node;
      while ((node = walker.nextNode())) {
        var raw = node.nodeValue || "";
        var text = raw.trim();
        if (!text || !byName[text]) continue;
        if (textInsideEditor(node, root)) continue;
        if (chipOnly && !textHasChipContext(node, root, byName)) continue;
        if (text !== target.name) {
          /* 保留官方文本节点前后的空白，避免把行高 / 间距写坏。 */
          var lead = raw.slice(0, raw.indexOf(text));
          var tail = raw.slice(raw.indexOf(text) + text.length);
          node.nodeValue = lead + target.name + tail;
        }
        var host = node.parentElement;
        if (!host || !host.style) continue;
        if (hot) {
          var tint = tintColorOf();
          if (host.style.getPropertyValue("color") !== tint
            || host.style.getPropertyPriority("color") !== "important") {
            host.style.setProperty("color", tint, "important");
          }
        } else if (host.style.getPropertyValue("color")) {
          host.style.removeProperty("color");
        }
      }
    }

    /** 文本节点是否落在输入框 / 可编辑区里：乐观改字绝不动用户正在写的内容。 */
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

    /** 胶囊里的档位名要带模型前缀，且处在按钮类控件里；避免把用户正文 / 独立按钮的
        “Max” 当成官方胶囊改掉。菜单行不启用这条，它本身就是精确的档位值节点。 */
    function textHasChipContext(node, root, byName) {
      var el = node.parentElement;
      while (el && el !== root) {
        var whole = (el.textContent || "").replace(/\s+/g, " ").trim();
        var endsWithLevel = false;
        for (var name in byName) {
          /* 胶囊末尾常带展开箭头（`DeepSeek-V4.1-Flash · x0.12 Max ^`），
             不能要求整段文本正好以档位名结尾；只要求档位名前面有模型前缀，
             后面只剩空白或箭头符号。 */
          var at = whole.lastIndexOf(name);
          if (at > 0) {
            var tail = whole.slice(at + name.length);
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

    /** 行 + 输入框胶囊两处都可能显示档位名，一起乐观提交。 */
    function paintEffortEverywhere(entry, levels, index) {
      if (!entry) return;
      paintEffortText(entry.row, levels, index);
      paintEffortText(entry.card, levels, index, true);
    }

    function mountEntry(entry, row) {
      var prevStyle = {
        height: row.style.height,
        flexWrap: row.style.flexWrap,
        paddingBlock: row.style.paddingBlock,
        backgroundColor: row.style.backgroundColor,
      };
      var container = document.createElement("div");
      container.className = "dem-inline";
      container.setAttribute("data-effort-bridge", "1");
      /* 这一行被就地改造成"标题 + 第二行轨道"。加高后官方菜单会重新测量位置。 */
      row.style.height = "auto";
      row.style.flexWrap = "wrap";
      row.style.paddingBlock = "8px";
      /* 把这一行自己的底色交还给透明：菜单项悬停时会铺一层
         `--dsw-alias-interactive-bg-hover`，行被拉高之后那层高亮会变成
         一条横贯整块面板的亮带（浅色近白、深色近白），看起来就像一张白卡片。
         轨道本身就是整块热区，不需要这层反馈，所以这里静默接管、卸载时原样还原。 */
      row.style.backgroundColor = "transparent";
      row.appendChild(container);
      entry.row = row;
      entry.container = container;
      entry.prevStyle = prevStyle;
      entry.setContainer(container);
      /* 菜单行挂上之后立刻按当前档位染一次（打开时本来就是最高档，也要是蓝的）。 */
      try { tintEffortText(row, entry.access.getSnapshot()); } catch (err) { /* 染色失败不影响轨道 */ }
      bumpResize();
    }

    /** 桥是否真的还在：行没变不算，容器必须仍然挂在这一行上。 */
    function bridgeAlive(entry, row) {
      return !!entry && entry.row === row && !!entry.container
        && entry.container.isConnected === true && entry.container.parentNode === row;
    }

    /**
     * 把轨道容器的可见区域裁到宿主浮层（菜单面板）以内。
     * 形变/粒子可以飞出轨道，但不能飞出整块浮层；用 clip-path 的负 inset
     * 把裁剪框反向扩到浮层边界，容器自身仍在原来的流式位置。
     */
    function clipContainerToLayer(container, row) {
      if (!container || !row || typeof container.getBoundingClientRect !== "function") {
        return function () {};
      }
      var layer = row.closest ? row.closest('[role="menu"], [data-radix-popper-content-wrapper]') : null;
      if (!layer) layer = row.parentElement;
      if (!layer) return function () {};

      var raf = null;
      function sync() {
        raf = null;
        if (!container.isConnected || !layer.isConnected) return;
        var cr = container.getBoundingClientRect();
        var lr = layer.getBoundingClientRect();
        if (!(cr.width > 0) || !(lr.width > 0)) return;
        /* 浮层在容器外侧时这四个值是负数，clip-path 的 inset 负值等于向外扩；
           正好把裁剪框撑到浮层边缘。 */
        var top = lr.top - cr.top;
        var right = cr.right - lr.right;
        var bottom = cr.bottom - lr.bottom;
        var left = lr.left - cr.left;
        container.style.clipPath = "inset("
          + top.toFixed(2) + "px " + right.toFixed(2) + "px "
          + bottom.toFixed(2) + "px " + left.toFixed(2) + "px)";
      }
      function schedule() {
        if (raf === null) raf = window.requestAnimationFrame(sync);
      }

      schedule();
      /* 浮层开合/改宽高时重新量；滚动只改相对屏幕的位置，相对裁剪框不变。 */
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
        if (ro) { try { ro.disconnect(); } catch (err) { /* 旧宿主无 */ } }
        if (container.style) container.style.clipPath = "";
      };
    }

    /** 菜单关闭时没有展开的 popup 属正常状态：旧行还在就保留挂载，别拆桥。 */
    function shouldKeepMount(entry, row) {
      return !row && !!entry && !!entry.row && entry.row.isConnected === true;
    }

    function scanOnce() {
      composers.forEach(function (entry, card) {
        try {
          /* 卡片瞬断时只拆容器、不删 entry：真正的卸载由 SlotComponent cleanup 负责。
             以前这里直接 delete，官方把卡片摘下再挂回来时 entry 不会重建 → 轨道永久消失。 */
          if (!card.isConnected) { entry.menuOpen = false; teardownEntry(entry); return; }
          var snap = entry.access.getSnapshot();
          var levels = levelsOf(snap);
          var currentModelId = modelIdOf(snap && snap.current && snap.current.model);
          /* 不能依赖 aria-expanded="true"：选完档菜单关闭时它是 false，
             重新打开时官方可能换掉按钮/菜单节点，MutationObserver 也可能漏掉。
             遍历 card 下所有 popup 触发器（不管展开与否），认准菜单里真有推理等级行的。 */
          var seats = card.querySelectorAll('button[aria-haspopup="menu"]');
          var row = null;
          var expanded = false;
          for (var si = 0; si < seats.length && !row; si += 1) {
            var menuId = seats[si].getAttribute("aria-controls");
            var candidate = menuId ? document.getElementById(menuId) : null;
            var found = findEffortRow(candidate, levels, seats[si], currentModelId);
            if (found && found.isConnected) {
              row = found;
              expanded = seats[si].getAttribute("aria-expanded") === "true";
            }
          }
          if (expanded && !entry.menuOpen) {
            /* 菜单由关转开：即使旧组件通过 shouldKeepMount 复用未重挂，也向宿主同步一次最新外观设置。 */
            pullHostSettings(false);
          }
          entry.menuOpen = expanded;
          if (!row) {
            /* 菜单关闭时没有展开的 popup 是**正常状态**，不是该拆桥的信号。
               以前这里直接 teardown：选完档位菜单一关就把轨道摘掉；
               再打开时如果 composer 节点被官方换过、订阅没重建，轨道就永久没了。
               只要旧行还在 DOM 里就保留挂载，下次打开同一行直接复用。 */
            if (shouldKeepMount(entry, row)) return;
            teardownEntry(entry);
            return;
          }
          /* 当前模型没有声明至少 2 个 reasoning.efforts（单档位不可滑动，或目录正在重建）时，
             不接管该行（fail-open），官方行原样显示；等档位回来再挂。 */
          if (levels.length < 2) { teardownEntry(entry); return; }
          /* 关键：行节点没变 ≠ 我们的容器还在。
             官方那一行是 React 管理的，选完档后它重绘子节点时会把命令式插入的
             .dem-inline 直接删掉。以前这里只看 entry.row === row 就 return，
             于是轨道被删了永远不补 —— 正是"切一次后再点，轨道没了"的根因。 */
          if (bridgeAlive(entry, row)) return;
          teardownEntry(entry);
          mountEntry(entry, row);
        } catch (err) { /* 一个 composer 出错不影响其它 */ }
      });
    }

    function scheduleScan() {
      if (scanScheduled) return;
      scanScheduled = true;
      window.requestAnimationFrame(function () {
        scanScheduled = false;
        scanOnce();
      });
    }

    /** 这一批 mutation 是否像是菜单刚打开：此时不等下一帧，立刻挂桥。 */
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
        for (var j = 0; j < record.addedNodes.length; j += 1) {
          var node = record.addedNodes[j];
          if (!node || node.nodeType !== 1) continue;
          if (typeof node.matches === "function" && node.matches(
            'button[role="menuitem"],[role="menu"],[data-radix-popper-content-wrapper]'
          )) return true;
          if (typeof node.querySelector === "function"
            && node.querySelector('[role="menu"],button[role="menuitem"]')) return true;
        }
      }
      return false;
    }

    /**
     * 菜单桥的全局自愈：不开 per-composer 定时器。
     * `scanScheduled` 已经把同一帧内的多次 mutation 合并成一次扫描；这里只在
     * “所有 composer 都已卸载”时停掉观察器和定时器，插件不在时零空转。
     */
    function stopBridge(force) {
      if (force) {
        composers.forEach(function (entry) {
          try { teardownEntry(entry); } catch (err) { /* 忽略 */ }
          try { if (entry && entry.access) entry.access.destroy(); } catch (err) { /* 忽略 */ }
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
            /* 菜单展开时宿主会在同一批 mutation 里插入 menuitem。等 rAF 再挂，
               轨道就会比菜单晚一帧出现；这里先同步挂一次，让第一帧就有轨道。
               随后的 scheduleScan 只做兜底（menu 节点晚一拍、或行还没插完）。 */
            if (mutationOpensMenu(records)) scanOnce();
            scheduleScan();
          });
          observer.observe(document.documentElement, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ["aria-expanded", "aria-controls"],
          });
        } catch (err) {
          observer = null;
        }
      }
      /* 一个全局自愈定时器代替每个会话一个 350ms interval：
         同一时刻通常只有一个 composer，但切会话/重挂时不会留下旧定时器。 */
      if (healTimer === null) {
        healTimer = window.setInterval(function () {
          if (composers.size === 0) {
            stopBridge();
            return;
          }
          if (typeof document !== "undefined" && document.hidden) return;
          scheduleScan();
        }, 350);
      }
      scheduleScan();
    }

    /* ════════════════════════ 接线组件 ════════════════════════ */

    /** 把目录快照、档位表、写回节流、乐观显示攥在一起。 */
    function ConnectedTrack(props) {
      var entry = props.entry;
      var access = entry.access;
      var state = React.useSyncExternalStore(access.subscribe, access.getSnapshot, access.getSnapshot);

      var levels = levelsOf(state);
      var liveIndex = indexOfLevel(levels, effectiveEffortId(state));
      var currentModelId = modelIdOf(state && state.current && state.current.model);

      /* 容器裁到宿主浮层：形变/粒子只能在菜单面板里出现，不能顶到面板外。 */
      React.useEffect(function () {
        return clipContainerToLayer(entry.container, entry.row);
      }, [entry, entry.container, entry.row]);

      /* 档位或强调色/字符色一变（含详情页实时调色与宿主回写）就把菜单行右侧的值重染一遍。 */
      React.useEffect(function () {
        function refreshRowTint() {
          var idx = entry.displayIndexRef.current;
          tintEffortText(entry.row, access.getSnapshot(), typeof idx === "number" ? idx : undefined);
        }
        refreshRowTint();
        return subscribeSettings(refreshRowTint);
      }, [state, entry, access]);

      /* 档位从有到无（换到不支持推理或仅单档的模型、目录重建、会话切换）时，
         组件会返回 null；若不拆桥，官方行被我们改过的样式留着、轨道却没了。 */
      React.useEffect(function () {
        if (levels.length < 2) teardownEntry(entry);
      }, [levels.length, entry]);

      var _draft = React.useState(null);
      var draft = _draft[0];
      var setDraft = _draft[1];
      /* 模型切换的当帧不能继续使用上一代 draft：否则新模型的首帧会先
         按旧模型的 Max 画一遍，等 effect 清掉 draft 才回退，看起来就是
         非最高档字符先蓝一下。等 modelIdRef 跟上后再恢复 draft。 */
      var sameModelAsPrevious = entry.modelIdRef.current === null
        || entry.modelIdRef.current === currentModelId;
      var draftForView = sameModelAsPrevious ? draft : null;
      /* 给 SlotComponent 的胶囊观察器读：等待宿主回写的窗口里，
         颜色必须跟 draft 目标走，不能读尚未更新的 snapshot。 */
      entry.displayIndexRef.current = draftForView !== null ? draftForView : (liveIndex >= 0 ? liveIndex : null);
      entry.displayModelIdRef.current = currentModelId;

      var _hint = React.useState(null);
      var hint = _hint[0];
      var setHint = _hint[1];

      var pendingRef = React.useRef({ levelId: null, inFlight: false, seq: 0, landed: false, effortless: false });
      var deadlineRef = React.useRef(null);
      var flushTimerRef = React.useRef(null);
      var flushIdleRef = React.useRef(null);
      var labelGuardRef = React.useRef(null);
      var mountedRef = React.useRef(true);

      /* 模型换代时清掉上一代留下的乐观 draft / 待写档位：
         否则旧模型的索引会短暂盖在新模型的轨道上，甚至把旧档位写进新模型。 */
      React.useEffect(function () {
        var previous = entry.modelIdRef.current;
        if (previous === null) {
          entry.modelIdRef.current = currentModelId;
          return;
        }
        if (previous === currentModelId) return;
        entry.modelIdRef.current = currentModelId;
        /* 旧模型的最高档索引立即作废；下一次绘制由快照的 liveIndex 决定。 */
        entry.displayIndexRef.current = null;
        entry.displayModelIdRef.current = currentModelId;
        var pending = pendingRef.current;
        pending.levelId = null;
        pending.inFlight = false;
        pending.seq += 1;
        pending.landed = false;
        pending.effortless = false;
        if (deadlineRef.current !== null) {
          window.clearTimeout(deadlineRef.current);
          deadlineRef.current = null;
        }
        if (flushTimerRef.current !== null) {
          window.clearTimeout(flushTimerRef.current);
          flushTimerRef.current = null;
        }
        if (flushIdleRef.current !== null && typeof window.cancelIdleCallback === "function") {
          window.cancelIdleCallback(flushIdleRef.current);
          flushIdleRef.current = null;
        }
        setDraft(null);
        setHint(null);
      }, [currentModelId, entry]);

      function cancelPendingPick() {
        if (flushTimerRef.current !== null) {
          window.clearTimeout(flushTimerRef.current);
          flushTimerRef.current = null;
        }
        if (flushIdleRef.current !== null) {
          if (typeof window.cancelIdleCallback === "function") window.cancelIdleCallback(flushIdleRef.current);
          flushIdleRef.current = null;
        }
      }

      /* 宿主真的写进去了 → 丢掉乐观草稿 */
      React.useEffect(function () {
        if (draft === null) return;
        if (liveIndex === draft) setDraft(null);
      }, [liveIndex, draft]);

      /* 乐观字符的"事实同步"：视觉落位那一刻先改字（onLand 里同步做一次，
         这里负责在组件提交后 / 回滚时再校准）。draft 清空 = 宿主已经接上
         真实档位，或写入失败要回滚，都用 liveIndex 重画。 */
      React.useEffect(function () {
        var shown = draftForView !== null ? draftForView : liveIndex;
        paintEffortEverywhere(entry, levels, shown);
      }, [draftForView, liveIndex, levels, entry]);

      /* 官方行 / 输入胶囊可能在等待宿主回写的窗口里被 React 重渲染回旧字符；
         在 draft 未落库前守住目标文字，MutationObserver 的回调在 paint 前跑，
         所以画面不会闪回旧档位。paint 是幂等的，不会自激。 */
      React.useEffect(function () {
        if (draftForView === null) return undefined;
        if (typeof MutationObserver !== "function") return undefined;
        var target = draftForView;
        var roots = [];
        if (entry.row) roots.push(entry.row);
        if (entry.card && entry.card !== entry.row) {
          var cardInsideRow = typeof entry.row.contains === "function" && entry.row.contains(entry.card);
          var rowInsideCard = typeof entry.card.contains === "function" && entry.card.contains(entry.row);
          if (cardInsideRow) {
            /* 输入胶囊在官方行内部：只守外层，避免同一段文字被两个观察器重画。 */
          } else if (rowInsideCard) {
            roots = [entry.card];
          } else {
            roots.push(entry.card);
          }
        }
        if (roots.length === 0) return undefined;
        var guards = roots.map(function (root) {
          var guard = new MutationObserver(function (records) {
            /* 卡片里还包含输入框：用户每敲一个字也会触发 characterData。
               只在变更不是来自编辑器时才重画，避免打字时整棵卡片被反复扫。 */
            var relevant = false;
            for (var ri = 0; ri < records.length; ri += 1) {
              if (!textInsideEditor(records[ri].target, root)) { relevant = true; break; }
            }
            if (!relevant) return;
            paintEffortEverywhere(entry, levels, target);
          });
          try {
            guard.observe(root, {
              subtree: true, childList: true, characterData: true,
            });
          } catch (err) {
            return null;
          }
          return guard;
        }).filter(Boolean);
        labelGuardRef.current = guards;
        return function () {
          for (var i = 0; i < guards.length; i += 1) {
            try { guards[i].disconnect(); } catch (err) { /* 旧宿主无 */ }
          }
          if (labelGuardRef.current === guards) labelGuardRef.current = null;
        };
      }, [draftForView, levels, entry]);

      React.useEffect(function () {
        mountedRef.current = true;
        return function () {
          mountedRef.current = false;
          var pending = pendingRef.current;
          if (deadlineRef.current !== null) {
            window.clearTimeout(deadlineRef.current);
            deadlineRef.current = null;
          }
          /* 浮窗可能在视觉落位 / 空闲写库之前就关掉：卸载时把还没落库的那一档
             立刻写掉，否则用户点完就关，档位会丢。 */
          if (pending.levelId !== null || flushTimerRef.current !== null || flushIdleRef.current !== null) {
            if (flushTimerRef.current !== null) window.clearTimeout(flushTimerRef.current);
            if (flushIdleRef.current !== null && typeof window.cancelIdleCallback === "function") {
              window.cancelIdleCallback(flushIdleRef.current);
            }
            flushTimerRef.current = null;
            flushIdleRef.current = null;
            pending.landed = true; /* 已关闭：不再等视觉落位，立刻补写 */
            flush();
          }
          if (labelGuardRef.current) {
            var guards = labelGuardRef.current;
            for (var gi = 0; gi < guards.length; gi += 1) {
              try { guards[gi].disconnect(); } catch (err) { /* 旧宿主无 */ }
            }
            labelGuardRef.current = null;
          }
          /* 点亮定时器归 EffortTrack 自己清：它声明在那个组件里，
             在这里引用会抛 ReferenceError（详见 EffortTrack 的清理）。 */
        };
      }, []);

      function safeSetDraft(val) {
        if (mountedRef.current) setDraft(val);
      }
      function safeSetHint(val) {
        if (mountedRef.current) setHint(val);
      }

      function flush() {
        var pending = pendingRef.current;
        var levelId = pending.levelId;
        if (levelId === null) return;
        /* 视觉还没落位：先别进宿主桥，否则会堵住滑轨还在走的动画。
           卸载补写会显式把 landed 置 true。 */
        if (!pending.landed) return;
        /* 上一笔还没回来：把目标留在 pending，等 Promise 收尾后由 `.then` 再 flush，
           不能先清空——那会把用户在等待期间选的最后一档直接吞掉。 */
        if (pending.inFlight) return;
        var seq = pending.seq;
        pending.levelId = null;

        var snapshot = access.getSnapshot();
        var current = snapshot && snapshot.current;
        var currentModel = modelIdOf(current && current.model);
        if (!current || typeof current.provider !== "string" || currentModel.length === 0) {
          safeSetDraft(null);
          safeSetHint("模型目录尚未就绪");
          return;
        }
        if (effectiveEffortId(snapshot) === levelId) return;

        var result;
        try {
          result = access.select({ provider: current.provider, model: currentModel, reasoningEffort: levelId });
        } catch (err) {
          result = Promise.reject(err);
        }
        if (result === null) {
          safeSetDraft(null);
          safeSetHint("模型目录不可用");
          return;
        }

        pending.inFlight = true;
        safeSetHint(null);
        if (deadlineRef.current !== null) window.clearTimeout(deadlineRef.current);
        if (mountedRef.current) {
          deadlineRef.current = window.setTimeout(function () {
            pending.inFlight = false;
            deadlineRef.current = null;
            if (pending.seq === seq) {
              safeSetDraft(null);
              safeSetHint("写入超时，已回滚");
            }
          }, COMMIT_DEADLINE_MS);
        }

        Promise.resolve(result).then(
          function (outcome) {
            pending.inFlight = false;
            if (deadlineRef.current !== null) { window.clearTimeout(deadlineRef.current); deadlineRef.current = null; }
            /* 这一笔已经被用户更新的一次选择顶掉：不拿旧结果回滚新字符，
               直接把最后一档再写一遍。 */
            if (pending.seq !== seq) {
              if (pending.levelId !== null) flush();
              return;
            }
            if (outcome && outcome.ok === false) {
              /* ── 宿主为什么拒 ──────────────────────────────────────────
                 宿主 dsh-schedule 的 resolveCallWithInfo() 只有一种情况会拒档位：
                   · 模型没有 reasoning 能力，却带了 reasoningEffort
                   · 或该 id 不在这个模型**适配器**声明的 efforts 里
                 两种都抛 UNSUPPORTED_REASONING_EFFORT，消息形如
                   provider "x" model "y" does not support reasoning effort "off"
                 也就是说：目录里能列出的档位，适配器不一定认。
                 碰到这一条不再干等失败——退回"只切模型、不指定档位"再写一次，
                 档位由模型自己的 defaultEffort 决定，会话至少不会卡在旧模型上。 */
              var failureText = String(
                (outcome.error && (outcome.error.message || outcome.error.code)) || "",
              );
              var effortRejected = /does not support reasoning effort/i.test(failureText)
                || /UNSUPPORTED_REASONING_EFFORT/.test(failureText);
              if (effortRejected && !pending.effortless) {
                pending.effortless = true;
                pending.inFlight = true; /* 兜底写也是一笔宿主写，别让新档位插进来抢 */
                var plain;
                try {
                  plain = access.select({ provider: current.provider, model: currentModel });
                } catch (err2) {
                  plain = Promise.reject(err2);
                }
                if (plain === null) {
                  pending.inFlight = false;
                  if (pending.seq === seq) {
                    pending.effortless = false;
                    safeSetDraft(null);
                    safeSetHint(failureText || "这一档没有写入成功");
                  } else if (pending.levelId !== null) {
                    flush();
                  }
                  return;
                }
                Promise.resolve(plain).then(
                  function (again) {
                    pending.inFlight = false;
                    pending.effortless = false;
                    if (pending.seq !== seq) {
                      if (pending.levelId !== null) flush();
                      return;
                    }
                    if (again && again.ok === false) {
                      safeSetDraft(null);
                      safeSetHint(failureText || "这一档没有写入成功");
                      return;
                    }
                    safeSetDraft(null);
                    safeSetHint("该模型不支持这个档位，已按默认档位切换");
                  },
                  function (err2) {
                    pending.inFlight = false;
                    pending.effortless = false;
                    if (pending.seq !== seq) {
                      if (pending.levelId !== null) flush();
                      return;
                    }
                    safeSetDraft(null);
                    safeSetHint(String(err2 && err2.message ? err2.message : err2));
                  },
                );
                return;
              }
              pending.effortless = false;
              safeSetDraft(null);
              safeSetHint(failureText || "这一档没有写入成功");
            }
          },
          function (err) {
            pending.inFlight = false;
            if (deadlineRef.current !== null) { window.clearTimeout(deadlineRef.current); deadlineRef.current = null; }
            if (pending.seq !== seq) return; /* 新选择已经顶掉旧结果，交给末尾的 flush */
            safeSetDraft(null);
            safeSetHint(String(err && err.message ? err.message : err));
          },
        ).then(function () {
          if (pendingRef.current.levelId !== null) flush();
        });
      }

      /**
       * 无感引擎的宿主提交段：视觉落位 + 文字改完后，先让出两帧保证 paint，
       * 再等渲染线程空闲才执行 `access.select`。同步桥仍会阻塞，但它已经
       * 不在滑轨动画 / 文字切换的关键帧上，用户看不到掉帧或文字滞后。
       */
      function scheduleSilentCommit() {
        if (flushTimerRef.current !== null) window.clearTimeout(flushTimerRef.current);
        if (flushIdleRef.current !== null && typeof window.cancelIdleCallback === "function") {
          window.cancelIdleCallback(flushIdleRef.current);
          flushIdleRef.current = null;
        }
        flushTimerRef.current = window.setTimeout(function () {
          flushTimerRef.current = null;
          var commit = function () {
            flushIdleRef.current = null;
            flush();
          };
          if (typeof window.requestIdleCallback === "function") {
            flushIdleRef.current = window.requestIdleCallback(commit, { timeout: 900 });
          } else {
            commit();
          }
        }, SILENT_COMMIT_GUARD_MS);
      }

      /**
       * 视觉落位：滑块到目标的那一帧，官方行 / 输入胶囊的档位字符
       * 和最高档染色一起切到目标，然后再把宿主写入排进空闲窗口。
       */
      function onLand(index) {
        if (levels.length === 0) return;
        var level = levels[Math.max(0, Math.min(levels.length - 1, index))];
        if (!level) return;
        var pending = pendingRef.current;
        if (pending.levelId !== level.id) return; /* 已被更新的一次选择顶掉 */
        pending.landed = true;
        entry.displayIndexRef.current = index;
        paintEffortEverywhere(entry, levels, index);
        setDraft(index);
        scheduleSilentCommit();
      }

      function onPick(index) {
        if (levels.length === 0) return;
        var level = levels[Math.max(0, Math.min(levels.length - 1, index))];
        if (!level) return;
        /* 新选择顶掉上一次未落库的窗口：只保留最后一次目标。
           这里不 setDraft、不写宿主；等轨道真的滑到位再统一做视觉提交。 */
        cancelPendingPick();
        pendingRef.current.levelId = level.id;
        pendingRef.current.seq += 1;
        pendingRef.current.landed = false;
        pendingRef.current.effortless = false;
      }

      if (levels.length < 2) return null;

      /* 目录快照未就绪时，先读官方行里的当前档位名；它通常比快照更早可用。
         两者都没有时先落在第 1 档，等快照回来再纠正；绝不先画在 0 档后消失。 */
      var rowIndex = rowEffortIndex(entry.row, levels);
      var seedIndex = liveIndex >= 0 ? liveIndex : rowIndex;
      /* 最后一道兜底：只要这个模型确实声明了档位，就不能让轨道因为
         `current.reasoningEffort` / 行文案暂时解析不出来而完全消失。
         正常路径仍优先用 liveIndex 或官方行里的真实档位名；两者都没有时
         才先落在第 1 档，等宿主快照回来再由上面的优先级纠正。 */
      if (seedIndex < 0 && levels.length > 0) seedIndex = 0;
      var indexReady = levels.length > 0;
      var displayIndex = draftForView !== null ? draftForView : seedIndex;
      entry.displayIndexRef.current = draftForView !== null ? draftForView : seedIndex;
      entry.displayModelIdRef.current = currentModelId;

      /* 竖条刻度锚定到当前模型真实声明的 defaultEffort；未声明时回落第 2 档。 */
      var model = modelOf(state);
      var defaultEffort = effortValueOf(model && model.reasoning && model.reasoning.defaultEffort);
      var defaultIndex = indexOfLevel(levels, defaultEffort);
      if (defaultIndex < 0) defaultIndex = levels.length > 1 ? 1 : -1;

      /** 拖动跨越档位中点时的实时文字预览（不动宿主，只同步行内文字与最高档染色）。 */
      function onDragIndex(hoverIndex) {
        if (levels.length < 2) return;
        var nextIdx = typeof hoverIndex === "number" && hoverIndex >= 0 && hoverIndex < levels.length
          ? hoverIndex
          : (draftForView !== null ? draftForView : seedIndex);
        paintEffortText(entry.row, levels, nextIdx);
      }

      return React.createElement(EffortTrack, {
        levels: levels,
        index: displayIndex,
        defaultIndex: defaultIndex,
        indexReady: indexReady,
        onPick: onPick,
        onLand: onLand,
        onDragIndex: onDragIndex,
        onCancelPick: cancelPendingPick,
        hint: hint,
      });
    }

    /**
     * 每个会话挂一个**不可见的锚点**：它唯一的职责是拿到插槽给的 `sessionId`，
     * 并向上找到自己所属的 composer 卡片，从而保证只改自己这个菜单。
     */
    function SlotComponent(props) {
      var anchorRef = React.useRef(null);
      var entryRef = React.useRef(null);

      var _container = React.useState(null);
      var container = _container[0];
      var setContainer = _container[1];

      var ctx = props.__ctx;
      /* 宿主偶尔会把 sessionId 短暂传空（选完档、会话重绑定时）。
         如果直接用 null 当依赖，effect 会清理掉桥并且不再重建 —— 轨道就永久没了。
         这里记住最后一个有效值：短暂空值不会拆桥。 */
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
          container: null,
          prevStyle: null,
          menuOpen: false,
          setContainer: setContainer,
          /* 当前应染蓝的档位索引；由 ConnectedTrack 在每次渲染 / 落位时更新。 */
          displayIndexRef: { current: null },
          /* 这个索引属于哪个模型；模型切换后必须作废旧索引，否则会把
             新模型的非最高档字符继续按旧模型的最高档染蓝。 */
          displayModelIdRef: { current: null },
          /* 上一次渲染时的模型 id，用于换代时清掉旧 draft / 待写档位。 */
          modelIdRef: { current: null },
        };
        entryRef.current = entry;
        composers.set(card, entry);
        startBridge();
        scheduleScan();

        /* 官方胶囊把档位显示成灰白（`DeepSeek-V4.1-Flash Max` 里的 Max），深色卡上
           读不出"当前强度"。这里只给**档位名那一段文本**上品牌蓝：靠 TextWalker
           精确匹配 access 里声明的档位名，模型名和其它文字一律不动。
           节流 160ms，观察根就是本组件所属的 composer 卡片，不是整个 body。 */
        var tintTimer = null;
        function paintEffortName() {
          /* 输入框胶囊里的档位名（`DeepSeek-V4.1-Flash Max` 的 Max）走同一套规则：
             只有当前生效档位是最高档才染蓝，其它档恢复官方中性色。
             等待宿主回写的窗口里读 displayIndexRef，不能读尚未更新的 snapshot，
             否则会把刚落位的蓝先擦回灰。 */
          var snap = entry.access.getSnapshot();
          var snapModelId = modelIdOf(snap && snap.current && snap.current.model);
          /* 乐观索引必须和当前快照属于同一个模型；否则用户刚把模型 A 拉到
             最高档就切换模型 B，这里还会拿 A 的最高档索引去染 B 的档位字符，
             B 的非最高档就会被误染成蓝色。模型不一致时强制回到快照真实档位。 */
          var idx = entry.displayModelIdRef.current === snapModelId
            ? entry.displayIndexRef.current
            : null;
          tintEffortText(card, snap, typeof idx === "number" ? idx : undefined, true);
        }
        function queueTint(records) {
          /* 目录快照可能比菜单晚一拍：档位刚回来时 bridge 里还没有容器，
             只靠 350ms 全局自愈定时器会让轨道明显晚到。这里在状态变更时补一次
             rAF 扫描，档位一到就挂桥。 */
          if (!entry.row || !bridgeAlive(entry, entry.row)) scheduleScan();
          if (records && records.length) {
            /* 输入框里每敲一个字也会触发 characterData：这些变更不重染，
               否则整张 composer 卡会被反复扫描。 */
            var relevant = false;
            for (var ri = 0; ri < records.length; ri += 1) {
              if (!textInsideEditor(records[ri].target, card)) { relevant = true; break; }
            }
            if (!relevant) return;
          }
          if (tintTimer !== null) {
            window.clearTimeout(tintTimer);
            tintTimer = null;
          }
          /* 先同步重染，赶在浏览器下一帧绘制前；再用 160ms 做一次兜底，
             防宿主二段提交又把样式冲掉。 */
          paintEffortName();
          tintTimer = window.setTimeout(paintEffortName, 160);
        }
        paintEffortName();
        var tintUnsub = null;
        try { tintUnsub = entry.access.subscribe(queueTint); } catch (err) { tintUnsub = null; }
        var settingsTintUnsub = subscribeSettings(paintEffortName);
        var tintObserver = null;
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

    /* ═══════════════════ 插件详情页里的自定义版式面板 ═══════════════════ */

    /** 色板：第一格是默认强调色，其余是同一明度带上的邻近色，避免挑出脏色。 */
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

    /* 详情页预览用一条真正可拖的三档轨道，而不是静态示意图：
       用户改任何一个外观项，都能在这一小块里立刻看见。 */
    var PREVIEW_LEVELS = [
      { id: "preview-off", name: "Off" },
      { id: "preview-medium", name: "Medium" },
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

    /** 详情页的实体开关：`role="switch"` + 空格 / 回车都可切。 */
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

    /** 可自由退格编辑的 Hex 输入框 + 原生拾色器：输入中途不回弹，合法即实时生效，失焦归一化。 */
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
      var meta = railMetaOf(current.railStyle, current.mosaicForm);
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
        ? "马赛克 · 激光点阵" : meta.label;
      return styleLabel + " · 强调色 " + current.accent + " · " + fill + shape + " " + current.knobSize + "px"
        + " · " + motionPart
        + (current.dragMotion ? "" : " · 动效关")
        + (current.glassMaterial ? "" : " · 玻璃关");
    }

    /**
     * 挂在 `plugins.bundle.config` 上，key = 包名。
     * `view: "summary"` 是插件卡片上那一行摘要，`view: "page"` 是详情页里的配置面板。
     */
    function ConfigSection(props) {
      var view = props && props.view === "summary" ? "summary" : "page";
      var current = React.useSyncExternalStore(subscribeSettings, getSettings, getSettings);
      React.useEffect(function () {
        pullHostSettings(false);
      }, []);

      var previewIndexPair = React.useState(PREVIEW_LEVELS.length - 1);
      var previewIndex = previewIndexPair[0];
      var setPreviewIndex = previewIndexPair[1];
      var previewDragIdxPair = React.useState(null);
      var previewDragIdx = previewDragIdxPair[0];
      var setPreviewDragIdx = previewDragIdxPair[1];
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

      if (view === "summary") return React.createElement(React.Fragment, null, summaryLine(current));

      var meta = railMetaOf(current.railStyle, current.mosaicForm);
      var maxIdx = PREVIEW_LEVELS.length - 1;
      var firePreview = function () { setPreviewBurstNonce(function (v) { return v + 1; }); };
      var playPreview = function () {
        if (previewIndex < maxIdx) {
          previewTargetRef.current = maxIdx;
          setPreviewDragIdx(null);
          setPreviewIndex(maxIdx);
          return;
        }
        firePreview();
      };
      var jumpPreviewLevel = function (idx) {
        previewTargetRef.current = idx;
        setPreviewDragIdx(null);
        setPreviewIndex(idx);
      };

      var tintRgb = current.tintMode === "custom" ? current.tintColor : current.accent;
      var captionIndex = previewDragIdx !== null ? previewDragIdx : previewIndex;
      var previewLevel = PREVIEW_LEVELS[Math.max(0, Math.min(maxIdx, captionIndex))];
      var previewHot = captionIndex >= maxIdx;

      /* ── 分组 1：色彩与材质 ─────────────────────────────────────── */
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

      /* ── 分组 2：滑块几何 ───────────────────────────────────────── */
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

      /* ── 分组 3：分风格动效参数（仅展示当前轨道真实生效的项）──────── */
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

      /* 编排专属：波峰符号选择（关 / 音符 / 5 套 Emoji 预设 / 自定义）。甩浪本身不动，只换波峰甩出的图标样式。 */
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
      }

      var motionGroup = React.createElement(
        "div",
        { className: "dem-cfg-group", key: "group-motion" },
        motionChildren,
      );

      return React.createElement(
        "div",
        { className: "dem-cfg" },
        /* ── 顶部标题栏 + 一键复位 ─────────────────────────────────── */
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

        /* ── 顶置实时预览舞台（调任何参数抬头即见）──────────────────── */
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
                    type: "button",
                    className: "dem-cfg-bg-btn",
                    "data-on": captionIndex === idx ? "1" : "0",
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
              defaultIndex: 1,
              indexReady: true,
              onPick: function (next) { previewTargetRef.current = next; },
              onLand: function (next) {
                if (previewTargetRef.current !== null && next !== previewTargetRef.current) return;
                setPreviewDragIdx(null);
                setPreviewIndex(next);
              },
              onDragIndex: function (hoverIdx) {
                setPreviewDragIdx(typeof hoverIdx === "number" ? hoverIdx : null);
              },
              onCancelPick: function () { setPreviewDragIdx(null); },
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

        /* ── 三栏轨道风格视觉卡片 ───────────────────────────────────── */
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
              var item = railMetaOf(styleKey, current.mosaicForm);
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

        /* ── 分组参数面板 ───────────────────────────────────────────── */
        colorGroup,
        knobGroup,
        motionGroup,
      );
    }

    /* ════════════════════════════ 插件接线 ════════════════════════════ */

    /**
     * `modelDirectories` 是 client-ui-model-selection 的既有注入面；
     * `remote` / `remote.session` 必须一起声明 —— 少了它们，`directoryFor()`
     * 会在"会话作用域/绑定尚未就绪"时长期解析失败，档位列表为空。
     */
    var inject = ["slots", "sessions", "modelDirectories", "remote", "remote.session"];

    /**
     * 注入样式表 —— 而且**只认内容，不认"已经有一份"**。
     *
     * 老实现是「页面上已经有 `style[data-plugin]` 就直接 return」，这在开发/热更新
     * 场景下是错的：模块被重新装配时，上一次注入的那份旧 CSS 还挂在 head 里，
     * 新版本的规则一条都进不去。表现就是——JS 已经是新的（面板里有「圆形」、
     * 超椭圆默认档），样式却还是旧的（没有 `[data-knob-shape='disc']` 那条
     * 50% 正圆规则），于是选了「圆形」渲染出来仍是圆角矩形，刷新页面也不见好。
     *
     * 现在先找现成的标签，内容不一样就整段换掉，保证"这份代码的 CSS"一定在场。
     */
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
        /* 样式失败不影响注册 */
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
          try { unbindSync(); } catch (err) { /* 忽略 */ }
          try { stopBridge(true); } catch (err) { /* 忽略 */ }
          try { clearThemeVars(); } catch (err) { /* 忽略 */ }
          try {
            if (styleEl && styleEl.parentNode && styleEl.textContent === CSS) {
              styleEl.parentNode.removeChild(styleEl);
            }
          } catch (err) { /* 忽略 */ }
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
        try { console.error("[" + PACKAGE_ID + "] 插槽注册失败，控件不会出现：", err); } catch (e) { /* 忽略 */ }
      }
      /* 插件详情页里的自定义版式面板。
         `plugins.bundle.config` 按 npm 包名索引；当前包名是唯一的注册键。 */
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
        try { console.error("[" + PACKAGE_ID + "] 版式面板注册失败：", err); } catch (e) { /* 忽略 */ }
      }
    }

    var exports = { apply: apply, inject: inject };
    /* 离线测试接缝：只暴露 `tools/make-promo.mjs` 真正读取的纯函数与 CSS。
       只在测试进程显式打开 __DEM_TEST_HOOK__ 时挂出，正式 bundle 不暴露。 */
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
        harnessColorsOf: harnessColorsOf,
        scatterPose: scatterPose,
        /* 宣传图要画编排风格的节点光链与甩浪，那两层是 Canvas 逐帧绘制的，
           静态页必须跑真引擎才能拿到同一张画面。 */
        createHarnessEngine: createHarnessEngine,
      };
    }

    return exports;
  },
});
