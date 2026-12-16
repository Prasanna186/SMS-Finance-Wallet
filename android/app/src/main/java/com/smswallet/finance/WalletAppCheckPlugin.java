package com.smswallet.finance;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.firebase.FirebaseApp;
import com.google.firebase.appcheck.FirebaseAppCheck;
import com.google.firebase.appcheck.playintegrity.PlayIntegrityAppCheckProviderFactory;

@CapacitorPlugin(name = "WalletAppCheck")
public class WalletAppCheckPlugin extends Plugin {
    private boolean installed;

    @PluginMethod
    public synchronized void getToken(PluginCall call) {
        try {
            FirebaseApp app = FirebaseApp.getInstance();
            String expectedProject = call.getString("projectId");
            if (expectedProject == null || !expectedProject.equals(app.getOptions().getProjectId())) {
                call.reject("Android and web Firebase projects do not match.");
                return;
            }
            FirebaseAppCheck check = FirebaseAppCheck.getInstance(app);
            if (!installed) {
                check.installAppCheckProviderFactory(PlayIntegrityAppCheckProviderFactory.getInstance());
                installed = true;
            }
            check.getAppCheckToken(false).addOnSuccessListener(token -> {
                JSObject result = new JSObject();
                result.put("token", token.getToken());
                result.put("expireTimeMillis", token.getExpireTimeMillis());
                call.resolve(result);
            }).addOnFailureListener(error -> call.reject("Unable to verify this Android installation."));
        } catch (IllegalStateException error) {
            call.reject("Android Firebase configuration is missing.");
        }
    }
}
