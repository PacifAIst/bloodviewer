#!/bin/sh
# Copyright (C) 2026 Manuel Herrador Muñoz
# SPDX-License-Identifier: AGPL-3.0-only
#
# Does what somebody does who pastes the line of the page, with the finished page in the folder that is given:
#     connect.sh dist
# Only for computers that are thrown away afterwards. SITE=https://bloodviewer.com tries the real address instead.
set -eu
must() { if eval "$2"; then echo "✅ $1"; else echo "❌ $1"; exit 1; fi; }
if [ "$(uname -s)" = Darwin ]; then
  program="$HOME/Applications/BloodViewer.app"
  running() { lsof -nP -iTCP:47816 -sTCP:LISTEN 2>/dev/null | grep -q 127.0.0.1:47816; }
else
  program="$HOME/.local/bin/bloodviewer"
  running() { ss -ltn | grep -q 127.0.0.1:47816; }
fi
opened() { for _ in 1 2 3 4 5 6 7 8 9 10; do if running; then return 0; fi; sleep 1; done; return 1; }
end() { pkill -x bloodviewer || true; sleep 1; }

if [ -n "${SITE:-}" ]; then
  line() { curl -fsSL "$SITE/connect.sh" | sh -s -- "$@"; }
else
  copy=$(mktemp -d)
  cp -R "$1/." "$copy"
  python3 -m http.server 8123 --bind 127.0.0.1 --directory "$copy" >/dev/null 2>&1 &
  server=$!
  trap 'kill $server' EXIT
  sleep 1
  line() { curl -fsSL http://127.0.0.1:8123/connect.sh | sed -e 's#^site=.*#site=http://127.0.0.1:8123#' -e "s/'=https'/'=http'/" | sh -s -- "$@"; }
fi

must "Nothing is there before" '[ ! -e "$program" ]'
line
must "One line installs it" '[ -e "$program" ]'
must "And opens it, for this computer only" opened
end
LC_ALL=es_ES.UTF-8 line | tee said.txt
must "Once more is fine, and it speaks Spanish" 'opened && grep -q "Vuelve a la página" said.txt'
end
if [ "$(uname -s)" = Linux ]; then
  must "It is in the menu" 'desktop-file-validate "$HOME/.local/share/applications/bloodviewer.desktop"'
else
  must "The signature holds" 'codesign --verify --strict "$program"'
fi
line --remove
must "And it goes again" '[ ! -e "$program" ] && [ ! -e "$HOME/.local/share/applications/bloodviewer.desktop" ]'

if [ -z "${SITE:-}" ]; then
  for file in "$copy"/get/*; do printf x >>"$file"; done
  must "A file that isn't the right one is refused" '! line && [ ! -e "$program" ] && ! running'
  # Cut off anywhere, the line does nothing.
  lines=$(wc -l <"$copy/connect.sh")
  head -n $((lines - 1)) "$copy/connect.sh" >"$copy/half" && mv "$copy/half" "$copy/connect.sh"
  must "Half of the script does nothing" 'line && [ ! -e "$program" ]'
fi
rm -f said.txt
