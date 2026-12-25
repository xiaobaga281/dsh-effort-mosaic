# dsh-effort-mosaic

<p align="center">
  <a href="https://github.com/xiaobaga281/dsh-effort-mosaic/releases/latest"><img src="https://img.shields.io/github/v/release/xiaobaga281/dsh-effort-mosaic?color=4a84ff&label=release" alt="release"></a>
  <a href="https://github.com/xiaobaga281/dsh-effort-mosaic/blob/main/LICENSE"><img src="https://img.shields.io/github/license/xiaobaga281/dsh-effort-mosaic?color=4a84ff" alt="license"></a>
  <img src="https://img.shields.io/badge/platform-DSH%20Desktop-4a84ff" alt="platform">
  <img src="https://img.shields.io/badge/dependencies-0-4a84ff" alt="zero dependencies">
</p>

<p align="center">把 DSH 模型菜单里的「推理等级」那一行，换成一条能拖、能弹、能读的滑轨。</p>

档位不写死：跟随当前模型在 `reasoning.efforts` 里声明的档位；模型没声明就不接管这一行。最高档时，输入框胶囊里的档位名会染成强调色。

## 本次更新 · 1.3.5

- **紫韵莫比乌斯新增三套满档背景与丝滑过渡**。保留「纯净深紫」，新增「星云微星」（深空云丝 + 32 颗远景微星）与「星云星轨」（深空云丝 + 时空星轨暗纹），通过预烘焙精灵、渐变缓存与 C1 `smoothstep` 交叉过渡实现零接缝、零断层切换。
- **中文名称「思考滑轨」与 DSH 官方色系新图标**。新增 `locale/zh.json`、`locale/en.json` 与 `package.json` `displayName`，并按官方蓝紫梯度重绘 `icon.svg`。
- **代码与样式卫生清理**。移除死 CSS、关键帧、无用状态变量与未读 ref，并将离线宣传图专用样式迁回 `tools/make-promo.mjs`。

[查看 1.3.5 完整更新日志](./CHANGELOG.md)

## 三套风格

| 风格 | 轨道 | 最高档 |
|---|---|---|
| **马赛克**（默认） | 经典粒子墙向左漂散；可切「激光点阵」形态 | 粒子墙可越界；激光点阵从右向左亮起后六行光点流动 |
| **霓虹** | 流光星尘为平涂强调色胶囊；紫韵莫比乌斯为随档提速的紫云星流 | 流光星尘擦开丝绸极光；紫韵莫比乌斯将 74 颗星点汇成晶钻 ∞ 环（三套满档背景可选）；挡位符柔和隐去 |
| **编排** | 深海蓝实底 + 超椭圆节点光链，节点即档位刻度 | 滑块甩出极光波幕，波峰甩出音符 / 星辰 / 闪电 / 雪花 / 樱花 / 蝶舞或自定义 Emoji |

三套共用同一套手感：液态玻璃、Q 弹端点形变、5 种滑块 × 2 档尺寸 × 4 种填充、任意强调色。

## 预览

四张图由 `lib/client.js` 的同源 CSS、调色板与粒子公式直接渲染（1800×945），不是另画的示意图。

| | |
|---|---|
| <img src="https://raw.githubusercontent.com/xiaobaga281/dsh-effort-mosaic/main/docs/rails-hud.png" alt="三套风格同屏" width="100%"> | <img src="https://raw.githubusercontent.com/xiaobaga281/dsh-effort-mosaic/main/docs/accent-hud.png" alt="换强调色后的颜色流转" width="100%"> |
| <img src="https://raw.githubusercontent.com/xiaobaga281/dsh-effort-mosaic/main/docs/drag-hud.png" alt="拖拽形变" width="100%"> | <img src="https://raw.githubusercontent.com/xiaobaga281/dsh-effort-mosaic/main/docs/shapes-hud.png" alt="五种滑块与玻璃" width="100%"> |

## 安装与更新

DSH 插件市场索引 [`market/index.json`](./market/index.json) 以 GitHub 固定提交为安装与更新来源，不再依赖 npm。

```sh
dsh plugin --profile web add github:xiaobaga281/dsh-effort-mosaic
```

桌面端：设置 → 插件 → 添加插件，填仓库地址 `https://github.com/xiaobaga281/dsh-effort-mosaic`。
卸载：`dsh plugin --profile web remove dsh-effort-mosaic`。

