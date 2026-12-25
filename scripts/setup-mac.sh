#!/usr/bin/env bash
# PyPTO Toolkit 测评数据一键配置脚本（macOS / Linux）
# 作用：自动查找或解压测评数据，并在 ~/.pypto/run/rundata_20260801093756/ 生成适配本机路径的 rundata.json
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
DATA_ROOT="${1:-$REPO_ROOT/evaluation-data}"
ZIP_CANDIDATE_1="$REPO_ROOT/pypto-evaluation-data.zip"
ZIP_CANDIDATE_2="$REPO_ROOT/evaluation-data/pypto-evaluation-data.zip"
ZIP_CANDIDATE_3="$HOME/Downloads/pypto-evaluation-data.zip"

echo "=== PyPTO Toolkit 测评数据配置（macOS / Linux）==="

# 1. 若尚未解压，自动寻找 zip 并解压
if [ ! -d "$DATA_ROOT/PTO/accuracy/glm_0801" ] && [ ! -d "$DATA_ROOT/accuracy/glm_0801" ]; then
  ZIP_FILE=""
  for cand in "$ZIP_CANDIDATE_1" "$ZIP_CANDIDATE_2" "$ZIP_CANDIDATE_3"; do
    if [ -f "$cand" ]; then
      ZIP_FILE="$cand"
      break
    fi
  done

  if [ -n "$ZIP_FILE" ]; then
    echo "找到测评数据包：$ZIP_FILE"
    mkdir -p "$DATA_ROOT"
    echo "正在解压到 $DATA_ROOT ..."
    unzip -q -o "$ZIP_FILE" -d "$DATA_ROOT"
  else
    echo ""
    echo "未找到测评数据目录，也未在以下位置找到 pypto-evaluation-data.zip："
    echo "  - $ZIP_CANDIDATE_1"
    echo "  - $ZIP_CANDIDATE_3"
    echo ""
    echo "请先从 GitHub Releases 下载 pypto-evaluation-data.zip 到仓库根目录或 ~/Downloads，或手动传入解压后的目录："
    echo "  bash scripts/setup-mac.sh /path/to/your/PTO"
    exit 1
  fi
fi

# 2. 定位 glm_0801 目录
if [ -d "$DATA_ROOT/PTO/accuracy/glm_0801" ]; then
  GLM_DIR="$(cd "$DATA_ROOT/PTO/accuracy/glm_0801" && pwd)"
elif [ -d "$DATA_ROOT/accuracy/glm_0801" ]; then
  GLM_DIR="$(cd "$DATA_ROOT/accuracy/glm_0801" && pwd)"
elif [ -d "$DATA_ROOT/glm_0801" ]; then
  GLM_DIR="$(cd "$DATA_ROOT/glm_0801" && pwd)"
else
  echo "错误：在 $DATA_ROOT 下未找到 accuracy/glm_0801 目录，请检查解压路径。"
  exit 1
fi

# 3. 写入 ~/.pypto/run/rundata_20260801093756/rundata.json
RUN_DIR="$HOME/.pypto/run/rundata_20260801093756"
mkdir -p "$RUN_DIR"

cat > "$RUN_DIR/rundata.json" <<EOF
{
  "runtype": "npu",
  "program_file": "$GLM_DIR/program.json",
  "compute_graph_path": "$GLM_DIR/computation_graph/Strategy_01_PVC2_OOO",
  "swim_graph_path": "$GLM_DIR/merged_swimlane.json",
  "verify_path": "$GLM_DIR/verify"
}
EOF

echo ""
echo "✅ 配置成功！"
echo "已生成索引文件：$RUN_DIR/rundata.json"
echo "指向数据目录：  $GLM_DIR"
echo ""
echo "接下来："
echo "  1. 打开 VS Code / Cursor / Antigravity IDE"
echo "  2. 点击左侧活动栏 PyPTO Toolkit 图标"
echo "  3. 若左侧 Compilation result 列表未立即刷新，请点击列表右上角刷新按钮，或按 Cmd+Shift+P 执行 Reload Window"
