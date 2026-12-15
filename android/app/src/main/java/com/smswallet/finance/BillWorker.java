package com.smswallet.finance;

import android.app.*;
import android.content.*;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.work.*;
import java.util.Calendar;

public class BillWorker extends Worker {
    public BillWorker(Context context, WorkerParameters params) { super(context,params); }

    @Override public Result doWork() {
        Context context = getApplicationContext();
        SharedPreferences prefs = context.getSharedPreferences("wallet_device",0);
        Calendar now = Calendar.getInstance();
        int stamp = now.get(Calendar.YEAR)*1000 + now.get(Calendar.DAY_OF_YEAR);
        if (!prefs.getBoolean("alerts",false) || stamp == prefs.getInt("last",0)
            || now.get(Calendar.HOUR_OF_DAY)<8 || now.get(Calendar.HOUR_OF_DAY)>=21) return Result.success();
        String timing = BillDates.timing(now,prefs.getString("days",""));
        if (timing.isEmpty()) return Result.success();
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (!manager.areNotificationsEnabled()) return Result.success();
        if (Build.VERSION.SDK_INT >= 26) manager.createNotificationChannel(
            new NotificationChannel("bills","Card due dates",NotificationManager.IMPORTANCE_DEFAULT));
        PendingIntent open = PendingIntent.getActivity(context,871,new Intent(context,MainActivity.class),
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification notification = new NotificationCompat.Builder(context,"bills")
            .setSmallIcon(android.R.drawable.ic_dialog_info).setContentTitle("Wallet reminder")
            .setContentText("Check card due dates " + timing + ".")
            .setContentIntent(open).setAutoCancel(true).setVisibility(NotificationCompat.VISIBILITY_PRIVATE).build();
        try {
            manager.notify(871,notification);
            prefs.edit().putInt("last",stamp).apply();
        } catch (SecurityException ignored) { /* permission revoked */ }
        return Result.success();
    }
}
