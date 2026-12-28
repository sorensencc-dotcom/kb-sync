# ==============================================================================
# KB Sync Weekly Wiki Automation Task Wrapper
# Runs weekly wiki frontmatter backfill, staging validation, and log rotation
# ==============================================================================
[CmdletBinding()]
param()

$ErrorActionPreference = "Stop"
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Definition
$RepoRoot = (Resolve-Path "$ScriptDir\..").Path

function Write-LogInfo($Message) {
    Write-Host "[KB-WIKI-WEEKLY] [INFO] $Message" -ForegroundColor Green
}

function Write-LogError($Message) {
    Write-Host "[KB-WIKI-WEEKLY] [ERROR] $Message" -ForegroundColor Red
}

try {
    Set-Location $RepoRoot
    Write-LogInfo "Starting KB Sync Weekly Wiki Automation Pipeline..."

    $ExitCode = 0

    # Step 1: Validate Staging Docs
    Write-LogInfo "Step 1/2: Validating staging documentation..."
    npm run wiki:validate-staging
    if ($LASTEXITCODE -ne 0) {
        Write-LogError "wiki:validate-staging failed with exit code $LASTEXITCODE"
        $ExitCode = $LASTEXITCODE
    }

    # Step 2: Cleanup Staging Archives
    Write-LogInfo "Step 2/2: Cleaning up staging archives..."
    npm run wiki:cleanup-archives
    if ($LASTEXITCODE -ne 0) {
        Write-LogError "wiki:cleanup-archives failed with exit code $LASTEXITCODE"
        $ExitCode = $LASTEXITCODE
    }

    if ($ExitCode -ne 0) {
        Write-LogError "Weekly Wiki Automation Pipeline completed with failures (exit code $ExitCode)."
        exit $ExitCode
    }
} catch {
    Write-LogError "Unhandled failure: $($_.Exception.Message)"
    exit 1
}

Write-LogInfo "Weekly Wiki Automation Pipeline Completed Successfully!"
exit 0
