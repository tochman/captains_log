#!/usr/bin/env bash
# Spike driver (specs/006-whisper-spike): run one benchmark on the attached tablet and wait for it.
#   run-bench.sh <model.bin> <threads> <audio file in ~/Projects/whispercpp-spike/audio/...> <script id> <sv|en> <source: tts|owner> [runs]
# Models and audio are pushed to the app's private files on first use. Not shipped.
set -u
ADB=~/Library/Android/sdk/platform-tools/adb
P=com.whispercppdemo
ROOT=~/Projects/whispercpp-spike
model=$1; threads=$2; audio=$3; id=$4; lang=$5; source=$6; runs=${7:-2}
name="$source-$(basename "$audio")"
have() { $ADB shell "run-as $P ls files/$1" >/dev/null 2>&1; }
push() { $ADB shell "run-as $P sh -c 'cat > files/$2'" < "$1"; }
have "models/$model" || push "$ROOT/models/$model" "models/$model"
have "audio/$name" || push "$audio" "audio/$name"
$ADB logcat -c
$ADB shell input keyevent KEYCODE_WAKEUP
$ADB shell am start -n $P/.BenchActivity --es model "$model" --es audio "$name" --es id "$id" --es lang "$lang" --ei threads "$threads" --ei runs "$runs" --es source "$source" >/dev/null 2>&1
for _ in $(seq 1 600); do
  sleep 3
  $ADB logcat -d -s SpikeBench:* 2>/dev/null | grep -q "BENCH_DONE\|BENCH_FAILED" && break
done
$ADB logcat -d -s SpikeBench:* | grep -E "BENCH_RUN|BENCH_FAILED" | sed 's/.*SpikeBench: //'
