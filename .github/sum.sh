#!/bin/sh
# Copyright (C) 2027 Manuel Herrador Muñoz
# SPDX-License-Identifier: AGPL-3.0-only
#
# One number for everything in a folder. Every job tells the next one what it has to get. Another job of the same run, for
# example one with a bad package in it, could change the files in between, but not what a job has said.
#     sum.sh folder
set -eu
cd "$1"
find . -type f | LC_ALL=C sort | while read -r file; do sha256sum "$file"; done | sha256sum | cut -d ' ' -f 1
