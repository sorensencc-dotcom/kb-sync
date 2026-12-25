[CmdletBinding(SupportsShouldProcess)]
param()
$ErrorActionPreference = 'Stop'
if ((Get-TimeZone).Id -ne 'Eastern Standard Time') { throw 'Requires America/New_York local time' }
$pwsh = (Get-Command pwsh.exe).Source
$node = (Get-Command node.exe).Source
$scriptPath = (Resolve-Path "$PSScriptRoot\publish-immersive-briefing.mjs").Path
$logDir = 'C:\dev\logs'
if (-not (Test-Path $logDir)) { New-Item -ItemType Directory -Path $logDir -Force | Out-Null }
$settings = New-ScheduledTaskSettingsSet -Disable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Hours 2)
$principal = New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Limited
foreach ($slot in @(
    @{Name='Rewrite-Infographic'; Day='Monday'; Weeks=1; Args='--social-brand rewrite-labs --type infographic'}
    @{Name='Rewrite-Video'; Day='Thursday'; Weeks=1; Args='--social-brand rewrite-labs --type video'}
    @{Name='Charlie'; Day='Wednesday'; Weeks=2; Args='--social-brand cast-iron-charlie --type video --alternate'}
)) {
    $name = "NotebookSocial-$($slot.Name)"
    $slug = $name.ToLowerInvariant()
    $outLog = Join-Path $logDir "$slug.stdout.log"
    $errLog = Join-Path $logDir "$slug.stderr.log"
    $at = [datetime]::Today.AddHours(20)
    while ($at.DayOfWeek.ToString() -ne $slot.Day -or $at -le (Get-Date)) { $at = $at.AddDays(1) }
    $trigger = New-ScheduledTaskTrigger -Weekly -WeeksInterval $slot.Weeks -DaysOfWeek $slot.Day -At $at
    $cmd = "if (-not (Test-Path '$logDir')) { New-Item -ItemType Directory -Path '$logDir' -Force | Out-Null }; & '$node' '$scriptPath' $($slot.Args) --timeout-seconds 1200 1>> '$outLog' 2>> '$errLog'; exit `$LASTEXITCODE"
    $action = New-ScheduledTaskAction -Execute $pwsh -WorkingDirectory $PSScriptRoot -Argument ('-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -Command "{0}"' -f $cmd)
    if ($PSCmdlet.ShouldProcess($name,'Register disabled creation task')) {
        Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Force
    }
}
