package org.captainslog.app;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.FileInputStream;
import java.io.InputStream;
import java.security.MessageDigest;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * The SHA-256 of the installed package, for Settings > Software information (spec 008, FR-S11). A file cannot
 * hold the checksum of the package that contains it, so the phone works it out from the installed APK and the
 * owner compares it with the bill of materials beside the APK. Takes no argument, returns no path, and logs
 * nothing. Hashing runs off the main thread.
 */
@CapacitorPlugin(name = "BuildInfo")
public class BuildInfoPlugin extends Plugin {
    private final ExecutorService worker = Executors.newSingleThreadExecutor();

    @PluginMethod
    public void apkSha256(PluginCall call) {
        worker.execute(() -> {
            try (InputStream in = new FileInputStream(getContext().getApplicationInfo().sourceDir)) {
                MessageDigest digest = MessageDigest.getInstance("SHA-256");
                byte[] buf = new byte[64 * 1024];
                int n;
                while ((n = in.read(buf)) != -1) digest.update(buf, 0, n);
                StringBuilder hex = new StringBuilder();
                for (byte b : digest.digest()) hex.append(String.format("%02x", b));
                JSObject out = new JSObject();
                out.put("sha256", hex.toString());
                call.resolve(out);
            } catch (Exception e) {
                call.reject("unavailable", "unavailable");
            }
        });
    }
}
