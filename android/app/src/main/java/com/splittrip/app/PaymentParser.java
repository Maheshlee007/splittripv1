package com.splittrip.app;

import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Pulls "amount paid to whom" out of a UPI-app notification or a bank/UPI SMS. Pure, testable. */
public final class PaymentParser {
    public static final class Payment {
        public final double amount;
        public final String payee;
        Payment(double amount, String payee) { this.amount = amount; this.payee = payee; }
    }

    private static final Pattern AMOUNT = Pattern.compile(
        "(?:\u20B9|rs\\.?|inr)\\s*([\\d,]+(?:\\.\\d{1,2})?)|([\\d,]+(?:\\.\\d{1,2})?)\\s*(?:\u20B9|rs\\b|inr\\b)",
        Pattern.CASE_INSENSITIVE);
    private static final Pattern DEBIT = Pattern.compile(
        "\\b(paid|debited|sent|spent|payment|purchase|withdrawn|transferred|txn)\\b", Pattern.CASE_INSENSITIVE);
    private static final Pattern CREDIT = Pattern.compile(
        "\\b(credited|received|refund(?:ed)?|cashback|reversed)\\b", Pattern.CASE_INSENSITIVE);
    private static final Pattern OTP = Pattern.compile("\\b(otp|one.time.password|verification code)\\b", Pattern.CASE_INSENSITIVE);
    // "to Swiggy", "at Big Bazaar", "towards Zomato" ... stop at the next connector / punctuation.
    private static final Pattern PAYEE = Pattern.compile(
        "\\b(?:to|at|towards)\\s+(?:vpa\\s+)?([A-Za-z0-9][A-Za-z0-9&.'@_\\- ]{1,40}?)(?=\\s+(?:on|via|using|ref|upi|for|from|successfully|is|has|was|a/c)\\b|[.,;()\\n]|$)",
        Pattern.CASE_INSENSITIVE);
    private static final Pattern VPA = Pattern.compile("([\\w.\\-]{2,}@[a-z]{2,})", Pattern.CASE_INSENSITIVE);

    private PaymentParser() {}

    /** @return the payment, or null when the text is not an outgoing payment. */
    public static Payment parse(String text) {
        if (text == null) return null;
        String t = text.replace('\u00A0', ' ').trim();
        if (t.isEmpty() || OTP.matcher(t).find()) return null;
        if (!DEBIT.matcher(t).find() && !t.toLowerCase(Locale.ROOT).contains("paid")) return null;
        if (CREDIT.matcher(t).find() && !Pattern.compile("\\b(debited|paid|sent)\\b", Pattern.CASE_INSENSITIVE).matcher(t).find()) return null;

        Matcher m = AMOUNT.matcher(t);
        if (!m.find()) return null;
        String raw = m.group(1) != null ? m.group(1) : m.group(2);
        double amount;
        try { amount = Double.parseDouble(raw.replace(",", "")); } catch (NumberFormatException e) { return null; }
        if (amount <= 0) return null;

        String payee = null;
        Matcher p = PAYEE.matcher(t);
        if (p.find()) payee = p.group(1).trim();
        if (payee == null || payee.isEmpty()) {
            Matcher v = VPA.matcher(t);
            if (v.find()) payee = v.group(1);
        }
        if (payee == null) payee = "Payment";
        // "swiggy@ybl" -> "swiggy"
        int at = payee.indexOf('@');
        if (at > 0) payee = payee.substring(0, at);
        payee = payee.replaceAll("\\s{2,}", " ").trim();
        if (payee.length() > 40) payee = payee.substring(0, 40).trim();
        return new Payment(amount, capitalize(payee));
    }

    private static String capitalize(String s) {
        if (s.isEmpty() || !s.equals(s.toLowerCase(Locale.ROOT))) return s;
        return Character.toUpperCase(s.charAt(0)) + s.substring(1);
    }
}
