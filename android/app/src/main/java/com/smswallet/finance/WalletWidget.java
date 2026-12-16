package com.smswallet.finance;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.widget.RemoteViews;

public class WalletWidget extends AppWidgetProvider {
    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences("wallet_widget", 0); }
    static void update(Context c, String budget, String payments, String balance) {
        AppWidgetManager manager = AppWidgetManager.getInstance(c);
        int[] ids = manager.getAppWidgetIds(new ComponentName(c, WalletWidget.class));
        prefs(c).edit().putString("budget", budget.substring(0, Math.min(80, budget.length())))
            .putString("payments", payments.substring(0, Math.min(80, payments.length())))
            .putString("balance", balance.substring(0, Math.min(80, balance.length()))).apply();
        render(c, manager, ids);
    }
    static void clear(Context c) {
        prefs(c).edit().clear().apply();
        render(c, AppWidgetManager.getInstance(c), AppWidgetManager.getInstance(c)
            .getAppWidgetIds(new ComponentName(c, WalletWidget.class)));
    }
    private static void render(Context c, AppWidgetManager manager, int[] ids) {
        for (int id : ids) {
            RemoteViews views = new RemoteViews(c.getPackageName(), R.layout.wallet_widget);
            views.setTextViewText(R.id.widget_budget, prefs(c).getString("budget", "Open wallet to update"));
            views.setTextViewText(R.id.widget_payments, prefs(c).getString("payments", "Your upcoming payments"));
            views.setTextViewText(R.id.widget_balance, prefs(c).getString("balance", ""));
            Intent intent = new Intent(c, MainActivity.class).setAction("com.smswallet.finance.WIDGET." + id)
                .putExtra(WalletNotifications.ROUTE, "dashboard")
                .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            views.setOnClickPendingIntent(R.id.widget_root, PendingIntent.getActivity(c, id, intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
            manager.updateAppWidget(id, views);
        }
    }
    @Override public void onUpdate(Context c, AppWidgetManager manager, int[] ids) { render(c, manager, ids); }
    @Override public void onDisabled(Context c) { prefs(c).edit().clear().apply(); }
}
