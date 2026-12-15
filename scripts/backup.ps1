param(
  [string]$PostgresContainer = "maru-postgres",
  [int]$KeepDays = 14,
  [string]$ExternalBackupPath = ""
)

$ErrorActionPreference = "Stop"

$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$EnvFile = Join-Path $RepoRoot ".env"

function Load-DotEnv([string]$Path) {
  $map = @{}
  if (-not (Test-Path $Path)) { return $map }
  foreach ($line in Get-Content $Path) {
    $trimmed = $line.Trim()
    if (-not $trimmed -or $trimmed.StartsWith("#")) { continue }
    $idx = $trimmed.IndexOf("=")
    if ($idx -le 0) { continue }
    $k = $trimmed.Substring(0, $idx).Trim()
    $v = $trimmed.Substring($idx + 1).Trim()
    $map[$k] = $v
  }
  return $map
}

function Resolve-RepoPath([string]$RawPath, [string]$DefaultRel) {
  $p = if ($RawPath) { $RawPath } else { $DefaultRel }
  if ([System.IO.Path]::IsPathRooted($p)) { return $p }
  return [System.IO.Path]::GetFullPath((Join-Path $RepoRoot $p))
}

function Write-Utf8NoBom([string]$Path, [string]$Text) {
  $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
  [System.IO.File]::WriteAllText($Path, $Text, $utf8NoBom)
}

$envMap = Load-DotEnv $EnvFile
$pgUser = if ($envMap["POSTGRES_USER"]) { $envMap["POSTGRES_USER"] } else { "maru" }
$pgDb = if ($envMap["POSTGRES_DB"]) { $envMap["POSTGRES_DB"] } else { "maru" }
$mediaPath = Resolve-RepoPath $envMap["MEDIA_DATA_PATH"] "./data/media"
$backupDir = Resolve-RepoPath $envMap["BACKUP_LOCAL_DIR"] "./data/backups"
$rcloneRemote = $envMap["RCLONE_REMOTE"]

$dbBackupDir = Join-Path $backupDir "db"
New-Item -ItemType Directory -Force -Path $dbBackupDir | Out-Null
New-Item -ItemType Directory -Force -Path $mediaPath | Out-Null

$timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
$dumpFile = Join-Path $dbBackupDir "maru-$timestamp.dump"
$statusPath = Join-Path $mediaPath ".backup-status.json"

$remoteSynced = $false

try {
  Write-Host "[1/4] Dumping PostgreSQL from container '$PostgresContainer'..."
  cmd /c "docker exec $PostgresContainer pg_dump -U $pgUser -d $pgDb --format=custom --compress=6 > `"$dumpFile`""
  if ($LASTEXITCODE -ne 0) {
    throw "pg_dump failed with exit code $LASTEXITCODE"
  }

  $dumpSize = (Get-Item $dumpFile).Length
  if ($dumpSize -le 0) {
    throw "Generated dump file is empty: $dumpFile"
  }

  $originalsDir = Join-Path $mediaPath "originals"

  if ($ExternalBackupPath) {
    Write-Host "[2/4] Mirroring DB dumps and media originals to '$ExternalBackupPath'..."
    $extDb = Join-Path $ExternalBackupPath "db"
    $extOriginals = Join-Path $ExternalBackupPath "media\originals"
    New-Item -ItemType Directory -Force -Path $extDb, $extOriginals | Out-Null
    robocopy $dbBackupDir $extDb /MIR /R:2 /W:3 | Out-Null
    if (Test-Path $originalsDir) {
      robocopy $originalsDir $extOriginals /MIR /R:2 /W:3 | Out-Null
    }
  } else {
    Write-Host "[2/4] Skipping local external mirror (ExternalBackupPath not specified)."
  }

  if ($rcloneRemote) {
    $rcloneCmd = Get-Command rclone -ErrorAction SilentlyContinue
    if (-not $rcloneCmd) {
      throw "RCLONE_REMOTE is set ($rcloneRemote), but rclone is not installed."
    }

    Write-Host "[3/4] Syncing encrypted backup to rclone remote '$rcloneRemote'..."
    & rclone copy $dbBackupDir "$rcloneRemote/db" --transfers 2
    if ($LASTEXITCODE -ne 0) { throw "rclone db copy failed" }

    if (Test-Path $originalsDir) {
      & rclone sync $originalsDir "$rcloneRemote/media/originals" --transfers 4
      if ($LASTEXITCODE -ne 0) { throw "rclone media sync failed" }
    }
    $remoteSynced = $true
  } else {
    Write-Host "[3/4] RCLONE_REMOTE not set; skipping cloud encrypted sync."
  }

  Write-Host "[4/4] Pruning local DB dumps older than $KeepDays days..."
  $cutoff = (Get-Date).AddDays(-$KeepDays)
  Get-ChildItem -Path $dbBackupDir -Filter "maru-*.dump" |
    Where-Object { $_.LastWriteTime -lt $cutoff } |
    Remove-Item -Force

  $statusObj = @{
    lastBackupAt = (Get-Date).ToUniversalTime().ToString("o")
    status = "ok"
    dumpFile = (Split-Path $dumpFile -Leaf)
    dumpSizeBytes = $dumpSize
    remoteSynced = $remoteSynced
    message = "백업 완료"
  } | ConvertTo-Json -Depth 3

  Write-Utf8NoBom $statusPath $statusObj
  Write-Host "Backup completed successfully: $dumpFile ($dumpSize bytes)"
}
catch {
  $errMsg = $_.Exception.Message
  $failObj = @{
    lastBackupAt = (Get-Date).ToUniversalTime().ToString("o")
    status = "failed"
    remoteSynced = $remoteSynced
    message = $errMsg
  } | ConvertTo-Json -Depth 3

  Write-Utf8NoBom $statusPath $failObj
  Write-Error "Backup failed: $errMsg"
  exit 1
}

