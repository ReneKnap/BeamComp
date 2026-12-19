<#
.SYNOPSIS
  Assemble and deploy BeamComp into a BeamMP server's Resources/ layout.

.DESCRIPTION
  Stages the client mod (client/ + the shared envelope), zips it to
  Resources/Client/BeamComp.zip, and copies the server plugin (server/ + the
  shared envelope) to Resources/Server/BeamComp/. Idempotent: existing outputs
  are replaced on each run. The committed client/ and server/ trees are never
  modified -- all duplication happens in a staging directory and the target.

  LICENSE rides along in both halves, and README.md and COMMANDS.md in the server
  half, so a download carries its own terms, setup instructions and command list.

  The files the plugin and the operator write into the server folder (named
  grids, saved presets, custom tracks, the per-run records log, the car lists
  and the settings file) are copied to <Target>\BeamComp-Backup\<timestamp>\
  before the folder is wiped and put back afterwards, so a redeploy never resets
  them to the repo seeds. The put-back also runs when the wipe or the copy fails
  part way. A successful deploy deletes the backup; after a failed one it stays,
  and its path is printed.

  Before anything on the target changes, the server folder is renamed and
  renamed back. Windows refuses that while another program holds the folder or
  a file in it, and the deploy then stops with nothing deleted.

  A leftover beamcomp.records.json from the retired aggregate format (ADR-0050)
  is archived to <Target>\BeamComp-Archive\ -- deliberately a sibling of
  Resources\, which the wipe never touches -- and not restored.

.PARAMETER Target
  Path to the BeamMP server root (the folder that contains, or will contain, a
  Resources/ directory). Required -- no default. Example:
    .\scripts\deploy.ps1 -Target 'C:\BeamMP-Server'

.PARAMETER StagingDir
  Optional staging directory. Defaults to a unique temp folder, removed on exit.

.PARAMETER Clean
  Remove Resources/Client/BeamComp.zip before deploying. The server folder is
  wiped on every run anyway -- but only after the runtime data has been copied
  out, which is why -Clean must not delete it up front.

.EXAMPLE
  .\scripts\deploy.ps1 -Target 'C:\BeamMP-Server'
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [string]$Target,

    [string]$StagingDir,

    [switch]$Clean
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

function New-Dir([string]$Path) {
    if (-not (Test-Path -LiteralPath $Path)) {
        New-Item -ItemType Directory -Path $Path -Force | Out-Null
    }
}

