# Build StonewardHolds-1.5.0.mcaddon as a real PK zip.
# Windows tar treats .mcaddon as a tar archive. Minecraft rejects that.
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$out = Join-Path $root "StonewardHolds-1.5.0.mcaddon"
$py = Join-Path $PSScriptRoot "pack_mcaddon.py"
python $py $out
if (-not $?) { exit 1 }
Write-Output $out
