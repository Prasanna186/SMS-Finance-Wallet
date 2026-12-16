package com.smswallet.finance;

import android.content.SharedPreferences;
import android.os.Build;
import com.getcapacitor.*;
import com.getcapacitor.annotation.*;
import androidx.work.*;
import java.util.concurrent.TimeUnit;

@CapacitorPlugin(name="WalletDevice", permissions={
    @Permission(alias="notifications", strings={"android.permission.POST_NOTIFICATIONS"})
})
public class DevicePlugin extends Plugin {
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
