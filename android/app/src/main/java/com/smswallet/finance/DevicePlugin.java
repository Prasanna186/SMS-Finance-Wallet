package com.smswallet.finance;

import android.content.SharedPreferences;
import android.content.Intent;
import android.app.Activity;
import androidx.activity.result.ActivityResult;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import android.os.Build;
import com.getcapacitor.*;
import com.getcapacitor.annotation.*;
import androidx.work.*;
import java.util.concurrent.TimeUnit;

@CapacitorPlugin(name="WalletDevice", permissions={
    @Permission(alias="notifications", strings={"android.permission.POST_NOTIFICATIONS"})
})
public class DevicePlugin extends Plugin {
    @PluginMethod public void saveBackup(PluginCall call) {
        if (call.getString("content") == null) {
            call.reject("Backup content is missing.");
            return;
        }
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("application/json");
        intent.putExtra(Intent.EXTRA_TITLE, call.getString("filename", "wallet-backup.json"));
        try {
            startActivityForResult(call, intent, "writeBackup");
        } catch (Exception e) {
            call.reject("Unable to open the document picker.");
        }
    }

    @ActivityCallback private void writeBackup(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null ||
            result.getData().getData() == null) {
            call.reject("Backup save cancelled.", "CANCELLED");
            return;
        }
        android.net.Uri destination = result.getData().getData();
        new Thread(() -> {
            try (OutputStream stream = getContext().getContentResolver().openOutputStream(destination)) {
                if (stream == null) throw new java.io.IOException("Cannot open destination");
                stream.write(call.getString("content", "").getBytes(StandardCharsets.UTF_8));
                call.resolve();
            } catch (Exception e) {
                call.reject("Unable to write the backup file.");
            }
        }).start();
    }

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences("wallet_device",0);
    }

    @PluginMethod public void status(PluginCall call) {
        JSObject state = new JSObject();
        state.put("locked", ((MainActivity)getActivity()).locked());
        state.put("lockAvailable", ((MainActivity)getActivity()).canUseLock());
        state.put("alerts", prefs().getBoolean("alerts",false) &&
            (Build.VERSION.SDK_INT < 33 || getPermissionState("notifications")==PermissionState.GRANTED));
        call.resolve(state);
    }

    @PluginMethod public void toggleLock(PluginCall call) {
        getActivity().runOnUiThread(() -> ((MainActivity)getActivity()).authenticate(call));
    }

    @PluginMethod public void reminders(PluginCall call) {
        if (call.getBoolean("enable",false) && Build.VERSION.SDK_INT >= 33 &&
            getPermissionState("notifications") != PermissionState.GRANTED) {
            requestPermissionForAlias("notifications",call,"applyReminders");
        } else applyReminders(call);
    }

    @PermissionCallback private void applyReminders(PluginCall call) {
        boolean enable = call.getBoolean("enable",false);
        if (enable && Build.VERSION.SDK_INT >= 33 && getPermissionState("notifications") != PermissionState.GRANTED) {
            call.reject("Allow notifications in Android settings to receive reminders.");
            return;
        }
        prefs().edit().putBoolean("alerts",enable).apply();
        WorkManager work = WorkManager.getInstance(getContext());
        if (enable) {
            work.enqueueUniquePeriodicWork("wallet-bills",ExistingPeriodicWorkPolicy.KEEP,
                new PeriodicWorkRequest.Builder(BillWorker.class, 6, TimeUnit.HOURS).build());
        } else {
            work.cancelUniqueWork("wallet-bills");
            getContext().getSystemService(android.app.NotificationManager.class).cancel(871);
        }
        call.resolve();
    }

    @PluginMethod public void syncDays(PluginCall call) {
        prefs().edit().putString("days",call.getString("days","")).apply();
        call.resolve();
    }
}
