package com.splittrip.app;

import android.app.Notification;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

/** Reads other apps' notifications (GPay, PhonePe, Paytm, bank apps, the SMS app) and hands the text to PaymentCapture. */
public class PaymentNotificationListener extends NotificationListenerService {
    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        if (sbn == null || getPackageName().equals(sbn.getPackageName())) return;
        if ((sbn.getNotification().flags & Notification.FLAG_GROUP_SUMMARY) != 0) return;
        Bundle ex = sbn.getNotification().extras;
        if (ex == null) return;
        StringBuilder sb = new StringBuilder();
        for (String k : new String[] { Notification.EXTRA_TITLE, Notification.EXTRA_TEXT, Notification.EXTRA_BIG_TEXT, Notification.EXTRA_SUB_TEXT }) {
            CharSequence v = ex.getCharSequence(k);
            if (v != null && v.length() > 0) sb.append(v).append(". ");
        }
        if (sb.length() == 0) return;
        PaymentCapture.handle(getApplicationContext(), sbn.getPackageName(), sb.toString());
    }
}
