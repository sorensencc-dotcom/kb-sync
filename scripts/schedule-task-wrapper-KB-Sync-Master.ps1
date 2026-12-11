# ==============================================================================
# KB Sync Master Pipeline Orchestrator
# Invokes the unified state-machine DAG runner (modules/wiki/nightly-dag.ts)
# at 20:00 daily under .pipeline.lock and .nlm.lock.
# ==============================================================================
[CmdletBinding()]
param()

$ErrorActionPreference = "Continue"

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Definition
$RepoRoot = (Resolve-Path "$ScriptDir\..").Path
$LogDir = Join-Path $RepoRoot "logs"
if (-not (Test-Path $LogDir)) {
    New-Item -ItemType Directory -Path $LogDir -Force | Out-Null
}

$Timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
$LogFile = Join-Path $LogDir "KB-Sync-Master-Pipeline-$Timestamp.log"
$StartTime = Get-Date

function Write-LogInfo($Message) {
    $msg = "[KB-SYNC-MASTER] [INFO] $Message"
    Write-Host $msg -ForegroundColor Green
    $msg | Tee-Object -FilePath $LogFile -Append | Out-Null
}

function Write-LogError($Message) {
    $msg = "[KB-SYNC-MASTER] [ERROR] $Message"
    Write-Host $msg -ForegroundColor Red
    $msg | Tee-Object -FilePath $LogFile -Append | Out-Null
}

# Ensure Git Bash is prioritized on PATH over System32 WSL shim
foreach ($cand in @("C:\Program Files\Git\bin", "C:\Program Files\Git\usr\bin", "${env:ProgramFiles}\Git\bin", "${env:LOCALAPPDATA}\Programs\Git\bin")) {
    if ($cand -and (Test-Path (Join-Path $cand "bash.exe"))) {
        $env:PATH = "$cand;$env:PATH"
        break
    }
}

Set-Location $RepoRoot
$OverallStatus = 0

try {
    $PipelineCmd = "npm run kb:dag:nightly"
    if ($env:KB_PIPELINE_PUBLISH -match '^(1|true|yes)$') {
        $PipelineCmd += " -- --publish"
        Write-LogInfo "KB_PIPELINE_PUBLISH is set; the DAG will publish the wiki and verify the remote head."
    } else {
        Write-LogInfo "Publishing not requested (set KB_PIPELINE_PUBLISH=1 to publish); running local stages only."
    }
    Write-LogInfo "Running: $PipelineCmd"
    & cmd /c "$PipelineCmd" 2>&1 | Tee-Object -FilePath $LogFile -Append | Out-Null
    if ($LASTEXITCODE -ne 0) {
        Write-LogError "Unified nightly DAG did not reach a healthy result (exit code $LASTEXITCODE); see $LogFile and .nightly-dag-state.json"
        $OverallStatus = 1
    } else {
        Write-LogInfo "Unified nightly DAG completed."
    }
} catch {
    Write-LogError "Unified nightly DAG failed: $_"
    $OverallStatus = 1
}

$Duration = ((Get-Date) - $StartTime).TotalSeconds
Write-LogInfo ("KB Sync Master Pipeline Finished (Duration: {0:F2}s, Status Code: {1})" -f $Duration, $OverallStatus)

$AlertDispatcher = "C:\dev\scripts\send-critical-alert.ps1"
if (Test-Path $AlertDispatcher) {
    if ($OverallStatus -ne 0) {
        & pwsh -NoProfile -File $AlertDispatcher -Source "KB-Sync-Master-Pipeline" `
            -Title "🚨 CRITICAL: KB-Sync Master Pipeline Failed" `
            -Message "KB-Sync Master Pipeline finished with non-zero exit code ($OverallStatus)." `
            -Severity "CRITICAL" `
            -ActionRequired "Inspect log: $LogFile" `
            -LogFile $LogFile
    } else {
        & pwsh -NoProfile -File $AlertDispatcher -Source "KB-Sync-Master-Pipeline" -ClearAlert
    }
}

exit $OverallStatus
