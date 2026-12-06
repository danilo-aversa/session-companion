# Optional, deliberate Windows administrator action. No service, public-profile or router rule.
param([switch]$Remove)
$ErrorActionPreference="Stop"
$user=[Security.Principal.WindowsIdentity]::GetCurrent()
$principal=New-Object Security.Principal.WindowsPrincipal($user)
if (!$principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {throw "Run explicitly as administrator under the same Windows account."}
$name="SessionCompanionHost-"+$user.User.Value
if ($Remove) {Get-NetFirewallRule -Name $name -ErrorAction SilentlyContinue | Remove-NetFirewallRule; exit}
$exe=Join-Path $env:LOCALAPPDATA "SessionCompanionHost\SessionCompanionHost.exe"
if (!(Test-Path -LiteralPath $exe -PathType Leaf)) {throw "Install Host first."}
Get-NetFirewallRule -Name $name -ErrorAction SilentlyContinue | Remove-NetFirewallRule
New-NetFirewallRule -Name $name -DisplayName "Session Companion Host (private LAN)" -Direction Inbound -Action Allow -Profile Private -Protocol TCP -LocalPort 4185 -RemoteAddress LocalSubnet -Program $exe | Out-Null
Write-Host "Private-profile local-subnet pairing rule installed. No public-profile rule created."
