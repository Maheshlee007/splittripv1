package com.splittrip.app;

import static org.junit.Assert.*;
import org.junit.Test;

public class PaymentParserTest {
    private static PaymentParser.Payment p(String s) { return PaymentParser.parse(s); }

    @Test public void gpay() {
        PaymentParser.Payment x = p("Payment successful. You paid \u20B9250 to Swiggy using UPI.");
        assertNotNull(x); assertEquals(250, x.amount, 0.001); assertEquals("Swiggy", x.payee);
    }
    @Test public void phonepe() {
        PaymentParser.Payment x = p("Paid \u20B91,249.50 to Zomato Ltd. Txn ID T2312");
        assertNotNull(x); assertEquals(1249.5, x.amount, 0.001); assertEquals("Zomato Ltd", x.payee);
    }
    @Test public void bankSmsWithVpa() {
        PaymentParser.Payment x = p("Your A/c XX1234 is debited by Rs.500.00 on 26-12-26 to VPA bigbazaar@ybl (UPI Ref no 1234). -HDFC Bank");
        assertNotNull(x); assertEquals(500, x.amount, 0.001); assertEquals("Bigbazaar", x.payee);
    }
    @Test public void bankSmsDebitedAndCredited() {
        PaymentParser.Payment x = p("INR 1200 debited from A/c 9876 and credited to Rahul Sharma via UPI");
        assertNotNull(x); assertEquals(1200, x.amount, 0.001); assertEquals("Rahul Sharma", x.payee);
    }
    @Test public void creditIsIgnored() {
        assertNull(p("Rs.3000 credited to your A/c XX1234 by UPI from Ravi"));
        assertNull(p("You received \u20B9500 from Anu"));
    }
    @Test public void otpAndChatterIgnored() {
        assertNull(p("123456 is your OTP for payment of Rs.999. Do not share."));
        assertNull(p("Hey, did you pay the hotel yet?"));
        assertNull(p("Your order has been shipped"));
    }
    @Test public void noPayeeFallsBack() {
        PaymentParser.Payment x = p("Rs 80 debited for UPI txn");
        assertNotNull(x); assertEquals("Payment", x.payee);
    }
}
