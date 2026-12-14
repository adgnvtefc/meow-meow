#!/bin/sh
# Installs (or reinstalls) the cat's LaunchAgent. Safe to rerun after editing the plist.
# The plist says __HOME__ where your home folder goes (plists can't use ~); this fills it in.
set -eu
cd "$(dirname "$0")/.."
mkdir -p -m 700 ~/.meowmeow
mkdir -p -m 700 ~/.meowmeow/logs
mkdir -p ~/Library/LaunchAgents
label=com.hanmo.meowmeow
target=~/Library/LaunchAgents/"$label.plist"
sed "s|__HOME__|$HOME|g" "launchd/$label.plist" > "$target"
plutil -lint "$target" >/dev/null
launchctl bootout "gui/$(id -u)/$label" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$target"
echo "loaded $label"
