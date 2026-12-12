#!/usr/bin/env bash
# Phase F: the same checks on the Galaxy A56 (the phone): detection, the default models, KB-Whisper small, and a thread sweep.
A=~/Projects/whispercpp-spike/audio/owner
./detect-all.sh
for m in kb-base-q5_0 kb-small-q5_0; do
  for id in sv-1 sv-4 mix-1 sv-min1; do ./run-bench.sh $m.bin 6 $A/$id.webm $id sv owner 2; done
done
for m in openai-base.en-q5_1 openai-tiny.en-q5_1; do
  for id in en-1 en-min1; do ./run-bench.sh $m.bin 6 $A/$id.webm $id en owner 2; done
done
# thread sweep on the slow one, and its memory in a fresh process
for t in 4 8; do ./run-bench.sh kb-small-q5_0.bin $t $A/sv-min1.webm sv-min1 sv owner 1; done
FRESH=1 ./run-bench.sh kb-small-q5_0.bin 6 $A/sv-min1.webm sv-min1 sv owner 1
FRESH=1 ./run-bench.sh kb-base-q5_0.bin 6 $A/sv-min1.webm sv-min1 sv owner 1
echo MATRIX_PHONE_DONE
