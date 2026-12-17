# ==============================================================================
# KB Sync Catch-Up Pipeline Wrapper
# Invokes the unified state-machine DAG runner in catchup mode at 06:00 daily
# under .pipeline.lock and .nlm.lock (auth gate -> delta catchup -> TRM mine).
# ==============================================================================
[CmdletBinding()]
param(
    [switch]$DryRun
)

$ErrorActionPreference = "Continue"

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Definition
$RepoRoot = (Resolve-Path "$ScriptDir\..").Path

$ExtraBinDirs = @(
    (Join-Path $env:USERPROFILE ".local\bin"),
    (Join-Path $env:USERPROFILE ".gemini\antigravity\bin")
)
foreach ($BinDir in $ExtraBinDirs) {
    if ((Test-Path $BinDir) -and ($env:PATH -notlike "*$BinDir*")) {
        $env:PATH = "$BinDir;$env:PATH"
    }
}
Set-Location $RepoRoot
$LogDir = Join-Path $RepoRoot "logs"
if (-not (Test-Path $LogDir)) {
    New-Item -ItemType Directory -Path $LogDir -Force | Out-Null
}

$Timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
$LogFile = Join-Path $LogDir "KB-Sync-Catchup-$Timestamp.log"
$StartTime = Get-Date

function Write-LogInfo($Message) {
    $msg = "[KB-SYNC-CATCHUP] [INFO] $Message"
    Write-Host $msg -ForegroundColor Green
    $msg | Tee-Object -FilePath $LogFile -Append | Out-Null
}

function Write-LogError($Message) {
    $msg = "[KB-SYNC-CATCHUP] [ERROR] $Message"
    Write-Host $msg -ForegroundColor Red
    $msg | Tee-Object -FilePath $LogFile -Append | Out-Null
}

Write-LogInfo "Starting KB Sync Catch-Up DAG..."
$cmd = "npm run kb:dag:catchup"
if ($DryRun) { $cmd += " -- --dry-run" }

try {
    Write-LogInfo "Invoking: $cmd"
    & cmd /c "$cmd" 2>&1 | Tee-Object -FilePath $LogFile -Append
    $exitCode = $LASTEXITCODE
    if ($exitCode -eq 0) {
        Write-LogInfo "Catch-up DAG completed successfully in $([math]::Round(((Get-Date) - $StartTime).TotalMinutes, 2)) min."
        exit 0
    } else {
        Write-LogError "Catch-up DAG failed with exit code $exitCode."
        exit $exitCode
    }
} catch {
    Write-LogError "Fatal exception executing catch-up DAG: $_"
    exit 1
}
