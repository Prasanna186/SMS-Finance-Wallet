package com.smswallet.finance;

import java.util.Calendar;

final class BillDates {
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
