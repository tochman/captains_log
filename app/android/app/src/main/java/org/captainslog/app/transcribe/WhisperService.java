package org.captainslog.app.transcribe;

import android.app.Service;
import android.content.Intent;
import android.os.Bundle;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.os.Message;
import android.os.Messenger;
import android.os.RemoteException;
import java.io.File;
import java.nio.charset.StandardCharsets;

/**
 * The speech engine, in its own process (android:process=":whisper"): a crash or out-of-memory kill in
 * the native code ends this process and not the app, and the app falls back to the cloud (spec 007 FR-L06).
 * It loads a model for each request and frees it afterwards, so it holds no memory between recordings.
 * It never logs text, paths or audio: failures are a reason code only.
 */
public class WhisperService extends Service {
    static final int MSG_DETECT = 1;
    static final int MSG_TRANSCRIBE = 2;
    static final int MSG_RESULT = 10;
    static final int MSG_PROGRESS = 11;
    static final int MSG_ERROR = 12;

    private HandlerThread thread;
    private Messenger messenger;

    @Override
    public void onCreate() {
        super.onCreate();
        thread = new HandlerThread("whisper-work");
        thread.start();
        messenger = new Messenger(new Handler(thread.getLooper(), this::handle));
    }

    @Override
    public IBinder onBind(Intent intent) {
        return messenger.getBinder();
    }

    @Override
    public void onDestroy() {
        thread.quit();
        super.onDestroy();
    }

    private static void reply(Messenger to, int what, int arg1, Bundle data) {
        if (to == null) return;
        Message m = Message.obtain(null, what, arg1, 0);
        m.setData(data);
        try {
            to.send(m);
        } catch (RemoteException e) {
            // The app went away: nothing to tell.
        }
    }

    private static void fail(Messenger to, String reason) {
        Bundle b = new Bundle();
        b.putString("reason", reason);
        reply(to, MSG_ERROR, 0, b);
    }

    private boolean handle(Message msg) {
        Messenger to = msg.replyTo;
        Bundle in = msg.getData();
        long context = 0;
        try {
            String model = in.getString("model");
            String audio = in.getString("audio");
            int threads = in.getInt("threads", 4);
            if (model == null || audio == null || !new File(model).isFile()) {
                fail(to, "model");
                return true;
            }
            context = WhisperLib.initContext(model);
            if (context == 0) {
                fail(to, "model");
                return true;
            }
            float[] samples = AudioDecoder.decode(audio);
            Bundle out = new Bundle();
            if (msg.what == MSG_DETECT) {
                float[] p = WhisperLib.detectLanguage(context, threads, samples);
                if (p == null) {
                    fail(to, "engine");
                    return true;
                }
                out.putFloat("sv", p[0]);
                out.putFloat("en", p[1]);
            } else if (msg.what == MSG_TRANSCRIBE) {
                byte[] text = WhisperLib.transcribe(context, threads, in.getString("language", "sv"), samples, percent -> reply(to, MSG_PROGRESS, percent, null));
                if (text == null) {
                    fail(to, "engine");
                    return true;
                }
                out.putString("text", new String(text, StandardCharsets.UTF_8));
            } else {
                return false;
            }
            reply(to, MSG_RESULT, 0, out);
        } catch (OutOfMemoryError e) {
            fail(to, "memory");
        } catch (Throwable e) {
            fail(to, "engine");
        } finally {
            if (context != 0) WhisperLib.freeContext(context);
        }
        return true;
    }
}
