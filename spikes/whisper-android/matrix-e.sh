#!/usr/bin/env bash
# Phase E: English-only models on the owner's English recordings.
A=~/Projects/whispercpp-spike/audio/owner
for m in openai-tiny.en-q5_1 openai-base.en-q5_1 openai-small.en-q5_1; do
  for id in en-1 en-2 en-min1; do ./run-bench.sh $m.bin 6 $A/$id.webm $id en owner 2; done
done
echo MATRIX_E_DONE