# Zip a directory's contents with forward-slash entry separators.
# (PowerShell 5.1's Compress-Archive writes backslashes, which a strict mod
# loader may fail to split into directories -- BeamNG mods require '/'.)
function New-ModZip([string]$SourceDir, [string]$ZipPath) {
    Add-Type -AssemblyName System.IO.Compression | Out-Null            # ZipArchive, ZipArchiveMode
    Add-Type -AssemblyName System.IO.Compression.FileSystem | Out-Null # ZipFile, ZipFileExtensions
    if (Test-Path -LiteralPath $ZipPath) { Remove-Item -LiteralPath $ZipPath -Force }

    $base = (Resolve-Path -LiteralPath $SourceDir).Path.TrimEnd('\', '/')
    $zip = [System.IO.Compression.ZipFile]::Open($ZipPath, [System.IO.Compression.ZipArchiveMode]::Create)
    try {
        foreach ($file in Get-ChildItem -LiteralPath $SourceDir -Recurse -File) {
            $entryName = $file.FullName.Substring($base.Length + 1) -replace '\\', '/'
            [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $file.FullName, $entryName) | Out-Null
        }
    }
    finally {
        $zip.Dispose()
    }
}

# Remove-Item -Recurse deletes a folder's content first and fails only on the folder itself when another
# program holds it (a shell whose current folder it is, an Explorer window, an editor with a file open). By
# then the runtime data is gone from the folder. Windows refuses a rename for the same handles (measured: a
# process's current folder, and a file inside open in any share mode), and a rename changes nothing, so the
# folder is renamed and renamed back before anything on the target is touched.
function Assert-FolderNotHeld([string]$Path) {
    if (-not (Test-Path -LiteralPath $Path)) { return }
    $name      = Split-Path -Leaf $Path
    $probeName = "$name.deploy-check-" + [Guid]::NewGuid().ToString('N').Substring(0, 8)
    $probe     = Join-Path (Split-Path -Parent $Path) $probeName
    try {
        Rename-Item -LiteralPath $Path -NewName $probeName
    }
    catch {
        throw ("Deploy stopped before anything was changed: another program holds $Path or a file in it. " +
               "Close the shell, Explorer window or editor that has it open, then deploy again. " +
               "(Windows says: $($_.Exception.Message))")
    }
    # Back under its name within milliseconds, unless something grabbed the renamed folder in between (a
    # virus scanner, the search indexer). Retry for a few seconds before giving up.
    for ($attempt = 1; ; $attempt++) {
        try {
            Rename-Item -LiteralPath $probe -NewName $name
            return
        }
        catch {
            if ($attempt -ge 20) {
                throw ("Deploy stopped with nothing deleted, but the server folder could not be renamed back after " +
                       "the lock check. Rename $probe to $name by hand. ($($_.Exception.Message))")
            }
            Start-Sleep -Milliseconds 250
        }
    }
}

# Put every backed-up runtime file back into the server folder. It runs from a finally, so it never throws:
# a throw there would replace the error that brought the deploy there. Returns $false when a file could not
# be put back.
function Restore-RuntimeFiles([string]$BackupDir, [string]$ServerDir, $Files) {
    $allBack = $true
    foreach ($name in $Files.Keys) {
        $saved = Join-Path $BackupDir $name
        if (-not (Test-Path -LiteralPath $saved)) { continue }
        try {
            New-Dir $ServerDir
            Copy-Item -LiteralPath $saved -Destination (Join-Path $ServerDir $name) -Force
            Write-Host "  preserved existing $name ($($Files[$name]))"
        }
        catch {
            $allBack = $false
            Write-Host "  could not put back $name : $($_.Exception.Message)" -ForegroundColor Red
        }
    }
    return $allBack
}

# Repo root is the parent of this script's folder.
$repoRoot  = Split-Path -Parent $PSScriptRoot
$clientDir = Join-Path $repoRoot 'client'
$serverDir = Join-Path $repoRoot 'server'
$envelope  = Join-Path $repoRoot 'shared\envelope.lua'
# The license has to travel with the payload. BeamComp is MIT-licensed, and MIT's one condition is that
# the copyright notice and the license text go with every copy -- including the server folder an
# operator copies on its own. Both halves get a copy, and a missing file throws below rather than
# shipping a build without it.
$license   = Join-Path $repoRoot 'LICENSE'
$readme    = Join-Path $repoRoot 'README.md'
# The README links the command list, so the two travel together.
$commands  = Join-Path $repoRoot 'COMMANDS.md'

foreach ($p in @($clientDir, $serverDir, $envelope, $license, $readme, $commands)) {
    if (-not (Test-Path -LiteralPath $p)) { throw "Missing repo path: $p" }
}

# The files the plugin and the operator write into the server folder. None of them is source: each is copied
# out before the wipe and put back after it, so a redeploy never resets it to the repo seed. Both halves are
# guarded by Test-Path, so a fresh target simply gets the seed (or no file), and a seed removed from the repo
# never endangers a live server's file.
#
#   grids     named grids + per-race defaults the in-game editor writes. The repo ships a full set, which
#             therefore only ever reaches a fresh install.
#   runs      the append-only per-run records log (ADR-0050), and the ONLY copy of every best time and track
#             record there is: the aggregate is derived from it in RAM and never written back.
#   presets   named race-setup presets the panel writes (ADR-0037 amendment).
#   tracks    the custom tracks admins build in the track editor (ADR-0069). No seed; the plugin creates it.
#   carlists  the operator's hand-written car lists (ADR-0066). The plugin never writes it, but the repo ships
#             a comments-only template that would otherwise land over the operator's lists.
#   config    the operator's settings: admins, password, and what the panel writes back (ADR-0062). The repo
#             ships the commented template, which only a target without its own file receives.
#
# NOTE: the repo deliberately carries NO seed for beamcomp.runs.jsonl (ADR-0053). It used to ship an empty,
# tracked one, and since the server copy takes the whole server\ tree, EVERY deploy created the statistics
# file on the target, no matter what the plugin code did. Statistics are off by default, and "off" has to
# mean the file does not appear at all. Do not restore the seed: the plugin creates the log on demand via
# runlog.resolve_path once enableStatistics is turned on.
$runtimeFiles = [ordered]@{
    'beamcomp.grids.json'   = 'editor-authored grids kept'
    'beamcomp.runs.jsonl'   = 'per-run records history kept'
    'beamcomp.presets.json' = 'saved race-setup presets kept'
    'beamcomp.tracks.json'  = 'custom tracks kept'
    'beamcomp.carlists.ini' = 'hand-written car lists kept'
    'beamcomp.config.ini'   = 'admins, password and settings kept'
}

# Target Resources/ paths.
$resourcesDir = Join-Path $Target 'Resources'
$serverOut    = Join-Path $resourcesDir 'Server\BeamComp'
$clientOutDir = Join-Path $resourcesDir 'Client'
$clientZip    = Join-Path $clientOutDir 'BeamComp.zip'

# The backup sits beside Resources\, like BeamComp-Archive\, where the wipe never reaches and the operator
# can find it. A folder an earlier failed deploy left behind is never written into: it may hold the only copy
# of that server's data.
$backupRoot   = Join-Path $Target 'BeamComp-Backup'
$backupStamp  = Get-Date -Format 'yyyyMMdd-HHmmss'
$backupDir    = Join-Path $backupRoot $backupStamp
$suffix       = 2
while (Test-Path -LiteralPath $backupDir) {
    $backupDir = Join-Path $backupRoot "$backupStamp-$suffix"
    $suffix++
}
$restoreFailed = $false

# Staging (own a temp dir unless the caller supplied one).
$ownStaging = $false
if ([string]::IsNullOrWhiteSpace($StagingDir)) {
    $StagingDir = Join-Path ([System.IO.Path]::GetTempPath()) ("beamcomp_deploy_" + [Guid]::NewGuid().ToString('N'))
    $ownStaging = $true
}
$stageClient = Join-Path $StagingDir 'client'

try {
    # First, so a held folder stops the deploy before the client zip or anything else on the target changes.
    Assert-FolderNotHeld $serverOut

    # -Clean must NOT delete $serverOut here. The server folder is wiped further down anyway, but there
    # the wipe happens *after* the runtime data has been copied out; deleting it up front destroyed the
    # data the preserve step was about to save -- and the per-run records log (ADR-0050) is now the only
    # copy of every best time there is.
    if ($Clean) {
        if (Test-Path -LiteralPath $clientZip) { Remove-Item -LiteralPath $clientZip -Force }
    }

    # --- Stage and zip the client mod ---
    if (Test-Path -LiteralPath $stageClient) { Remove-Item -LiteralPath $stageClient -Recurse -Force }
    New-Dir $stageClient
    Copy-Item -Path (Join-Path $clientDir '*') -Destination $stageClient -Recurse -Force

    $geBeamcomp = Join-Path $stageClient 'lua\ge\extensions\beamcomp'
    New-Dir $geBeamcomp
    Copy-Item -LiteralPath $envelope -Destination (Join-Path $geBeamcomp 'envelope.lua') -Force

    # At the zip root, so every player who receives the mod receives the terms it comes under.
    Copy-Item -LiteralPath $license -Destination (Join-Path $stageClient 'LICENSE') -Force

    New-Dir $clientOutDir
    # Zip the staged contents so the archive root is the mod tree (lua/, ui/).
    New-ModZip -SourceDir $stageClient -ZipPath $clientZip

    # --- Deploy the server plugin ---
    # beamcomp.records.json is the retired aggregate format (ADR-0050 supersedes ADR-0027 section 1/2).
    # Nothing reads or writes it any more, so it must not be restored -- but it holds months of best
    # times, so archive it instead of letting the wipe take it. The archive goes OUTSIDE the deploy
    # target: everything under Resources\Server\BeamComp\ is wiped on every deploy. Timestamped, so a
    # second archive never overwrites the first.
    $legacyRecords = Join-Path $serverOut 'beamcomp.records.json'
    if (Test-Path -LiteralPath $legacyRecords) {
        $archiveDir = Join-Path $Target 'BeamComp-Archive'
        New-Dir $archiveDir
        $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
        $archived = Join-Path $archiveDir "beamcomp.records.$stamp.json"
        Copy-Item -LiteralPath $legacyRecords -Destination $archived -Force
        Write-Host "  archived legacy beamcomp.records.json -> $archived"
    }

    foreach ($name in $runtimeFiles.Keys) {
        $live = Join-Path $serverOut $name
        if (Test-Path -LiteralPath $live) {
            New-Dir $backupDir
            Copy-Item -LiteralPath $live -Destination (Join-Path $backupDir $name) -Force
        }
    }

    try {
        if (Test-Path -LiteralPath $serverOut) { Remove-Item -LiteralPath $serverOut -Recurse -Force }
        New-Dir $serverOut
        Copy-Item -Path (Join-Path $serverDir '*') -Destination $serverOut -Recurse -Force
        Copy-Item -LiteralPath $envelope -Destination (Join-Path $serverOut 'envelope.lua') -Force

        # The operator is the one who has to read both: the terms, and how to set the thing up.
        Copy-Item -LiteralPath $license -Destination (Join-Path $serverOut 'LICENSE') -Force
        Copy-Item -LiteralPath $readme -Destination (Join-Path $serverOut 'README.md') -Force
        Copy-Item -LiteralPath $commands -Destination (Join-Path $serverOut 'COMMANDS.md') -Force
    }
    finally {
        # Also after a failed wipe or copy, so the data never stays behind in the backup alone.
        $restoreFailed = -not (Restore-RuntimeFiles $backupDir $serverOut $runtimeFiles)
    }
    if ($restoreFailed) { throw "Not every runtime file could be put back into $serverOut." }

    if (Test-Path -LiteralPath $backupDir) { Remove-Item -LiteralPath $backupDir -Recurse -Force }
    if ((Test-Path -LiteralPath $backupRoot) -and -not (Get-ChildItem -LiteralPath $backupRoot -Force)) {
        Remove-Item -LiteralPath $backupRoot -Force
    }

    Write-Host "BeamComp deployed to: $resourcesDir"
    Write-Host "  client zip -> $clientZip"
    Write-Host "  server     -> $serverOut"
}
finally {
    if (Test-Path -LiteralPath $backupDir) {
        if ($restoreFailed) {
            Write-Host ("Deploy failed. The files that could not be put back are in $backupDir. Copy them into " +
                        "$serverOut before the next deploy, which keeps only what it finds there.") -ForegroundColor Red
        }
        else {
            Write-Host ("Deploy failed. The runtime files are in $serverOut, and a copy of them stays in " +
                        "$backupDir") -ForegroundColor Yellow
        }
    }
    if ($ownStaging -and (Test-Path -LiteralPath $StagingDir)) {
        Remove-Item -LiteralPath $StagingDir -Recurse -Force
    }
}
