# Daily TimeTrack - runs when you sign in or unlock Windows (via Task Scheduler).
# If the app is NOT already open, it opens it with ?checkin=1 so it asks
# "Start the clock?" or "Still working?". If the app IS open, it does nothing:
# the open app notices the unlock by itself (when "Unlock reminders" is On).

$ErrorActionPreference = 'SilentlyContinue'
$url = 'http://localhost:8765/?checkin=1'

# 1) Is a Daily TimeTrack window already open (Edge or Chrome)?
$open = Get-Process -Name msedge, chrome -ErrorAction SilentlyContinue |
  Where-Object { $_.MainWindowTitle -like '*Daily TimeTrack*' }
if ($open) { exit 0 }

# 2) Find Edge (preferred) or Chrome.
$candidates = @(
  "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
  "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe",
  "$env:LOCALAPPDATA\Microsoft\Edge\Application\msedge.exe",
  "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
  "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
  "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe"
)
$browser = $candidates | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1

# 3) Open it as an app window (same data as the installed app).
#    The app was saved on this PC when installed, so it opens even if the
#    "Start Daily TimeTrack" server window isn't running.
if ($browser) {
  Start-Process -FilePath $browser -ArgumentList "--app=$url"
} else {
  Start-Process $url
}
