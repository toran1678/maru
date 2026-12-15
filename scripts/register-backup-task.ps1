param(
  [string]$TaskName = "MaruDailyBackup",
  [string]$Time = "03:00",
  [string]$ExternalBackupPath = ""
)

$ErrorActionPreference = "Stop"

$BackupScript = (Resolve-Path (Join-Path $PSScriptRoot "backup.ps1")).Path
$Args = "-NoProfile -NonInteractive -ExecutionPolicy Bypass -File `"$BackupScript`""
if ($ExternalBackupPath) {
  $Args += " -ExternalBackupPath `"$ExternalBackupPath`""
}

$Action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument $Args
$Trigger = New-ScheduledTaskTrigger -Daily -At $Time
$Settings = New-ScheduledTaskSettingsSet `
  -AllowStartIfOnBatteries `
  -DontStopIfGoingOnBatteries `
  -StartWhenAvailable

Register-ScheduledTask `
  -TaskName $TaskName `
  -Action $Action `
  -Trigger $Trigger `
  -Settings $Settings `
  -Description "Maru 가족 커뮤니티 DB 및 원본 미디어 일일 자동 백업" `
  -Force | Out-Null

Write-Host "Registered scheduled task '$TaskName' daily at $Time."
Write-Host "Test run: Start-ScheduledTask -TaskName $TaskName"

