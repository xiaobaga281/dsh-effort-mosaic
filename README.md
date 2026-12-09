# dsh-effort-mosaic

<p align="center">
  <a href="https://github.com/xiaobaga281/dsh-effort-mosaic/releases/latest"><img src="https://img.shields.io/github/v/release/xiaobaga281/dsh-effort-mosaic?color=4a84ff&label=release" alt="release"></a>
  <a href="https://github.com/xiaobaga281/dsh-effort-mosaic/blob/main/LICENSE"><img src="https://img.shields.io/github/license/xiaobaga281/dsh-effort-mosaic?color=4a84ff" alt="license"></a>
  <img src="https://img.shields.io/badge/profile-web-4a84ff" alt="web profile">
  <img src="https://img.shields.io/badge/dependencies-0-4a84ff" alt="zero dependencies">
</p>

<p align="center">
  DSH 推理等级滑轨插件：把模型菜单里的推理等级档位行，换成可拖动、松手吸附、最高档高亮的轨道。
</p>

`dsh-effort-mosaic` 跟随当前模型在 `reasoning.efforts` 里声明的档位；模型没有声明档位时不接管该行。三套轨道风格、强调色、滑块形状与填充都可以在插件设置面板里实时预览和调整。

## 卖点速览

- **三套轨道风格**：马赛克像素粒子墙、霓虹极光软擦除、编排节点光链甩浪。
- **可拖动滑轨**：自由跟手，松手吸附到最近档位；支持点击轨道和方向键换档。
- **最高档高亮**：最高档时输入框胶囊档位名使用强调色。
- **外观自定义**：滑块形状、大小、填充、轨道粒子、点亮动画和强调色均可配置。
- **零运行时依赖**：无构建步骤；设置持久化到插件数据目录，升级或重装不丢失外观。

## 三套风格

| 风格 | 轨道 | 最高档 |
|---|---|---|
| **马赛克**（默认） | 像素方块墙：贴着滑块那一段严丝合缝，越往左越早脱离网格、漂散淡出 | 四套点亮动画 + 四套粒子越界 |
| **霓虹** | 平涂强调色的胶囊轨道 | 96px 软边盖板向左擦除，揭开四团柔雾云交融的丝绸极光 + 滑块火星 + 24 颗双层星尘 |
| **编排** | 深海蓝实底 + 超椭圆节点光链，节点即档位刻度 | 滑块甩出带极光波幕的大波浪，停留期间高频波动并不定时余甩 |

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

### Web profile

```sh
dsh plugin --profile web add dsh-effort-mosaic
```

### 桌面应用手动安装

在 DSH 桌面应用中进入 **设置 → 插件 → 添加插件**，填写包名 `dsh-effort-mosaic`，或仓库地址 `https://github.com/xiaobaga281/dsh-effort-mosaic`。

卸载 Web profile：

```sh
dsh plugin --profile web remove dsh-effort-mosaic
```

**版本要求**：DSH `0.2.1-rc.3` 及以上。修改 `lib/client.js` 后需要整进程重启；只刷新页面会继续请求旧版本。

> 说明：`package.json` 当前声明 `dsh.client.platform = web`。桌面应用若通过 Web 界面加载本插件，可按上面的手动方式添加；桌面 CLI profile 的支持情况需要在实际 DSH 版本里核实后再写进 README。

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
| 拖拽动效 | 开 / 关 | 开 |
| 玻璃材质 | 开 / 关 | 开 |
| 滑轨强调色 | 6 个预设 + 任意 hex | `#4A84FF` |
| 最高档字符 | 跟随强调色 / 自定义 | 跟随强调色 |
| 滑块形状 | 默认（超椭圆） / 圆形 / 方 / 胶囊 / 细棒 | 默认 |
| 滑块大小 | 30 / 34 px | 30 |
| 滑块填充 | 白瓷 / 染色 / 强调色 / 磨砂 | 白瓷 |
| 点亮样式 · 强度 · 速度 | 能量波 / 扫描线 / 爆散 / 呼吸 · 0.4–1.8× · 0.6–1.4× | 能量波 · 1.0× · 1.0× |
| 粒子越界 · 动画 · 幅度 | 关 / 仅最高档 / 全档位 · 飞沫 / 飘散 / 坠落 / 潮汐 · 0.4–2.4× | 仅最高档 · 飞沫 · 1.6× |

面板只展示当前风格真实生效的控件：切到霓虹或编排后「粒子越界」整组收起，编排下隐藏「点亮样式」并把「甩浪幅度 / 波动速度」映射到同一组强度 / 速度。

**配色怎么跟着强调色走**：默认 `#4A84FF` 一律取设计稿字面值，逐像素与设计稿一致。换色后按四个角色重新取色——主色保留强调色自己的色相、邻色取 ±45° 且避开黄绿浑浊带、高光固定一条近白冰带、深底往邻色方向压暗；填充渐变的浅端再向邻色漂一点色相。所以换任何强调色都有一对同侧邻色和一条保得住的明暗阶梯，不会像"整体旋转一套色板"那样把邻色甩进黄绿带、或把四团云压成一片灰。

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

- **1.2.14** — 换强调色后颜色流转更自然；修复霓虹拖到最右端松手丢擦除、开启「减少动态效果」时霓虹擦除仍在播；宣传图换新版。
- **1.2.13** — 移除轨道上的发丝白线与斜向反光，玻璃更通透。
- **1.2.12** — 刻度与轨道同步形变，端点阻力改为非线性橡皮筋，拖拽 / 点亮 / 卸载竞态加固。

## 反馈

- Issues：https://github.com/xiaobaga281/dsh-effort-mosaic/issues
- npm：https://www.npmjs.com/package/dsh-effort-mosaic

## 兼容性

同一个「推理等级」行只能有一个接管者。本插件会替换该行的内容，请勿与其他同类滑轨插件同时启用。

## 许可

MIT
