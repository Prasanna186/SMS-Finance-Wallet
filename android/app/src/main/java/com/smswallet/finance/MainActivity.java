package com.smswallet.finance;

import android.os.Build;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.PluginCall;

public class MainActivity extends BridgeActivity {
    private Button gate;
    private boolean prompting;
    private boolean foreground;
    private boolean unlockGranted;
    private PluginCall pending;

    @Override protected void onNewIntent(android.content.Intent intent) {
        setIntent(intent);
        super.onNewIntent(intent);
    }

    @Override public void onCreate(android.os.Bundle state) {
        registerPlugin(WalletGooglePlugin.class);
        registerPlugin(BankAlertsPlugin.class);
        registerPlugin(DevicePlugin.class);
        registerPlugin(WalletAppCheckPlugin.class);
        super.onCreate(state);
        if (locked()) cover();
    }

    boolean locked() {
        return getSharedPreferences("wallet_device", MODE_PRIVATE).getBoolean("lock", false);
    }

    private void cover() {
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        bridge.getWebView().setVisibility(View.INVISIBLE);
        if (gate == null) {
            gate = new Button(this);
            gate.setText("Unlock wallet");
            gate.setOnClickListener(v -> authenticate(null));
            addContentView(gate, new android.view.ViewGroup.LayoutParams(-1,-1));
        }
        gate.setVisibility(View.VISIBLE);
    }

    @Override public void onStop() {
        foreground = false;
        if (locked()) {
            unlockGranted = false;
            cover();
        }
        super.onStop();
    }

    @Override public void onResume() {
        super.onResume();
        foreground = true;
        if (gate != null && gate.getVisibility() == View.VISIBLE) {
            if (unlockGranted) reveal();
            else if (!prompting) authenticate(null);
        }
    }

    private void reveal() {
        if (gate != null) gate.setVisibility(View.GONE);
        bridge.getWebView().setVisibility(View.VISIBLE);
    }

    boolean canUseLock() {
        int modes = BiometricManager.Authenticators.BIOMETRIC_STRONG |
                    BiometricManager.Authenticators.DEVICE_CREDENTIAL;
        return Build.VERSION.SDK_INT >= 30 &&
            BiometricManager.from(this).canAuthenticate(modes) == BiometricManager.BIOMETRIC_SUCCESS;
    }

    void authenticate(PluginCall change) {
        int modes = BiometricManager.Authenticators.BIOMETRIC_STRONG |
                    BiometricManager.Authenticators.DEVICE_CREDENTIAL;
        if (prompting) {
            if (change != null) change.reject("An unlock prompt is already open.");
            return;
        }
        if (!canUseLock()) {
            if (change != null) change.reject("Use Android 11 or newer with a screen lock configured.");
            else if (gate != null) gate.setText("Unlock unavailable. Check device security and tap to retry.");
            return;
        }
        pending = change;
        prompting = true;
        BiometricPrompt prompt = new BiometricPrompt(this, getMainExecutor(),
            new BiometricPrompt.AuthenticationCallback() {
                @Override public void onAuthenticationError(int code, CharSequence message) {
                    prompting = false;
                    if (pending != null) pending.reject(message.toString());
                    pending = null;
                }
                @Override public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                    prompting = false;
                    unlockGranted = true;
                    if (pending != null) {
                        boolean enable = !locked();
                        getSharedPreferences("wallet_device", MODE_PRIVATE).edit().putBoolean("lock",enable).apply();
                        if (enable) getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
                        else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
                        pending.resolve();
                        pending = null;
                    }
                    if (foreground || !locked()) reveal();
                }
            });
        prompt.authenticate(new BiometricPrompt.PromptInfo.Builder()
            .setTitle(change == null ? "Unlock wallet" : locked() ? "Turn off wallet lock" : "Enable wallet lock")
            .setAllowedAuthenticators(modes).build());
    }
}
