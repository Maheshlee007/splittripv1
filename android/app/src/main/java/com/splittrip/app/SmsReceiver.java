package com.splittrip.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.provider.Telephony;
import android.telephony.SmsMessage;

/** Incoming SMS (bank / UPI alerts) -> PaymentCapture. Needs RECEIVE_SMS granted from the Me page. */
public class SmsReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (!Telephony.Sms.Intents.SMS_RECEIVED_ACTION.equals(intent.getAction())) return;
        SmsMessage[] msgs = Telephony.Sms.Intents.getMessagesFromIntent(intent);
        if (msgs == null || msgs.length == 0) return;
        StringBuilder body = new StringBuilder();
        String from = "";
        for (SmsMessage m : msgs) {
            if (m == null) continue;
            if (from.isEmpty() && m.getDisplayOriginatingAddress() != null) from = m.getDisplayOriginatingAddress();
            if (m.getMessageBody() != null) body.append(m.getMessageBody());
        }
        // Banks send from a name such as VM-HDFCBK. A text from a phone number is a person, not a payment alert.
        if (body.length() == 0 || from.replaceAll("[\\s\\-]", "").matches("\\+?\\d{10,}")) return;
        PaymentCapture.handle(context.getApplicationContext(), "sms", body.toString());
    }
}
