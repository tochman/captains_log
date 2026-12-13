package org.captainslog.app.transcribe;

import android.content.Context;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * The speech model files in the app's private storage, and their download (spec 007 FR-L03, FR-L04): resumable,
 * on Wi-Fi unless the owner allowed mobile data, with the free space checked, and each file checked against its
 * size and SHA-256 before it can be used. Nothing here ever logs a path or content.
 */
final class ModelStore {
    /** Why a download did not complete: only a reason code, as contracts/plugin.md says. */
    static final class DownloadException extends Exception {
        final String reason;

        DownloadException(String reason) {
            super(reason);
            this.reason = reason;
        }
    }

    interface Progress {
        void onBytes(long bytes, long total);

        /** The whole file is here and its SHA-256 is being computed. */
        default void onVerifying() {}
    }

    /** Room to leave free after a download. */
    static final long SPACE_MARGIN = 50_000_000L;

    private final Context context;

    ModelStore(Context context) {
        this.context = context;
    }

    private File dir() {
        File d = new File(context.getFilesDir(), "models");
        //noinspection ResultOfMethodCallIgnored
        d.mkdirs();
        return d;
    }

    File file(ModelCatalogue.Model m) {
        return new File(dir(), m.id + ".bin");
    }

    private File part(ModelCatalogue.Model m) {
        return new File(dir(), m.id + ".bin.part");
    }

    /** The record of a verified file: its SHA-256, written when it was checked. */
    private File sidecar(ModelCatalogue.Model m) {
        return new File(dir(), m.id + ".bin.sha256");
    }

    private String recorded(ModelCatalogue.Model m) {
        File s = sidecar(m);
        if (!s.isFile() || s.length() > 128) return "";
        try (InputStream in = new FileInputStream(s)) {
            byte[] buf = new byte[128];
            int n = in.read(buf);
            return n <= 0 ? "" : new String(buf, 0, n, java.nio.charset.StandardCharsets.US_ASCII).trim();
        } catch (IOException e) {
            return "";
        }
    }

    /**
     * A file counts as ready only at exactly the size it was verified at, and with the record of the checksum it was
     * verified against equal to the one the catalogue expects now: a catalogue that changes a model invalidates the old file.
     */
    boolean isReady(ModelCatalogue.Model m) {
        File f = file(m);
        return f.isFile() && f.length() == m.bytes && recorded(m).equalsIgnoreCase(m.sha256);
    }

    /** A file of the right size that has no record (one downloaded before records were kept): needs checking once. */
    boolean needsCheck(ModelCatalogue.Model m) {
        File f = file(m);
        return f.isFile() && f.length() == m.bytes && !recorded(m).equalsIgnoreCase(m.sha256);
    }

    /** Checks a file that has no record, and writes the record if it matches; a file that does not match is deleted and never used. */
    void check(ModelCatalogue.Model m) {
        try {
            if (sha256(file(m)).equalsIgnoreCase(m.sha256)) write(sidecar(m), m.sha256);
            else remove(m);
        } catch (Exception e) {
            remove(m);
        }
    }

    private static void write(File f, String text) throws IOException {
        try (OutputStream out = new FileOutputStream(f)) {
            out.write(text.getBytes(java.nio.charset.StandardCharsets.US_ASCII));
        }
    }

    /** Removes what is in the models folder and is not in the catalogue (a model dropped from it, or what it left behind). */
    void removeStrangers() {
        File[] files = dir().listFiles();
        if (files == null) return;
        for (File f : files) {
            boolean known = false;
            for (ModelCatalogue.Model m : ModelCatalogue.ALL) {
                String id = m.id;
                if (f.getName().equals(id + ".bin") || f.getName().equals(id + ".bin.part") || f.getName().equals(id + ".bin.sha256")) known = true;
            }
            //noinspection ResultOfMethodCallIgnored
            if (!known && f.isFile()) f.delete();
        }
    }

    /** Bytes already fetched of a download that was cancelled or interrupted; 0 if none. */
    long partialBytes(ModelCatalogue.Model m) {
        File p = part(m);
        return p.isFile() ? p.length() : 0;
    }

    long freeBytes() {
        return context.getFilesDir().getUsableSpace();
    }

    void remove(ModelCatalogue.Model m) {
        //noinspection ResultOfMethodCallIgnored
        file(m).delete();
        //noinspection ResultOfMethodCallIgnored
        part(m).delete();
        //noinspection ResultOfMethodCallIgnored
        sidecar(m).delete();
    }

