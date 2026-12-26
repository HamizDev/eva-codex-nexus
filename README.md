<div align="center">

<img src="codex-skin/assets/nerv-logo.svg" width="84" alt="NERV 标志" />

# EVA Codex Nexus

**选择你的驾驶员，给原生 Codex 换一层 EVA 外壳。**

为**官方 Codex 桌面客户端**打造的 EVA 双角色皮肤，不是另做一个 Codex 工作台。<br />
明日香的红与黑，绫波丽的白与蓝；侧栏、项目、会话、输入框、审批与快捷键仍保持 Codex 原生。

[![Version](https://img.shields.io/badge/version-v0.4.16-b62026)](CHANGELOG.md) [![License](https://img.shields.io/badge/code-MIT-176b91)](LICENSE) [![Platform](https://img.shields.io/badge/platform-Windows-236c9d)](#环境要求)

[**下载当前源码**](https://github.com/HamizDev/eva-codex-nexus/archive/refs/heads/main.zip) · [安装](#安装) · [使用流程](#使用流程) · [启动动画](#eva-启动素材包) · [更新日志](CHANGELOG.md) · [问题反馈](https://github.com/HamizDev/eva-codex-nexus/issues)

`eva-codex-nexus` · 当前版本 **v0.4.16（开发预览）**<br />
兼容性基线 · `OpenAI.Codex 26.1218.6710.0` · Chromium `159.0.8154.113`

</div>

> 非官方项目，与 OpenAI、Studio Khara、Gainax 及相关权利方均无关联。

## v0.4.16 更新亮点

- **新版 Codex 适配**　修复升级到 `26.1218.6710.0` 后输入框用量条消失、账户额度和 Token 汇总无法刷新的问题。
- **长会话吐字速度**　修复上下文压缩后实测 `tok/s` 消失的问题。点击用量条可查看最近一段的速度、峰值、均速和压缩后的上下文占用。

**已有用户升级**　先保存工作并退出 Codex。使用 Git 安装的用户可在仓库目录运行 `git pull --ff-only`，再从桌面「EVA Codex」启动。使用 ZIP 的用户请[下载新版](https://github.com/HamizDev/eva-codex-nexus/archive/refs/heads/main.zip)，解压到新目录并运行 `Install-EVA-DesktopShortcut.cmd` 更新快捷方式。

[查看完整更新说明](CHANGELOG.md#v0416--2026-12-26) · [首次安装](#安装)

<details>
<summary>查看早期版本演进</summary>

从 v0.1.0 开始，默认入口启动的是**你电脑上已安装的官方 Codex**。侧栏、项目、会话、输入框、审批、菜单和快捷键仍然是 Codex 原生的，只额外叠加 EVA 的配色、线框和装饰层。v0.2.0 增加了无控制台启动、官方 Codex 图标的桌面快捷方式，以及可选的 EVA 主题素材包；v0.2.1 修复了 Windows PowerShell 5.1 下 CDP 目标列表误判、导致启动器拒绝注入的问题；v0.2.2 补齐了侧栏悬浮说明、改动汇总卡片、文件变更提示、用户气泡和发送按钮的面板配色；v0.3.0 增加应用内明日香/绫波丽切换、排队消息导轨适配，并完成真实窗口缩放验证；v0.3.1 修复用户消息气泡对比度，适配内置浏览器的标签、导航、地址栏、导入横幅和工具卡片，并在浏览器打开时自动收起驾驶员切换条；v0.3.2 适配右上角摘要面板的标题、分组线、文件行、缩略图和操作状态；v0.4.0 把角色立绘、选择语音、欢迎语音、审核/完成提醒和打字音接入本地媒体包，新增两类自动提醒开关、`表示設定` 面板、立绘透明度、主题内切换与完整媒体开关；v0.4.1 增加首次启动的驾驶员选择/拖放、修复启动层注入时机与完成音误播，并移除旧独立工作台和相关依赖；v0.4.2 将公开素材命名统一为 EVA Theme；v0.4.3 将设置面板改为可折叠的浮动面板，支持自由拖动、简繁日英四语言即时切换和估算输出速度 HUD；v0.4.5 适配官方 Codex 新版应用菜单栏，并同步验证新的 Appx 与 Chromium 基线；v0.4.6 适配 `26.1111.9664.0`，改用 Window Controls Overlay 的动态标题栏区域，修复窗口缩放后右上角原生窗口按钮承托层错位；v0.4.7 适配 `26.1117.3838.0` 的语义化顶部菜单结构，移除对已消失的 `ApplicationMenuTopBar-` 类名的单点依赖；v0.4.8 为 `26.1117.4957.0` 做兼容复核，并让启动器在 Codex 更新后自动修复桌面快捷方式图标；v0.4.12 更新官方 Codex 版本基线，并在设置中加入官方账户用量显示。

</details>

## 安装

公开 GitHub 仓库包含换肤代码和 `eva-theme/` 素材包。`Install-EVA-DesktopShortcut.cmd` 和 `Start-EVA.cmd` 会在启动前自动校验并导入素材到本机 `%LOCALAPPDATA%\EVACodexSkin\eva-theme`，所以正常安装和启动不会再得到“无素材基础版”。`Import-EVA-Theme.cmd` 仍保留用于手动修复或重新导入。`eva-theme/assets` 下的媒体不适用代码的 MIT 许可，而适用独立的限制性许可：可以在本机使用，但未经权利人明确书面授权，不得复制、镜像或再发布到其他仓库、Release、安装包或产品。

### 效果范围

| 安装内容 | 可用效果 |
| --- | --- |
| 正常安装或启动 | 启动器自动导入仓库内 `eva-theme/`，得到完整启动演出、GIF/警报/插入栓、角色头像与立绘、选择/启动/欢迎/审核/完成语音、打字音和启动 BGM |
| 仅克隆仓库、未运行安装器/启动器 | 还没有安装皮肤；手动运行 `Import-EVA-Theme.cmd` 可先准备素材 |

### 自己安装

1. 从 Microsoft Store 安装官方 Codex 桌面客户端，并至少正常打开一次。
2. 安装 Node.js 22 或更高版本，确认 `node --version` 可以运行。
3. 下载本仓库 ZIP 或执行 `git clone https://github.com/HamizDev/eva-codex-nexus.git`，把仓库放在普通本地目录，不要直接从压缩包临时目录启动。
4. 默认安装会由第 5 步的快捷方式安装器自动导入仓库自带的 `eva-theme/` 素材包。需要手动修复或重新导入时，也可以运行：

   ```powershell
   Import-EVA-Theme.cmd
   # 或：Import-EVA-Theme.cmd "D:\path\to\eva-theme"
   ```

   素材只会复制到 `%LOCALAPPDATA%\EVACodexSkin\eva-theme`，不会改变仓库中的源文件。正常使用不需要手动执行这一步；目录、校验规则和媒体许可见 [EVA-THEME.md](EVA-THEME.md)、[eva-theme/MEDIA-LICENSE.md](eva-theme/MEDIA-LICENSE.md)。

5. 在仓库根目录运行 `Install-EVA-DesktopShortcut.cmd`；它会先导入 `eva-theme/` 素材，再创建桌面入口。之后从桌面 `EVA Codex` 启动；也可以直接运行 `Start-EVA.cmd`，启动器同样会自动准备素材。
6. 日常请从桌面的 `EVA Codex` 启动。从开始菜单或任务栏的普通 Codex 入口打开时，客户端会使用原生外观。如果普通 Codex 已经打开，EVA 启动器会提示重启一次。通常可以复用原本的登录状态，独立配置首次进入时可能需要重新登录一次。
7. 验证安装：

   ```powershell
   powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\codex-skin\Start-EVA.ps1 -VerifyOnly
   ```

   验证会自动找到 EVA 启动器复用的端口。`installed` 和 `pass` 均为 `true` 表示注入成功。`driver` 显示当前驾驶员，`version` 应与 `package.json` 中的版本一致。若 `pass` 为 `false`，先查看日志。

### 交给 AI 安装

可以把下面这段提示词连同仓库地址一起发给能访问本机终端的 AI：

```text
请在这个仓库根目录安装 EVA Codex Nexus。
先完整阅读 README.md、EVA-THEME.md、codex-skin/Start-EVA.ps1 和 codex-skin/injector.mjs，再开始操作。

步骤：
1. 用 Get-AppxPackage OpenAI.Codex 确认官方 Codex 已安装；只允许使用已签名、已注册的 Appx。
2. 检查 node --version >= 22、PowerShell 版本和仓库绝对路径。
3. 仓库的 eva-theme/ 包含角色 GIF、头像、立绘、语音、音效和 BGM；它们受 eva-theme/MEDIA-LICENSE.md 限制。不要把这些素材复制到其他仓库、Release 或安装包，也不要从第三方仓库补抓或生成媒体。
4. 运行 Install-EVA-DesktopShortcut.cmd；安装器会自动导入 eva-theme/ 素材，然后创建桌面入口。如果用户只想临时代理，可改用 Start-EVA.cmd，启动器同样会自动导入。
5. 导入后检查 %LOCALAPPDATA%\EVACodexSkin\eva-theme\manifest.json，确认 assets 数量至少为 20；如果素材导入失败，停止安装并报告错误，不要声称安装成功或悄悄退回无素材版。
6. 如果 Codex 正在运行且没有 CDP，先询问用户是否允许重启；不要静默关闭窗口。
7. 最后运行 powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\codex-skin\Start-EVA.ps1 -VerifyOnly，并报告 Codex 版本、皮肤版本、素材包状态、端口、installed/pass 结果和日志路径。

禁止修改 WindowsApps、app.asar、签名、auth.json、API Key、Base URL、模型配置或系统安全设置。
```

AI 安装时最重要的判断是：**默认安装必须自动带入 `eva-theme/` 素材，导入不等于获得再发布授权**。只让 AI 看仓库并运行安装器，应该得到截图中的完整效果；如果素材清单缺失或少于 20 个文件，必须报告失败，不能把无素材版当成安装成功。AI 也不得把素材复制到另一个仓库、Release 或安装包。若用户准备再发布，必须先取得权利人的明确书面授权。

## 入口

| 入口 | 行为 |
| --- | --- |
| 桌面 `EVA Codex` 快捷方式 | **推荐入口**：无控制台、官方 Codex 图标，官方 Codex + EVA 皮肤 |
| `Start-EVA.cmd` | 兼容入口：通过隐藏的 `Start-EVA.vbs` 启动；命令行窗口只短暂出现 |
| `Start-EVA.cmd rei` | 官方 Codex + 00 绫波丽皮肤 |
| `Start-EVA.cmd asuka` | 官方 Codex + 02 明日香皮肤 |
| 应用内「設定」滑杆按钮 | 切换驾驶员和界面语言，调整立绘、扫描线、时钟与输出速度显示。也可查看账户用量、试听语音、开关提醒和机械舱门，或安排下次启动重播。面板支持折叠，宽窗口下可自由拖动 |
| `Start-EVA-Rei.cmd` | 双击切换到 00 绫波丽皮肤 |
| `Restore-EVA.cmd` | 移除当前皮肤，不关闭 Codex；官方文件不被修改 |
| `Install-EVA-DesktopShortcut.cmd` | 重新创建桌面快捷方式；图标取自官方 Codex 客户端 |
| `Import-EVA-Theme.cmd` | 从仓库内或指定素材目录导入启动动画和语音；安装器/启动器会自动执行，手动入口用于修复 |

## 账户用量

点击窗口右侧或顶部的滑杆按钮，展开「帳戶用量」。EVA 复用当前 Codex 的登录状态，通过客户端的 `account/rateLimits/read` 和 `account/usage/read` 读取官方用量。

- 每个额度窗口显示剩余比例和本地重置时间，周期名称按 Codex 返回的时长显示。
- Token 汇总显示最近有记录的一日及其日期，并显示服务返回的账户累计数量。
- 展开用量分组、重新打开该面板或点击「重新整理」时读取数据。

## 当前会话统计

打开已有用量记录的本地会话时，输入框底栏中间显示累计 Token、缓存命中率和输出速度。EVA 读取当前会话的累计计量快照，用缓存输入 Token 除以输入 Token 计算命中率。切换会话时会重新读取对应的记录。底栏空间缩小时优先保留速度，最后缩为可点击的图标。可在「外观与输出」里关闭输入框速度读数。 [用量指标参考](https://github.com/JiaYang-BUAA/Codex-Desktop-Usage-Monitor-Windows/blob/main/docs/data-sources.md)

点击这条统计可打开「用量详情」。上下文试管按 Codex 最近一次记录的占用量和容量显示液位、百分比与剩余比例。旁边显示本会话的输入、输出、累计 Token、缓存命中率、最近一段输出速度和官方订阅额度，数字可以选取复制。窗口缩窄时面板会重新排布，按 Esc、点击外部或将键盘焦点移出即可关闭。 [试管效果参考](https://github.com/RMvdesi/obsidian-prism#2-optical-details-context-vial--effort-slider--cut-crystal)

输出速度由 Codex 上报的实际 Token 数除以该段输出耗时，每段计量写入后刷新。详情里的波形每点对应一段已完成的输出。峰值和均值使用同一轮最近最多 12 段记录，均值按总 Token 数除以总输出耗时计算。缺少有效计量时显示 `— tok/s`。 [Codex 输出计量字段](https://github.com/openai/codex/blob/main/codex-rs/protocol/src/protocol.rs)

桌面快捷方式通过 `wscript.exe` 调用隐藏的 `Start-EVA.vbs`。官方 Codex 图标缓存到 `%LOCALAPPDATA%\EVACodexSkin\codex-shortcut.ico`，可跨 Store 版本复用。已有快捷方式会在下次启动时迁移，也可以运行 `Install-EVA-DesktopShortcut.cmd` 立即更新。

首次使用默认入口时，如果 Codex 已经打开，脚本会提示**重启一次**，因为当前窗口没有开启本地调试端口。重启后通常仍使用官方 Codex 的登录状态和会话数据；独立 CDP 配置目录首次进入可能需要登录一次。本工具不读取、不修改 `auth.json`、API Key、Base URL 或模型配置。

每次启动一个新的 Codex 进程时，启动器会先准备 `eva-theme/`，再播放启动层。注入器会避开 Codex 启动瞬间的过渡文档，在正式 renderer 主文档稳定后立即挂载启动层，不等聊天页完成渲染；启动序列只在窗口可见时推进，启动时窗口尚未显示也不会被后台计时跳过。如果 renderer 在动画中途重载，会重新挂载并完整播放，只有完整结束或主动跳过后才记为已播放。素材就绪后使用 `nerv-boot.gif → NERV 警报（实时时钟）→ 黑底逐字入口 → 选择驾驶员 → 插入栓/同步 → 双门机械舱门收尾` 序列：选择页提供繁中、简中、日语、英语切换、角色立绘和右侧实时时钟，可把明日香或绫波丽的头像拖到左侧插入栓，也可直接点击角色卡或用键盘选择；选择后播放对应驾驶员的应答音和本机启动语音，并可选播放本机 BGM。正常安装和启动不允许静默退回无素材版；素材缺失或少于 20 个文件会直接报错。`Esc`、`Space` 或“跳过 / ESC”按钮可跳过，点击背景不会误退出；完成后刷新 renderer、应用内切换主题或重新附加注入器不会重播。系统开启“减少动态效果”时直接跳过。`表示設定 → 开机动画` 是整套启动流程的总开关，关闭后不会出现驾驶员选择页；`机械舱门过渡` 只影响下次启动收尾，`下次启动重播` 会清除本次播放记录。启动语音、选择应答、欢迎语音和打字音可继续单独关闭。审核自动语音与完成自动语音默认关闭；手动打开后，待审批出现时播放一次审核提醒，主任务从运行中转为完成时播放一次完成提醒，刷新页面、打开旧会话或浏览历史消息不会误播。

## EVA 启动素材包

仓库内的完整启动素材位于 `eva-theme/`。正常安装器和启动器会自动导入；需要手动修复时，在仓库根目录运行：

```powershell
Import-EVA-Theme.cmd
```

导入器会校验 `eva-theme/assets/manifest.json` 中的字节数和 SHA-256，再把 20 个素材（启动 GIF、警报/插入栓、NERV 标识、两张头像、两张立绘、五类语音、打字音和启动 BGM）复制到 `%LOCALAPPDATA%\EVACodexSkin\eva-theme`，合计 11,141,369 字节。注入器启动时自动读取该目录；校验失败时不会使用损坏或篡改的包。素材只允许在本机导入使用，未经书面授权不得再发布；完整边界和目录结构见 [EVA-THEME.md](EVA-THEME.md) 和 [eva-theme/MEDIA-LICENSE.md](eva-theme/MEDIA-LICENSE.md)。

## 使用流程

默认入口的日常流程和官方 Codex 一致：

- 用官方侧栏切换项目、置顶和最近会话；
- 新建聊天、选择模型、附加文件、发送任务；
- 使用原生审批、停止、回滚和设置；
- 使用原生菜单、搜索、快捷键和窗口行为；
- 关闭窗口即退出本次皮肤会话。

皮肤不是独立客户端，也不是网页套壳。它向官方 renderer 注入配色 CSS、常驻的 `pointer-events: none` 装饰层，以及启动时显示、可跳过且可关闭的启动层；启动层结束后会完全释放输入。应用内切换驾驶员只更新配色、立绘和可选应答音，不会重新播放启动动画。它不会替换 React 组件，不会修改 `app.asar`，不会改签名，也不会绕过登录或订阅配额。

常驻装饰层使用 `pointer-events: none`，设置和用量控件可单独点击。打开右侧面板、展开摘要或缩窄窗口时，设置和时钟可移到顶部菜单的空白处，避开窗口控制按钮。空间不足时设置入口精简为滑杆图标，窄窗口下设置面板从底部打开。

## 环境要求

- Windows 10/11；
- 官方 Codex 桌面客户端（Microsoft Store 安装，Appx）；
- Node.js 22 或更高版本（注入器使用内置 WebSocket）；
- Windows PowerShell 5.1 或 PowerShell 7；
- 无需安装浏览器插件，也无需修改系统权限。

## 构建与验证基线

| 项目 | 本机构建/验证值 |
| --- | --- |
| 皮肤版本 | `0.4.16` |
| 构建/验证日期 | `2026-12-26` |
| EVA 素材快照 | `0.51.2` / `f8b96381ceda724c58e79ec375e0dfe08d244349`，20 个文件、`11,141,369` 字节 |
| 官方 Codex Appx | `OpenAI.Codex 26.1218.6710.0` |
| Codex 包全名 | `OpenAI.Codex_26.1218.6710.0_x64__2p2nqsd0c76g0` |
| Renderer | Chromium `159.0.8154.113`，V8 `15.9.128.73` |
| Windows | Windows 11 `10.0.26300`，x64 |
| 本机 Node.js | `v24.22.2`（最低要求 22） |
| 本机 PowerShell | `7.6.9`；启动器同时保留 Windows PowerShell 5.1 兼容写法 |

其他 Codex 版本也可能可用。更新后若设置入口、启动层或审批状态失效，先运行 `.\codex-skin\Start-EVA.ps1 -VerifyOnly`，再把 Codex 版本和日志一起提交到 Issues。

## 工作方式

1. 通过 `Get-AppxPackage OpenAI.Codex` 找到已签名、已注册的官方客户端；
2. 复用上次保存且可验证的本地调试端口，或在 Store 包中以 `--remote-debugging-address=127.0.0.1` 启动。默认端口为 `9345`，被占用时会选择备用端口；
3. 使用独立的 Chromium 配置目录 `%LOCALAPPDATA%\EVACodexSkin\cdp-profile`，避免污染官方默认配置；
4. 只连接 URL 为 `app://-/index.html` 的页面，拒绝 `avatar-overlay` 宠物层和非回环 WebSocket；
5. 从官方 Codex 主进程的启动时间生成一次性启动指纹；若本机存在已校验的 EVA 主题素材包，则注入 `assets/eva-boot.css` 和带驾驶员选择/拖放的启动序列，否则注入抽象启动层；
6. 注入 `codex-skin/assets/eva-skin.css`、`skin-ui.js` 和常驻装饰层；
7. 读取本地媒体包，提供驾驶员切换、立绘、设置面板、语音试听、开机欢迎语音和可选的审核/完成自动提醒；
8. 监视页面重载、应用内主题切换及原生审批/运行状态，自动重新应用并做事件去重；同一 Codex 进程不重播启动层；
9. `Restore-EVA.cmd` 删除样式、启动层、设置 UI、装饰节点和注入器进程。

实现只使用本项目的官方 Codex CDP 注入、目标校验和 watcher；角色媒体由 `eva-theme/` 独立素材包提供，并受该目录的媒体许可约束。选择器和适配边界记录在 `codex-skin/selectors.json`。

## 安全边界

- CDP 只绑定 `127.0.0.1`，但调试通道本身没有额外认证。皮肤运行期间，本机其他程序理论上可以连接该端口。
- 不要把端口转发到局域网或公网；不要在运行皮肤时执行来路不明的本机程序。
- 退出皮肤：运行 `Restore-EVA.cmd`，或直接关闭该 Codex 窗口。
- 不修改 WindowsApps、`app.asar`、官方签名、账号令牌、网络代理或 Codex 配置。
- 如果官方客户端更新导致选择器失效，皮肤会降级为只注入颜色层；不会接管输入和审批。

## 验证状态

在 Codex `26.1218.6710.0` 的独立 Store 窗口验证了两套主题、侧栏开关、摘要折叠和内置浏览器。在 400 至 1378 像素宽度下检查了输入框用量条，用实际会话复核了压缩后的上下文占用、吐字速度和账户额度刷新。

在 Codex `26.1215.5372.0` 中用实际会话的 Token 数与输出耗时验证输入框用量条和用量详情。复核了两套主题，以及 400 至 1347 像素宽度下的用量条布局。启动器 `-VerifyOnly` 检查通过。

Codex `26.1209.4107.0` 已通过兼容复核。在独立 Store 窗口检查了两套主题、侧栏开关、右侧摘要和内置浏览器、窄窗口与标题栏控件。账户用量能刷新，本地会话的累计 Token、缓存命中率和上下文占用能在输入框浮层查看。使用仓库素材走完驾驶员选择、同步和双舱门，启动器 `-VerifyOnly` 检查通过。

在 Codex `26.1209.2770.0` 的独立 Store 窗口验证了两套主题、侧栏开关、右侧面板、会话占用提示和窄窗口布局。账户面板可读取额度和 Token 汇总。另用当前本地会话的只读元数据验证了累计 Token、缓存及上下文计量。

在 Codex `26.1204.8261.0` 的独立 Store 窗口验证了两套主题、顶部菜单、侧栏开关、输入框和账户用量。侧栏收起后，启动器通过可见的 Codex 主内容区判断界面已就绪。

在 Codex `26.1201.5006.0` 的独立 Store 窗口验证了两套主题、顶部菜单、侧栏开关和输入框。用量面板读取了实际的每周额度和 Token 汇总，通过了手动刷新、英语切换和窄窗口检查。

输入框统计读取了真实会话记录。侧栏收起后仍显示正确数据，打开新聊天时清除旧数据，返回原会话后恢复统计。缩窄窗口时统计留在原生控件之间的可用区域内。

在 Codex `26.1123.12889.0` 的独立 Store 窗口验证明日香和绫波丽的主题切换、顶部菜单、侧栏和编辑器。主区验证现在跳过隐藏的页面，在侧栏展开和收起时均返回可见工作区的尺寸。

在 Codex `26.1120.6357.0` 的独立 Store 包进程中，明日香和绫波丽均成功加载。菜单、侧栏、输入框和设置入口均通过检查，左栏原生按钮可点击，前景装饰层保持透明。`-VerifyOnly` 返回 `pass: true`。桌面快捷方式的本地图标缓存已通过文件哈希和快捷方式回读检查。

在 Codex `26.1120.5083.0` 的隔离实例中，明日香与绫波丽主题均成功注入，菜单、主区、侧栏和输入框探针均通过。默认端口未监听时，启动器可以复用仍在运行的备用端口，`-VerifyOnly` 自动找到同一个端口并返回 `pass: true`。

以下为之前版本的界面与启动流程验证：

- 02 明日香与 00 绫波丽两套皮肤均能注入；
- 新版语义化应用菜单栏（`role="menubar"` 的 36px 顶部条）、侧栏、主区、输入框和摘要面板均正确套用 EVA 配色，原生菜单按钮仍可点击；
- 启动层在新版 renderer 中仍能注入，GIF/音频资源加载正常；完整可见的 GIF、警报、选择、同步和舱门播放沿用 v0.4.6 的实测路径，建议下次真实冷启动时再完整复核一遍；
- 在启动页可点击角色卡完成选择，也可把角色卡拖入插入栓；选择后主题、头像、单位编号和语音时长同步更新；
- 刷新页面不重播启动层，`Esc` 可跳过，完整序列结束后自动清理，“减少动态效果”下不显示；
- `表示設定 → 开机动画` 关闭后，下一次启动不显示选择页且不播放启动序列；应用内切换驾驶员不会触发启动页；
- 侧栏、主区、输入框、原生按钮仍可交互；
- 皮肤层 `pointer-events: none`；
- 应用内点击 `02 ASUKA` / `00 REI` 可即时换肤，`localStorage` 与 `driver.txt` 同步；
- `表示設定` 面板在真实 renderer 中打开、关闭、切换驾驶员和持久化验证通过；1440×1000 与 1280×830 下无横向溢出，展开内容按需滚动；
- 机械舱门、常驻时钟、扫描线、HUD 尺寸和“下次启动重播”在隔离 Chromium 中验证：开关会立即更新界面或写入下次启动选项，重播会清除启动记录，`700×600` 窄屏面板仍吸附底部；
- 内置浏览器打开时保留 `設` 设置入口，并把按钮下移到浏览器侧栏之外；
- 本地媒体包包含 20 个素材，立绘、五类语音试听、输入打字音和启动 BGM 均能读取；
- 审核/完成自动语音状态机在隔离 DOM 样例中通过：打开历史审批不误播，新审批只播一次，“运行中 → 新完成回复”只播一次，两类事件使用不同音源；
- 真实窗口缩放到 `1000×700`、`760×600` 后，覆盖层仍与视口等大，设置按钮保持在窗口内且无横向溢出；
- 真实排队消息导轨使用 EVA 面板色和强调线，测试消息已删除；
- 文件变更胶囊为深色面板、EVA 边框与左侧强调线；
- `--remove` 后样式、覆盖层和 dataset 标记均消失；
- `--verify` 能识别注入前后的状态。

桌面快捷方式通过 `wscript.exe` 运行 `Start-EVA.vbs`。启动器优先在已注册的 Store 包中启动 Codex，保留应用加载运行时所需的包身份。包内启动不可用时，使用 Windows 的 Store 应用激活，再等待已验证的本地调试端口。

## 开发与发布检查

```powershell
npm test
npm run manifest
npm run verify:public
```

只跑皮肤测试：

```powershell
npm run test:skin
```

手动检查注入状态：

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\codex-skin\Start-EVA.ps1 -VerifyOnly
.\Restore-EVA.cmd
```

## 目录

```text
codex-skin/
  Start-EVA.ps1          # 官方 Codex 启动/重启/注入
  Import-EVA-Theme.ps1   # 校验并导入本地 EVA 主题素材
  Restore-EVA.ps1        # 移除皮肤
  injector.mjs           # CDP 目标校验、注入、watcher、verify/remove
  selectors.json         # 稳定 DOM 锚点合同
  assets/
    eva-skin.css         # 两套配色和装饰层
    boot.css             # 无素材包时的抽象启动层
    eva-boot.css         # 完整启动素材包的布局与动画
    skin-ui.js           # 表示設定、立绘、媒体开关、试听与自动提醒
    asuka-mark.svg
    rei-mark.svg
    linework.svg
  tests/
```

## 已知限制

- Codex 更新可能改变 DOM 和 CSS Module 前缀；届时需要先运行 `--verify`，再更新 `selectors.json` 和皮肤 CSS。
- 独立配置目录首次进入时可能需要登录一次；不同环境和版本不保证一定自动复用已有会话。
- 没有实现自动更新、托盘控制、安装器或 macOS/Linux 版本。
- 皮肤不改变模型、账户、计费、配额或任务执行逻辑。
- 公开仓库包含 `eva-theme/` 素材；正常安装器和启动器会自动导入并加载。只有旧版仓库、素材目录被人为删除或导入损坏时才会失败，启动器会报错而不会把无素材版当成成功。
- `eva-theme/assets` 的媒体适用独立限制性许可；克隆或下载仓库不等于获得再发布、镜像或打包进其他项目的授权。公开仓库无法从技术上阻止复制，许可授权仍是再发布的前置条件。
- 启动层使用 `eva-theme/` 中的 GIF、警报、插入栓、头像、立绘、语音和 BGM，并实现了实时时钟、逐字入口、四语言选择页、驾驶员点击/拖放选择、同步进度和双门机械舱门收尾；跳过启动时使用快速淡出，不播放舱门。
- 审核自动语音与完成自动语音默认关闭，需在 `表示設定` 中手动开启；它们依赖 Codex renderer 的当前 DOM 锚点，Store 更新后若状态标记消失会自动降级为不播放，而不会监听任意页面变化。

## 素材与许可

代码采用 MIT，版权署名为 `HamizDev`。`codex-skin/assets` 包含抽象线框、编号和调色板、导入器与自有 CSS；`eva-theme/assets` 另行包含角色 PNG、GIF、语音、音效、BGM 和启动素材，受 [`eva-theme/MEDIA-LICENSE.md`](eva-theme/MEDIA-LICENSE.md) 的独立限制性许可约束，不属于 MIT。README 顶部 NERV 标识仅用于同人主题展示，也不属于 MIT 覆盖范围。

MIT 不覆盖 EVA 角色形象、NERV/EVA 商标、原作音乐、语音或 `eva-theme/assets` 中的媒体。当前仓库只面向官方 Codex Desktop 换肤，不包含旧 Web 工作台、Codex CLI bridge、终端/Git/插件面板或相关依赖。素材边界见 `ASSETS.md`、`ASSET-TODO.md`、`eva-theme/README.md` 和 `eva-theme/MEDIA-LICENSE.md`；来源与第三方许可见 `PROVENANCE.md`、`THIRD_PARTY_NOTICES.md`。
