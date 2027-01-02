#!/bin/sh
# Copyright (C) 2026 Manuel Herrador Muñoz
# SPDX-License-Identifier: AGPL-3.0-only
#
# Puts the programs for Mac and Linux into the finished page, and what they must be into connect.sh.
#     publish.sh folder/with/the/programs dist
set -eu
mkdir -p "$2/get"
for name in bloodviewer-linux-x64 bloodviewer-linux-arm64 bloodviewer-mac.zip; do
  cp "$1/$name" "$2/get/$name"
  chmod 644 "$2/get/$name"
done
sum() { sha256sum "$2/get/$1" | cut -d ' ' -f 1; }
LINUX_X64=$(sum bloodviewer-linux-x64 "$2") LINUX_ARM64=$(sum bloodviewer-linux-arm64 "$2") MAC=$(sum bloodviewer-mac.zip "$2")
sed -i -e "s/{LINUX_X64}/$LINUX_X64/" -e "s/{LINUX_ARM64}/$LINUX_ARM64/" -e "s/{MAC}/$MAC/" \
  -e "/^{ICON}$/{r $2/icon.svg
d
}" "$2/connect.sh"
if grep -n '{[A-Z_0-9]*}' "$2/connect.sh"; then echo "something wasn't filled in"; exit 1; fi
sh -n "$2/connect.sh"
grep -E '^(linux_x64|linux_arm64|mac)=' "$2/connect.sh"
