#!/usr/bin/env bash
# T001: which language does the multilingual tiny model hear? One detection per recording.
ADB=~/Library/Android/sdk/platform-tools/adb; P=com.whispercppdemo; ROOT=~/Projects/whispercpp-spike
model=openai-tiny-q5_1.bin
have() { $ADB shell "run-as $P ls files/$1" >/dev/null 2>&1; }
push() { $ADB shell "run-as $P sh -c 'cat > files/$2'" < "$1"; }
have models/$model || push $ROOT/models/$model models/$model
$ADB shell "run-as $P sh -c 'rm -f files/results/DETECT_*'" 
one() { # source file id
  local src=$1 file=$2 id=$3 name="$1-$(basename "$2")"
  have "audio/$name" || push "$file" "audio/$name"
  $ADB logcat -c; $ADB shell input keyevent KEYCODE_WAKEUP
  $ADB shell am start -n $P/.BenchActivity --es mode detect --es model $model --es audio "$name" --es id "$id" --es source "$src" --ei threads 6 >/dev/null 2>&1
  for _ in $(seq 1 60); do sleep 2; $ADB logcat -d -s SpikeBench:* | grep -q "BENCH_DONE\|BENCH_FAILED" && break; done
  $ADB logcat -d -s SpikeBench:* | grep -E "detect id|FAILED" | sed 's/.*SpikeBench: //'
}
for id in sv-1 sv-2 sv-3 sv-4 mix-1 en-1 en-2 sv-min1 en-min1; do one owner $ROOT/audio/owner/$id.webm $id; done
for id in sv-1 sv-2 sv-3 sv-4 mix-1 en-1 en-2 sv-min1 en-min1 sv-min5 en-min5; do one tts $ROOT/audio/tts/$id.wav $id; done
echo DETECT_DONE
