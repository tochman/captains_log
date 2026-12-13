#include <stdio.h>
#include <stdlib.h>
#include "whisper.h"
// usage: detect model.bin audio.f32 ; prints sv and en probabilities, as the app's native side does (first 30 s).
int main(int argc, char **argv) {
  struct whisper_context_params cp = whisper_context_default_params();
  cp.use_gpu = 0;
  struct whisper_context *ctx = whisper_init_from_file_with_params(argv[1], cp);
  if (!ctx) return 2;
  FILE *f = fopen(argv[2], "rb"); fseek(f, 0, SEEK_END); long n = ftell(f) / 4; fseek(f, 0, SEEK_SET);
  float *a = malloc(n * 4); fread(a, 4, n, f); fclose(f);
  if (n > 30 * 16000) n = 30 * 16000;
  if (whisper_pcm_to_mel(ctx, a, n, 4) != 0) return 3;
  int max_id = whisper_lang_max_id();
  float *p = calloc(max_id + 1, sizeof(float));
  if (whisper_lang_auto_detect(ctx, 0, 4, p) < 0) return 4;
  int top = 0; for (int i = 0; i <= max_id; i++) if (p[i] > p[top]) top = i;
  printf("sv=%.2f en=%.2f top=%s(%.2f) secs=%.1f\n", p[whisper_lang_id("sv")], p[whisper_lang_id("en")], whisper_lang_str(top), p[top], n / 16000.0);
  return 0;
}
