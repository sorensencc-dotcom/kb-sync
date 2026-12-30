# ==============================================================================
# TRM Google Drive Transport Sync Scheduled Task Wrapper (Tier 3 IronBot)
# Runs automated 4-hour sync between local Git repository and Google Drive:
# 1. Sweeps mobile action cards & emits Live Action Receipts (trm-ingress-watcher)
# 2. Ingests completed research findings & topic drops from 03_grok_completed/
# 3. Refreshes actionable gap cards in 01_actionable_gaps/ & context packs
# 4. Purges expired research leases in _locks/
# ==============================================================================
[CmdletBinding()]
param(
    [switch]$Commit,
    [switch]$Export
)

$ErrorActionPreference = "Continue"

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Definition
$RepoRoot = (Resolve-Path "$ScriptDir\..").Path

$GeminiBinDir = Join-Path $env:USERPROFILE ".gemini\antigravity\bin"
if ((Test-Path $GeminiBinDir) -and ($env:PATH -notlike "*$GeminiBinDir*")) {
    $env:PATH = "$GeminiBinDir;$env:PATH"
}

$LogDir = Join-Path $RepoRoot "logs"

if (-not (Test-Path $LogDir)) {
    New-Item -ItemType Directory -Path $LogDir -Force | Out-Null
}

$Timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
$LogFile = Join-Path $LogDir "TRM-Drive-Sync-$Timestamp.log"
$StartTime = Get-Date

if (Test-Path (Join-Path $RepoRoot "scripts\git-sync-preflight.ps1")) {
    . (Join-Path $RepoRoot "scripts\git-sync-preflight.ps1")
    Invoke-GitSyncPreflight -RepoRoot $RepoRoot -LogPrefix "[TRM-DRIVE-SYNC] [GIT-SYNC]" -LogFile $LogFile
}

function Write-LogInfo($Message) {
    $msg = "[TRM-DRIVE-SYNC] [INFO] $Message"
    Write-Host $msg -ForegroundColor Green
    $msg | Tee-Object -FilePath $LogFile -Append | Out-Null
}

function Write-LogWarn($Message) {
    $msg = "[TRM-DRIVE-SYNC] [WARN] $Message"
    Write-Host $msg -ForegroundColor Yellow
    $msg | Tee-Object -FilePath $LogFile -Append | Out-Null
}

function Write-LogError($Message) {
    $msg = "[TRM-DRIVE-SYNC] [ERROR] $Message"
    Write-Host $msg -ForegroundColor Red
    $msg | Tee-Object -FilePath $LogFile -Append | Out-Null
}

Write-LogInfo "Starting TRM Google Drive Transport Sync..."
Write-LogInfo "Repo Root: $RepoRoot"
Set-Location $RepoRoot

$ExitCode = 0

try {
    # 1. Ingest mobile action cards and sync receipts to mobile-outbox (Live Action Receipts)
    if (-not $env:GEMINI_API_KEY) {
        $env:GEMINI_API_KEY = [System.Environment]::GetEnvironmentVariable('GEMINI_API_KEY', 'User')
    }
    if (-not $env:GEMINI_API_KEY) {
        $geminiEnvPath = Join-Path $env:USERPROFILE '.gemini\.env'
        if (Test-Path $geminiEnvPath) {
            $keyLine = Get-Content $geminiEnvPath | Where-Object { $_ -match '^GEMINI_API_KEY=' } | Select-Object -First 1
            if ($keyLine) {
                $env:GEMINI_API_KEY = ($keyLine -replace '^GEMINI_API_KEY=', '').Trim().Trim('"', "'")
            }
        }
    }
    $devRoot = (Resolve-Path "$RepoRoot\..").Path
    $watcherScript = Join-Path $devRoot "toolforge\scripts\trm-ingress-watcher.mjs"
    if (Test-Path $watcherScript) {
        Write-LogInfo "Running TRM Action Card Ingress and Receipt Sync..."
        & node $watcherScript --once --decision-gate 2>&1 | Tee-Object -FilePath $LogFile -Append | Out-Null
        if ($LASTEXITCODE -ne 0) {
            Write-LogWarn "TRM Ingress Watcher exited with code $LASTEXITCODE"
        } else {
            Write-LogInfo "TRM Ingress Watcher completed successfully."
        }
    } else {
        Write-LogWarn "TRM Ingress Watcher not found at $watcherScript"
    }

    # 2. Ingest completed findings from Google Drive
    Write-LogInfo "Running TRM Drive Findings Ingestion..."
    $ingestArgs = @("scripts/trm-ingest-drive.mjs")
    if ($Commit) {
        $ingestArgs += "--commit"
    }

    & node $ingestArgs 2>&1 | Tee-Object -FilePath $LogFile -Append | Out-Null
    if ($LASTEXITCODE -ne 0) {
        Write-LogError "TRM Drive Ingestion failed with exit code $LASTEXITCODE"
        $ExitCode = $LASTEXITCODE
    } else {
        Write-LogInfo "TRM Drive Ingestion completed successfully."
    }

    # 3. Refresh / top-up actionable gaps on Google Drive (only when explicitly requested)
    if ($Export) {
        Write-LogInfo "Exporting priority actionable gaps to Google Drive..."
        & node scripts/trm-export-gaps.mjs 2>&1 | Tee-Object -FilePath $LogFile -Append | Out-Null
        if ($LASTEXITCODE -ne 0) {
            Write-LogWarn "TRM Gap Export exited with code $LASTEXITCODE"
        } else {
            Write-LogInfo "TRM Gap Export completed successfully."
        }
    }
} catch {
    Write-LogError "TRM Drive Sync encountered an unhandled error: $_"
    $ExitCode = 1
}

$EndTime = Get-Date
$Duration = ($EndTime - $StartTime).TotalSeconds
Write-LogInfo ("TRM Drive Sync Finished (Duration: {0:F2}s, Exit Code: {1})" -f $Duration, $ExitCode)

exit $ExitCode
