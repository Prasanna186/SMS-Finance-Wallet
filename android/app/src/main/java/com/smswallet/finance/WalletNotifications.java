package com.smswallet.finance;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import java.util.HashSet;
import java.util.Set;
import java.util.Arrays;

final class WalletNotifications {
    static final String ROUTE = "wallet_notification_route";
    private static final Set<String> ROUTES = new HashSet<>(Arrays.asList("dashboard", "imports", "budgets", "credit-cards", "loans", "goals", "analytics", "recurring", "settings"));
    static boolean validRoute(String route) { return ROUTES.contains(route); }
    static boolean enabled(Context c) {
        return c.getSharedPreferences("wallet_device", 0).getBoolean("systemNotifications", false);
    }
    static boolean permitted(Context c) {
        return (Build.VERSION.SDK_INT < 33 || c.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED)
            && c.getSystemService(NotificationManager.class).areNotificationsEnabled();
    }
    static boolean show(Context c, int id, String channel, String title, String message, String route) {
        if (!permitted(c) || !validRoute(route)) return false;
        NotificationManager manager = c.getSystemService(NotificationManager.class);
        if (Build.VERSION.SDK_INT >= 26) {
            String name = channel.equals("bills") ? "Bill and loan reminders" :
                channel.equals("imports") ? "Bank alert reviews" : "Wallet alerts";
            int importance = channel.equals("bills") ? NotificationManager.IMPORTANCE_DEFAULT : NotificationManager.IMPORTANCE_HIGH;
            manager.createNotificationChannel(new NotificationChannel(channel, name, importance));
            NotificationChannel existing = manager.getNotificationChannel(channel);
            if (existing != null && existing.getImportance() == NotificationManager.IMPORTANCE_NONE) return false;
        }
        Intent intent = new Intent(c, MainActivity.class).setAction("com.smswallet.finance.NOTIFICATION." + id)
            .putExtra(ROUTE, route).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent open = PendingIntent.getActivity(c, id, intent, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        android.app.Notification publicVersion = new NotificationCompat.Builder(c, channel)
            .setSmallIcon(R.drawable.ic_wallet_notification).setContentTitle("SMS Finance Wallet")
            .setContentText("Open the wallet to view this alert.").build();
        android.app.Notification notification = new NotificationCompat.Builder(c, channel)
            .setSmallIcon(R.drawable.ic_wallet_notification).setContentTitle(title).setContentText(message)
            .setPriority(channel.equals("bills") ? NotificationCompat.PRIORITY_DEFAULT : NotificationCompat.PRIORITY_HIGH)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(message))
            .setContentIntent(open).setAutoCancel(true).setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setPublicVersion(publicVersion).build();
        try { manager.notify(id, notification); return true; } catch (SecurityException ignored) { return false; }
    }
    static synchronized void event(Context c, String owner, String key, String route) {
        if (!enabled(c) || !permitted(c) || owner.isEmpty() || key.isEmpty() || !validRoute(route)) return;
        SharedPreferences prefs = c.getSharedPreferences("wallet_notification_history", 0);
        String ownerKey = "owner:" + owner;
        String marker = route + ":" + key;
        Set<String> seen = new HashSet<>(prefs.getStringSet(ownerKey, new HashSet<>()));
        if (seen.contains(marker)) return;
        String title = route.equals("budgets") ? "Budget alert" : "Wallet alert";
        String message = route.equals("budgets") ? "Your budget needs attention. Tap to review." : "Tap to review your wallet alert.";
        int id = 10000 + ((owner + ":" + marker).hashCode() & 0x3fffffff);
        if (!show(c, id, "wallet", title, message, route)) return;
        Set<String> posted = new HashSet<>(prefs.getStringSet("posted", new HashSet<>()));
        posted.add(String.valueOf(id));
        if (posted.size() > 200) {
            for (String old : posted) {
                try { c.getSystemService(NotificationManager.class).cancel(Integer.parseInt(old)); } catch (NumberFormatException ignored) {}
            }
            posted.clear();
            posted.add(String.valueOf(id));
        }
        if (seen.size() >= 200) seen.clear();
        seen.add(marker);
        prefs.edit().putStringSet(ownerKey, seen).putStringSet("posted", posted).apply();
    }
    static void bankReview(Context c) {
        if (enabled(c) && c.getSharedPreferences("wallet_device", 0).getBoolean("notifyBank", true))
            show(c, 873, "imports", "Bank alert ready", "Open SMS & Imports to review the new alert.", "imports");
    }
    static void cancelEvents(Context c) {
        NotificationManager manager = c.getSystemService(NotificationManager.class);
        manager.cancel(872);
        manager.cancel(873);
        manager.cancel(874);
        SharedPreferences prefs = c.getSharedPreferences("wallet_notification_history", 0);
        for (String id : prefs.getStringSet("posted", new HashSet<>())) {
            try { manager.cancel(Integer.parseInt(id)); } catch (NumberFormatException ignored) {}
        }
        prefs.edit().remove("posted").apply();
    }
}
