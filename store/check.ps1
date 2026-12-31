# Copyright (C) 2026 Manuel Herrador Muñoz
# SPDX-License-Identifier: AGPL-3.0-only
#
# Runs the Windows App Certification Kit, which looks for the things that the testers of the Store look for.
param([Parameter(Mandatory)][string]$Package)
$ErrorActionPreference = "Stop"
$tool = "${env:ProgramFiles(x86)}\Windows Kits\10\App Certification Kit\appcert.exe"
$report = Join-Path ([IO.Path]::GetTempPath()) "report.xml"
& $tool reset | Out-Null
Remove-Item $report -ErrorAction Ignore
& $tool test -appxpackagepath $Package -reportoutputpath $report | Out-Null
[xml]$all = Get-Content -Raw $report
"Result: $($all.REPORT.OVERALL_RESULT)"
$bad = 0
foreach ($test in $all.SelectNodes("//TEST")) {
    $result = $test.RESULT.InnerText.Trim()
    if ($result -eq "PASS") { continue }
    "${result}: $($test.NAME) (optional: $($test.OPTIONAL))"
    foreach ($message in $test.SelectNodes(".//MESSAGE")) { "    $($message.TEXT)" }
    if ($result -eq "FAIL" -and $test.OPTIONAL -ne "TRUE") { $bad++ }
}
if ($bad) { throw "$bad tests have failed" }
