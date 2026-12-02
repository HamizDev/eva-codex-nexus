# 公开源码验收清单

- [x] 当前发行形态为官方 Codex Desktop + `codex-skin/` 换肤层；
- [x] 仓库不包含旧独立工作台、`codex app-server` bridge、Workbench 启动入口或终端/Git/插件面板；
- [x] 角色 GIF、头像、立绘、语音、打字音和音乐只位于 `eva-theme/assets`，受独立媒体许可约束并保留校验清单；
- [x] 默认桌面安装和启动流程会自动导入 `eva-theme/`，素材缺失或少于 20 个文件时失败；
- [x] 根 `package.json` 与 `codex-skin/injector.mjs` 版本一致；
- [x] `npm test`、`npm run manifest`、`npm run verify:public` 通过；
- [x] `MANIFEST.json` 的逐文件 SHA-256 校验通过。`.cmd` 和 `.ps1` 统一按 LF 换行计算。
- [x] 真实 Codex renderer 注入、主题切换、`--verify` 与 `--remove` 通过；
- [x] 启动动画、刷新不重播、驾驶员选择、应用内换肤和设置持久化通过；
- [x] 完成/审批自动提醒默认关闭，并通过状态机与隔离浏览器回归。

发布前执行：

```powershell
npm test
npm run manifest
npm run verify:public
```

不得上传 `%LOCALAPPDATA%\EVACodexSkin`、CDP 配置、登录凭据、`node_modules/`、运行日志，或 `eva-theme/assets` 之外未获明确再分发许可的角色素材、语音和音乐。`eva-theme/assets` 只能按 `eva-theme/MEDIA-LICENSE.md` 维护，禁止未经授权再发布。
