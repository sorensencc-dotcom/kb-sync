# ==============================================================================
# KB Sync Master Pipeline Orchestrator
# Runs all staging, validation, NotebookLM ingestion, drift audit, and cleanup
# sequentially in strict dependency order at 8:00 PM daily.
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

. (Join-Path $RepoRoot "scripts\git-sync-preflight.ps1")
Invoke-GitSyncPreflight -RepoRoot $RepoRoot -LogPrefix "[KB-SYNC-MASTER] [GIT-SYNC]" -LogFile $LogFile

function Write-LogInfo($Message) {
    $msg = "[KB-SYNC-MASTER] [INFO] $Message"
    Write-Host $msg -ForegroundColor Green
    $msg | Tee-Object -FilePath $LogFile -Append | Out-Null
}

function Write-LogWarn($Message) {
    $msg = "[KB-SYNC-MASTER] [WARN] $Message"
    Write-Host $msg -ForegroundColor Yellow
    $msg | Tee-Object -FilePath $LogFile -Append | Out-Null
}

function Write-LogError($Message) {
    $msg = "[KB-SYNC-MASTER] [ERROR] $Message"
    Write-Host $msg -ForegroundColor Red
    $msg | Tee-Object -FilePath $LogFile -Append | Out-Null
}

Write-LogInfo "Starting KB Sync Master Pipeline..."
Write-LogInfo "Repo Root: $RepoRoot"

# Ensure Git Bash is prioritized on PATH over System32 WSL shim
$GitBashCandidates = @(
    "C:\Program Files\Git\bin",
    "C:\Program Files\Git\usr\bin",
    "${env:ProgramFiles}\Git\bin",
    "${env:LOCALAPPDATA}\Programs\Git\bin"
)
foreach ($cand in $GitBashCandidates) {
    if ($cand -and (Test-Path (Join-Path $cand "bash.exe"))) {
        $env:PATH = "$cand;$env:PATH"
        Write-LogInfo "Prioritized Git Bash on PATH: $cand"
        break
    }
}

# --- PREFLIGHT: Toolforge node process janitor (fail-soft) ---
# Always dry-runs; -Apply because this wrapper is unattended/scheduled.
# Override path via TOOLFORGE_JANITOR_PS1 / JANITOR_PS1. Missing/errors: warn + continue.
$JanitorHelper = Join-Path $RepoRoot "scripts\invoke-process-janitor.ps1"
if (Test-Path -LiteralPath $JanitorHelper) {
    try {
        Write-LogInfo "Running process-janitor preflight (dry-run + Apply)..."
        & $JanitorHelper -Apply
    } catch {
        Write-LogWarn "Process-janitor preflight failed: $_; continuing."
    }
} else {
    Write-LogWarn "Process-janitor helper not found at $JanitorHelper; skipping."
}

Set-Location $RepoRoot

$OverallStatus = 0

# Use the same auth wrapper and CLI dialect as the NotebookLM ingest stage.
Write-LogInfo "Running pre-flight authentication check..."
& cmd /c "npm run kb:sync:notebooklm -- --check-auth-only" 2>&1 | Tee-Object -FilePath $LogFile -Append | Out-Null
$AuthCheckExitCode = $LASTEXITCODE
if ($AuthCheckExitCode -eq 0) {
    Write-LogInfo "Pre-flight auth check passed."
} else {
    Write-LogWarn "Pre-flight auth check requires recovery; Stage 3 will run the same recovery path."
}

# Sync knowledge plane manifest to First Mate (WSL) if reachable
$WslManifest = "//wsl$/Ubuntu/home/box/first-mate/state/knowledge-plane-notebooks.json"
$LocalManifest = Join-Path $RepoRoot "state\knowledge-plane-notebooks.json"
if ((Test-Path -LiteralPath $LocalManifest) -and (Test-Path -LiteralPath (Split-Path -Parent $WslManifest))) {
    try {
        Copy-Item -LiteralPath $LocalManifest -Destination $WslManifest -Force
        Write-LogInfo "Synchronized knowledge-plane-notebooks.json to First Mate (WSL)."
    } catch {
        Write-LogWarn "Failed to sync manifest to First Mate: $_"
    }
}

# --- STAGE 1: OBSIDIAN STAGING, VALIDATION & SYNTHESIS ---
Write-LogInfo "================================================================================"
Write-LogInfo "STAGE 1: Obsidian Staging, Validation & Synthesis"
Write-LogInfo "================================================================================"