**要求**：DSH Desktop `0.3.0-rc.2` 至 `0.4.x`。零运行时依赖、无构建步骤；改过 `lib/client.js` 必须**整进程重启**才生效（宿主按 bundle 计算 `rev`，只刷新页面会继续请求旧版本）。

## 交互

| 操作 | 行为 |
|---|---|
| 按住拖动 | 两档之间完全自由跟手；横向中段不形变，纵向上下拖可拉高 / 压扁 |
| 拖过端点 | 滑块到 0 / 最高档后继续外拉，玻璃、色带、粒子与滑块一起弹性拉伸，锚点贴在滑块这一侧 |
| 松手 | 吸附到最近档位，约 0.28s；松手位置正好在档位上时不动 |
| 点击轨道 | 滑块移到最近的档位，移动越短，到位越快 |
| `←` `→` `↑` `↓` / `Home` `End` | 相邻档位 / 首尾档 |

连续点击或按键时，滑块从当前位置移向新的目标；拖拽过程中仅预览菜单行档位，松手落位或关闭菜单后同步更新输入框旁档位。回到原档位再关闭菜单，不会重复提交。

## 自定义版式

插件详情页内置实时预览舞台 + 风格卡片 + 参数分组，改任何参数抬头即见；右上角可恢复默认。

| 项 | 取值 | 默认 |
|---|---|---|
| 轨道风格 | 马赛克 / 霓虹 / 编排 | 马赛克 |
| 粒子形态（马赛克） | 经典粒子墙 / 激光点阵 | 经典粒子墙 |
| 霓虹形态 | 流光星尘 / 紫韵莫比乌斯 | 流光星尘 |
| 汇聚手感（紫韵莫比乌斯） | 丝滑合流 / 引力旋入 / 利落锁轨 | 丝滑合流 |
| 满档背景（紫韵莫比乌斯） | 纯净深紫 / 星云微星 / 星云星轨 | 纯净深紫 |
| 拖拽动效 / 玻璃材质 | 开 / 关 | 开 / 开 |
| 滑轨强调色 | 6 个预设 + 任意 hex | `#4A84FF` |
| 最高档字符 | 跟随强调色 / 自定义 | 跟随强调色 |
| 滑块形状 | 默认（超椭圆） / 圆形 / 方 / 胶囊 / 细棒 | 默认 |
| 滑块大小 / 填充 | 30 / 34 px · 白瓷 / 染色 / 强调色 / 磨砂 | 30 · 白瓷 |
| 点亮样式 · 强度 · 速度 | 能量波 / 扫描线 / 爆散 / 呼吸 · 0.4–1.8× · 0.6–1.4× | 能量波 · 1.0× · 1.0× |
| 粒子越界 · 动画 · 幅度（经典粒子墙） | 关 / 仅最高档 / 全档位 · 飞沫 / 飘散 / 坠落 / 潮汐 · 0.4–2.4× | 仅最高档 · 飞沫 · 1.6× |
| 波峰符号（编排） | 关 / 音符 / 星辰 / 闪电 / 雪花 / 樱花 / 蝶舞 / 自定义（1–8 个） | 音符 |

- **马赛克「激光点阵」**：普通档显示跟随滑块伸缩的半透明强调色色带；到最高档时点阵用 1.6 秒从右向左亮起，随后六行亮点以不同速度向左传递；离开最高档恢复普通色带。
- **霓虹「紫韵莫比乌斯」**：低 / 中 / 高档以紫云与星尘随档提速左移；切入最高档后 74 颗晶钻星尘无缝汇聚为 ∞ 环（支持三种汇聚手感与三种满档背景：纯净深紫 / 星云微星 / 星云星轨），离开最高档从当前帧自然散回星尘。所有霓虹档位在最高档都会柔和隐去挡位符，离开最高档后回弹显现。开启系统「减少动态效果」时直接切换静态终态。
- **编排**：隐藏「点亮样式」，把「甩浪幅度 / 波动速度」映射到同一组强度 / 速度；「波峰符号」支持 6 套预设与自定义 Emoji（兼容旧版 `harnessNotes` 开关），选「关」后甩浪与波幕照旧。

