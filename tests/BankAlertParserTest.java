package com.smswallet.finance;

public class BankAlertParserTest {
    static String parse(String text) { return BankAlertParser.extract("AD-HDFCBK-S",text,1L); }
    public static void main(String[] args) {
        String debit="Dear user A/C X4821 debited by Rs 640.00 trf to SWIGGY Refno 634991827312. Avl Bal INR 5211";
        String expected="A/C X4821 debited INR 640.00 info SWIGGY on 1970-01-01 Ref 634991827312";
        if (!expected.equals(parse(debit))) throw new AssertionError(parse(debit));
        for(String word:new String[]{"OTP","verification code","pending","failed","not debited","request","scheduled"})
            if(parse(word+" "+debit)!=null) throw new AssertionError(word);
        if(BankAlertParser.extract("+910000000000",debit,1L)!=null) throw new AssertionError("personal sender");
        if(parse("Your account credited by INR 600")!=null) throw new AssertionError("no account mask");
        if(!parse("Your card XX1234 credited INR 999.50 from PAYROLL Ref 12345678").contains("credited INR 999.50 info PAYROLL")) throw new AssertionError("credit");
        System.out.println("Native bank alert parser checks passed");
    }
}
