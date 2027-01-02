#!/bin/sh
# Copyright (C) 2026 Manuel Herrador Muñoz
# SPDX-License-Identifier: AGPL-3.0-only
#
# Puts BloodViewer's small program on a Mac or a Linux computer, and opens it. It lets a helper click and type, and only
# after two yeses. Looking needs no program at all.
#     curl -fsSL https://bloodviewer.com/connect.sh | sh
#     curl -fsSL https://bloodviewer.com/connect.sh | sh -s -- --remove
#
# It needs no password, writes only into your own folder, starts nothing with the computer, and leaves nothing running:
# the program ends with the session.
set -eu

site=https://bloodviewer.com
# What these files must be, filled in when they are built. Blood builds the same source into the same bytes, so anybody
# can build them again and compare: github.com/PacifAIst/bloodviewer
linux_x64={LINUX_X64}
linux_arm64={LINUX_ARM64}
mac={MAC}

# English, Spanish, Chinese.
say() {
  case "${LC_ALL:-${LC_MESSAGES:-${LANG:-}}}" in
    es*) printf '%s\n' "$2" ;;
    zh*) printf '%s\n' "$3" ;;
    *) printf '%s\n' "$1" ;;
  esac
}
stop() {
  say "$@" >&2
  exit 1
}

fetch() { # name, its SHA-256, where to
  curl --proto '=https' --tlsv1.2 -fsSL -o "$3" "$site/get/$1" ||
    stop "The download didn't work. Please try again." "La descarga ha fallado. Inténtalo de nuevo." "下载失败，请重试。"
  if command -v sha256sum >/dev/null; then sum=$(sha256sum "$3"); else sum=$(shasum -a 256 "$3"); fi
  [ "${sum%% *}" = "$2" ] ||
    stop "The file isn't what it should be, so nothing was installed." "El archivo no es el que debería ser, así que no se ha instalado nada." "文件与预期不符，因此没有安装任何东西。"
}

on_mac() {
  app="$HOME/Applications/BloodViewer.app"
  if [ "$1" = --remove ]; then
    rm -rf "$app"
    tccutil reset Accessibility com.bloodviewer.connector >/dev/null 2>&1 || true
    return
  fi
  # A terminal made for Intel calls an Apple chip x86_64.
  [ "$(sysctl -n hw.optional.arm64 2>/dev/null)" = 1 ] ||
    stop "On a Mac, this needs an Apple chip (M1 or newer). Your helper can still look." "En Mac hace falta un chip de Apple (M1 o posterior). Quien te ayuda puede seguir mirando." "在 Mac 上需要苹果芯片（M1 或更新）。帮助你的人仍然可以看。"
  fetch bloodviewer-mac.zip "$mac" "$work/app.zip"
  ditto -x -k "$work/app.zip" "$work"
  oldest=$(/usr/libexec/PlistBuddy -c "Print LSMinimumSystemVersion" "$work/BloodViewer.app/Contents/Info.plist")
  [ "$(printf '%s\n' "$oldest" "$(sw_vers -productVersion)" | sort -V | head -n 1)" = "$oldest" ] ||
    stop "This needs macOS $oldest or newer. Your helper can still look." "Hace falta macOS $oldest o posterior. Quien te ayuda puede seguir mirando." "需要 macOS $oldest 或更新版本。帮助你的人仍然可以看。"
  mkdir -p "$HOME/Applications"
  rm -rf "$app"
  mv "$work/BloodViewer.app" "$app"
  open "$app"
}

on_linux() {
  program="$HOME/.local/bin/bloodviewer"
  shared="${XDG_DATA_HOME:-$HOME/.local/share}"
  entry="$shared/applications/bloodviewer.desktop"
  icon="$shared/icons/hicolor/scalable/apps/bloodviewer.svg"
  if [ "$1" = --remove ]; then
    rm -f "$program" "$entry" "$icon"
    return
  fi
  case "$(uname -m)" in
    x86_64 | amd64) fetch bloodviewer-linux-x64 "$linux_x64" "$work/bloodviewer" ;;
    aarch64 | arm64) fetch bloodviewer-linux-arm64 "$linux_arm64" "$work/bloodviewer" ;;
    *) stop "There is no program for this kind of computer. Your helper can still look." "No hay programa para este tipo de ordenador. Quien te ayuda puede seguir mirando." "没有适用于这种电脑的程序。帮助你的人仍然可以看。" ;;
  esac
  chmod 755 "$work/bloodviewer"
  missing=$(ldd "$work/bloodviewer" 2>&1 | grep -E 'not found|[Nn]ot a|[Nn]o such' || true)
  [ -z "$missing" ] ||
    stop "Your Linux lacks something that the program needs:
$missing" "A tu Linux le falta algo que el programa necesita:
$missing" "你的 Linux 缺少程序需要的组件：
$missing"
  mkdir -p "${program%/*}" "${entry%/*}" "${icon%/*}"
  mv -f "$work/bloodviewer" "$program"
  cat >"$icon" <<'END'
{ICON}
END
  cat >"$entry" <<END
[Desktop Entry]
Type=Application
Name=BloodViewer
Comment=Lets your helper click and type
Comment[es]=Permite que quien te ayuda haga clic y escriba
Comment[zh]=让帮助你的人点击和输入
Exec="$program"
Icon=bloodviewer
Categories=Network;RemoteAccess;
Terminal=false
END
  nohup "$program" >/dev/null 2>&1 </dev/null &
}

main() {
  [ "$(id -u)" != 0 ] ||
    stop "Please run this as yourself, not as the administrator." "Ejecútalo con tu usuario, no como administrador." "请用你自己的账户运行，不要用管理员身份。"
  umask 022
  work=$(mktemp -d)
  trap 'rm -rf "$work"' EXIT
  case "$(uname -s)" in
    Darwin) on_mac "${1:-}" ;;
    Linux) on_linux "${1:-}" ;;
    *) stop "This is for Mac and Linux." "Esto es para Mac y Linux." "这适用于 Mac 和 Linux。" ;;
  esac
  if [ "${1:-}" = --remove ]; then
    say "BloodViewer is gone from this computer." "BloodViewer ya no está en este ordenador." "BloodViewer 已从这台电脑移除。"
  else
    say "BloodViewer is open. Go back to the page. Next time, open it like any other program." "BloodViewer está abierto. Vuelve a la página. La próxima vez, ábrelo como cualquier otro programa." "BloodViewer 已打开。请回到网页。下次像打开其他程序一样打开它即可。"
  fi
}

# The last line, so that half a download does nothing.
main "$@"
