# 潜伏之赤途 · 全剧情版

**[下载 Windows 完整版 ZIP（64 位，v1.1.0）](https://github.com/crasuna/chitu-story-flow/releases/download/v1.1.0/chitu-story-flow-v1.1.0-windows-x64.zip)** · [发行说明与 SHA-256](https://github.com/crasuna/chitu-story-flow/releases/tag/v1.1.0) · [获取源码并构建](#从源码构建)

将 ZIP 完整解压，进入「潜伏之赤途·全剧情版」，双击 **潜伏之赤途.exe**。游戏使用本机 Microsoft Edge WebView2 运行时，在独立窗口中离线播放。移动游戏时请复制整个文件夹。从 v1.0.0 或流程图试玩版升级时，先退出旧窗口，再在新版标题画面点 **继续上次**。原来的手动存档也能从游戏的读档菜单打开。

## 玩剧情与补收集

序章到终章共 8 章，地图有 551 个节点和 769 条连线。226 个剧情分支和 91 个结局计入收集，234 个抉择可用于定位和改选。

- 按 **M** 打开本章地图，按 **Esc** 回到刚才的游戏画面。
- 点 **下一处未收集 → 去解锁**，查看触发条件并回到有机会改线的岔口。新剧情亲自走入后点亮，结局看到收尾画面时计入。
- 地图用加粗箭头标出本次路线。点 **本次来自** 可以逐段回看，点 **上个抉择** 可以找到上一个选择节点。调查节点里的物品点击不会单独列为回溯步骤。
- 点 **从这里继续** 才会回到游戏，从选中的剧情节点继续。游戏会沿用当前选择，或提示并恢复最近能到达该处的历史路线。途中遇到新的重要选择，会停下来让你作答。
- 当前路线和累计收集分别保存在本机。关闭游戏前会等待正在写入的进度保存完毕。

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

重新构建游戏后，以下命令在独立测试存档中启动实际游戏窗口，验证序章三岔口、地图开关和改选后的收集。日常游戏存档保存在 `%LOCALAPPDATA%\潜伏之赤途\流程图试玩版`，沿用试玩版的位置以便升级续玩。

```powershell
.\desktop\test\probe.ps1 -Script .\desktop\test\prologue.js
```

## 来源与致谢

《潜伏之赤途》原作为 **fantasia** 创作的橙光游戏。剧本、音乐、画面及原播放器的权利归各自权利人。游戏素材来自上游整理的橙光本地资源，上游也记录了社区玩家「天空的梦」修复版的来源。[上游项目与来源说明](https://github.com/YaoZeyuan/chitu/blob/cab81cf031a0eec0c240ecd3d7c1406ff2bf6df6/readme.md)

本桌面版以 `YaoZeyuan/chitu` 的 `cab81cf` 为基准，沿用其播放器和剧本修订，新增 Windows 窗口、全剧交互地图、路线记录与回跳、收集和测试工具。[上游基准版本](https://github.com/YaoZeyuan/chitu/tree/cab81cf031a0eec0c240ecd3d7c1406ff2bf6df6)

Windows 下载包附有 WebView2 的许可与通知文件，以及流程图组件 G6 的许可文件。这些文件分别说明相应第三方组件的使用条款。
