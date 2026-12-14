# dsh-effort-mosaic

<p align="center">
  <a href="https://github.com/xiaobaga281/dsh-effort-mosaic/releases/latest"><img src="https://img.shields.io/github/v/release/xiaobaga281/dsh-effort-mosaic?color=4a84ff&label=release" alt="release"></a>
  <a href="https://github.com/xiaobaga281/dsh-effort-mosaic/blob/main/LICENSE"><img src="https://img.shields.io/github/license/xiaobaga281/dsh-effort-mosaic?color=4a84ff" alt="license"></a>
  <img src="https://img.shields.io/badge/platform-DSH%20Desktop-4a84ff" alt="platform">
  <img src="https://img.shields.io/badge/dependencies-0-4a84ff" alt="zero dependencies">
</p>

<p align="center">把 DSH 模型菜单里的「推理等级」那一行，换成一条能拖、能弹、能读的滑轨。</p>

档位不写死：跟随当前模型在 `reasoning.efforts` 里声明的档位；模型没声明就不接管这一行。最高档时，输入框胶囊里的档位名会染成强调色。

## 三套风格

| 风格 | 轨道 | 最高档 |
|---|---|---|
| **马赛克**（默认） | 经典粒子墙向左漂散，激光点阵在最高档才亮起 | 经典粒子墙可越界，激光点阵只在轨道内向左流动 |
| **霓虹** | 平涂强调色的胶囊轨道 | 96px 软边盖板向左擦除，揭开四团柔雾云交融的丝绸极光 + 滑块火星 + 24 颗双层星尘 |
| **编排** | 深海蓝实底 + 超椭圆节点光链，节点即档位刻度 | 滑块甩出带极光波幕的大波浪，波峰甩出音符或自定义 Emoji，停留期间高频波动并不定时余甩 |

三套共用同一套手感：液态玻璃、Q 弹端点形变、5 种滑块 × 2 档尺寸 × 4 种填充、任意强调色。

## 预览

四张图由 `lib/client.js` 的同源 CSS、调色板与粒子公式直接渲染（1200×630 设计尺寸，1.5× 导出为 1800×945），不是另画的示意图；编排那条轨道在页面里跑的是真引擎，节点光链与甩浪都是实时画出来的。

<p align="center">
  <img src="https://raw.githubusercontent.com/xiaobaga281/dsh-effort-mosaic/main/docs/rails-hud.png" alt="三套风格同屏" width="100%">
</p>

<p align="center">
  <img src="https://raw.githubusercontent.com/xiaobaga281/dsh-effort-mosaic/main/docs/accent-hud.png" alt="换强调色后的颜色流转" width="100%">
</p>

<p align="center">
  <img src="https://raw.githubusercontent.com/xiaobaga281/dsh-effort-mosaic/main/docs/drag-hud.png" alt="拖拽形变" width="100%">
</p>

<p align="center">
  <img src="https://raw.githubusercontent.com/xiaobaga281/dsh-effort-mosaic/main/docs/shapes-hud.png" alt="五种滑块与玻璃" width="100%">
</p>

## 安装

```sh
dsh plugin --profile web add dsh-effort-mosaic
```

桌面端：设置 → 插件 → 添加插件，填 `dsh-effort-mosaic` 或仓库地址 `https://github.com/xiaobaga281/dsh-effort-mosaic`。
卸载：`dsh plugin --profile web remove dsh-effort-mosaic`。

**要求**：DSH Desktop `0.2.1-rc.3` 及以上。零运行时依赖、无构建步骤；改过 `lib/client.js` 必须**整进程重启**才生效（宿主按 bundle 计算 `rev`，只刷新页面会继续请求旧版本）。

## 交互

| 操作 | 行为 |
|---|---|
| 按住拖动 | 两档之间完全自由跟手；横向中段不形变，纵向上下拖可拉高 / 压扁 |
| 拖过端点 | 滑块到 0 / 最高档后继续外拉，玻璃、色带、粒子与滑块一起弹性拉伸，锚点贴在滑块这一侧 |
| 松手 | 吸附到最近档位，约 0.28s；松手位置正好在档位上时不动 |
| 点击轨道 | 判定离指针最近的档位，滑块走 `.3s` 过渡直接到位，不先跳到指针 |
| `←` `→` `↑` `↓` / `Home` `End` | 相邻档位 / 首尾档 |

