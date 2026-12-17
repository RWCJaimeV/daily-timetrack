# Daily TimeTrack - turns OFF the Windows sign-in/unlock check-in.
$taskName = 'Daily TimeTrack check-in'
if (Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue) {
  Unregister-ScheduledTask -TaskName $taskName -Confirm:$false
  Write-Host "  Reminder task removed."
} else {
  Write-Host "  No reminder task was found. Nothing to remove."
}
