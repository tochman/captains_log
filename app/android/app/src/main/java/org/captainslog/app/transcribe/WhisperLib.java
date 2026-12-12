package org.captainslog.app.transcribe;

/** The speech engine's native side (jni.c): whisper.cpp behind a few calls. Only loaded in the :whisper process. */
final class WhisperLib {
    interface ProgressListener {
        void onProgress(int percent);
    }

    static {
        System.loadLibrary("whisper_v8fp16_va");
    }

    private WhisperLib() {}

    static native long initContext(String modelPath);

    static native void freeContext(long context);

    /** UTF-8 bytes of the whole text, or null on failure. */
    static native byte[] transcribe(long context, int threads, String language, float[] samples, ProgressListener listener);

    /** { Swedish, English } probabilities in the first 30 seconds, or null on failure. */
    static native float[] detectLanguage(long context, int threads, float[] samples);
}
