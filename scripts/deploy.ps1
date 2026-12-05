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

  Runtime data the plugin writes into the server folder (named grids, saved
  presets, custom tracks, the per-run records log) is copied out before the folder is wiped and
  put back afterwards, so a redeploy never resets it to the empty repo seed. The
  operator's hand-written car lists (beamcomp.carlists.ini) are kept the same way.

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

# Target Resources/ paths.
$resourcesDir = Join-Path $Target 'Resources'
$serverOut    = Join-Path $resourcesDir 'Server\BeamComp'
$clientOutDir = Join-Path $resourcesDir 'Client'
$clientZip    = Join-Path $clientOutDir 'BeamComp.zip'

# Staging (own a temp dir unless the caller supplied one).
$ownStaging = $false
if ([string]::IsNullOrWhiteSpace($StagingDir)) {
    $StagingDir = Join-Path ([System.IO.Path]::GetTempPath()) ("beamcomp_deploy_" + [Guid]::NewGuid().ToString('N'))
    $ownStaging = $true
}
$stageClient = Join-Path $StagingDir 'client'

try {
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
    # beamcomp.grids.json is runtime data the in-game editor writes (named grids + per-race defaults),
    # not source. Preserve an existing one across the deploy (which otherwise wipes the folder and
    # restores the empty repo seed), so authored grids survive a redeploy. Copy the file out byte-for-byte
    # before the wipe and back after, rather than letting the repo seed overwrite it.
    $gridsTarget = Join-Path $serverOut 'beamcomp.grids.json'
    $gridsBackup = $null
    if (Test-Path -LiteralPath $gridsTarget) {
        $gridsBackup = Join-Path ([System.IO.Path]::GetTempPath()) ("beamcomp_grids_" + [Guid]::NewGuid().ToString('N') + ".json")
        Copy-Item -LiteralPath $gridsTarget -Destination $gridsBackup -Force
    }

    # beamcomp.runs.jsonl is the same class of runtime data: the append-only per-run records log the
    # plugin writes at each race end (ADR-0050), and the ONLY copy of every best time and track record
    # there is -- the aggregate is derived from it in RAM and never written back. Preserve it identically,
    # or a redeploy wipes the whole history.
    #
    # NOTE: the repo deliberately carries NO seed file for this any more (ADR-0053). It used to ship an
    # empty, tracked server\beamcomp.runs.jsonl, and since the server copy below takes the whole server\
    # tree, EVERY deploy created the statistics file on the target -- no matter what the plugin code did.
    # Statistics are off by default now, and "off" has to mean the file does not appear at all, so the
    # seed was deleted. Do not restore it: the plugin creates the log on demand via runlog.resolve_path
    # once enableStatistics is turned on.
    #
    # The preserve logic below needs no change for that and must not get one -- both halves are guarded by
    # Test-Path, so a live server's real history is still copied out before the wipe and restored after,
    # while a fresh target simply gets no file. That guard is what protects months of accumulated runs.
    $runsTarget = Join-Path $serverOut 'beamcomp.runs.jsonl'
    $runsBackup = $null
    if (Test-Path -LiteralPath $runsTarget) {
        $runsBackup = Join-Path ([System.IO.Path]::GetTempPath()) ("beamcomp_runs_" + [Guid]::NewGuid().ToString('N') + ".jsonl")
        Copy-Item -LiteralPath $runsTarget -Destination $runsBackup -Force
    }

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

    # beamcomp.presets.json is the same class of runtime data (named race-setup presets the panel writes,
    # ADR-0037 amendment). Preserve it identically, or a redeploy resets every saved preset to the empty
    # repo seed.
    $presetsTarget = Join-Path $serverOut 'beamcomp.presets.json'
    $presetsBackup = $null
    if (Test-Path -LiteralPath $presetsTarget) {
        $presetsBackup = Join-Path ([System.IO.Path]::GetTempPath()) ("beamcomp_presets_" + [Guid]::NewGuid().ToString('N') + ".json")
        Copy-Item -LiteralPath $presetsTarget -Destination $presetsBackup -Force
    }

    # beamcomp.tracks.json is the same class of runtime data: the custom tracks admins built in the track editor
    # (ADR-0069). Preserve it identically. The repo ships no seed for it, so a fresh target simply gets none and
    # the plugin creates the file on the first save.
    $tracksTarget = Join-Path $serverOut 'beamcomp.tracks.json'
    $tracksBackup = $null
    if (Test-Path -LiteralPath $tracksTarget) {
        $tracksBackup = Join-Path ([System.IO.Path]::GetTempPath()) ("beamcomp_tracks_" + [Guid]::NewGuid().ToString('N') + ".json")
        Copy-Item -LiteralPath $tracksTarget -Destination $tracksBackup -Force
    }

    # beamcomp.carlists.ini is the operator's own car lists (ADR-0066), written by hand on the server. Unlike
    # the three files above the plugin never writes it, but the repo ships a comments-only template of it, and
    # the server copy below would put that template over the operator's lists on every deploy. Preserve an
    # existing one identically; a fresh target gets the template.
    $carListsTarget = Join-Path $serverOut 'beamcomp.carlists.ini'
    $carListsBackup = $null
    if (Test-Path -LiteralPath $carListsTarget) {
        $carListsBackup = Join-Path ([System.IO.Path]::GetTempPath()) ("beamcomp_carlists_" + [Guid]::NewGuid().ToString('N') + ".ini")
        Copy-Item -LiteralPath $carListsTarget -Destination $carListsBackup -Force
    }

    if (Test-Path -LiteralPath $serverOut) { Remove-Item -LiteralPath $serverOut -Recurse -Force }
    New-Dir $serverOut
    Copy-Item -Path (Join-Path $serverDir '*') -Destination $serverOut -Recurse -Force
    Copy-Item -LiteralPath $envelope -Destination (Join-Path $serverOut 'envelope.lua') -Force

    # The operator is the one who has to read both: the terms, and how to set the thing up.
    Copy-Item -LiteralPath $license -Destination (Join-Path $serverOut 'LICENSE') -Force
    Copy-Item -LiteralPath $readme -Destination (Join-Path $serverOut 'README.md') -Force
    Copy-Item -LiteralPath $commands -Destination (Join-Path $serverOut 'COMMANDS.md') -Force

    if ($null -ne $gridsBackup) {
        Copy-Item -LiteralPath $gridsBackup -Destination $gridsTarget -Force
        Remove-Item -LiteralPath $gridsBackup -Force
        Write-Host "  preserved existing beamcomp.grids.json (editor-authored grids kept)"
    }

    if ($null -ne $runsBackup) {
        Copy-Item -LiteralPath $runsBackup -Destination $runsTarget -Force
        Remove-Item -LiteralPath $runsBackup -Force
        Write-Host "  preserved existing beamcomp.runs.jsonl (per-run records history kept)"
    }

    if ($null -ne $presetsBackup) {
        Copy-Item -LiteralPath $presetsBackup -Destination $presetsTarget -Force
        Remove-Item -LiteralPath $presetsBackup -Force
        Write-Host "  preserved existing beamcomp.presets.json (saved race-setup presets kept)"
    }

    if ($null -ne $tracksBackup) {
        Copy-Item -LiteralPath $tracksBackup -Destination $tracksTarget -Force
        Remove-Item -LiteralPath $tracksBackup -Force
        Write-Host "  preserved existing beamcomp.tracks.json (custom tracks kept)"
    }

    if ($null -ne $carListsBackup) {
        Copy-Item -LiteralPath $carListsBackup -Destination $carListsTarget -Force
        Remove-Item -LiteralPath $carListsBackup -Force
        Write-Host "  preserved existing beamcomp.carlists.ini (hand-written car lists kept)"
    }

    Write-Host "BeamComp deployed to: $resourcesDir"
    Write-Host "  client zip -> $clientZip"
    Write-Host "  server     -> $serverOut"
}
finally {
    if ($ownStaging -and (Test-Path -LiteralPath $StagingDir)) {
        Remove-Item -LiteralPath $StagingDir -Recurse -Force
    }
}
