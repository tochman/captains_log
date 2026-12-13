package org.captainslog.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;
import org.captainslog.app.transcribe.TranscribePlugin;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(AppSettingsPlugin.class);
        registerPlugin(TranscribePlugin.class);
        registerPlugin(BuildInfoPlugin.class);
        registerPlugin(KeepAwakePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
