# Language detection on a computer

Runs the same call as the app's native side (`whisper_lang_auto_detect` on the first 30 seconds, with the `tiny` multilingual model) and prints the probabilities of Swedish and English. Used for the measurements in `specs/007-on-device-transcription/research.md` R4.

```sh
git submodule update --init
cmake -S spikes/detect-host -B /tmp/detect-build -DCMAKE_BUILD_TYPE=Release
cmake --build /tmp/detect-build --target detect -j8
curl -L -o /tmp/tiny.bin https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-tiny-q5_1.bin   # sha256 8187 1056 8da3 ...c3d7, as in the app's catalogue

# any audio as 16 kHz mono float32, for example from a text-to-speech voice (invented text only):
say -v Alva -o /tmp/a.aiff "Skapa ett journalinlägg för den tjugonde mars."
ffmpeg -i /tmp/a.aiff -ar 16000 -ac 1 -f f32le /tmp/a.f32
/tmp/detect-build/detect /tmp/tiny.bin /tmp/a.f32      # sv=0.06 en=0.14 top=da(0.20) secs=4.4
```

Use invented sentences only. Do not run recordings of real journal entries through it.
