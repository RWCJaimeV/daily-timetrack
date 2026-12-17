# Daily TimeTrack - turns ON the Windows sign-in/unlock check-in.
# Creates a Task Scheduler task for the current user only. No admin rights needed.

$ErrorActionPreference = 'Stop'
$taskName = 'Daily TimeTrack check-in'
$script = Join-Path $PSScriptRoot 'checkin.ps1'
$user = "$env:USERDOMAIN\$env:USERNAME"

try {
  # Trigger 1: when you sign in.
  $logon = New-ScheduledTaskTrigger -AtLogOn -User $user
  $logon.Delay = 'PT15S'   # give Windows a moment to finish starting

  # Trigger 2: when you unlock the PC (Task Scheduler "On workstation unlock").
  $class = Get-CimClass -Namespace 'ROOT\Microsoft\Windows\TaskScheduler' -ClassName 'MSFT_TaskSessionStateChangeTrigger'
  $unlock = New-CimInstance -CimClass $class -ClientOnly -Property @{ StateChange = 8; UserId = $user }  # 8 = unlock

  # Run PowerShell without showing a window ("conhost --headless").
  $action = New-ScheduledTaskAction -Execute 'conhost.exe' `
    -Argument "--headless powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$script`""

  $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
    -ExecutionTimeLimit (New-TimeSpan -Minutes 2) -MultipleInstances IgnoreNew
  $principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited

  Register-ScheduledTask -TaskName $taskName -Trigger @($logon, $unlock) -Action $action `
    -Settings $settings -Principal $principal -Description 'Opens Daily TimeTrack to ask "Start the clock?" or "Still working?"' -Force | Out-Null

  Write-Host ""
  Write-Host "  Done. Windows will now ask you about Daily TimeTrack when you sign in or unlock."
  Write-Host "  To turn this off, run 'Turn off PC reminders.bat'."
  Write-Host ""
} catch {
  Write-Host ""
  Write-Host "  Could not create the reminder task:" -ForegroundColor Red
  Write-Host "  $($_.Exception.Message)"
  Write-Host "  You can still use the in-app 'Turn on unlock reminders' option."
  Write-Host ""
  exit 1
}
