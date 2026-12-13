package org.captainslog.app.transcribe;

import android.app.ActivityManager;
import android.content.Context;
import android.os.Build;
import android.os.Bundle;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.IOException;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Transcription on the phone (spec 007, contracts/plugin.md): the speech models and the engine. Downloads and
 * transcription run on their own threads, because Capacitor runs every plugin call on one shared thread and a
 * transcription takes a quarter of a minute. A failure is rejected with a reason code and nothing else: no text,
 * path or audio is ever put in an error or a log.
 */
@CapacitorPlugin(name = "Transcribe")
public class TranscribePlugin extends Plugin {
    /** Below this the models do not fit alongside Android and the app (the tablet, at about 3 GB, did run them). */
    private static final long MIN_MEMORY_BYTES = 2_500_000_000L;

    private final ExecutorService downloads = Executors.newSingleThreadExecutor();
    private final ExecutorService engine = Executors.newSingleThreadExecutor();
    private final Map<String, AtomicBoolean> cancels = new ConcurrentHashMap<>();
    private final Map<String, long[]> inFlight = new ConcurrentHashMap<>();
    /** Models whose SHA-256 is being checked right now: the file just arrived, or it was downloaded before records were kept. */
    private final java.util.Set<String> verifying = ConcurrentHashMap.newKeySet();
    private ModelStore store;
    private WhisperClient client;

    @Override
    public void load() {
        store = new ModelStore(getContext());
        client = new WhisperClient(getContext());
        // Tidy the models folder, and check once any model downloaded before checksums were recorded. Until then it is "verifying".
        java.util.List<ModelCatalogue.Model> unchecked = new java.util.ArrayList<>();
        for (ModelCatalogue.Model m : ModelCatalogue.ALL) if (store.needsCheck(m)) unchecked.add(m);
        for (ModelCatalogue.Model m : unchecked) verifying.add(m.id);
        downloads.execute(() -> {
            store.removeStrangers();
            for (ModelCatalogue.Model m : unchecked) {
                try {
                    store.check(m);
                } finally {
                    verifying.remove(m.id);
                }
            }
        });
    }

    private static void reject(PluginCall call, String reason) {
        call.reject(reason, reason);
    }

    /** The same check the engine library depends on, made here without loading that library into the app's process. */
    private static boolean hasFp16() {
        try (java.io.BufferedReader r = new java.io.BufferedReader(new java.io.FileReader("/proc/cpuinfo"))) {
            String line;
            while ((line = r.readLine()) != null) {
                if (line.startsWith("Features") && line.contains(" fphp")) return true;
            }
        } catch (Exception e) {
            // Unknown: treat as not supported.
        }
        return false;
    }

    private String unsupportedReason() {
        if (Build.VERSION.SDK_INT < 26) return "api";
        boolean arm64 = false;
        for (String abi : Build.SUPPORTED_ABIS) if ("arm64-v8a".equals(abi)) arm64 = true;
        if (!arm64 || !hasFp16()) return "abi";
        ActivityManager am = (ActivityManager) getContext().getSystemService(Context.ACTIVITY_SERVICE);
        ActivityManager.MemoryInfo info = new ActivityManager.MemoryInfo();
        am.getMemoryInfo(info);
        if (info.totalMem < MIN_MEMORY_BYTES) return "memory";
        return null;
    }

    @PluginMethod
    public void status(PluginCall call) {
        JSObject out = new JSObject();
        String reason = unsupportedReason();
        out.put("supported", reason == null);
        if (reason != null) out.put("reason", reason);
        out.put("freeBytes", store.freeBytes());
        JSArray models = new JSArray();
        for (ModelCatalogue.Model m : ModelCatalogue.ALL) {
            JSObject s = new JSObject();
            s.put("id", m.id);
            long[] progress = inFlight.get(m.id);
            long partial = store.partialBytes(m);
            if (verifying.contains(m.id)) {
                s.put("state", "verifying");
            } else if (store.isReady(m)) {
                s.put("state", "ready");
                s.put("bytes", m.bytes);
            } else if (progress != null) {
                s.put("state", "downloading");
                s.put("bytes", progress[0]);
                s.put("total", m.bytes);
            } else if (partial > 0) {
                s.put("state", "paused");
                s.put("bytes", partial);
                s.put("total", m.bytes);
            } else {
                s.put("state", "missing");
            }
            models.put(s);
        }
        out.put("models", models);
        call.resolve(out);
    }

