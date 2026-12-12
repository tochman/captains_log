#!/usr/bin/env bash
# Phase C: container formats (decode path), five-minute clips, and peak memory in a fresh process.
A=~/Projects/whispercpp-spike/audio/tts
export FRESH=1
# decode path: the same one-minute recording as wav, webm/Opus and mp4/AAC
for ext in wav webm m4a; do
  ./run-bench.sh kb-base-q5_0.bin 6 $A/sv-min1.$ext sv-min1 sv tts 1
  ./run-bench.sh openai-base-q5_1.bin 6 $A/en-min1.$ext en-min1 en tts 1
done
# peak memory, one model per fresh process
for m in kb-tiny-q5_0 kb-small-q5_0 openai-small-q5_1; do ./run-bench.sh $m.bin 6 $A/sv-min1.wav sv-min1 sv tts 1; done
# five minutes (as webm, the container the app records)
./run-bench.sh kb-base-q5_0.bin 6 $A/sv-min5.webm sv-min5 sv tts 1
./run-bench.sh openai-base-q5_1.bin 6 $A/en-min5.webm en-min5 en tts 1
./run-bench.sh kb-small-q5_0.bin 6 $A/sv-min5.webm sv-min5 sv tts 1
adb_thermal=$(~/Library/Android/sdk/platform-tools/adb shell dumpsys thermalservice 2>/dev/null | grep -E "Thermal Status|mStatus|Temperature" | head -6)
echo "THERMAL: $adb_thermal"
echo MATRIX_C_DONE