拖动只改本地显示位置；点击与键盘换档走同一条 `.3s` CSS 过渡。三种风格共用这两条落位路径，点亮 / 擦除 / 甩浪都等滑块真正到位再播。档位字符在视觉落位那一帧就切换，宿主写入排到动画之后——所以看到的是同步切换，宿主的停顿被挪到动画结束之后。

## 自定义版式

插件详情页里有一块面板：顶置实时预览舞台（自带档位切换、`跟随 / 浅底 / 深底` 底板切换与重播按钮）+ 三栏风格卡片 + 参数分组，改任何参数抬头即见。右上角可一键恢复默认。

| 项 | 取值 | 默认 |
|---|---|---|
| 轨道风格 | 马赛克 / 霓虹 / 编排 | 马赛克 |
| 粒子形态（马赛克） | 经典粒子墙 / 激光点阵 | 经典粒子墙 |
| 拖拽动效 | 开 / 关 | 开 |
| 玻璃材质 | 开 / 关 | 开 |
| 滑轨强调色 | 6 个预设 + 任意 hex | `#4A84FF` |
| 最高档字符 | 跟随强调色 / 自定义 | 跟随强调色 |
| 滑块形状 | 默认（超椭圆） / 圆形 / 方 / 胶囊 / 细棒 | 默认 |
| 滑块大小 | 30 / 34 px | 30 |
| 滑块填充 | 白瓷 / 染色 / 强调色 / 磨砂 | 白瓷 |
| 点亮样式 · 强度 · 速度 | 能量波 / 扫描线 / 爆散 / 呼吸 · 0.4–1.8× · 0.6–1.4× | 能量波 · 1.0× · 1.0× |
| 粒子越界 · 动画 · 幅度（经典粒子墙） | 关 / 仅最高档 / 全档位 · 飞沫 / 飘散 / 坠落 / 潮汐 · 0.4–2.4× | 仅最高档 · 飞沫 · 1.6× |
| 波峰符号（编排） | 关 / 音符 / 星辰 / 闪电 / 雪花 / 樱花 / 蝶舞 / 自定义（1–8 个） | 音符 |

在「马赛克动效 → 粒子形态」选择「激光点阵」。普通档显示跟随滑块伸缩的半透明强调色色带。滑块到达最高档时，点阵用 1.6 秒从右向左亮起，随后六行亮点以不同速度向左传递。离开最高档后恢复普通色带。开启系统「减少动态效果」时，最高档显示静态点阵。

「粒子越界」只在经典粒子墙下显示，切换形态会保留原有越界设置。编排下隐藏「点亮样式」并把「甩浪幅度 / 波动速度」映射到同一组强度 / 速度。「波峰符号」只在编排下出现，支持 6 套预设与自定义 Emoji（兼容旧版 `harnessNotes` 开关），选「关」后甩浪与波幕照旧。

**配色怎么跟着强调色走**：默认 `#4A84FF` 一律取定稿字面值，逐像素与定稿一致。换色后按四个角色重新取色——主色保留强调色自己的色相、邻色取 ±45° 且避开黄绿浑浊带、高光固定一条近白冰带、深底往邻色方向压暗；填充渐变的浅端再向邻色漂一点色相。所以换任何强调色都有一对同侧邻色和一条保得住的明暗阶梯，不会像"整体旋转一套色板"那样把邻色甩进黄绿带、或把四团云压成一片灰。

设置经宿主路由持久化到 `$DSH_HOME/plugin-data/dsh-effort-mosaic/settings.json`（脱离包目录，升级 / 重装不丢外观）并同步到 `localStorage`。

## 实现要点

改动前值得知道的几条约束：

