# PyPTO Toolkit 精度调试体验优化版 & 测评套件

本仓库包含基于官方 [cann/pypto-vscode](https://gitcode.com/cann/pypto-vscode) 深度优化后的 **PyPTO Toolkit** 完整源码、可直接安装的 **`.vsix` 插件包**、**测评任务书** 以及 **离线测评数据一键接入脚本**（重点适配 macOS 与 Windows）。

---

## 目录结构

```text
.
├── pypto-vscode/                  # 完整优化后的 PyPTO Toolkit 扩展前后端源码
├── docs/
│   ├── task-guide.md              # 测评主持任务书（已同步最新界面与交互）
│   ├── participant-tasks.md       # 被试体验任务单
│   └── mac-dev-guide.md           # macOS 本地源码开发与 HMR 调试指南
├── scripts/
│   ├── setup-mac.sh               # macOS / Linux 一键配置离线测评数据脚本
│   └── setup-win.ps1              # Windows 一键配置离线测评数据脚本
└── Releases (GitHub Releases)
    ├── pypto-toolkit-2.1.4-alpha2.vsix   # 一键安装插件包（推荐体验方式）
    └── pypto-evaluation-data.zip         # 离线测评数据集（约 82MB，解压后约 1.8GB）
```

---

## 一、最快体验方式（推荐，3 分钟上手，无需配开发环境）

> 适用工具：**VS Code**、**Cursor**、**Antigravity IDE**（兼容所有 VS Code 内核 IDE）。

### 第 1 步：下载安装包与测评数据

前往本仓库右侧 **[Releases](../../releases)** 页面，下载以下两个文件：
1. `pypto-toolkit-2.1.4-alpha2.vsix`（从最新 Release 下载，已编译打包好的完整插件，含全部图标字体与前端优化）
2. `pypto-evaluation-data.zip`（离线真实测评数据 `glm_0801`，**原始数据未做任何改动**，固定存放于 [v2.1.4-eval.1](../../releases/tag/v2.1.4-eval.1) Release 中）

### 第 2 步：安装 PyPTO Toolkit 插件

**方式 A（图形界面安装，推荐）**：
1. 打开 VS Code / Cursor / Antigravity IDE
2. 打开左侧 **Extensions（扩展）** 面板（快捷键 `Cmd + Shift + X` / `Ctrl + Shift + X`）
3. 点击面板右上角 `...` → 选择 **Install from VSIX...（从 VSIX 安装）**
4. 选中下载的 `pypto-toolkit-2.1.4-alpha2.vsix`，安装完成后按提示重载窗口（Reload Window）

**方式 B（命令行安装）**：
```bash
# VS Code
code --install-extension pypto-toolkit-2.1.4-alpha2.vsix

# Cursor
cursor --install-extension pypto-toolkit-2.1.4-alpha2.vsix
```

### 第 3 步：一键导入离线测评数据（macOS 必看！）

> **为什么需要这一步？**
> PyPTO Toolkit 左侧边栏的 **Compilation result** 默认扫描 `~/.pypto/run/rundata_<时间戳>/rundata.json`（而不是当前打开的文件夹）。原始压缩包里的 `rundata.json` 写的是 Windows 路径（`c:\PTO\...`），在 Mac 上直接拷过去会因为路径不存在导致左侧列表为空。

**macOS / Linux 用户**（把 `pypto-evaluation-data.zip` 放到 `~/Downloads` 或本仓库根目录后执行）：

```bash
git clone https://github.com/Vinniechenyu/pypto-toolkit-eval-kit.git
cd pypto-toolkit-eval-kit
bash scripts/setup-mac.sh
```

脚本会自动完成：
- 解压 `pypto-evaluation-data.zip` 到 `./evaluation-data/`
- 自动写入 `~/.pypto/run/rundata_20260801093756/rundata.json`，并将 `program_file`、`compute_graph_path`、`swim_graph_path`、`verify_path` 全部改写为你本机的真实绝对路径

**Windows 用户（PowerShell）**：
```powershell
powershell -ExecutionPolicy Bypass -File scripts\setup-win.ps1
```

### 第 4 步：打开体验 & 跟随测评任务书

1. 在 IDE 左侧活动栏点击 **PyPTO Toolkit** 图标。
2. 在 **Compilation result** 中即可看到 `npu_20260801_093756`（若未立即出现，点击列表右上角刷新图标，或按 `Cmd + Shift + P` 执行 `Developer: Reload Window`）。
3. 可直接对照 [docs/task-guide.md](docs/task-guide.md) 和 [docs/participant-tasks.md](docs/participant-tasks.md) 体验完整的精度定位全链路：
   - **控制流图 & 执行报告**：查看左上角关键 KPI、PATH0 `1st Fail` 标识、右侧可拖拽调宽的「执行报告」（Pass 偏差趋势图、点阵悬停鱼眼放大、状态卡片联动列表、真实 `merged_swimlane.json` 性能统计）。
   - **计算图 & 精度报告**：点击异常 Tensor 节点的 `Fail` 标签或左上角红色异常数直达精度报告，查看「异常可视化」（真实坐标热力图 + 误差分布 + 问题定位分析）与「数值概览与明细」（`基准(Golden)` vs `实测(Actual)`）。
   - **OP Check & Task Check**：清晰的两栏对比、点击直达详情与条件跳转计算图/泳道图。

---

## 二、macOS 常见问题排查

| 现象 | 原因 | 解决方法 |
| --- | --- | --- |
| 装完插件左侧 **Compilation result** 是空的 | `~/.pypto/run/rundata_*/rundata.json` 缺失，或里面仍是 `c:\PTO\...` 的 Windows 路径 | 重新运行 `bash scripts/setup-mac.sh`，然后 `Cmd + Shift + P` → `Reload Window` |
| 找不到「执行报告」或性能统计显示 `/` | 首次加载旧版缓存或 `merged_swimlane.json` 未被读取 | 确认 `~/.pypto/run/rundata_20260801093756/rundata.json` 中的 `swim_graph_path` 存在，并执行 `Reload Window` |
| 本地源码调试时图标显示为方框 `□` | `vite.config.ts` 的资源复制插件在 dev 模式不复制 `icomoon` / `codicon` 字体 | 详见 [docs/mac-dev-guide.md](docs/mac-dev-guide.md) |
| 安装 VSIX 后想切换中/英文界面 | 插件跟随 VS Code 语言设置 | 默认中文，可在 VS Code 中安装中文语言包或调整设置 |

---

## 三、从源码二次开发与本地热更新调试（开发者）

如果你想基于本仓库的 `pypto-vscode/` 继续修改前端样式或后端逻辑：

```bash
cd pypto-vscode

# 1. 安装根目录和前端依赖（国内推荐使用 npmmirror 加速）
npm install --registry=https://registry.npmmirror.com --no-audit --no-fund
cd media/vue-project
npm install --registry=https://registry.npmmirror.com --no-audit --no-fund

# 2. 编译扩展后端
cd ../..
npm run compile:vscode

# 3. 启动前端 Vite HMR 开发服务器（保持终端运行）
cd media/vue-project && npm run dev
```

再新开终端直接以开发模式拉起插件宿主窗口（macOS 下比按 `F5` 更稳定）：

```bash
# VS Code
code --new-window --extensionDevelopmentPath="$(pwd)/pypto-vscode"

# 或 Antigravity IDE
"/Applications/Antigravity IDE.app/Contents/Resources/app/bin/antigravity-ide" \
  --new-window --extensionDevelopmentPath="$(pwd)/pypto-vscode"
```

更多细节（包括 Dev 模式图标字体修复、生产打包 `.vsix`）请阅读 [docs/mac-dev-guide.md](docs/mac-dev-guide.md)。

---

## 四、本版本核心体验优化清单（100% 真实数据驱动，零 Mock）

- **深浅色双主题全量适配**
  - 全面消除写死的深色/偏蓝背景与文字颜色，统一接入 `var(--devui-swim-global-bg)`、`var(--devui-card-bg)`、`var(--devui-category-search-bg)`、`var(--devui-primary-text)`、`var(--devui-secondary-text)` 等双主题 Token，在 VS Code / Antigravity IDE 的 **深色主题** 与 **浅色主题** 下均保持清晰一致的层次与对比度。
  - 所有列表空状态与可视化空状态统一补充极简单色线性插画占位。
  - 左侧边栏区分 `OP Check`（左右对比图标）与 `Task Check` 图标，避免视觉混淆。
- **控制流图 & 执行报告**
  - 升级右侧「执行报告」为可拖拽调宽的停靠面板，字号、字重与颜色 1:1 对齐泳道图性能面板，并统一 hover 才显的细圆角滚动条。
  - 左侧画布新增 KPI 浮层，点击直达右侧对应模块；右上角工具栏改为竖排仅图标（搜索点击展开，hover 采用中性背景，仅激活态主题高亮）。
  - Pass 精度偏差趋势图接入 `controlFlow-server.ts` 从 `verify_graph_result_brief.csv` 实时聚合的真实 `MRE` / `MAE` 指标，支持点阵扩大热区与 Dock 式邻域局部放大微动效，状态卡片（统一圆形状态图标）与 Pass 列表联动筛选。
  - 点击趋势图点位、Pass 列表项或「当前选中 Pass」卡片定位时，左侧控制流图自动放大并平滑居中聚焦到对应 PATH 节点。
  - 控制流卡片 `1st Fail` 移至外侧右上角，与计算图 `Fail` 标签视觉完全统一；点击 `1st Fail` 或 `PATH0` 跳转计算图时，自动放大并居中选中该计算图的首个 Fail 节点。
  - 后端 `controlFlow-server.ts` 接入同目录 `merged_swimlane.json` 真实性能耗时解析（无 PMU 字段诚实显示 `/`）。
- **计算图 & 精度报告**
  - 异常 Tensor 节点保留原头部，新增贴合轮廓（含底部波浪）的红色边框、柔和红晕与外扩涟漪动效，并配可点击直达详情的 `Fail` / `Exception` 标签；浅色模式下选中节点保持纯白底色。
  - 新增「异常可视化」Tab（`TensorAnomalyVisual.vue`）：基于真实 `validShape` + `OFFSET` 渲染坐标误差热力图、告警/失败分布条（修正 `fail`/`warn` 重叠计数）、误差直方图与文字定位结论，限制 Tooltip 最大宽度避免撑破视野。
  - 精度明细对比表与概览表统一为 **基准 (Golden) / 实测 (Actual)**，合并位置列、前置绝对误差列、自动标出 `Max` 最大误差行，并同步优化自定义排序弹窗与选中 Tab 字体对比度。
  - 异常列表支持搜索与平铺/按 Tensor 分组下拉切换，自动解析真实 Tensor 变量名并精简 `loop` 坐标。
  - 修复右侧抽屉展开时小地图双重偏移及左上角 KPI 与换行搜索栏重叠问题。
- **OP Check & Task Check**
  - 统一深浅色面板底色（对齐泳道图更深沉的 `#1f1f1f` / 浅色 `#ffffff`）、中性卡片层级与 `14px` 缩进弱分割线（hover/选中时自动淡出），`Fail` / `1st Fail` 标签统一靠右对齐。
  - 优化单侧缺失 OP 占位文案，支持右侧详情面板拖拽调宽、无边框标题栏并集成异常可视化。
