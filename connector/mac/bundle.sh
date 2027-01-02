#!/bin/sh
# Copyright (C) 2026 Manuel Herrador Muñoz
# SPDX-License-Identifier: AGPL-3.0-only
#
# Puts the program into BloodViewer.app, so that it has a name, an icon, and its own line in the privacy settings.
#     bundle.sh path/to/bloodviewer folder
set -eu
here=$(cd "$(dirname "$0")" && pwd)
version=$(sed -n 's/^ *version: "\([0-9.]*\)".*/\1/p' "$here/../package.blood")
oldest=$(otool -l "$1" | awk '/LC_BUILD_VERSION/{found=1} found && $1=="minos"{print $2; exit}')
app="$2/BloodViewer.app"
rm -rf "$app"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"
cp "$1" "$app/Contents/MacOS/bloodviewer"
cp "$here/BloodViewer.icns" "$app/Contents/Resources/"
sed -e "s/{VERSION}/$version/g" -e "s/{OLDEST}/$oldest/" "$here/Info.plist" > "$app/Contents/Info.plist"
plutil -lint -s "$app/Contents/Info.plist"
# Signed by nobody in particular, which is the least that a Mac with an Apple chip wants to see. With "runtime", the system
# lets no other program put its own code into ours and use the mouse in our name.
codesign --force --options runtime --sign - --identifier com.bloodviewer.connector "$app"
codesign --verify --strict "$app"
echo "$app, for macOS $oldest and newer"
