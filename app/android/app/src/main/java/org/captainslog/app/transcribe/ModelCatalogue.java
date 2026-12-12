package org.captainslog.app.transcribe;

/**
 * The speech models the app may use, with the size and SHA-256 of each file (spec 007 FR-L03). The same list
 * is in app/src/transcribe/catalogue.ts; a test (app/test/transcribe/native-catalogue.test.ts) fails if the
 * two differ. A file that does not match is deleted and never used.
 */
final class ModelCatalogue {
    static final class Model {
        final String id;
        final String url;
        final long bytes;
        final String sha256;

        Model(String id, String url, long bytes, String sha256) {
            this.id = id;
            this.url = url;
            this.bytes = bytes;
            this.sha256 = sha256;
        }
    }

    static final Model[] ALL = {
        new Model("detect-tiny", "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-tiny-q5_1.bin", 32152673L, "818710568da3ca15689e31a743197b520007872ff9576237bda97bd1b469c3d7"),
        new Model("sv-kb-base", "https://huggingface.co/KBLab/kb-whisper-base/resolve/main/ggml-model-q5_0.bin", 55295450L, "aead29b356bca8840e72a8dc2286e2d69e6702639751a1e60cb3c8eacefec546"),
        new Model("en-base", "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.en-q5_1.bin", 59721011L, "4baf70dd0d7c4247ba2b81fafd9c01005ac77c2f9ef064e00dcf195d0e2fdd2f"),
        new Model("sv-kb-small", "https://huggingface.co/KBLab/kb-whisper-small/resolve/main/ggml-model-q5_0.bin", 175209680L, "6768836a51abc902e420c613153e6d418c90ea2774e913274d02ab23170225b7"),
    };

    private ModelCatalogue() {}

    static Model byId(String id) {
        for (Model m : ALL) if (m.id.equals(id)) return m;
        return null;
    }
}