**配色怎么跟着强调色走**：默认 `#4A84FF` 一律取定稿字面值，逐像素与定稿一致。换色后按「深底 / 主色 / 邻色 / 高光」四个角色重新取色——主色保留强调色色相，邻色取 ±45° 且避开黄绿浑浊带，高光固定近白冰带，深底往邻色方向压暗。换任何强调色都有同侧邻色和稳定的明暗阶梯。

设置经宿主路由持久化到 `$DSH_HOME/plugin-data/dsh-effort-mosaic/settings.json`（脱离包目录，升级 / 重装不丢外观）并同步到 `localStorage`。

## 实现要点

1. **右端收口要分层**：半圆端帽不能用单层 `clip-path` 硬切（会露方角），必须用 `TAIL_MASK` + `mask-clip: no-clip`；粒子层右端 inset 必须和填充共用 `--dem-knob-tail-inset`。
2. **切档动画**。拖动松手后用临界阻尼吸附。点击和键盘切档按移动距离调整时长，滑块与画布在同一帧更新。
3. **最高档光效**。滑块在最后几像素开始点亮，光晕沿当前形状渐隐。轨道特效随滑块落位触发。
4. **只动 `transform / opacity`，离屏停帧**：极光、星尘与莫比乌斯 Canvas 均不每帧重排；马赛克用单张 HiDPI Canvas 绘制，编排使用预烘焙发光精灵贴图，拖拽期不读布局、不写轨道级联变量；不可见表轨由 `IntersectionObserver` 暂停 rAF，菜单桥为全局单例并在最后一个会话卸载时停止自愈定时器。
5. **切档同步与浮层稳定**。拖拽时仅在菜单行内即时预览档位文字；滑块落位或菜单收起时，菜单行与输入框旁档位及最高档强调色同步更新并守住未落库前的显示状态。关闭菜单（包括收起动画期间）、切入子菜单或关闭浮层时，插件只提交最后选中的档位；若提交失败或切换模型则自动回滚，切回原档位时不重复提交。

## 运行时文件

```
lib/client.js        全部客户端实现（无构建步骤）
lib/index.js         宿主侧：设置路由 + 落盘到 $DSH_HOME/plugin-data/
market/index.json    DSH 插件市场索引（GitHub 固定提交来源）
market/icon.svg      市场索引图标
cordis.patch.yml     host 图里插入的那一行
locale/*.json        插件中英文元数据（列表标题与简介）
icon.svg             插件图标
```

`npm publish` 与打包都只带 `package.json` 的 `files` 白名单（已包含 `market/`、`locale/`）；宣传图生成器与诊断脚本不随插件发布。

## 更新日志

完整记录见 [CHANGELOG.md](./CHANGELOG.md)。

- **1.3.5** — 紫韵莫比乌斯新增「纯净深紫 / 星云微星 / 星云星轨」三套满档背景与 C1 平滑过渡；补齐中文名「思考滑轨」与 `locale/*.json`，按 DSH 官方色系重绘 `icon.svg` 并清理死代码/死样式。
- **1.3.4** — 适配 DSH 0.3.0-rc.2 至 0.4.x，扩展插件可安装与启用的 DSH 版本范围。
- **1.3.3** — 修复切换至显示 `Default` 等默认占位文字的新模型后，切档时菜单行与输入框旁档位文字未即时同步的问题，并精准限定按钮作用域与支持回滚。
- **1.3.2** — 优化紫韵莫比乌斯 74 颗星尘 ∞ 环清晰度与全档位双向切换丝滑度；修复切换档位后输入框旁档位文字未及时同步的问题。
- **1.3.1** — 修复紫韵莫比乌斯从最高档退回其他档位时的星点跳动和闪烁。
- **1.3.0** — 新增紫韵莫比乌斯，优化切档预览、菜单提交和轨道光边。
- **1.2.17** — 编排「波峰符号」支持多主题预设与自定义 Emoji（64×64 离屏贴图缓存）；激光点阵点亮左端平滑过渡。

## 兼容性

同一个「推理等级」行只能有一个接管者。本插件会替换该行的内容，请勿与其他同类滑轨插件同时启用。

## 反馈

有想法、发现 bug、或者想提建议，都欢迎加 QQ：2121038621。不想加 QQ 的话，直接在 [Issues](https://github.com/xiaobaga281/dsh-effort-mosaic/issues) 里开一条也行。

## 许可

MIT