try {
    Write-LogInfo "Staging Obsidian sources (incremental)..."
    & cmd /c "npm run kb:sync:obsidian:incremental" 2>&1 | Tee-Object -FilePath $LogFile -Append | Out-Null
    if ($LASTEXITCODE -ne 0) {
        Write-LogError "Obsidian staging failed with exit code $LASTEXITCODE"
        $OverallStatus = 1
    }

    Write-LogInfo "Validating staging documentation (with autoheal)..."
    & cmd /c "npm run wiki:validate-staging -- --autoheal --json=./.validation-report.json" 2>&1 | Tee-Object -FilePath $LogFile -Append | Out-Null
    if ($LASTEXITCODE -ne 0) {
        Write-LogError "Staging validation failed with exit code $LASTEXITCODE"
        $OverallStatus = 1
    }

    Write-LogInfo "Synthesizing Obsidian wiki sources..."
    & cmd /c "npm run wiki:ingest:obsidian:offline" 2>&1 | Tee-Object -FilePath $LogFile -Append | Out-Null
    if ($LASTEXITCODE -ne 0) {
        Write-LogError "Obsidian wiki synthesis failed with exit code $LASTEXITCODE"
        $OverallStatus = 1
    }
} catch {
    Write-LogError "Stage 1 encountered error: $_"
    $OverallStatus = 1
}

# --- STAGE 2: WIKI METADATA & SENTINEL HEALING ---
Write-LogInfo "================================================================================"
Write-LogInfo "STAGE 2: Wiki Metadata & Sentinel Auto-Healing"
Write-LogInfo "================================================================================"

try {
    Write-LogInfo "Running KB Sentinel frontmatter auto-healing..."
    & cmd /c "npm run bot:kb:sentinel -- --fix" 2>&1 | Tee-Object -FilePath $LogFile -Append | Out-Null
} catch {
    Write-LogWarn "Stage 2 sentinel check encountered warning: $_"
}

# --- STAGE 2B: DOCUMENTATION PIPELINE (generate -> validate -> prepare -> index [-> publish]) ---
# One existing, restart-safe command (modules/wiki/pipeline-runner.ts; see docs/PIPELINE-FRESHNESS.md).
# Not a second scheduler: it only sequences the existing stages, holds .pipeline.lock against concurrent runs and
# records .pipeline-state.json so an interrupted run is re-run (never reported healthy). It exits non-zero unless every
# required stage succeeded, which marks this run failed (HEALTHY, or LOCAL_ONLY when publishing is not requested, = ok).
# Publishing to the live GitHub Wiki is opt-in: set KB_PIPELINE_PUBLISH=1 in the task's environment to add --publish.
Write-LogInfo "================================================================================"
Write-LogInfo "STAGE 2B: Documentation Pipeline (source -> synthesis -> validation -> wiki -> index)"
Write-LogInfo "================================================================================"

try {
    $PipelineCmd = "npm run kb:pipeline:e2e"
    if ($env:KB_PIPELINE_PUBLISH -match '^(1|true|yes)$') {
        $PipelineCmd += " -- --publish"
        Write-LogInfo "KB_PIPELINE_PUBLISH is set; the pipeline will publish the wiki and verify the remote head."
    } else {
        Write-LogInfo "Publishing not requested (set KB_PIPELINE_PUBLISH=1 to publish); running local stages only."
    }
    Write-LogInfo "Running: $PipelineCmd"
    & cmd /c "$PipelineCmd" 2>&1 | Tee-Object -FilePath $LogFile -Append | Out-Null
    if ($LASTEXITCODE -ne 0) {
        Write-LogError "Documentation pipeline did not reach a healthy result (exit code $LASTEXITCODE); see $LogFile and .pipeline-state.json"
        $OverallStatus = 1
    } else {
        Write-LogInfo "Documentation pipeline completed with all required stages ok."
    }
} catch {
    Write-LogError "Stage 2B documentation pipeline failed: $_"
    $OverallStatus = 1
}

# --- STAGE 3: NOTEBOOKLM INGESTION & ARTIFACT REPORT ---
Write-LogInfo "================================================================================"
Write-LogInfo "STAGE 3: NotebookLM Ingestion & Telemetry Report"
Write-LogInfo "================================================================================"

try {
    $NightlyScript = Join-Path $RepoRoot "scripts\notebooklm\kb-sync-nightly.ps1"
    if (Test-Path $NightlyScript) {
        Write-LogInfo "Executing NotebookLM Nightly pipeline..."
        & pwsh.exe -NoProfile -ExecutionPolicy Bypass -File "$NightlyScript" 2>&1 | Tee-Object -FilePath $LogFile -Append | Out-Null
        if ($LASTEXITCODE -ne 0) {
            Write-LogError "NotebookLM Nightly pipeline exited with code $LASTEXITCODE"
            $OverallStatus = 1
        }
    } else {
        Write-LogError "Nightly script not found at $NightlyScript"
        $OverallStatus = 1
    }
} catch {
    Write-LogError "Stage 3 NotebookLM pipeline failed: $_"
    $OverallStatus = 1
}

# --- STAGE 3B: NOTEBOOKLM PACK-COUNT INVARIANT CHECK ---
Write-LogInfo "================================================================================"
Write-LogInfo "STAGE 3B: NotebookLM Pack-Count Invariant Verification"
Write-LogInfo "================================================================================"

