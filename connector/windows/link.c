// Copyright (C) 2027 Manuel Herrador Muñoz
// SPDX-License-Identifier: AGPL-3.0-only
//
// Blood links for Windows in such a way that the program needs VCRUNTIME140.dll. A new PC may not have that file, and
// Windows looks for it next to the program first, so a false one among the downloads would be inside of ours.
//
// This stands between Blood and the real clang. When the program is put together, it asks for the same runtime as a part
// of the program, and for a program that only takes files of Windows from the folder of Windows.
//     clang -O1 link.c -o somewhere/clang.exe
// with these for Blood: CLANG=the real one, BLOOD_CC=this one, BLOOD_WIN_DIRECT_LLD=0
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <windows.h>

// As long as a command can be on Windows.
static char command[32767];

static void replace(const char *old, const char *new) {
  size_t from = strlen(old), to = strlen(new);
  for (char *at = command; (at = strstr(at, old)); at += to) {
    memmove(at + to, at + from, strlen(at + from) + 1);
    memcpy(at, new, to);
  }
}

int main(void) {
  // Without our own name, and otherwise letter by letter, because every program reads the quotation marks in its own way.
  char *words = GetCommandLineA();
  words = *words == '"' ? strchr(words + 1, '"') + 1 : words + strcspn(words, " ");
  // Room for what gets longer below.
  if (strlen(words) > sizeof command - 1000) return 1;
  snprintf(command, sizeof command, "\"%s\"%s", getenv("CLANG"), words);
  if (strstr(command, "-lvcruntime")) {
    replace("-lmsvcrt", "-llibcmt -lucrt");
    replace("-lvcruntime", "-llibvcruntime");
    replace("NODEFAULTLIB:libcmt", "NODEFAULTLIB:libucrt");
    strcat(command, " -Wl,/DEPENDENTLOADFLAG:0x800");
  }

  STARTUPINFOA start = {sizeof start};
  start.dwFlags = STARTF_USESTDHANDLES;
  start.hStdInput = GetStdHandle(STD_INPUT_HANDLE);
  start.hStdOutput = GetStdHandle(STD_OUTPUT_HANDLE);
  start.hStdError = GetStdHandle(STD_ERROR_HANDLE);
  PROCESS_INFORMATION clang;
  DWORD code = 1;
  if (!CreateProcessA(NULL, command, NULL, NULL, TRUE, 0, NULL, NULL, &start, &clang)) return 1;
  WaitForSingleObject(clang.hProcess, INFINITE);
  GetExitCodeProcess(clang.hProcess, &code);
  return (int)code;
}
