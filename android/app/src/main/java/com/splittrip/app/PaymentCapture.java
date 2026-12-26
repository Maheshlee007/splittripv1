package com.splittrip.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import java.util.Locale;
import java.util.UUID;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Takes raw text from the notification listener or the SMS receiver, keeps the ones that are
 * payments, queues amount and payee (never the message itself) for the web app and shows an
 * "Add to expenses?" notification. Works while the app is closed.
 */
public final class PaymentCapture {
    static final String PREFS = "splittrip_payments";
    static final String KEY_PENDING = "pending";
    private static final String KEY_RECENT = "recent";
    private static final String CHANNEL = "payments";
    private static final int MAX_PENDING = 50;

    private PaymentCapture() {}

    public static synchronized void handle(Context ctx, String source, String text) {
        PaymentParser.Payment p = PaymentParser.parse(text);
        if (p == null) return;
        SharedPreferences prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        long now = System.currentTimeMillis();
        JSONArray recent = array(prefs, KEY_RECENT);
        boolean isNew = PaymentDedupe.isNew(recent, source, p.amount, text, now);
        SharedPreferences.Editor edit = prefs.edit().putString(KEY_RECENT, recent.toString());
        String id = UUID.randomUUID().toString();
        if (isNew) {
            JSONArray pending = array(prefs, KEY_PENDING);
            try { pending.put(new JSONObject().put("id", id).put("amount", p.amount).put("payee", p.payee).put("source", source).put("at", now)); }
            catch (JSONException e) { return; }
            while (pending.length() > MAX_PENDING) pending.remove(0);
            edit.putString(KEY_PENDING, pending.toString());
        }
        edit.commit(); // the process may be killed as soon as the broadcast returns
        if (isNew) notify(ctx, id, p);
    }

    static JSONArray array(SharedPreferences prefs, String key) {
        try { return new JSONArray(prefs.getString(key, "[]")); } catch (JSONException e) { return new JSONArray(); }
    }

    static synchronized void remove(Context ctx, String id) {
        SharedPreferences prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        JSONArray cur = array(prefs, KEY_PENDING), next = new JSONArray();
        for (int i = 0; i < cur.length(); i++) {
            JSONObject o = cur.optJSONObject(i);
            if (o != null && !id.equals(o.optString("id"))) next.put(o);
        }
        prefs.edit().putString(KEY_PENDING, next.toString()).commit();
        NotificationManagerCompat.from(ctx).cancel(id.hashCode());
    }

    private static void notify(Context ctx, String id, PaymentParser.Payment p) {
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel(CHANNEL, "Payments detected", NotificationManager.IMPORTANCE_HIGH));
        Intent open = new Intent(ctx, MainActivity.class)
            .setAction(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
            .setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(ctx, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        String amount = String.format(Locale.ROOT, p.amount == Math.rint(p.amount) ? "%,.0f" : "%,.2f", p.amount);
        Notification n = new NotificationCompat.Builder(ctx, CHANNEL)
            .setSmallIcon(android.R.drawable.ic_menu_add)
            .setContentTitle("\u20B9" + amount + " paid to " + p.payee)
            .setContentText("Add it to your expenses? Tap to choose.")
            .setContentIntent(pi).setAutoCancel(true)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .build();
        // Without the POST_NOTIFICATIONS permission this shows nothing; the payment still waits in the queue.
        nm.notify(id.hashCode(), n);
    }
}