try {
    Write-LogInfo "Running zero-token pack-count check across all active swept notebooks..."
    & cmd /c "npm run nlm:pack-count" 2>&1 | Tee-Object -FilePath $LogFile -Append | Out-Null
    if ($LASTEXITCODE -eq 2) {
        Write-LogError "NotebookLM pack invariant check reported RED findings (exit code 2); see _status-feed/nlm_pack_counts.json"
        $OverallStatus = 1
    } elseif ($LASTEXITCODE -eq 3) {
        Write-LogWarn "NotebookLM pack invariant check reported UNKNOWN (auth expired or CLI unavailable)"
    } else {
        Write-LogInfo "NotebookLM pack invariant check verified GREEN."
    }
} catch {
    Write-LogWarn "Stage 3B NotebookLM pack-count check encountered error: $_"
}

# --- STAGE 3C: NOTEBOOKLM CHAT INJECTION & DAILY SYNTHESIS LOGS ---
Write-LogInfo "================================================================================"
Write-LogInfo "STAGE 3C: NotebookLM Chat Injection & Daily Synthesis Logs"
Write-LogInfo "================================================================================"

try {
    Write-LogInfo "Running NotebookLM chat injection runner..."
    & cmd /c "npm run nlm:chat:inject" 2>&1 | Tee-Object -FilePath $LogFile -Append | Out-Null
    if ($LASTEXITCODE -ne 0) {
        Write-LogError "NotebookLM chat injection runner exited with code $LASTEXITCODE"
        $OverallStatus = 1
    } else {
        Write-LogInfo "NotebookLM chat injection & Daily Synthesis Logs completed."
    }
} catch {
    Write-LogError "Stage 3C chat injection runner failed: $_"
    $OverallStatus = 1
}

# --- STAGE 4: DRIFT & FRESHNESS AUDIT ---
Write-LogInfo "================================================================================"
Write-LogInfo "STAGE 4: Drift & Freshness Audit"
Write-LogInfo "================================================================================"

try {
    Write-LogInfo "Running drift detection audit..."
    & cmd /c "npm run kb:drift" 2>&1 | Tee-Object -FilePath $LogFile -Append | Out-Null
} catch {
    Write-LogWarn "Stage 4 drift detection encountered error: $_"
}

# --- STAGE 5: TRM GAP TRIAGE & SYNTHESIS ---
Write-LogInfo "================================================================================"
Write-LogInfo "STAGE 5: TRM Gap Triage & Synthesis"
Write-LogInfo "================================================================================"

try {
    Write-LogInfo "Running automated TRM gap triage with cognitive query expansion..."
    & cmd /c "npm run trm:triage -- --provider=auto" 2>&1 | Tee-Object -FilePath $LogFile -Append | Out-Null
    if ($LASTEXITCODE -ne 0) {
        Write-LogWarn "TRM gap triage finished with exit code $LASTEXITCODE"
    } else {
        Write-LogInfo "TRM gap triage completed successfully."
    }
} catch {
    Write-LogWarn "Stage 5 TRM gap triage encountered warning: $_"
}

# --- STAGE 6: ARCHIVE & LOG CLEANUP ---
Write-LogInfo "================================================================================"
Write-LogInfo "STAGE 6: Archive & Log Cleanup"
Write-LogInfo "================================================================================"

try {
    Write-LogInfo "Cleaning up staging archives..."
    & cmd /c "npm run wiki:cleanup-archives" 2>&1 | Tee-Object -FilePath $LogFile -Append | Out-Null

    Write-LogInfo "Cleaning up old log files..."
    & cmd /c "npm run logs:cleanup" 2>&1 | Tee-Object -FilePath $LogFile -Append | Out-Null
} catch {
    Write-LogWarn "Stage 6 cleanup encountered warning: $_"
}

# --- STAGE 7: SCHEDULED TASKS ROSTER REFRESH ---
Write-LogInfo "================================================================================"
Write-LogInfo "STAGE 7: Scheduled Tasks Master Roster Refresh"
Write-LogInfo "================================================================================"

$RosterScript = "C:\dev\scripts\generate-scheduled-tasks-roster.mjs"
if (Test-Path $RosterScript) {
    try {
        Write-LogInfo "Regenerating Windows Scheduled Tasks Master Roster..."
        & node $RosterScript 2>&1 | Tee-Object -FilePath $LogFile -Append | Out-Null
    } catch {
        Write-LogWarn "Scheduled tasks roster refresh encountered warning: $_"
    }
} else {
    Write-LogWarn "Scheduled tasks roster generator not found at $RosterScript; skipping."
}

$EndTime = Get-Date
$Duration = ($EndTime - $StartTime).TotalSeconds
Write-LogInfo "================================================================================"
Write-LogInfo ("KB Sync Master Pipeline Finished (Duration: {0:F2}s, Status Code: {1})" -f $Duration, $OverallStatus)
Write-LogInfo "================================================================================"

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