    @PluginMethod
    public void download(PluginCall call) {
        ModelCatalogue.Model model = ModelCatalogue.byId(call.getString("id", ""));
        if (model == null) {
            reject(call, "unknown");
            return;
        }
        boolean mobileData = Boolean.TRUE.equals(call.getBoolean("mobileData", false));
        String id = model.id;
        AtomicBoolean cancel = new AtomicBoolean(false);
        // One download of a model at a time: a second would share its partial file and its cancel token.
        if (cancels.putIfAbsent(id, cancel) != null) {
            reject(call, "unknown");
            return;
        }
        downloads.execute(() -> {
            inFlight.put(id, new long[] {store.partialBytes(model)});
            try {
                store.download(model, mobileData, new ModelStore.Progress() {
                    @Override
                    public void onBytes(long bytes, long total) {
                        inFlight.put(id, new long[] {bytes});
                        JSObject e = new JSObject();
                        e.put("id", id);
                        e.put("bytes", bytes);
                        e.put("total", total);
                        notifyListeners("progress", e);
                    }

                    @Override
                    public void onVerifying() {
                        verifying.add(id);
                    }
                }, cancel);
                call.resolve();
            } catch (ModelStore.DownloadException e) {
                reject(call, e.reason);
            } catch (Throwable e) {
                reject(call, "unknown");
            } finally {
                inFlight.remove(id);
                verifying.remove(id);
                cancels.remove(id);
            }
        });
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        AtomicBoolean cancel = cancels.get(call.getString("id", ""));
        if (cancel != null) cancel.set(true);
        call.resolve();
    }

    @PluginMethod
    public void remove(PluginCall call) {
        ModelCatalogue.Model model = ModelCatalogue.byId(call.getString("id", ""));
        // A model that is being downloaded is cancelled first; removing it under the download would race it.
        if (model != null && inFlight.containsKey(model.id)) {
            reject(call, "unknown");
            return;
        }
        if (model != null) store.remove(model);
        call.resolve();
    }

    /** A path relative to the app's private files, never anything outside them. */
    private File recording(String relative) {
        if (relative == null || relative.isEmpty()) return null;
        try {
            File root = getContext().getFilesDir().getCanonicalFile();
            File file = new File(root, relative).getCanonicalFile();
            return file.getPath().startsWith(root.getPath() + File.separator) && file.isFile() ? file : null;
        } catch (IOException e) {
            return null;
        }
    }

    private static int threads() {
        return Math.max(2, Math.min(6, Runtime.getRuntime().availableProcessors() - 2));
    }

    private Bundle job(PluginCall call, String needLanguage) {
        File audio = recording(call.getString("path"));
        ModelCatalogue.Model model = ModelCatalogue.byId(call.getString("model", ""));
        if (audio == null || model == null || !store.isReady(model)) return null;
        Bundle b = new Bundle();
        b.putString("audio", audio.getPath());
        b.putString("model", store.file(model).getPath());
        b.putInt("threads", threads());
        if (needLanguage != null) b.putString("language", needLanguage);
        return b;
    }

    @PluginMethod
    public void detectLanguage(PluginCall call) {
        Bundle data = job(call, null);
        if (data == null) {
            reject(call, "model");
            return;
        }
        engine.execute(() -> {
            try {
                Bundle r = client.request(WhisperService.MSG_DETECT, data, null);
                JSObject out = new JSObject();
                out.put("sv", r.getFloat("sv"));
                out.put("en", r.getFloat("en"));
                call.resolve(out);
            } catch (WhisperClient.EngineException e) {
                forgetIfUnusable(call, e);
                reject(call, e.reason);
            } catch (Throwable e) {
                reject(call, "engine");
            }
        });
    }

    /**
     * A model file the engine could not load is damaged however its size looked: remove it, so Settings shows it as not
     * downloaded and the owner can fetch it again, rather than every recording trying it and failing (spec 007 FR-L07).
     */
    private void forgetIfUnusable(PluginCall call, WhisperClient.EngineException e) {
        if (!"model".equals(e.reason)) return;
        ModelCatalogue.Model model = ModelCatalogue.byId(call.getString("model", ""));
        if (model != null) store.remove(model);
    }

    @PluginMethod
    public void transcribe(PluginCall call) {
        String language = call.getString("language", "sv");
        Bundle data = job(call, "en".equals(language) ? "en" : "sv");
        if (data == null) {
            reject(call, "model");
            return;
        }
        engine.execute(() -> {
            try {
                Bundle r = client.request(WhisperService.MSG_TRANSCRIBE, data, percent -> {
                    JSObject e = new JSObject();
                    e.put("fraction", percent / 100.0);
                    notifyListeners("transcribing", e);
                });
                JSObject out = new JSObject();
                out.put("text", r.getString("text", ""));
                call.resolve(out);
            } catch (WhisperClient.EngineException e) {
                forgetIfUnusable(call, e);
                reject(call, e.reason);
            } catch (Throwable e) {
                reject(call, "engine");
            }
        });
    }
}
