#include <windows.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
static char out[60000];
static void swap(const char *old, const char *new) {
  char *at; size_t a = strlen(old), b = strlen(new);
  while ((at = strstr(out, old))) { memmove(at + b, at + a, strlen(at + a) + 1); memcpy(at, new, b); }
}
int main(void) {
  char *p = GetCommandLineA();
  if (*p == '"') p = strchr(p + 1, '"') + 1; else while (*p && *p != ' ') p++;
  snprintf(out, sizeof out, "\"%s\"%s", getenv("REALCC"), p);
  if (getenv("STATIC_RUNTIME")) { swap("-lmsvcrt", "-llibcmt -lucrt"); swap("-lvcruntime", "-llibvcruntime"); swap("NODEFAULTLIB:libcmt", "NODEFAULTLIB:libucrt"); }
  FILE *f = fopen(getenv("CCLOG"), "a"); if (f) { fprintf(f, "%s\n", out); fclose(f); }
  STARTUPINFOA si = { sizeof si }; PROCESS_INFORMATION pi; DWORD code = 1;
  si.dwFlags = STARTF_USESTDHANDLES; si.hStdInput = GetStdHandle(STD_INPUT_HANDLE); si.hStdOutput = GetStdHandle(STD_OUTPUT_HANDLE); si.hStdError = GetStdHandle(STD_ERROR_HANDLE);
  if (!CreateProcessA(NULL, out, NULL, NULL, TRUE, 0, NULL, NULL, &si, &pi)) return 127;
  WaitForSingleObject(pi.hProcess, INFINITE); GetExitCodeProcess(pi.hProcess, &code); return (int)code;
}
