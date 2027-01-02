# Copyright (C) 2027 Manuel Herrador Muñoz
# SPDX-License-Identifier: AGPL-3.0-only
#
# Somebody has put false parts of Windows next to the program, as it happens in a folder of downloads. Each of them would
# say that it was loaded. None may say so, and the program has to work all the same.
param([string]$Program)
$ErrorActionPreference = "Stop"
$folder = New-Item -ItemType Directory "$env:RUNNER_TEMP\planted"
Copy-Item $Program "$folder\program.exe"
Set-Content "$folder\false.c" @'
#include <windows.h>
BOOL WINAPI DllMain(HINSTANCE me, DWORD why, LPVOID unused) {
  wchar_t name[1000];
  if (why == DLL_PROCESS_ATTACH && GetModuleFileNameW(me, name, 900)) {
    lstrcatW(name, L".loaded");
    CloseHandle(CreateFileW(name, GENERIC_WRITE, 0, 0, CREATE_ALWAYS, 0, 0));
  }
  return TRUE;
}
'@
clang -O1 -shared "$folder\false.c" -o "$folder\false.dll"
if ($LASTEXITCODE) { exit $LASTEXITCODE }
# Every name that Windows knows, and some that it may not have.
$names = (Get-ChildItem C:\Windows\System32\*.dll).Name + "vcruntime140.dll", "vcruntime140_1.dll", "msvcp140.dll", "ucrtbase.dll" | Sort-Object -Unique
foreach ($name in $names) { New-Item -ItemType HardLink "$folder\$name" -Target "$folder\false.dll" | Out-Null }

# First a program that does need such a file, or this would prove nothing.
Set-Content "$folder\needs.c" '#include <windows.h>
int main(void) { return LoadLibraryW(L"version.dll") == 0; }'
clang -O1 "$folder\needs.c" -o "$folder\needs.exe"
& "$folder\needs.exe"
$found = @(Get-ChildItem "$folder\*.loaded").Name
if ($found -notcontains "version.dll.loaded") { throw "the false parts don't work, so this proves nothing" }
Remove-Item "$folder\*.loaded"

$running = Start-Process "$folder\program.exe" -PassThru
# After three seconds, it shows its window, and with that it needs more parts of Windows.
Start-Sleep 5
$page = [Net.WebSockets.ClientWebSocket]::new()
$page.Options.SetRequestHeader("Origin", "https://bloodviewer.com")
$page.ConnectAsync("ws://127.0.0.1:47816/3", [Threading.CancellationToken]::None).Wait()
$answer = [byte[]]::new(200)
$said = $page.ReceiveAsync([ArraySegment[byte]]::new($answer), [Threading.CancellationToken]::None).Wait(5000)
$loaded = @(Get-ChildItem "$folder\*.loaded").Name
Stop-Process $running
$running.WaitForExit()
Remove-Item -Recurse -Force $folder
if ($loaded) { throw "it has loaded $loaded" }
if (-not $said -or $answer[0] -ne 1) { throw "it doesn't work" }
"None of $($names.Count) false parts of Windows next to the program was loaded, and it works"
