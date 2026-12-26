package com.splittrip.app;

import static org.junit.Assert.*;
import org.json.JSONArray;
import org.junit.Test;

public class PaymentDedupeTest {
    private final JSONArray s = new JSONArray();
    private boolean isNew(String source, double amount, String text, long at) { return PaymentDedupe.isNew(s, source, amount, text, at); }

    @Test public void sameReportFromAppBankAndSmsApp() {
        assertTrue(isNew("gpay", 250, "paid 250 to Swiggy", 0));
        assertFalse(isNew("sms", 250, "debited 250 SWIGGY LIMITED ref 1", 5_000));
        assertFalse(isNew("messages", 250, "debited 250 SWIGGY LIMITED ref 1", 6_000));
    }
    @Test public void twoRealPaymentsOfTheSameAmount() {
        assertTrue(isNew("sms", 20, "debited 20 TEA ref 1", 0));
        assertFalse(isNew("messages", 20, "debited 20 TEA ref 1", 1_000));
        assertTrue(isNew("sms", 20, "debited 20 TEA ref 2", 60_000));
        assertFalse(isNew("messages", 20, "debited 20 TEA ref 2", 61_000));
    }
    @Test public void repostedNotificationAndExpiry() {
        assertTrue(isNew("gpay", 20, "paid 20 to Tea", 0));
        assertFalse(isNew("gpay", 20, "paid 20 to Tea", 30_000));
        assertTrue(isNew("gpay", 20, "paid 20 to Tea", PaymentDedupe.WINDOW_MS + 1));
    }
}
