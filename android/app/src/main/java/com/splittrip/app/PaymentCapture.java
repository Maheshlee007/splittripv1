package com.splittrip.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import java.util.Locale;
import java.util.UUID;

/**
 * Takes raw text from the notification listener or the SMS receiver, keeps the ones that are
 * payments, queues them in SharedPreferences for the web app and shows an "Add to expenses?"
 * notification. Works while the WebView is not running.
 */
public final class PaymentCapture {
    static final String PREFS = "splittrip_payments";
    static final String KEY_PENDING = "pending";
    static final String CHANNEL = "payments";
    static final String EXTRA_PAYMENT_ID = "splittrip_payment_id";
    private static final int MAX_PENDING = 20;
    private static final long DEDUPE_MS = 120_000;

    private PaymentCapture() {}

    public static void handle(Context ctx, String source, String text) {
        PaymentParser.Payment p = PaymentParser.parse(text);
        if (p == null) return;
        SharedPreferences prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String key = String.format(Locale.ROOT, "%.2f|%s", p.amount, p.payee.toLowerCase(Locale.ROOT));
        long now = System.currentTimeMillis();
        // The same payment usually arrives twice: once from the UPI app, once from the bank SMS.
        if (key.equals(prefs.getString("last_key", "")) && now - prefs.getLong("last_at", 0) < DEDUPE_MS) return;
        prefs.edit().putString("last_key", key).putLong("last_at", now).apply();

        JSONObject item = new JSONObject();
        String id = UUID.randomUUID().toString();
        try {
            item.put("id", id).put("amount", p.amount).put("payee", p.payee)
                .put("source", source).put("raw", text.length() > 300 ? text.substring(0, 300) : text).put("at", now);
        } catch (JSONException e) { return; }
        JSONArray pending = pending(prefs);
        pending.put(item);
        while (pending.length() > MAX_PENDING) pending.remove(0);
        prefs.edit().putString(KEY_PENDING, pending.toString()).apply();
        notify(ctx, id, p);
    }

    static JSONArray pending(SharedPreferences prefs) {
        try { return new JSONArray(prefs.getString(KEY_PENDING, "[]")); } catch (JSONException e) { return new JSONArray(); }
    }

    static void remove(SharedPreferences prefs, String id) {
        JSONArray cur = pending(prefs), next = new JSONArray();
        for (int i = 0; i < cur.length(); i++) {
            JSONObject o = cur.optJSONObject(i);
            if (o != null && !id.equals(o.optString("id"))) next.put(o);
        }
        prefs.edit().putString(KEY_PENDING, next.toString()).apply();
    }

    private static void notify(Context ctx, String id, PaymentParser.Payment p) {
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null || !NotificationManagerCompat.from(ctx).areNotificationsEnabled()) return;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            nm.createNotificationChannel(new NotificationChannel(CHANNEL, "Payments detected", NotificationManager.IMPORTANCE_DEFAULT));
        }
        Intent open = new Intent(ctx, MainActivity.class)
            .setAction(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
            .putExtra(EXTRA_PAYMENT_ID, id)
            .setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(ctx, id.hashCode(), open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        String amount = p.amount == Math.rint(p.amount) ? String.format(Locale.ROOT, "%,.0f", p.amount) : String.format(Locale.ROOT, "%,.2f", p.amount);
        Notification n = new NotificationCompat.Builder(ctx, CHANNEL)
            .setSmallIcon(android.R.drawable.ic_menu_add)
            .setContentTitle("\u20B9" + amount + " paid to " + p.payee)
            .setContentText("Add it to your expenses? Tap to choose.")
            .setContentIntent(pi).setAutoCancel(true)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .build();
        try { nm.notify(id.hashCode(), n); } catch (SecurityException ignored) { /* POST_NOTIFICATIONS not granted */ }
    }
}
