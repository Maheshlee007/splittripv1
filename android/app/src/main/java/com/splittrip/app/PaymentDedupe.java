package com.splittrip.app;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * One payment is usually reported two or three times: by the UPI app, by the bank SMS, and by the SMS
 * app's own notification. Reports of the same amount from different sources within the window are one
 * payment; a second report from the same source is a second payment, unless the text is identical
 * (apps re-post their notification). Pure, testable; the state is a JSON array kept in preferences.
 */
final class PaymentDedupe {
    static final long WINDOW_MS = 10 * 60_000;
    private PaymentDedupe() {}

    /** True for a payment not reported before. Either way the report is recorded in state. */
    static boolean isNew(JSONArray state, String source, double amount, String text, long now) {
        for (int i = state.length() - 1; i >= 0; i--) {
            JSONObject e = state.optJSONObject(i);
            if (e == null || now - e.optLong("at") > WINDOW_MS) state.remove(i);
        }
        int hash = text.hashCode();
        for (int i = 0; i < state.length(); i++) {
            JSONObject seen = state.optJSONObject(i).optJSONObject("seen");
            if (seen != null && seen.has(source) && seen.optInt(source) == hash) return false;
        }
        try {
            for (int i = 0; i < state.length(); i++) {
                JSONObject e = state.getJSONObject(i), seen = e.getJSONObject("seen");
                if (Math.abs(e.getDouble("amount") - amount) < 0.005 && !seen.has(source)) { seen.put(source, hash); return false; }
            }
            state.put(new JSONObject().put("amount", amount).put("at", now).put("seen", new JSONObject().put(source, hash)));
        } catch (org.json.JSONException ex) { /* only non-finite numbers throw, and the parser never returns one */ }
        return true;
    }
}
