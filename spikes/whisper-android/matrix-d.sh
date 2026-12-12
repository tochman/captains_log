#!/usr/bin/env bash
# Phase D: the owner's own recordings (webm/Opus from the same recording stack as the app), 6 threads.
A=~/Projects/whispercpp-spike/audio/owner
export FRESH=0
for m in kb-tiny-q5_0 kb-base-q5_0 kb-small-q5_0 openai-base-q5_1 openai-small-q5_1; do
  for id in sv-1 sv-2 sv-3 sv-4 mix-1 sv-min1; do ./run-bench.sh $m.bin 6 $A/$id.webm $id sv owner 2; done
done
for m in openai-tiny-q5_1 openai-base-q5_1 openai-small-q5_1; do
  for id in en-1 en-2 en-min1; do ./run-bench.sh $m.bin 6 $A/$id.webm $id en owner 2; done
done
echo MATRIX_D_DONE