1. **右端收口要分层**：半圆端帽不能用单层 `clip-path` 硬切（只有轴对齐四边，会露方角），必须用 `TAIL_MASK` + `mask-clip: no-clip`；粒子层的右端 inset 必须和填充共用 `--dem-knob-tail-inset`，否则两层各收各的，动画一开就错位。
2. **拖动吸附是临界阻尼闭式解**：松手 ω=20，收尾时间取 `9.5/ω`；写死上限会在末尾剩几个像素硬跳。点击 / 键盘不走弹簧，直接走 `.3s` CSS 过渡——离散操作平滑到位即可，弹簧尾巴反而会在档位前顿一下。
3. **索引到最高档 ≠ 滑块到位**：点亮 / 擦除 / 甩浪统一绑定 `landedTop`（索引到顶 && 没在吸附 && 没在拖动），否则烟花会在旧位置炸、滑块再追上去。
4. **极光与星尘只动 `transform / opacity`**：动 `left` 或渐变坐标会每帧重排整棵子树；星尘与火星节点在模块加载时建一次，绝不随渲染重建。
5. **旋钮位置用 `left`，和填充 `width` 同一条布局路径**：旋钮若单独改成合成层 `translate`，两条渲染路径速度不一致，换档时色轨会滞后。
6. **色带高度必须和滑块取小**：横向拖拽压扁滑块时，色带若仍按轨道缩放，就会在滑块上下各露出一条蓝边；`writeDeform()` 每帧写 `--dem-fill-sy = min(knobSy, railSy)`。
7. **写 DOM 前做有限性兜底**：任何一个 `NaN` 都会让浏览器丢弃整条 `transform`。
8. **宿主写入要延后**：同步桥一次写入会让渲染线程停 0.1–0.3s，所以把视觉落位、两帧、`requestIdleCallback` 都排在它前面；连续换档只保留最后一次目标，浮窗提前关闭则在卸载时补写。
9. **离屏与后台要停帧**：粒子墙用 `IntersectionObserver` 暂停不可见轨道的 rAF；菜单桥是全局单例，最后一个会话卸载时一起停掉自愈定时器。

## 运行时文件

```
lib/client.js        全部客户端实现（无构建步骤）
lib/index.js         宿主侧：设置路由 + 落盘到 $DSH_HOME/plugin-data/
cordis.patch.yml     host 图里插入的那一行
icon.svg             插件图标
```

`npm publish` 只带 `package.json` 的 `files` 白名单；宣传图生成器与诊断脚本不随插件发布。

## 更新日志

完整记录见 [CHANGELOG.md](./CHANGELOG.md)。

- **1.2.17** — 编排「波峰符号」支持星辰 / 闪电 / 雪花 / 樱花 / 蝶舞与自定义 Emoji（64×64 离屏贴图缓存零卡顿）；激光点阵点亮时隐去填充底色，左端平滑融入空槽。
- **1.2.16** — 马赛克新增「激光点阵」形态；兼容 DSH 0.3.x（`0.3.0-rc.1`）；修复最高档滑块光晕 `inset:-4px` 暗槽、拖拽纵向错心与重开浮窗表现。
- **1.2.15** — 编排波峰甩出的粒子换成音符（新增「波峰音符」开关）；编排色轨换实现，去掉左端那道竖着的色阶；修好最高档外发光在圆角处鼓包、编排左端玻璃边偏宽；霓虹星尘提速。
- **1.2.14** — 换强调色后颜色流转更自然；修复霓虹拖到最右端松手丢擦除、开启「减少动态效果」时霓虹擦除仍在播；宣传图换新版。
- **1.2.13** — 移除轨道上的发丝白线与斜向反光，玻璃更通透。
- **1.2.12** — 刻度与轨道同步形变，端点阻力改为非线性橡皮筋，拖拽 / 点亮 / 卸载竞态加固。

## 兼容性

同一个「推理等级」行只能有一个接管者。本插件会替换该行的内容，请勿与其他同类滑轨插件同时启用。

## 反馈

有想法、发现 bug、或者想提建议，都欢迎加 QQ：2121038621。不想加 QQ 的话，直接在 [Issues](https://github.com/xiaobaga281/dsh-effort-mosaic/issues) 里开一条也行。

## 许可

MIT
