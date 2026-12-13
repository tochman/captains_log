// The speech engine's JNI layer (spec 007). Adapted from the whisper.cpp Android example (MIT), with the
// changes measured in specs/006-whisper-spike: the language and thread count are parameters, the text
// is returned as bytes (a segment can end inside a multi-byte character such as Swedish å, ä or ö, and
// NewStringUTF aborts the VM on invalid UTF-8), and progress is reported while it works.
#include <jni.h>
#include <android/log.h>
#include <stdlib.h>
#include <string.h>
#include <stdio.h>
#include "whisper.h"
#include "ggml.h"

#define TAG "WhisperJNI"
#define LOGI(...) __android_log_print(ANDROID_LOG_INFO, TAG, __VA_ARGS__)

// The libraries log the model file path and timings to logcat by default; nothing from them is wanted there (spec 007 FR-L06).
static void quiet(enum ggml_log_level level, const char *text, void *user_data) {
    (void) level;
    (void) text;
    (void) user_data;
}

JNIEXPORT jlong JNICALL
Java_org_captainslog_app_transcribe_WhisperLib_initContext(JNIEnv *env, jclass clazz, jstring model_path) {
    (void) clazz;
    whisper_log_set(quiet, NULL);
    ggml_log_set(quiet, NULL);
    const char *path = (*env)->GetStringUTFChars(env, model_path, NULL);
    struct whisper_context *context = whisper_init_from_file_with_params(path, whisper_context_default_params());
    (*env)->ReleaseStringUTFChars(env, model_path, path);
    return (jlong) context;
}

JNIEXPORT void JNICALL
Java_org_captainslog_app_transcribe_WhisperLib_freeContext(JNIEnv *env, jclass clazz, jlong context_ptr) {
    (void) env;
    (void) clazz;
    if (context_ptr != 0) whisper_free((struct whisper_context *) context_ptr);
}

struct progress_state {
    JNIEnv *env;
    jobject listener;
    jmethodID method;
    int last;
};

static void on_progress(struct whisper_context *ctx, struct whisper_state *state, int progress, void *user_data) {
    (void) ctx;
    (void) state;
    struct progress_state *p = (struct progress_state *) user_data;
    if (progress == p->last) return;
    p->last = progress;
    (*p->env)->CallVoidMethod(p->env, p->listener, p->method, (jint) progress);
}

// Transcribes 16 kHz mono samples; returns the text as UTF-8 bytes (all segments, joined), or null on failure.
JNIEXPORT jbyteArray JNICALL
Java_org_captainslog_app_transcribe_WhisperLib_transcribe(JNIEnv *env, jclass clazz, jlong context_ptr, jint threads, jstring language, jfloatArray samples, jobject listener) {
    (void) clazz;
    struct whisper_context *context = (struct whisper_context *) context_ptr;
    const char *lang = (*env)->GetStringUTFChars(env, language, NULL);
    jfloat *audio = (*env)->GetFloatArrayElements(env, samples, NULL);
    const jsize n = (*env)->GetArrayLength(env, samples);

    struct whisper_full_params params = whisper_full_default_params(WHISPER_SAMPLING_GREEDY);
    params.print_realtime = false;
    params.print_progress = false;
    params.print_timestamps = false;
    params.print_special = false;
    params.translate = false;
    params.language = lang;
    params.n_threads = threads;
    params.offset_ms = 0;
    params.no_context = true;
    params.single_segment = false;

    struct progress_state progress = {env, listener, NULL, -1};
    if (listener != NULL) {
        jclass cls = (*env)->GetObjectClass(env, listener);
        progress.method = (*env)->GetMethodID(env, cls, "onProgress", "(I)V");
        if (progress.method != NULL) {
            params.progress_callback = on_progress;
            params.progress_callback_user_data = &progress;
        }
    }

    whisper_reset_timings(context);
    jbyteArray result = NULL;
    if (whisper_full(context, params, audio, n) == 0) {
        int count = whisper_full_n_segments(context);
        size_t total = 0;
        for (int i = 0; i < count; i++) total += strlen(whisper_full_get_segment_text(context, i));
        result = (*env)->NewByteArray(env, (jsize) total);
        size_t at = 0;
        for (int i = 0; i < count; i++) {
            const char *text = whisper_full_get_segment_text(context, i);
            size_t len = strlen(text);
            (*env)->SetByteArrayRegion(env, result, (jsize) at, (jsize) len, (const jbyte *) text);
            at += len;
        }
    } else {
        LOGI("whisper_full failed");
    }
    (*env)->ReleaseFloatArrayElements(env, samples, audio, JNI_ABORT);
    (*env)->ReleaseStringUTFChars(env, language, lang);
    return result;
}

// The probabilities of Swedish and English in the first 30 seconds: { sv, en }, or null on failure.
JNIEXPORT jfloatArray JNICALL
Java_org_captainslog_app_transcribe_WhisperLib_detectLanguage(JNIEnv *env, jclass clazz, jlong context_ptr, jint threads, jfloatArray samples) {
    (void) clazz;
    struct whisper_context *context = (struct whisper_context *) context_ptr;
    jfloat *audio = (*env)->GetFloatArrayElements(env, samples, NULL);
    jsize n = (*env)->GetArrayLength(env, samples);
    if (n > 30 * 16000) n = 30 * 16000;
    jfloatArray result = NULL;
    if (whisper_pcm_to_mel(context, audio, n, threads) == 0) {
        int max_id = whisper_lang_max_id();
        float *probs = (float *) calloc(max_id + 1, sizeof(float));
        if (whisper_lang_auto_detect(context, 0, threads, probs) >= 0) {
            jfloat both[2] = {probs[whisper_lang_id("sv")], probs[whisper_lang_id("en")]};
            result = (*env)->NewFloatArray(env, 2);
            (*env)->SetFloatArrayRegion(env, result, 0, 2, both);
        }
        free(probs);
    }
    (*env)->ReleaseFloatArrayElements(env, samples, audio, JNI_ABORT);
    return result;
}
