package com.smswallet.finance;

import android.content.SharedPreferences;
import android.content.Intent;
import android.app.Activity;
import android.content.ClipData;
import android.util.Base64;
import androidx.core.content.FileProvider;
import java.io.File;
import java.io.FileOutputStream;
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
    @PluginMethod public void openUpdate(PluginCall call) {
        String version = call.getString("version", "");
        if (!version.matches("(0|[1-9][0-9]{0,3})\\.(0|[1-9][0-9]?)\\.(0|[1-9][0-9]?)")) {
            call.reject("Invalid release version.");
            return;
        }
        android.net.Uri url = android.net.Uri.parse("https://github.com/Prasanna186/SMS-Finance-Wallet/releases/download/v"
            + version + "/sms-finance-wallet.apk");
        try {
            getActivity().startActivity(new Intent(Intent.ACTION_VIEW, url));
            call.resolve();
        } catch (Exception e) { call.reject("Unable to open the release download."); }
    }

    @PluginMethod public void saveBackup(PluginCall call) {
        openDocumentPicker(call, "application/json", "wallet-backup.json");
    }

    @PluginMethod public void saveReport(PluginCall call) {
        String mime = call.getString("mimeType", "");
        if (!mime.equals("text/csv") && !mime.equals("application/pdf")) {
            call.reject("Unsupported report format.");
            return;
        }
        openDocumentPicker(call, mime, mime.equals("text/csv") ? "transactions.csv" : "transactions.pdf");
    }

    private void openDocumentPicker(PluginCall call, String mime, String defaultName) {
        if (call.getString("content") == null) {
            call.reject("Document content is missing.");
            return;
        }
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType(mime);
        intent.putExtra(Intent.EXTRA_TITLE, call.getString("filename", defaultName));
        try {
            startActivityForResult(call, intent, "writeBackup");
        } catch (Exception e) {
            call.reject("Unable to open the document picker.");
        }
    }

    private byte[] documentBytes(PluginCall call) {
        String content = call.getString("content", "");
        return call.getBoolean("base64", false)
            ? Base64.decode(content, Base64.DEFAULT) : content.getBytes(StandardCharsets.UTF_8);
    }

    @PluginMethod public void shareReport(PluginCall call) {
        if (call.getString("content") == null) {
            call.reject("Report content is missing.");
            return;
        }
        String mime = call.getString("mimeType", "text/csv");
        if (!mime.equals("text/csv") && !mime.equals("application/pdf")) {
            call.reject("Unsupported report format.");
            return;
        }
        new Thread(() -> {
            try {
                File dir = new File(getContext().getCacheDir(), "shared-reports");
                if (!dir.exists() && !dir.mkdirs()) throw new java.io.IOException("Cannot create cache");
                File[] old = dir.listFiles();
                if (old != null) for (File file : old) {
                    if (System.currentTimeMillis() - file.lastModified() > 86400000L) file.delete();
                }
                File file = File.createTempFile("transactions-", mime.equals("text/csv") ? ".csv" : ".pdf", dir);
                try (FileOutputStream out = new FileOutputStream(file)) { out.write(documentBytes(call)); }
                android.net.Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
                Intent send = new Intent(Intent.ACTION_SEND);
                send.setType(mime);
                send.putExtra(Intent.EXTRA_STREAM, uri);
                send.setClipData(ClipData.newRawUri("Transaction report", uri));
                send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                getActivity().runOnUiThread(() -> {
                    try {
                        getActivity().startActivity(Intent.createChooser(send, "Share transaction report"));
                        call.resolve();
                    } catch (Exception e) { call.reject("Unable to open sharing."); }
                });
            } catch (Exception e) { call.reject("Unable to prepare the report."); }
        }).start();
    }

    @ActivityCallback private void writeBackup(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null ||
            result.getData().getData() == null) {
            call.reject("Save cancelled.", "CANCELLED");
            return;
        }
        android.net.Uri destination = result.getData().getData();
        new Thread(() -> {
            try (OutputStream stream = getContext().getContentResolver().openOutputStream(destination)) {
                if (stream == null) throw new java.io.IOException("Cannot open destination");
                stream.write(documentBytes(call));
                call.resolve();
            } catch (Exception e) {
                call.reject("Unable to write the file.");
            }
        }).start();
    }

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences("wallet_device",0);
    }

    @PluginMethod public void status(PluginCall call) {
        JSObject state = new JSObject();
        state.put("locked", ((MainActivity)getActivity()).locked());
        state.put("systemNotifications", WalletNotifications.enabled(getContext()) && WalletNotifications.permitted(getContext()));
        state.put("widgetBalances", prefs().getBoolean("widgetBalances",false));
        state.put("lockAvailable", ((MainActivity)getActivity()).canUseLock());
        state.put("alerts", prefs().getBoolean("alerts",false) &&
            (Build.VERSION.SDK_INT < 33 || getPermissionState("notifications")==PermissionState.GRANTED));
        call.resolve(state);
    }

    @PluginMethod public void systemNotifications(PluginCall call) {
        if (call.getBoolean("enable",false) && Build.VERSION.SDK_INT >= 33 &&
            getPermissionState("notifications") != PermissionState.GRANTED) {
            requestPermissionForAlias("notifications",call,"applySystemNotifications");
        } else applySystemNotifications(call);
    }

    @PermissionCallback private void applySystemNotifications(PluginCall call) {
        boolean enable = call.getBoolean("enable",false);
        if (enable && !WalletNotifications.permitted(getContext())) {
            call.reject("Allow notifications in Android settings to receive wallet alerts.");
            return;
        }
        prefs().edit().putBoolean("systemNotifications",enable).apply();
        if (!enable) WalletNotifications.cancelEvents(getContext());
        call.resolve();
    }

    @PluginMethod public void testNotification(PluginCall call) {
        if (!WalletNotifications.enabled(getContext()) || !WalletNotifications.permitted(getContext())) {
            call.reject("Enable system notifications first.");
            return;
        }
        if (WalletNotifications.show(getContext(), 874, "wallet", "SMS Finance Wallet",
            "Notifications are working. Tap to open settings.", "settings")) call.resolve();
        else call.reject("The notification channel is blocked. Check Android notification settings.");
    }

    @PluginMethod public void clearNotifications(PluginCall call) {
        WalletNotifications.cancelEvents(getContext());
        WalletWidget.clear(getContext());
        prefs().edit().putBoolean("notifyBank",false).putBoolean("notifyPayment",false).apply();
        call.resolve();
    }

    @PluginMethod public void syncNotificationTypes(PluginCall call) {
        prefs().edit().putBoolean("notifyBank",call.getBoolean("bank",true))
            .putBoolean("notifyPayment",call.getBoolean("payment",true)).apply();
        call.resolve();
    }

    @PluginMethod public void syncWidget(PluginCall call) {
        WalletWidget.update(getContext(),call.getString("budget","Open wallet to update"),
            call.getString("payments","Your upcoming payments"),
            prefs().getBoolean("widgetBalances",false) ? call.getString("balance","") : "");
        call.resolve();
    }

    @PluginMethod public void widgetBalances(PluginCall call) {
        boolean enable = call.getBoolean("enable",false);
        prefs().edit().putBoolean("widgetBalances",enable).apply();
        if (!enable) WalletWidget.clear(getContext());
        call.resolve();
    }

    @PluginMethod public void clearWidget(PluginCall call) {
        WalletWidget.clear(getContext());
        call.resolve();
    }

    @PluginMethod public void addWidget(PluginCall call) {
        JSObject result = new JSObject();
        boolean requested = false;
        if (Build.VERSION.SDK_INT >= 26) {
            android.appwidget.AppWidgetManager manager = android.appwidget.AppWidgetManager.getInstance(getContext());
            if (manager.isRequestPinAppWidgetSupported()) requested = manager.requestPinAppWidget(
                new android.content.ComponentName(getContext(),WalletWidget.class),null,null);
        }
        result.put("requested",requested);
        call.resolve(result);
    }

    @PluginMethod public void notificationEvent(PluginCall call) {
        String owner = call.getString("owner","");
        String key = call.getString("key","");
        String route = call.getString("route","");
        if (owner.length() <= 128 && key.length() <= 250)
            WalletNotifications.event(getContext(),owner,key,route);
        call.resolve();
    }

    @PluginMethod public void consumeNotificationRoute(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            Intent intent = getActivity().getIntent();
            String route = intent == null ? "" : intent.getStringExtra(WalletNotifications.ROUTE);
            if (intent != null) intent.removeExtra(WalletNotifications.ROUTE);
            JSObject result = new JSObject();
            result.put("route", route != null && WalletNotifications.validRoute(route) ? route : "");
            call.resolve(result);
        });
    }

    @Override protected void handleOnNewIntent(Intent intent) {
        if (intent != null && intent.hasExtra(WalletNotifications.ROUTE))
            notifyListeners("walletNotificationOpened", new JSObject(), true);
    }

    @PluginMethod public void openNotificationSettings(PluginCall call) {
        try {
            Intent intent = Build.VERSION.SDK_INT >= 26 ?
                new Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                    .putExtra(android.provider.Settings.EXTRA_APP_PACKAGE, getContext().getPackageName()) :
                new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                    android.net.Uri.parse("package:" + getContext().getPackageName()));
            getActivity().startActivity(intent);
            call.resolve();
        } catch (Exception e) { call.reject("Unable to open notification settings."); }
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

    @PluginMethod public void syncLoanDates(PluginCall call) {
        prefs().edit().putString("loanDates",call.getString("dates","")).apply();
        call.resolve();
    }
}
