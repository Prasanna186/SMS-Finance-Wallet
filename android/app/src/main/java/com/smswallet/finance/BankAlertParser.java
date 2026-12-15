package com.smswallet.finance;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Discard the SMS body. Only a compact transaction summary can enter the review queue. */
final class BankAlertParser {
    private static Pattern pattern(String value) { return Pattern.compile(value, Pattern.CASE_INSENSITIVE); }
    private static final Pattern BLOCK = pattern("\\b(otp|one[ -]?time|verification|passcode|password|pin|cvv|security code|failed|failure|declined|unsuccessful|pending|requested|request|scheduled|will be|offer|mandate|due reminder|not (debited|credited|paid))\\b");
    private static final Pattern MONEY = pattern("(?:INR|Rs\\.?|₹)\\s*([0-9][0-9,]*(?:\\.[0-9]{1,2})?)(?![0-9]|\\.\\d)");
    private static final Pattern DEBIT = pattern("\\b(debited|spent|paid|withdrawn|sent|dr)\\b");
    private static final Pattern CREDIT = pattern("\\b(credited|received|deposited|refunded|cashback)\\b");
    private static final Pattern ACCOUNT = pattern("(?:\\b(?:a/c|acct|account|card)\\s*(?:no\\.?|ending(?: in)?)?\\s*[:*-]?\\s*[x*]*|[x*]{2,})\\s*(\\d{4})\\b");
    private static final Pattern REF = pattern("\\b(?:ref(?:erence)?(?:\\s*no\\.?)?|utr|txn(?:\\s*id)?)[:\\s#-]*([a-z0-9]{6,24})\\b");
    private static final Pattern PARTY = pattern("\\b(?:to|at|from|towards|info|vpa)[:\\s]+([a-z][a-z0-9 &._-]{1,34}?)(?=\\s+(?:on|ref(?:no|erence)?|utr|avl|bal|via|using|from|txn|upi|if|a/c|card)\\b|[,;@]|\\.(?:\\s|$)|$)");

    static String extract(String sender, String message, long received) {
        if (sender == null || !sender.matches("(?i)(?:[a-z0-9]{2}-)?[a-z][a-z0-9]{4,10}(?:-[a-z])?")) return null;
        if (message == null || message.length() > 4096 || BLOCK.matcher(message).find()) return null;
        String text = message.replaceAll("\\s+", " ").trim();
        Matcher money = MONEY.matcher(text), account = ACCOUNT.matcher(text);
        boolean debit = DEBIT.matcher(text).find(), credit = CREDIT.matcher(text).find();
        if (debit == credit || !money.find() || !account.find()) return null;
        String value = money.group(1).replace(",", "");
        if (!value.matches("[0-9]{1,10}(?:\\.[0-9]{1,2})?") || Double.parseDouble(value) <= 0) return null;
        if (text.substring(0, money.start()).toLowerCase(Locale.ROOT).matches(".*(?:balance|bal|limit)\\s*[:.-]?\\s*")) return null;
        String merchant = debit ? "Card or UPI" : "Bank credit";
        Matcher party = PARTY.matcher(text);
        while (party.find()) {
            String candidate = party.group(1).trim();
            if (!candidate.matches("(?i)(?:inr|rs|your|account|card|bank|a/c|xx).*") && !candidate.matches(".*\\d{5,}.*")) {
                merchant = candidate;
                break;
            }
        }
        Matcher ref = REF.matcher(text);
        String reference = ref.find() && ref.group(1).matches(".*\\d.*") ? " Ref " + ref.group(1) : "";
        SimpleDateFormat date = new SimpleDateFormat("yyyy-MM-dd",Locale.ROOT);
        date.setTimeZone(TimeZone.getTimeZone("Asia/Kolkata"));
        return "A/C X" + account.group(1) + (debit ? " debited INR " : " credited INR ") +
            value + " info " + merchant + " on " + date.format(new Date(received)) + reference;
    }
}
