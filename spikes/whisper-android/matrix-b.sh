#!/usr/bin/env bash
# Phase B: every model, 6 threads, the short and one-minute TTS clips as wav.
A=~/Projects/whispercpp-spike/audio/tts
for m in openai-tiny-q5_1 openai-base-q5_1 openai-small-q5_1 kb-tiny-q5_0 kb-base-q5_0 kb-small-q5_0; do
  for id in sv-1 sv-2 sv-3 sv-4 mix-1 en-1 en-2 sv-min1 en-min1; do
    case $id in en-*) lang=en;; *) lang=sv;; esac
    # Swedish-only fine-tunes are not scored on English
    case $m in kb-*) [ $lang = en ] && continue;; esac
    ./run-bench.sh $m.bin 6 $A/$id.wav $id $lang tts 2
  done
done
echo MATRIX_B_DONE
