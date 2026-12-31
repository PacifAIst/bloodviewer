# Copyright (C) 2026 Manuel Herrador Muñoz
# SPDX-License-Identifier: AGPL-3.0-only
#
# Installs the package as the Store would, opens the program like the page does, and removes everything again.
#     test.ps1 -Program bloodviewer.exe
# Only for computers that are thrown away afterwards: it makes this one trust a certificate.
param([Parameter(Mandatory)][string]$Program)
$ErrorActionPreference = "Stop"
$package = Join-Path ([IO.Path]::GetTempPath()) "BloodViewer-test.msix"
& "$PSScriptRoot\pack.ps1" -Program $Program -Out $package
$subject = "CN=BloodViewer Test"
$certificate = New-SelfSignedCertificate -Type Custom -Subject $subject -KeyUsage DigitalSignature -CertStoreLocation Cert:\CurrentUser\My `
    -TextExtension @("2.5.29.37={text}1.3.6.1.5.5.7.3.3", "2.5.29.19={text}")
Export-Certificate -Cert $certificate -FilePath "$package.cer" | Out-Null
Import-Certificate -FilePath "$package.cer" -CertStoreLocation Cert:\LocalMachine\TrustedPeople | Out-Null
$kit = (Get-ChildItem "${env:ProgramFiles(x86)}\Windows Kits\10\bin\10.*\x64\signtool.exe" | Sort-Object { [version]$_.Directory.Parent.Name } | Select-Object -Last 1).FullName
& $kit sign /q /fd SHA256 /sha1 $certificate.Thumbprint $package
if ($LASTEXITCODE) { throw "signtool has failed" }
if ($PSVersionTable.PSVersion.Major -gt 5) { Import-Module Appx -UseWindowsPowerShell -WarningAction Ignore }
Add-AppxPackage $package
$installed = Get-AppxPackage "PacifAIst.BloodViewer.Test"
"Installed: $($installed.PackageFullName)"
$listens = { Get-NetTCPConnection -LocalPort 47816 -State Listen -ErrorAction Ignore }
try {
    Start-Process "bloodviewer:open"
    for ($i = 0; $i -lt 60 -and -not (& $listens); $i++) { Start-Sleep -Milliseconds 250 }
    $line = & $listens
    if (-not $line) { throw "a click on the page would not have opened the program" }
    if ($line.LocalAddress -ne "127.0.0.1") { throw "it listens at $($line.LocalAddress)" }
    $running = Get-Process -Id $line.OwningProcess
    "Opened by its address, from $($running.Path)"
    if ($running.Path -notlike "*\WindowsApps\*") { throw "that was another copy" }
    Stop-Process $running
} finally {
    Remove-AppxPackage $installed.PackageFullName
}
if (Get-AppxPackage "PacifAIst.BloodViewer.Test") { throw "something is left" }
"Removed, and nothing is left"
