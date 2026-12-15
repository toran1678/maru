param(
  [Parameter(Mandatory = $true)]
  [string]$DumpFile,
  [string]$PostgresContainer = "maru-postgres",
  [string]$ApiContainer = "maru-api",
  [string]$RestoreMediaFrom = "",
  [switch]$Force
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path $DumpFile)) {
  Write-Error "Dump file not found: $DumpFile"
  exit 1
}

$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$EnvFile = Join-Path $RepoRoot ".env"

$envMap = @{}
if (Test-Path $EnvFile) {
  foreach ($line in Get-Content $EnvFile) {
    $trimmed = $line.Trim()
    if (-not $trimmed -or $trimmed.StartsWith("#")) { continue }
    $idx = $trimmed.IndexOf("=")
    if ($idx -le 0) { continue }
    $envMap[$trimmed.Substring(0, $idx).Trim()] = $trimmed.Substring($idx + 1).Trim()
  }
}

$pgUser = if ($envMap["POSTGRES_USER"]) { $envMap["POSTGRES_USER"] } else { "maru" }
$pgDb = if ($envMap["POSTGRES_DB"]) { $envMap["POSTGRES_DB"] } else { "maru" }
$mediaRaw = if ($envMap["MEDIA_DATA_PATH"]) { $envMap["MEDIA_DATA_PATH"] } else { "./data/media" }
$mediaPath = if ([System.IO.Path]::IsPathRooted($mediaRaw)) { $mediaRaw } else { [System.IO.Path]::GetFullPath((Join-Path $RepoRoot $mediaRaw)) }

if (-not $Force) {
  $confirm = Read-Host "WARNING: This overwrites database '$pgDb' in '$PostgresContainer'. Type YES to continue"
  if ($confirm -ne "YES") {
    Write-Host "Restore cancelled."
    exit 0
  }
}

$apiWasRunning = $false
try {
  $running = docker ps --filter "name=^/$ApiContainer$" --format "{{.Names}}"
  if ($running -eq $ApiContainer) {
    $apiWasRunning = $true
    Write-Host "[1/3] Stopping '$ApiContainer' during restore..."
    docker stop $ApiContainer | Out-Null
  }

  Write-Host "[2/3] Restoring PostgreSQL from '$DumpFile'..."
  cmd /c "docker exec -i $PostgresContainer pg_restore -U $pgUser -d $pgDb --clean --if-exists --no-owner < `"$DumpFile`""
  if ($LASTEXITCODE -ne 0) {
    Write-Warning "pg_restore returned exit code $LASTEXITCODE (some non-fatal object warnings may occur on clean restore)."
  }

  if ($RestoreMediaFrom) {
    $originalsDest = Join-Path $mediaPath "originals"
    New-Item -ItemType Directory -Force -Path $originalsDest | Out-Null
    Write-Host "[3/3] Restoring media originals from '$RestoreMediaFrom'..."
    if ($RestoreMediaFrom -match "^[a-zA-Z0-9_-]+:") {
      & rclone sync $RestoreMediaFrom $originalsDest --transfers 4
      if ($LASTEXITCODE -ne 0) { throw "rclone restore failed" }
    } elseif (Test-Path $RestoreMediaFrom) {
      robocopy $RestoreMediaFrom $originalsDest /E /R:2 /W:3 | Out-Null
    } else {
      throw "RestoreMediaFrom path or rclone remote not found: $RestoreMediaFrom"
    }
  } else {
    Write-Host "[3/3] Skipping media restore (RestoreMediaFrom not specified)."
  }
}
finally {
  if ($apiWasRunning) {
    Write-Host "Restarting '$ApiContainer'..."
    docker start $ApiContainer | Out-Null
  }
}

Write-Host "Restore finished."

