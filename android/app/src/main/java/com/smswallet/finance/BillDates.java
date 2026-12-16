package com.smswallet.finance;

import java.util.Calendar;
import java.text.SimpleDateFormat;
import java.util.Locale;

final class BillDates {
    static String loanTiming(Calendar now, String saved) {
        SimpleDateFormat format = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        format.setTimeZone(now.getTimeZone());
        Calendar next = (Calendar) now.clone();
        next.add(Calendar.DAY_OF_MONTH, 1);
        String dates = "," + saved + ",";
        boolean today = dates.contains("," + format.format(now.getTime()) + ",");
        boolean tomorrow = dates.contains("," + format.format(next.getTime()) + ",");
        if (today && tomorrow) return "today and tomorrow";
        if (today) return "today";
        return tomorrow ? "tomorrow" : "";
    }
    static String timing(Calendar now, String saved) {
        String days = "," + saved + ",";
        Calendar next = (Calendar) now.clone();
        next.add(Calendar.DAY_OF_MONTH,1);
        boolean today = days.contains("," + now.get(Calendar.DAY_OF_MONTH) + ",");
        boolean tomorrow = days.contains("," + next.get(Calendar.DAY_OF_MONTH) + ",");
        if (today && tomorrow) return "today and tomorrow";
        if (today) return "today";
        return tomorrow ? "tomorrow" : "";
    }
}
