package com.splittrip.app;

import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Pulls "amount paid to whom" out of a UPI-app notification or a bank SMS. Pure, testable.
 * Every message format it is known to handle (or must ignore) is a line in
 * src/test/resources/payment-samples.tsv; add a real message there before changing a pattern.
 */
public final class PaymentParser {
    public static final class Payment {
        public final double amount;
        public final String payee;
        Payment(double amount, String payee) { this.amount = amount; this.payee = payee; }
    }

    private static Pattern re(String s) { return Pattern.compile(s, Pattern.CASE_INSENSITIVE); }

    private static final String NUM = "(\\d[\\d,]*(?:\\.\\d{1,2})?)";

    /** Warnings and helpline numbers after the payment itself; they contain misleading "to 9215..." text. */
    private static final Pattern FOOTER = re("\\b(?:not (?:you|u|done by you)\\b|if not (?:you|done)|sms block|call \\d|fwd this|to block|dispute|avl|avail|available|bal(?:ance)?\\b[ :])");
    /** Not a payment that has happened: codes, failures, requests, reminders, offers, and money coming in. */
    private static final Pattern IGNORE = re(
        "\\b(?:otp|one.time.password|verification code"
        + "|failed|failure|declined|unsuccessful|not processed|could not be|reversed|reversal|refund(?:ed)?|cashback"
        + "|request(?:ed|s|ing)?|pay now|will be|would be|is due|due (?:on|date|by|in)|due:|overdue|statement|min(?:imum)? due|total due|reminder|scheduled|standing instruction|autopay set"
        + "|eligible|pre.?approved|apply now|offer|off on|\\d+% off|coupon|win|won|lottery|congratulations"
        + "|paid you|sent you|paid to you|received|recvd|added to|money added)\\b");
    private static final Pattern DEBIT = re("\\b(?:paid|debited|debit|dr|sent|spent|withdrawn|transferred|purchase|payment of|txn of|trnsctn of|(?:neft|imps|rtgs) of)\\b");
    /** "credited" alone is income; "debited ... X credited" (ICICI) is a payment to X. */
    private static final Pattern CREDIT = re("\\b(?:credited|credit alert|credit of)\\b");
    private static final Pattern AMOUNT = re(
        "(?:\u20B9|\\brs\\.?|\\binr)\\s*[:.]?\\s*(?:rs\\.?\\s*)?" + NUM
        + "|" + NUM + "\\s*(?:\u20B9|rs\\b|inr\\b)"
        + "|\\b(?:debited (?:by|for|with)|paid|sent|emi of)\\s+" + NUM);

    private static final String NAME = "([A-Za-z][A-Za-z0-9&.'@_*\\- ]{1,40}?)";
    private static final String STOP = "(?=\\s+(?:on|via|using|thru|through|ref|refno|upi|for|from|successfully|is|has|was|a/c|dt|txn|rrn|at|and|with|in|today|yesterday)\\b|\\s+\\d|\\s*[,;:()\\n]|\\.(?:\\s|$)|\\s*$)";
    private static final Pattern[] PAYEE = {
        re("[;,]\\s*" + NAME + "\\s+credited\\b"),                         // ICICI: "debited for Rs 598; Dominos Pizza credited"
        re("\\bcredited to\\s+(?!(?:your|a/c|acct?|account)\\b)" + NAME + STOP),
        re("\\b(?:to|towards|trf to|transfer to)\\s+(?:vpa\\s+)?(?!(?:your|you|a/c|acct?|account|vpa|the|upi|bank)\\b)" + NAME + STOP),
        re("\\bat\\s+" + NAME + STOP),
        re("\\bupi/(?:p2[am]/)?\\d+[/\\-]" + NAME + "(?=[/.]|" + STOP.substring(3)),   // Axis/HDFC: UPI/P2M/412839/BIGBASKET
        re("\\b(?:spent|debited)\\b.*?\\bon\\s+\\d[\\w-]+\\s+(?:on|at)\\s+" + NAME + STOP), // ICICI card: "spent ... on 02-Jun-26 on AMAZON"
        re("\\bVPA\\s+([\\w.\\-]{2,}@[a-z]{2,})"),
        re("([\\w.\\-]{2,}@[a-z]{2,})"),
    };

    private PaymentParser() {}

    /** @return the payment, or null when the text is not an outgoing payment. */
    public static Payment parse(String text) {
        if (text == null) return null;
        String t = text.replace('\u00A0', ' ').replaceAll("\\s+", " ").trim();
        if (IGNORE.matcher(t).find()) return null;
        Matcher foot = FOOTER.matcher(t);
        // Some alerts start with the balance or the warning; only cut when something is left in front.
        if (foot.find() && foot.start() > 20) t = t.substring(0, foot.start()).trim();

        Matcher debit = DEBIT.matcher(t);
        if (!debit.find()) return null;
        Matcher credit = CREDIT.matcher(t);
        if (credit.find() && credit.start() < debit.start()) return null;

        Matcher m = AMOUNT.matcher(t);
        if (!m.find()) return null;
        String raw = m.group(1) != null ? m.group(1) : m.group(2) != null ? m.group(2) : m.group(3);
        double amount = Double.parseDouble(raw.replace(",", ""));
        if (amount <= 0) return null;
        return new Payment(amount, payee(t));
    }

    private static String payee(String t) {
        for (Pattern p : PAYEE) {
            Matcher m = p.matcher(t);
            if (!m.find()) continue;
            String s = m.group(1).trim();
            int at = s.indexOf('@');
            if (at > 0) s = s.substring(0, at); // "swiggy@ybl" -> "swiggy"
            s = s.replaceAll("[.\\-_* ]+$", "");
            if (s.length() >= 2) return s.equals(s.toLowerCase(Locale.ROOT)) ? Character.toUpperCase(s.charAt(0)) + s.substring(1) : s;
        }
        return "Payment";
    }
}
