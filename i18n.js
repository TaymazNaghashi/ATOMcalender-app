/* Calendar strings in English and Farsi, plus locale-aware date / time / number formatting.
 * I18n.set(persian) switches the language and the document's direction (<html dir lang>).
 * Calendar-only for now (web/apps/calendar/app); the other apps can adopt it from web/kit later. */
(function (root) {
  "use strict";
  const J = root.Jalali;
  const S = {
    day: ["Day", "روز"], three: ["3 Day", "۳ روز"], week: ["Week", "هفته"], month: ["Month", "ماه"], agenda: ["Agenda", "برنامه"],
    today: ["Today", "امروز"], tomorrow: ["Tomorrow", "فردا"], yesterday: ["Yesterday", "دیروز"], allDay: ["all-day", "تمام‌روز"], allDayLong: ["All day", "تمام روز"],
    settings: ["Settings", "تنظیمات"], calendars: ["Calendars", "تقویم‌ها"], newEvent: ["New event", "رویداد جدید"], event: ["Event", "رویداد"],
    prev: ["Previous", "قبلی"], next: ["Next", "بعدی"], search: ["Search", "جستجو"],
    title: ["Title", "عنوان"], calendar: ["Calendar", "تقویم"], date: ["Date", "تاریخ"], starts: ["Starts", "شروع"], ends: ["Ends", "پایان"],
    endsNextDay: ["Ends the next day", "پایان در روز بعد"], lastDay: ["Last day", "روز آخر"], multiDay: ["Several days", "چند روزه"],
    repeat: ["Repeat", "تکرار"], until: ["Until", "تا"], every: ["Every", "هر"], location: ["Location", "مکان"], notes: ["Notes", "یادداشت"],
    optional: ["Optional", "اختیاری"], add: ["Add", "افزودن"], save: ["Save", "ذخیره"], saveAnyway: ["Save anyway", "با این حال ذخیره کن"],
    delete: ["Delete event", "حذف رویداد"], all: ["All", "همه"], only: ["Only {0}", "فقط {0}"], thisOnly: ["This event only", "فقط همین یکی"],
    allEvents: ["All events in the series", "همه‌ی تکرارها"], editWhich: ["Change only this occurrence, or the whole series?", "فقط همین مورد تغییر کند یا همه‌ی تکرارها؟"],
    never: ["Never", "هرگز"], daily: ["Every day", "هر روز"], weekly: ["Every week", "هر هفته"], monthly: ["Every month", "هر ماه"], yearly: ["Every year", "هر سال"],
    unitDay: ["days", "روز"], unitWeek: ["weeks", "هفته"], unitMonth: ["months", "ماه"], unitYear: ["years", "سال"],
    onDay: ["On day {0}", "روز {0} ماه"], onNth: ["On the {0} {1}", "{0} {1} ماه"], followCal: ["Months of", "بر اساس ماه‌های"],
    jalali: ["Iranian (Jalali)", "شمسی"], gregorian: ["Gregorian", "میلادی"],
    nth1: ["first", "اولین"], nth2: ["second", "دومین"], nth3: ["third", "سومین"], nth4: ["fourth", "چهارمین"], "nth-1": ["last", "آخرین"],
    reminders: ["Reminders", "یادآوری"], remAt: ["At start", "سر وقت"], rem10: ["10 min", "۱۰ دقیقه"], rem30: ["30 min", "۳۰ دقیقه"],
    rem60: ["1 hour", "۱ ساعت"], rem1440: ["1 day", "۱ روز"], timeZone: ["Time zone", "منطقه‌ی زمانی"], tzHelp: ["Leave empty to use this device's clock", "خالی = ساعت همین دستگاه"],
    quick: ["Quick add", "افزودن سریع"], quickPh: ["e.g. next Tue 3pm-4pm standup · فردا ساعت ۵ جلسه", "مثلاً: فردا ساعت ۵ عصر جلسه · ۲۰ آذر دندانپزشکی"],
    findFree: ["Find a free time", "پیدا کردن وقت آزاد"], noFree: ["No free slot that long this day", "وقت آزادی به این اندازه در این روز نیست"],
    needTitle: ["Give it a title.", "یک عنوان بنویسید."], badDate: ["That date doesn't exist.", "این تاریخ وجود ندارد."],
    sameTime: ["It can't end the moment it starts.", "زمان پایان نمی‌تواند با شروع یکی باشد."], endBefore: ["The last day is before the first.", "روز آخر قبل از روز اول است."],
    untilBefore: ["'Until' is before the first day.", "تاریخ «تا» قبل از روز اول است."],
    overlaps: ["Overlaps:", "تداخل با:"], saved: ["Saved", "ذخیره شد"], added: ["Added · {0}", "اضافه شد · {0}"], deleted: ["Deleted", "حذف شد"],
    nothingDay: ["Nothing on this day", "در این روز برنامه‌ای نیست"], openDay: ["Open day", "باز کردن روز"], nothing60: ["Nothing in the next 60 days", "در ۶۰ روز آینده برنامه‌ای نیست"],
    tapPlus: ["Tap + to add an event.", "برای افزودن رویداد + را بزنید."], holiday: ["Holiday", "مناسبت"], dayOff: ["day off", "تعطیل"],
    show: ["Show", "نمایش"], holidaysHead: ["Holidays and occasions", "تعطیلات و مناسبت‌ها"], namesColours: ["Names and colours", "نام و رنگ"], addCal: ["Add calendar", "افزودن تقویم"],
    persianDates: ["Iranian calendar (Farsi)", "تقویم شمسی (فارسی)"], weekStartSat: ["Weeks start on Saturday and Friday is the weekend.", "هفته از شنبه شروع می‌شود و جمعه تعطیل است."],
    importIcs: ["Import .ics", "وارد کردن ‎.ics"], exportIcs: ["Export .ics", "خروجی ‎.ics"], imported: ["Imported {0} new, updated {1}", "{0} مورد جدید وارد و {1} مورد به‌روز شد"],
    icsBad: ["No events found in that file", "رویدادی در این فایل پیدا نشد"], notifications: ["Reminder notifications", "اعلان یادآوری"],
    notifHelp: ["Reminders pop up while the app is open (and on the laptop while ATOM runs).", "یادآوری‌ها وقتی برنامه باز است (و روی لپ‌تاپ وقتی ATOM روشن است) نمایش داده می‌شوند."],
    searchPh: ["Search events…", "جستجوی رویدادها…"], noResults: ["Nothing matches", "چیزی پیدا نشد"], continues: ["continues", "ادامه"],
    layer_work: ["Work / School", "کار / مدرسه"], layer_personal: ["Personal", "شخصی"], layer_birthdays: ["Birthdays", "تولدها"], layer_shared: ["Shared", "مشترک"],
    hol_iran: ["Persian occasions", "مناسبت‌های ایرانی"], hol_canada: ["Canadian holidays", "تعطیلات کانادا"],
  };
  const EN_WD = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const EN_WD3 = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const EN_MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const EN_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

  let fa = false;
  const t = (key, ...args) => {
    const row = S[key];
    let s = row ? row[fa ? 1 : 0] : key;
    args.forEach((a, i) => { s = s.replace(`{${i}}`, a); });
    return s;
  };
  const num = (v) => (fa ? J.digits(v) : String(v));
  function set(persian) {
    fa = !!persian;
    const el = document.documentElement;
    el.lang = fa ? "fa" : "en";
    el.dir = "ltr";   // the layout never mirrors (user choice); Persian text runs right-to-left inside its own box (app.css)
  }
  const strip = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const diff = (a, b) => Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 864e5);

  /* "17:30" -> "5:30 PM" / "۱۷:۳۰" */
  function clock(hhmm) {
    if (!hhmm) return "";
    if (fa) return J.digits(hhmm.replace(/^0(?=\d)/, ""));
    const [h, m] = hhmm.split(":").map(Number);
    try { return new Date(2000, 0, 1, h, m).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }); } catch (e) { return hhmm; }
  }
  /* compact: 5p, 5:30p (12 h locales), 17:30; Farsi: ۱۷ / ۱۷:۳۰. Only drops ":00" next to an AM/PM mark. */
  function shortClock(hhmm) {
    if (!hhmm) return "";
    if (fa) return J.digits(hhmm.endsWith(":00") ? String(+hhmm.slice(0, 2)) : hhmm.replace(/^0(?=\d)/, ""));
    const s = clock(hhmm), ampm = /\s?([AaPp])\.?[Mm]\.?$/.exec(s);
    if (!ampm) return s;
    return s.slice(0, ampm.index).replace(/:00$/, "") + ampm[1].toLowerCase();
  }
  const gutter = (h) => (fa ? J.digits(h) : shortClock(`${String(h).padStart(2, "0")}:00`));
  const weekday = (d, long = false) => (fa ? J.WEEKDAYS[d.getDay()] : (long ? EN_WD : EN_WD3)[d.getDay()]);
  const weekdayLetter = (d) => (fa ? J.SHORT_BY_DAY[d.getDay()] : EN_WD3[d.getDay()][0]);
  const dayNum = (d) => (fa ? J.digits(J.fromDate(d).d) : String(d.getDate()));
  /* "3 Dec" / "۱۲ آذر" (+ year when it isn't this year) */
  function shortDate(d, withYear) {
    if (fa) { const j = J.fromDate(d), jt = J.fromDate(new Date()); return `${J.digits(j.d)} ${J.MONTHS[j.m - 1]}${withYear || j.y !== jt.y ? " " + J.digits(j.y) : ""}`; }
    return `${d.getDate()} ${EN_MON[d.getMonth()]}${withYear || d.getFullYear() !== new Date().getFullYear() ? " " + d.getFullYear() : ""}`;
  }
  function longDate(d) { return `${weekday(d, true)}${fa ? "" : ","} ${shortDate(d, true)}`; }
  /* the other calendar's name for the same day, for the date picker */
  function altDate(d) {
    if (fa) return `${d.getDate()} ${EN_MON[d.getMonth()]} ${d.getFullYear()}`;
    const j = J.fromDate(d);
    return `${j.d} ${J.EN_MONTHS[j.m - 1]} ${j.y}`;
  }
  function monthTitle(d) {
    if (fa) { const j = J.fromDate(d); return `${J.MONTHS[j.m - 1]} ${J.digits(j.y)}`; }
    return `${EN_MONTHS[d.getMonth()]} ${d.getFullYear()}`;
  }
  /* range titles for the time grid */
  function rangeTitle(a, b, narrow) {
    if (fa) {
      const ja = J.fromDate(a), jb = J.fromDate(b);
      if (+a === +b) return `${J.WEEKDAYS[a.getDay()]} ${J.digits(ja.d)} ${J.MONTHS[ja.m - 1]}`;
      if (ja.m === jb.m) return `${J.MONTHS[ja.m - 1]} ${J.digits(ja.y)}`;
      return `${J.MONTHS[ja.m - 1]} – ${J.MONTHS[jb.m - 1]}${narrow ? "" : " " + J.digits(jb.y)}`;
    }
    if (+a === +b) return `${EN_WD[a.getDay()]}, ${a.getDate()} ${EN_MON[a.getMonth()]}`;
    if (a.getMonth() === b.getMonth()) return narrow ? `${EN_MON[a.getMonth()]} ${a.getFullYear()}` : `${EN_MONTHS[a.getMonth()]} ${a.getFullYear()}`;
    return narrow ? `${EN_MON[a.getMonth()]} – ${EN_MON[b.getMonth()]}` : `${EN_MON[a.getMonth()]} – ${EN_MON[b.getMonth()]} ${b.getFullYear()}`;
  }
  /* Today, Tomorrow, a weekday this week, else a date */
  function dayLabel(d, today = new Date()) {
    const n = diff(strip(today), strip(d));
    if (n === 0) return t("today");
    if (n === 1) return t("tomorrow");
    if (n === -1) return t("yesterday");
    if (n > 1 && n < 7) return weekday(d, true);
    return shortDate(d);
  }
  const minsLabel = (m) => (fa ? `${J.digits(m)} دقیقه` : m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? " " + (m % 60) + "m" : ""}` : `${m}m`);
  const layerName = (l) => (S["layer_" + l.id] && l.name === S["layer_" + l.id][0] ? t("layer_" + l.id) : l.name);
  const isRtlText = (s) => /^[^A-Za-z֐-ࣿ]*[֐-ࣿ]/.test(s || "");

  root.I18n = { t, num, set, get fa() { return fa; }, clock, shortClock, gutter, weekday, weekdayLetter, dayNum, shortDate, longDate, altDate,
    monthTitle, rangeTitle, dayLabel, minsLabel, layerName, isRtlText, EN_MON, EN_WD3 };
})(window);
