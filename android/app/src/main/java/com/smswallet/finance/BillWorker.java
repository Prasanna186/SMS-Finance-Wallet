package com.smswallet.finance;

import android.app.*;
import android.content.*;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.work.*;
import java.util.Calendar;
import java.util.TimeZone;

public class BillWorker extends Worker {
    public BillWorker(Context context, WorkerParameters params) { super(context,params); }

    @Override public Result doWork() {
        Context context = getApplicationContext();
        SharedPreferences prefs = context.getSharedPreferences("wallet_device",0);
        Calendar now = Calendar.getInstance(TimeZone.getTimeZone("Asia/Kolkata"));
        int stamp = now.get(Calendar.YEAR)*1000 + now.get(Calendar.DAY_OF_YEAR);
        if (!prefs.getBoolean("alerts",false) || !prefs.getBoolean("notifyPayment",true)
            || now.get(Calendar.HOUR_OF_DAY)<8 || now.get(Calendar.HOUR_OF_DAY)>=21) return Result.success();
        String cardTiming = stamp == prefs.getInt("last",0) ? "" : BillDates.timing(now,prefs.getString("days",""));
        String loanTiming = stamp == prefs.getInt("lastLoan",0) ? "" : BillDates.loanTiming(now,prefs.getString("loanDates",""));
        if (cardTiming.isEmpty() && loanTiming.isEmpty()) return Result.success();
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (!manager.areNotificationsEnabled()) return Result.success();
        String message = cardTiming.isEmpty() ? "Check loan installments " + loanTiming + "." :
            loanTiming.isEmpty() ? "Check card due dates " + cardTiming + "." : "Check upcoming card and loan payments.";
        try {
            if (!WalletNotifications.show(context, 871, "bills", "Wallet reminder", message,
                cardTiming.isEmpty() ? "loans" : "credit-cards")) return Result.success();
            SharedPreferences.Editor edit = prefs.edit();
            if (!cardTiming.isEmpty()) edit.putInt("last",stamp);
            if (!loanTiming.isEmpty()) edit.putInt("lastLoan",stamp);
            edit.apply();
        } catch (SecurityException ignored) { /* permission revoked */ }
        return Result.success();
    }
}