    private boolean networkAllowed(boolean mobileData) {
        ConnectivityManager cm = (ConnectivityManager) context.getSystemService(Context.CONNECTIVITY_SERVICE);
        Network network = cm == null ? null : cm.getActiveNetwork();
        NetworkCapabilities caps = network == null ? null : cm.getNetworkCapabilities(network);
        if (caps == null || !caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)) return false;
        return mobileData || caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED);
    }

    /** Fetches the model, resuming from what is already there; returns when the verified file is in place. */
    void download(ModelCatalogue.Model m, boolean mobileData, Progress progress, AtomicBoolean cancel) throws DownloadException {
        if (isReady(m)) return;
        //noinspection ResultOfMethodCallIgnored
        sidecar(m).delete(); // a stale record never outlives the file it described
        if (!networkAllowed(mobileData)) throw new DownloadException("network");
        File part = part(m);
        long have = part.isFile() ? part.length() : 0;
        if (have > m.bytes) {
            //noinspection ResultOfMethodCallIgnored
            part.delete();
            have = 0;
        }
        if (freeBytes() < (m.bytes - have) + SPACE_MARGIN) throw new DownloadException("space");

        HttpURLConnection conn = null;
        try {
            conn = (HttpURLConnection) new URL(m.url).openConnection();
            conn.setConnectTimeout(15_000);
            conn.setReadTimeout(30_000);
            if (have > 0) conn.setRequestProperty("Range", "bytes=" + have + "-");
            int code = conn.getResponseCode();
            if (code == 416) { // nothing more to fetch: what is there is what there was; the check below decides
                have = part.length();
            } else if (code == 200 || code == 206) {
                if (code == 200) have = 0; // the server ignored the range: start again
                try (InputStream in = conn.getInputStream(); OutputStream out = new FileOutputStream(part, have > 0)) {
                    byte[] buf = new byte[64 * 1024];
                    long done = have;
                    long lastReport = 0;
                    long lastNetworkCheck = System.nanoTime();
                    int n;
                    while ((n = in.read(buf)) != -1) {
                        if (cancel.get()) throw new DownloadException("cancelled"); // what is fetched stays, for resuming
                        out.write(buf, 0, n);
                        done += n;
                        long now = System.nanoTime();
                        // Wi-Fi only means all the way: if it goes while the file is coming, stop (what is fetched stays) rather than carry on over mobile data.
                        if (now - lastNetworkCheck > 1_000_000_000L) {
                            if (!networkAllowed(mobileData)) throw new DownloadException("network");
                            lastNetworkCheck = now;
                        }
                        if (now - lastReport > 250_000_000L) {
                            progress.onBytes(done, m.bytes);
                            lastReport = now;
                        }
                    }
                    progress.onBytes(done, m.bytes);
                    // The stream ended early: that is a lost connection, not a damaged file. What is fetched stays, for resuming.
                    if (done < m.bytes) throw new DownloadException("network");
                }
            } else {
                throw new DownloadException("network");
            }
        } catch (DownloadException e) {
            throw e;
        } catch (IOException e) {
            // The connection failed part-way: what is fetched stays, for resuming.
            throw new DownloadException(cancel.get() ? "cancelled" : "network");
        } finally {
            if (conn != null) conn.disconnect();
        }

        // Never used unless it is exactly the file the app expects.
        progress.onVerifying();
        if (!part.isFile() || part.length() != m.bytes || !sha256(part).equalsIgnoreCase(m.sha256)) {
            //noinspection ResultOfMethodCallIgnored
            part.delete();
            throw new DownloadException("checksum");
        }
        if (!part.renameTo(file(m))) throw new DownloadException("unknown");
        try {
            write(sidecar(m), m.sha256);
        } catch (IOException e) {
            throw new DownloadException("unknown");
        }
    }

    private static String sha256(File f) throws DownloadException {
        try (InputStream in = new FileInputStream(f)) {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] buf = new byte[64 * 1024];
            int n;
            while ((n = in.read(buf)) != -1) digest.update(buf, 0, n);
            StringBuilder hex = new StringBuilder();
            for (byte b : digest.digest()) hex.append(String.format("%02x", b));
            return hex.toString();
        } catch (Exception e) {
            throw new DownloadException("unknown");
        }
    }
}
