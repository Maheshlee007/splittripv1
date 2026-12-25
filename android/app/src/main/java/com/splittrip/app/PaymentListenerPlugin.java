package com.splittrip.app;

import android.Manifest;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.Context;
import android.os.Build;
import android.provider.Settings;
import androidx.core.app.NotificationManagerCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import org.json.JSONArray;
import org.json.JSONException;

/** JS-facing side of payment capture: permissions, the pending queue, and a test hook. */
@CapacitorPlugin(
    name = "PaymentListener",
    permissions = {
        @Permission(alias = "sms", strings = { Manifest.permission.RECEIVE_SMS }),
        @Permission(alias = "notifications", strings = { "android.permission.POST_NOTIFICATIONS" })
    }
)
public class PaymentListenerPlugin extends Plugin {

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences(PaymentCapture.PREFS, Context.MODE_PRIVATE);
    }

    private JSObject statusObject() {
        JSObject o = new JSObject();
        o.put("notificationAccess", NotificationManagerCompat.getEnabledListenerPackages(getContext()).contains(getContext().getPackageName()));
        o.put("sms", getPermissionState("sms").toString());
        o.put("notifications", Build.VERSION.SDK_INT >= 33 ? getPermissionState("notifications").toString() : PermissionState.GRANTED.toString());
        return o;
    }

    @PluginMethod
    public void status(PluginCall call) { call.resolve(statusObject()); }

    @PluginMethod
    public void openNotificationAccess(PluginCall call) {
        Intent i = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(i);
        call.resolve();
    }

    @PluginMethod
    public void requestSms(PluginCall call) {
        if (getPermissionState("sms") == PermissionState.GRANTED) { call.resolve(statusObject()); return; }
        requestPermissionForAlias("sms", call, "permissionDone");
    }

    @PluginMethod
    public void requestNotifications(PluginCall call) {
        if (Build.VERSION.SDK_INT < 33 || getPermissionState("notifications") == PermissionState.GRANTED) { call.resolve(statusObject()); return; }
        requestPermissionForAlias("notifications", call, "permissionDone");
    }

    @PermissionCallback
    private void permissionDone(PluginCall call) { call.resolve(statusObject()); }

    @PluginMethod
    public void getPending(PluginCall call) {
        JSObject o = new JSObject();
        try { o.put("items", new JSArray(PaymentCapture.pending(prefs()).toString())); }
        catch (JSONException e) { o.put("items", new JSArray()); }
        call.resolve(o);
    }

    @PluginMethod
    public void remove(PluginCall call) {
        String id = call.getString("id");
        if (id != null) PaymentCapture.remove(prefs(), id);
        call.resolve();
    }

    /** Feed a sample message through the same path a real one takes, so the flow can be checked without paying anyone. */
    @PluginMethod
    public void test(PluginCall call) {
        String text = call.getString("text", "");
        PaymentParser.Payment p = PaymentParser.parse(text);
        JSObject o = new JSObject();
        o.put("matched", p != null);
        if (p != null) {
            o.put("amount", p.amount);
            o.put("payee", p.payee);
            PaymentCapture.handle(getContext(), "test", text);
        }
        call.resolve(o);
    }
}
