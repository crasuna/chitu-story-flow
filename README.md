# 潜伏之赤途 · 全剧情版

**[下载最新版 Windows 完整包（64 位 ZIP）](https://github.com/crasuna/chitu-story-flow/releases/latest/download/chitu-story-flow-windows-x64.zip)** · [发行说明与 SHA-256](https://github.com/crasuna/chitu-story-flow/releases/latest) · [获取源码并构建](#从源码构建)

将 ZIP 完整解压，进入「潜伏之赤途·全剧情版」，双击 **潜伏之赤途.exe**。游戏面向 Windows 10 / 11 x64，使用本机 Microsoft Edge WebView2 运行时离线播放。移动游戏时请复制整个文件夹。若提示游戏文件不完整，请重新完整解压。缺少运行时时，可以从启动提示打开[微软官方安装页](https://developer.microsoft.com/microsoft-edge/webview2/consumer/)。

**v2.0 候选版从零开始收集。** v2.0 的手动档、自动续玩和流程图进度存放在 `%LOCALAPPDATA%\潜伏之赤途\全剧情版`。试玩版和 v1.x 使用原来的「流程图试玩版」目录，仍可用 [v1.2.0](https://github.com/crasuna/chitu-story-flow/releases/tag/v1.2.0) 续玩。

## 玩剧情与补收集

序章到终章共 8 章，地图有 551 个节点。不同回答即使进入同一幕，也各有一条分支线。226 个剧情分支和 91 个结局计入收集，234 个抉择可用于定位和改选。

- 按 **M** 默认打开探索图，按 **Esc** 回到游戏。两种模式共用每章的固定地图，切换时保留镜头位置和缩放。抉择标题旁有小菱形，实心圆点标出游戏当前位置，朱红描边标出正在查看的节点。点击卡片查看详情，**定位当前**可回到正在玩的地方。
- 已到节点的出口都会出现，未知目的地用问号表示。两端都到过便能看到整条线。淡虚线表示未走过，细绿实线表示曾经走过，朱红粗实线表示本次路线。右栏的 **后续路线** 按画布出口从上到下列出选项原文。把鼠标移到一行，或按 **Tab** 聚焦它，对应分支就会加亮。点击已知去向可查看下一幕，触发条件可在完整图的右栏查看。
- 两种地图都显示本章剧情分支和结局的已收集数、总数及剩余结局数。本章与全剧都显示完成百分比。首次进入节点就显示标题，结局看到收尾画面才计入收集。
- 想补剧情时在地图顶部切到 **完整图**。首次开启会提醒有剧透。点未看节点的 **去解锁**，可以查看提示并回到能改线的岔口。随时可切回探索图，游戏会记住上次选的视图。浏览地图不会增加收集。
- 地图用加粗箭头标出本次路线。点 **本次来自** 可以逐段回看，点 **上个抉择** 可以找到上一个选择节点。调查节点里的物品点击不会单独列为回溯步骤。
- 点已看节点的 **从这里继续**，下一幕就是目标剧情或可操作的原版选项。沿途的地图节点都看过、需要的选择也答过时，会带着本次改选后的状态直达。若途中有未看节点、缺少答案，或当前路线已无法到达，游戏会提示原因并直接使用最近一次到达目标的有效旧档。
- 当前路线和累计收集分别保存在本机。关闭游戏前会等待正在写入的进度保存完毕。
- 如果提示无法读取流程图进度，本次会停止写入。关闭并重新打开游戏可重试。保存中断时，关窗会提示最新进度尚未确认，重开后可从上一个成功保存的位置继续。

## 从源码构建

在 64 位 Windows 上使用 PowerShell。需要 Git、Node.js 和 pnpm。此版使用 Node.js 24 和 pnpm 11.20.0 验证。构建脚本调用 Windows .NET Framework 4.x 自带的 C# 编译器，并校验固定版本的 WebView2 SDK。首次获取依赖需要联网，构建后的游戏可离线使用。

```powershell
git clone https://github.com/crasuna/chitu-story-flow.git
cd chitu-story-flow
pnpm install --frozen-lockfile
.\desktop\build.ps1
& ".\dist\潜伏之赤途·全剧情版\潜伏之赤途.exe"
```

流程图和播放器位于 `public/`，窗口、打包及实机验收脚本位于 `desktop/`。修改 `task_plan/` 中的章节标注或路线生成逻辑后，可用 Python 3.10+ 和 Node.js 重建地图并核验。

```powershell
python task_plan/flow_catalog.py
node task_plan/flow_openings.cjs
node task_plan/flow_routes_test.cjs
node task_plan/flow_edges_test.cjs
node task_plan/flow_ending_audit.cjs --routes
```

重新构建游戏后，以下命令使用独立测试存档启动游戏窗口，验证序章三岔口、地图开关和改选后的收集。单次测试成功后会删除临时文件；失败会输出保留位置。用 `-Profile` 显式指定的存档目录可跨次启动，由调用方管理。

```powershell
.\desktop\test\probe.ps1 -Script .\desktop\test\prologue.js
```

## 发布 Windows 版

推送到 `main` 或提交面向 `main` 的拉取请求时，GitHub Actions 会在新目录构建 Windows x64 ZIP，解压后验证序章双路线、手动存读档、跨启动续玩、关窗等待以及读写中断后的恢复。维护者发版时，先在 `package.json` 更新版本，在 `CHANGELOG.md` 的对应版本标题下写好面向玩家的说明，一起提交到 `main`。

本地制作候选版用 `.\desktop\package.ps1 -Candidate rc1`。脚本从同一份 ZIP 再验证第五章分线，通过后在 `dist` 写入带版本号的 ZIP 和 SHA-256 文件。[v2.0.0-rc1 试玩与验收记录](desktop/test/v2.0.0-rc1.md)

正式发布时，在 GitHub **Actions → 发布 Windows 版 → Run workflow** 选择 `main`，输入与 `package.json` 一致的版本号。工作流从选定提交构建并验收，然后发布附件和 SHA-256。可在本机用 `.\desktop\package.ps1 -ReleaseTag v2.0.0` 验证正式包和发行说明。

## 来源与致谢

《潜伏之赤途》原作为 **fantasia** 创作的橙光游戏。剧本、音乐、画面及原播放器的权利归各自权利人。游戏素材来自上游整理的橙光本地资源，上游也记录了社区玩家「天空的梦」修复版的来源。[上游项目与来源说明](https://github.com/YaoZeyuan/chitu/blob/cab81cf031a0eec0c240ecd3d7c1406ff2bf6df6/readme.md)

本桌面版以 `YaoZeyuan/chitu` 的 `cab81cf` 为基准，沿用其播放器和剧本修订，新增 Windows 窗口、全剧交互地图、路线记录与回跳、收集和测试工具。[上游基准版本](https://github.com/YaoZeyuan/chitu/tree/cab81cf031a0eec0c240ecd3d7c1406ff2bf6df6)

Windows 下载包附有 WebView2 的许可与通知文件，以及流程图组件 G6 的许可文件。这些文件分别说明相应第三方组件的使用条款。
