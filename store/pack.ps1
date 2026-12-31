# Copyright (C) 2026 Manuel Herrador Muñoz
# SPDX-License-Identifier: AGPL-3.0-only
#
# Puts the program into a package for the Microsoft Store.
#     pack.ps1 -Program bloodviewer.exe -Out BloodViewer.msix [-Name ... -Publisher ... -PublisherName ...]
# The three names come from Partner Center. Without them, the package is only good for tests.
param(
    [Parameter(Mandatory)][string]$Program,
    [Parameter(Mandatory)][string]$Out,
    [string]$Name = "PacifAIst.BloodViewer.Test",
    [string]$Publisher = "CN=BloodViewer Test",
    [string]$PublisherName = "BloodViewer Test"
)
$ErrorActionPreference = "Stop"
$kit = Get-ChildItem "${env:ProgramFiles(x86)}\Windows Kits\10\bin\10.*\x64\makeappx.exe" | Sort-Object { [version]$_.Directory.Parent.Name } | Select-Object -Last 1
$version = [regex]::Match((Get-Content -Raw "$PSScriptRoot\..\connector\package.blood"), 'version: "([\d.]+)"').Groups[1].Value
$folder = Join-Path ([IO.Path]::GetTempPath()) "bloodviewer-package"
Remove-Item -Recurse -Force $folder -ErrorAction Ignore
New-Item -ItemType Directory "$folder\Assets" | Out-Null
Copy-Item $Program "$folder\bloodviewer.exe"
Copy-Item "$PSScriptRoot\Assets\*.png" "$folder\Assets"
$manifest = Get-Content -Raw "$PSScriptRoot\AppxManifest.xml"
foreach ($pair in @{ NAME = $Name; PUBLISHER = $Publisher; PUBLISHER_NAME = $PublisherName; VERSION = "$version.0" }.GetEnumerator()) {
    $manifest = $manifest.Replace("{$($pair.Key)}", [Security.SecurityElement]::Escape($pair.Value))
}
[IO.File]::WriteAllText("$folder\AppxManifest.xml", $manifest)
# The list of the pictures in their different sizes.
Push-Location $folder
& "$($kit.Directory)\makepri.exe" createconfig /cf priconfig.xml /dq en-US /o | Out-Null
& "$($kit.Directory)\makepri.exe" new /pr . /cf priconfig.xml /mn AppxManifest.xml /of resources.pri /o | Out-Null
Pop-Location
if ($LASTEXITCODE) { throw "makepri has failed" }
Remove-Item "$folder\priconfig.xml"
& $kit.FullName pack /d $folder /p $Out /o | Out-Null
if ($LASTEXITCODE) { throw "makeappx has failed" }
Get-Item $Out | ForEach-Object { "$($_.Name): $([math]::Round($_.Length / 1KB)) KB" }
