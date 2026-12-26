package com.splittrip.app;

import static org.junit.Assert.*;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import org.junit.Test;

public class PaymentParserTest {
    /** Every line of payment-samples.tsv, all failures reported together. */
    @Test public void samples() throws Exception {
        StringBuilder bad = new StringBuilder();
        int n = 0;
        try (BufferedReader r = new BufferedReader(new InputStreamReader(getClass().getResourceAsStream("/payment-samples.tsv"), StandardCharsets.UTF_8))) {
            for (String line; (line = r.readLine()) != null; ) {
                if (line.isEmpty() || line.startsWith("#")) continue;
                String[] c = line.split("\t", 3);
                n++;
                PaymentParser.Payment p = PaymentParser.parse(c[2]);
                String got = p == null ? "-|" : p.amount + "|" + p.payee;
                String want = c[0].equals("-") ? "-|" : Double.parseDouble(c[0]) + "|" + c[1];
                if (!got.equals(want)) bad.append("\n want ").append(want).append(" got ").append(got).append(" <- ").append(c[2]);
            }
        }
        assertTrue("no samples read", n > 50);
        assertEquals("", bad.toString());
    }

    @Test public void nullAndEmpty() {
        assertNull(PaymentParser.parse(null));
        assertNull(PaymentParser.parse(""));
    }
}
