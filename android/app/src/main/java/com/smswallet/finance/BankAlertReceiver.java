package com.smswallet.finance;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.provider.Telephony;
import android.telephony.SmsMessage;
import java.util.concurrent.Executors;
import java.util.concurrent.Executor;

public final class BankAlertReceiver extends BroadcastReceiver {
    private static final Executor worker = Executors.newSingleThreadExecutor();

    @Override public void onReceive(Context context, Intent intent) {
        if (!Telephony.Sms.Intents.SMS_RECEIVED_ACTION.equals(intent.getAction()) ||
            !AlertStore.enabled(context)) return;
        PendingResult pending = goAsync();
        worker.execute(() -> {
            try {
                String owner = AlertStore.owner(context);
                if (owner.isEmpty()) return;
                SmsMessage[] parts = Telephony.Sms.Intents.getMessagesFromIntent(intent);
                if (parts == null || parts.length == 0) return;
                String sender = parts[0].getOriginatingAddress();
                if (sender == null) return;
                StringBuilder body = new StringBuilder();
                for (SmsMessage part : parts) {
                    if (!sender.equals(part.getOriginatingAddress()) || part.getMessageBody() == null) return;
                    body.append(part.getMessageBody());
                }
                long time = parts[0].getTimestampMillis();
                String summary = BankAlertParser.extract(sender,body.toString(),time > 0 ? time : System.currentTimeMillis());
                if (summary != null && AlertStore.add(context,owner,summary)) WalletNotifications.bankReview(context);
            } catch (Exception ignored) {
                // Never log private message contents, even when a malformed alert is rejected.
            } finally { pending.finish(); }
        });
    }
}
