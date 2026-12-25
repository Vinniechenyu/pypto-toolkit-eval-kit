# PyPTO Toolkit（VS Code 插件）Mac 本地开发预览与测评数据接入方法论

适用于在 **macOS** 环境下拉取 `cann/pypto-vscode` 官方插件源码、接入离线测评数据（尤其是 Windows 路径格式的测评包），并实现前端样式实时热更新调试的标准流程。

---

## 一、核心认知：两个仓库与两套数据路径

1. **仓库分工**
   - `https://gitcode.com/cann/pypto`：框架主仓，包含后端 dump/verifier 逻辑与插件用户文档（`docs/zh/tools/`），**不含**插件前端代码。
   - `https://gitcode.com/cann/pypto-vscode`：官方 VS Code 插件仓，前端为 **Vue 3 + Vite + SCSS**（位于 `media/vue-project/src/`），插件宿主层为 TypeScript（位于 `src/`）。
2. **左侧「运行结果 / Compilation result」的数据发现机制**
   - 插件**不会**直接扫描当前打开的 VS Code 工作区，而是固定扫描：
     - 环境变量 `PYPTO_HOME/run`（若已配置）
     - 默认路径：`~/.pypto/run/`
   - 该目录下必须存在符合时间命名规范的子目录 `rundata_<YYYYMMDDHHMMSS>/`，且内部包含 `rundata.json`。
   - `rundata.json` 中的路径必须为**当前操作系统的有效绝对路径**（测评包自带的 `c:\PTO\...` 在 macOS 上会静默失效，导致左侧列表为空）。

---

## 二、标准搭建步骤（Mac 端）

### Step 1：拉取源码并安装依赖
> `media/vue-project` 会通过 `ext:` 别名引用根目录 `src/`，因此**根目录与前端目录都需要安装依赖**。国内网络建议指定 `npmmirror` 避免卡顿。

```bash
git clone https://gitcode.com/cann/pypto-vscode.git
cd pypto-vscode

# 1. 安装插件宿主（根目录）依赖并编译
npm install --registry=https://registry.npmmirror.com --no-audit --no-fund
npm run compile:vscode

# 2. 安装 Vue 前端依赖
cd media/vue-project
npm install --registry=https://registry.npmmirror.com --no-audit --no-fund
```

### Step 2：启动前端 Vite 热更新服务
```bash
cd pypto-vscode/media/vue-project
npm run dev
```
启动后默认监听 `http://localhost:5173/`，内置的 `generateDebugHtml` 插件会自动将 `webview-dist/index.html` 指向该开发服务，使 IDE Webview 获得实时 HMR（热更新）能力。

### Step 3：在 `~/.pypto/run/` 中注册 Mac 版测评数据
将测评数据（如 `glm_0801`）的路径写入 `~/.pypto/run/rundata_<YYYYMMDDHHMMSS>/rundata.json`：

```bash
mkdir -p ~/.pypto/run/rundata_20260801093756
cat << 'EOF' > ~/.pypto/run/rundata_20260801093756/rundata.json
{
  "runtype": "npu",
  "program_file": "/你的本地路径/glm_0801/program.json",
  "compute_graph_path": "/你的本地路径/glm_0801/computation_graph/Strategy_01_PVC2_OOO",
  "swim_graph_path": "/你的本地路径/glm_0801/merged_swimlane.json",
  "verify_path": "/你的本地路径/glm_0801/verify"
}
EOF
```

### Step 4：拉起插件开发宿主窗口（绕过 Mac F5 快捷键失效问题）
在 macOS 上直接按 `F5` 常因功能键映射或 `preLaunchTask` 无效而无响应，推荐直接通过命令行拉起扩展开发宿主：

```bash
# Antigravity IDE
"/Applications/Antigravity IDE.app/Contents/Resources/app/bin/antigravity-ide" \
  --new-window \
  --extensionDevelopmentPath=/你的本地路径/pypto-vscode \
  /你的本地路径/PTO

# 若使用 VS Code，将可执行文件替换为：
# "/Applications/Visual Studio Code.app/Contents/Resources/app/bin/code"
```

进入新窗口后，点击左侧 **PyPTO Toolkit** 图标即可看到运行结果；如未立即刷新，执行 `Cmd + Shift + P` → **Developer: Reload Window**。

---

## 三、精度调试相关前端样式文件速查

修改以下文件后，插件内页面会通过 Vite 自动热更新：

| 模块 | 目录 / 文件路径 |
| :--- | :--- |
| 计算图精度报告（核心） | `media/vue-project/src/components/comGraph/precisionReport/`（`precisionReport.vue`、`abnormalList.vue`、`abnormalDetail.vue`、`abnormalOverview.vue`、`abnormalCompare.vue`、`statisticCard.vue` 等） |
| 控制流图精度报告 | `media/vue-project/src/components/controlFlowGraph/components/AccuracyReport.vue` |
| OpCheck / TaskCheck 精度对比 | `media/vue-project/src/components/opCheck/PrecisionDetail.vue`、`DiffCompareList.vue`；`taskCheck/TaskDiffList.vue` |
| 全局样式与主题 Token | `media/vue-project/src/style.scss`、`media/vue-project/src/theme/`（`theme-data.ts`、`pto-ui.ts`） |

---

## 四、高频踩坑排查清单

| 现象 | 根因 | 解法 |
| :--- | :--- | :--- |
| `npm install` 长时间卡住无输出 | 默认 npm 源下载大包（`monaco-editor`、`@antv/g6` 等）超时 | 加 `--registry=https://registry.npmmirror.com --no-audit --no-fund` |
| 启动 Vite 报缺少 `lodash` / `sql.js` 等依赖 | 前端通过 `ext:` 引用了根目录 `src/`，根目录未装依赖 | 在 `pypto-vscode` 根目录补跑 `npm install` |
| Mac 按 `F5` 无法启动插件调试 | Mac 功能键需 `Fn + F5`，或 `preLaunchTask` 未就绪 | 直接用 CLI `--extensionDevelopmentPath=...` 拉起新窗口 |
| 左侧 **Compilation result** 为空 | ① 没放到 `~/.pypto/run/rundata_<时间戳>/`；② `rundata.json` 里是 Windows 路径（`c:\...`） | 按 Step 3 写入 Mac 绝对路径并 Reload Window |
| 想脱离 IDE 直接在浏览器调样式 | Webview 强依赖 `window.extensionQuery` 与 `acquireVsCodeApi()` | 通过浏览器预览 shim 拦截 `viewServerApi` / `viewServerRef`，直接喂入本地 `verify_graph_result_brief.csv` |
