# PyPTO Toolkit 测评数据一键配置脚本（Windows PowerShell）
param(
    [string]$DataRoot = ""
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot
if (-not $DataRoot) {
    $DataRoot = Join-Path $RepoRoot "evaluation-data"
}

Write-Host "=== PyPTO Toolkit 测评数据配置（Windows）===" -ForegroundColor Cyan

# 1. 查找或解压数据包
$glmCandidates = @(
    (Join-Path $DataRoot "PTO\accuracy\glm_0801"),
    (Join-Path $DataRoot "accuracy\glm_0801"),
    (Join-Path $DataRoot "glm_0801")
)
$glmDir = $glmCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1

if (-not $glmDir) {
    $zipCandidates = @(
        (Join-Path $RepoRoot "pypto-evaluation-data.zip"),
        (Join-Path $DataRoot "pypto-evaluation-data.zip"),
        (Join-Path $env:USERPROFILE "Downloads\pypto-evaluation-data.zip")
    )
    $zipFile = $zipCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1
    if ($zipFile) {
        Write-Host "找到测评数据包：$zipFile，正在解压到 $DataRoot ..."
        New-Item -ItemType Directory -Force -Path $DataRoot | Out-Null
        Expand-Archive -Path $zipFile -DestinationPath $DataRoot -Force
        $glmDir = $glmCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1
    }
}

if (-not $glmDir) {
    Write-Host "未找到测评数据！请从 GitHub Releases 下载 pypto-evaluation-data.zip 放到仓库根目录或 Downloads 文件夹后重试。" -ForegroundColor Red
    exit 1
}

$glmDir = (Resolve-Path $glmDir).Path
$runDir = Join-Path $env:USERPROFILE ".pypto\run\rundata_20260801093756"
New-Item -ItemType Directory -Force -Path $runDir | Out-Null

$jsonObj = [ordered]@{
    runtype            = "npu"
    program_file       = Join-Path $glmDir "program.json"
    compute_graph_path = Join-Path $glmDir "computation_graph\Strategy_01_PVC2_OOO"
    swim_graph_path    = Join-Path $glmDir "merged_swimlane.json"
    verify_path        = Join-Path $glmDir "verify"
}

$jsonPath = Join-Path $runDir "rundata.json"
$jsonObj | ConvertTo-Json -Depth 4 | Set-Content -Path $jsonPath -Encoding UTF8

Write-Host ""
Write-Host "配置成功！已生成：$jsonPath" -ForegroundColor Green
Write-Host "请打开 VS Code / Cursor，点击左侧 PyPTO Toolkit 图标并刷新 Compilation result 列表。"
