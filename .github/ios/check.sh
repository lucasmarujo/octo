#!/usr/bin/env bash
set -euo pipefail

ipa=${1:?ipa}
unpacked=${2:?folder}
version=${3:?version}
build=${4:?build number}

ditto -x -k "$ipa" "$unpacked"
app="$unpacked/Payload/Octo.app"
test -d "$app"

seen=0
while IFS= read -r bundle; do
  id="$(plutil -extract CFBundleIdentifier raw "$bundle/Info.plist")"
  got="$(plutil -extract CFBundleShortVersionString raw "$bundle/Info.plist") ($(plutil -extract CFBundleVersion raw "$bundle/Info.plist"))"
  echo "$id $got"
  test "$got" = "$version ($build)"
  codesign --verify --strict "$bundle"
  codesign --display --entitlements - --xml "$bundle" 2>/dev/null > "$unpacked/entitlements.plist"
  test "$(plutil -extract get-task-allow raw "$unpacked/entitlements.plist" 2>/dev/null || echo false)" = false
  if [ "$bundle" = "$app" ]; then
    test "$(plutil -extract aps-environment raw "$unpacked/entitlements.plist")" = production
  fi
  seen=$((seen + 1))
done < <(find "$app" -type d \( -name '*.app' -o -name '*.appex' \))

test "$seen" -eq 4
test -s "$app/main.jsbundle"
if plutil -p "$app/Info.plist" | grep -q NSAllowsArbitraryLoads.*1; then
  echo "The store build allows insecure connections"
  exit 1
fi
