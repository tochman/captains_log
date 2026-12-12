package org.captainslog.app.transcribe;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.ServiceConnection;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.Message;
import android.os.Messenger;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;

/**
 * Asks the speech engine in the :whisper process to do one piece of work, and waits for it. The service is
 * bound for that one request and let go of afterwards. If the process dies (a crash or an out-of-memory kill in
 * the native code) the request fails with the reason "engine", and the next request starts the process again
 * (spec 007 FR-L06). Blocking: call it from a worker thread, never the main thread.
 */
final class WhisperClient {
    static final class EngineException extends Exception {
        final String reason;

        EngineException(String reason) {
            super(reason);
            this.reason = reason;
        }
    }

    interface Progress {
        void onPercent(int percent);
    }

    private static final long CONNECT_TIMEOUT_SECONDS = 10;

    private final Context context;

    WhisperClient(Context context) {
        this.context = context.getApplicationContext();
    }

    Bundle request(int what, Bundle data, Progress progress) throws EngineException {
        // Everything the service and the connection report, in order: the result or the failure ends the wait.
        LinkedBlockingQueue<Object> events = new LinkedBlockingQueue<>();
        Handler main = new Handler(Looper.getMainLooper(), msg -> {
            if (msg.what == WhisperService.MSG_PROGRESS) events.add(Integer.valueOf(msg.arg1));
            else if (msg.what == WhisperService.MSG_RESULT) events.add(msg.getData());
            else if (msg.what == WhisperService.MSG_ERROR) events.add(new EngineException(msg.getData().getString("reason", "engine")));
            return true;
        });
        Messenger replies = new Messenger(main);
        LinkedBlockingQueue<Messenger> connected = new LinkedBlockingQueue<>();
        ServiceConnection connection = new ServiceConnection() {
            @Override
            public void onServiceConnected(ComponentName name, IBinder binder) {
                connected.add(new Messenger(binder));
            }

            @Override
            public void onServiceDisconnected(ComponentName name) {
                events.add(new EngineException("engine"));
            }

            @Override
            public void onBindingDied(ComponentName name) {
                events.add(new EngineException("engine"));
            }

            @Override
            public void onNullBinding(ComponentName name) {
                events.add(new EngineException("engine"));
            }
        };

        boolean bound = context.bindService(new Intent(context, WhisperService.class), connection, Context.BIND_AUTO_CREATE);
        if (!bound) throw new EngineException("engine");
        try {
            Messenger service = connected.poll(CONNECT_TIMEOUT_SECONDS, TimeUnit.SECONDS);
            if (service == null) throw new EngineException("engine");
            Message msg = Message.obtain(null, what);
            msg.replyTo = replies;
            msg.setData(data);
            service.send(msg);
            while (true) {
                Object event = events.take(); // as long as the engine needs: slowness alone is never a failure
                if (event instanceof Integer) {
                    if (progress != null) progress.onPercent((Integer) event);
                } else if (event instanceof Bundle) {
                    return (Bundle) event;
                } else {
                    throw (EngineException) event;
                }
            }
        } catch (EngineException e) {
            throw e;
        } catch (Exception e) {
            throw new EngineException("engine");
        } finally {
            context.unbindService(connection);
        }
    }
}
