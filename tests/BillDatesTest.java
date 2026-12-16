package com.smswallet.finance;

import java.util.*;

public class BillDatesTest {
    public static void main(String[] args) {
        Calendar end = new GregorianCalendar(2028, Calendar.FEBRUARY, 29);
        assert BillDates.timing(end,"1,20").equals("tomorrow");
        Calendar first = new GregorianCalendar(2027, Calendar.JANUARY, 1);
        assert BillDates.timing(first,"11,21").isEmpty();
        assert BillDates.timing(first,"1,2").equals("today and tomorrow");
        assert BillDates.timing(first,"1").equals("today");
        assert BillDates.timing(first,"").isEmpty();
        Calendar yearEnd = new GregorianCalendar(2026, Calendar.DECEMBER, 31);
        assert BillDates.loanTiming(yearEnd,"2026-12-31,2027-01-01").equals("today and tomorrow");
        assert BillDates.loanTiming(end,"2028-03-01").equals("tomorrow");
        assert BillDates.loanTiming(first,"2026-01-01,2027-01-11").isEmpty();
    }
}
