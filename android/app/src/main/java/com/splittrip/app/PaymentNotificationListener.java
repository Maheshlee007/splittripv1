package com.splittrip.app;

import android.app.Notification;
import android.os.Bundle;
import android.provider.Telephony;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;
import java.util.regex.Pattern;

/** Reads notifications of payment apps, bank apps and the SMS app only, and hands the text to PaymentCapture. */
public class PaymentNotificationListener extends NotificationListenerService {
    private static final Set<String> APPS = new HashSet<>(Arrays.asList(
        "com.google.android.apps.nbu.paisa.user", // Google Pay
        "net.one97.paytm",
        "com.dreamplug.androidapp",               // CRED
        "in.amazon.mShop.android.shopping",       // Amazon Pay
        "com.snapwork.hdfc", "com.csam.icici.bank.imobile", "com.axis.mobile", "com.msf.kbank.mobile", "com.Version1"));
    // PhonePe, BHIM, SBI and most other bank apps say so in their package name.
    private static final Pattern PAYMENT_APP = Pattern.compile("bank|upi|phonepe|bhim|\\bsbi|yono|wallet|\\.pay|pay\\b", Pattern.CASE_INSENSITIVE);

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        String app = sbn == null ? null : sbn.getPackageName();
        if (app == null || getPackageName().equals(app)) return;
        if (!APPS.contains(app) && !app.equals(Telephony.Sms.getDefaultSmsPackage(this)) && !PAYMENT_APP.matcher(app).find()) return;
        Notification n = sbn.getNotification();
        if ((n.flags & Notification.FLAG_GROUP_SUMMARY) != 0 || n.extras == null) return;
        Bundle ex = n.extras;
        CharSequence title = ex.getCharSequence(Notification.EXTRA_TITLE);
        CharSequence body = ex.getCharSequence(Notification.EXTRA_BIG_TEXT);
        if (body == null || body.length() == 0) body = ex.getCharSequence(Notification.EXTRA_TEXT);
        String text = (title == null ? "" : title + ". ") + (body == null ? "" : body);
        if (!text.isEmpty()) PaymentCapture.handle(getApplicationContext(), app, text);
    }
}
