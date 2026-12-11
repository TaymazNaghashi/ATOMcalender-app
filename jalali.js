/* The Iranian (Solar Hijri / Jalali) calendar. Events stay stored as normal (Gregorian) dates, so the
 * same schedule shows in both calendars. The same rules as atom_jalali.py on ATOM - keep them identical
 * (tools/test_calx.js checks both against ICU's Persian calendar).
 *
 * Leap years use the break-year table of the astronomical Iranian calendar (jalaali-js / Borkowski,
 * valid for Jalali years -61..3177) - the old 33-year shortcut put Esfand 30 in the wrong year.
 * Also: Persian / Arabic-Indic digits both ways, text normalisation for search, and the holiday table
 * (Persian cultural occasions + Canadian holidays - no religious or political days, by the user's choice). */
(function (root) {
  "use strict";
  const MONTHS = ["فروردین", "اردیبهشت", "خرداد", "تیر", "مرداد", "شهریور", "مهر", "آبان", "آذر", "دی", "بهمن", "اسفند"];
  const EN_MONTHS = ["Farvardin", "Ordibehesht", "Khordad", "Tir", "Mordad", "Shahrivar", "Mehr", "Aban", "Azar", "Dey", "Bahman", "Esfand"];
  const WEEKDAYS = ["یکشنبه", "دوشنبه", "سه‌شنبه", "چهارشنبه", "پنجشنبه", "جمعه", "شنبه"];   // Date.getDay() order
  const SHORT_DAYS = ["ش", "ی", "د", "س", "چ", "پ", "ج"];                                  // weeks start on Saturday
  const SHORT_BY_DAY = ["ی", "د", "س", "چ", "پ", "ج", "ش"];                                // Date.getDay() order
  const BREAKS = [-61, 9, 38, 199, 426, 686, 756, 818, 1111, 1181, 1210, 1635, 2060, 2097, 2192, 2262, 2324, 2394, 2456, 3178];
  const MIN_YEAR = -61, MAX_YEAR = 3177;

  // ---- digits and text ----------------------------------------------------------------------------
  const FA = "۰۱۲۳۴۵۶۷۸۹";
  const digits = (v) => String(v).replace(/[0-9]/g, (c) => FA[c]);
  const latin = (v) => String(v == null ? "" : v).replace(/[۰-۹]/g, (c) => c.charCodeAt(0) - 0x06f0)
    .replace(/[٠-٩]/g, (c) => c.charCodeAt(0) - 0x0660).replace(/٫/g, ".").replace(/٬/g, ",");
  function normalize(s) {             // for search: Persian/Arabic letter variants, ZWNJ, digits, case
    return latin(s).toLowerCase().replace(/[يى]/g, "ی").replace(/ك/g, "ک").replace(/[ةۀ]/g, "ه").replace(/[أإآ]/g, "ا")
      .replace(/[‌‍ـً-ٰٟ]/g, "").replace(/\s+/g, " ").trim();
  }

  // ---- arithmetic (truncating division, exactly like the Python port) ------------------------------
  const div = (a, b) => Math.trunc(a / b);
  const mod = (a, b) => a - div(a, b) * b;
  function jalCal(jy, withoutLeap) {
    if (!Number.isInteger(jy) || jy < MIN_YEAR || jy > MAX_YEAR) throw new RangeError(`Jalali year ${jy} is out of range`);
    const gy = jy + 621;
    let leapJ = -14, jp = BREAKS[0], jump = 0;
    for (let i = 1; i < BREAKS.length; i++) {
      const jm = BREAKS[i];
      jump = jm - jp;
      if (jy < jm) break;
      leapJ += div(jump, 33) * 8 + div(mod(jump, 33), 4);
      jp = jm;
    }
    let n = jy - jp;
    leapJ += div(n, 33) * 8 + div(mod(n, 33) + 3, 4);
    if (mod(jump, 33) === 4 && jump - n === 4) leapJ += 1;
    const leapG = div(gy, 4) - div((div(gy, 100) + 1) * 3, 4) - 150;
    const march = 20 + leapJ - leapG;
    if (withoutLeap) return { gy, march };
    if (jump - n < 6) n = n - jump + div(jump + 4, 33) * 33;
    let leap = mod(mod(n + 1, 33) - 1, 4);
    if (leap === -1) leap = 4;
    return { gy, march, leap };
  }
  function g2d(gy, gm, gd) {
    const d = div((gy + div(gm - 8, 6) + 100100) * 1461, 4) + div(153 * mod(gm + 9, 12) + 2, 5) + gd - 34840408;
    return d - div(div(gy + 100100 + div(gm - 8, 6), 100) * 3, 4) + 752;
  }
  function d2g(jdn) {
    let j = 4 * jdn + 139361631;
    j = j + div(div(4 * jdn + 183187720, 146097) * 3, 4) * 4 - 3908;
    const i = div(mod(j, 1461), 4) * 5 + 308;
    const gd = div(mod(i, 153), 5) + 1, gm = mod(div(i, 153), 12) + 1;
    return { gy: div(j, 1461) - 100100 + div(8 - gm, 6), gm, gd };
  }
  const isLeap = (jy) => jalCal(jy).leap === 0;
  function monthDays(jy, jm) {
    if (!(jm >= 1 && jm <= 12)) throw new RangeError(`Jalali month ${jm} is out of range`);
    return jm <= 6 ? 31 : jm <= 11 ? 30 : isLeap(jy) ? 30 : 29;
  }
  function j2d(jy, jm, jd) { const r = jalCal(jy, true); return g2d(r.gy, 3, r.march) + (jm - 1) * 31 - div(jm, 7) * (jm - 7) + jd - 1; }
  function d2j(jdn) {
    let jy = d2g(jdn).gy - 621;
    const r = jalCal(jy);
    let k = jdn - g2d(jy + 621, 3, r.march);
    if (k >= 0) {
      if (k <= 185) return { y: jy, m: 1 + div(k, 31), d: mod(k, 31) + 1 };
      k -= 186;
    } else { jy -= 1; k += 179; if (r.leap === 1) k += 1; }
    return { y: jy, m: 7 + div(k, 30), d: mod(k, 30) + 1 };
  }
  const fromDate = (d) => d2j(g2d(d.getFullYear(), d.getMonth() + 1, d.getDate()));
  function toDate(jy, jm, jd, clamp = false) {
    if (clamp) jd = Math.min(jd, monthDays(jy, jm));
    if (!(jd >= 1 && jd <= monthDays(jy, jm))) throw new RangeError(`${jy}/${jm} has no day ${jd}`);
    const g = d2g(j2d(jy, jm, jd));
    return new Date(g.gy, g.gm - 1, g.gd);
  }
  function valid(jy, jm, jd) { try { toDate(jy, jm, jd); return true; } catch (e) { return false; } }
  function addMonths(jy, jm, delta) {
    const index = jy * 12 + jm - 1 + delta;
    return { y: Math.floor(index / 12), m: ((index % 12) + 12) % 12 + 1 };
  }

  // ---- holidays and occasions (same table as atom_jalali.py) -------------------------------------
  /* Persian cultural occasions only: festivals, poets, nature. No religious days and no regime / political
     days, at the user's request - keep it that way. */
  const PERSIAN = [   // [jalali month, day, Farsi, English, day off]
    [1, 1, "عید نوروز", "Nowruz", true], [1, 2, "عید نوروز", "Nowruz", true], [1, 3, "عید نوروز", "Nowruz", true], [1, 4, "عید نوروز", "Nowruz", true],
    [1, 13, "سیزده‌بدر (روز طبیعت)", "Sizdah Bedar (Nature Day)", true], [2, 1, "روز سعدی", "Saadi Day", false],
    [2, 10, "روز ملی خلیج فارس", "Persian Gulf Day", false], [2, 25, "روز فردوسی و زبان فارسی", "Ferdowsi Day (Persian Language Day)", false],
    [2, 28, "روز خیام", "Khayyam Day", false], [3, 6, "جشن خردادگان", "Khordadgan", false], [4, 13, "جشن تیرگان", "Tirgan", false],
    [5, 7, "جشن امردادگان", "Amordadgan", false], [6, 27, "روز شهریار و شعر فارسی", "Shahriar Day (Persian Poetry Day)", false],
    [7, 8, "روز مولوی", "Rumi Day", false], [7, 10, "جشن مهرگان", "Mehregan", false], [7, 20, "روز حافظ", "Hafez Day", false],
    [8, 7, "روز کوروش بزرگ", "Cyrus the Great Day", false], [8, 10, "جشن آبانگان", "Abanagan", false], [9, 30, "شب یلدا", "Yalda Night", false],
    [11, 10, "جشن سده", "Sadeh", false], [11, 29, "سپندارمذگان", "Sepandarmazgan", false],
  ];
  const CANADA = [    // [month, day, Farsi, English, statutory day off]
    [1, 1, "سال نو میلادی", "New Year's Day", true], [2, 2, "روز گراندهاگ", "Groundhog Day", false], [2, 14, "ولنتاین", "Valentine's Day", false],
    [2, 15, "روز پرچم کانادا", "National Flag of Canada Day", false], [3, 8, "روز جهانی زن", "International Women's Day", false],
    [3, 17, "روز سنت پاتریک", "St. Patrick's Day", false], [4, 22, "روز زمین", "Earth Day", false],
    [6, 21, "روز ملی مردمان بومی", "National Indigenous Peoples Day", false], [6, 24, "روز ملی کبک", "Saint-Jean-Baptiste Day", false],
    [7, 1, "روز کانادا", "Canada Day", true], [9, 30, "روز ملی حقیقت و آشتی", "National Day for Truth and Reconciliation", false],
    [10, 31, "هالووین", "Halloween", false], [11, 11, "روز یادبود", "Remembrance Day", false], [12, 24, "شب کریسمس", "Christmas Eve", false],
    [12, 25, "کریسمس", "Christmas Day", true], [12, 26, "باکسینگ دی", "Boxing Day", true], [12, 31, "شب سال نو", "New Year's Eve", false],
  ];
  /* [month, weekday (0 = Sun), nth (-1 = last), Farsi, English, day off] */
  const CANADA_NTH = [
    [2, 1, 3, "روز خانواده", "Family Day", true], [3, 0, 2, "شروع ساعت تابستانی (یک ساعت جلو)", "Daylight saving time starts", false],
    [5, 0, 2, "روز مادر", "Mother's Day", false], [6, 0, 3, "روز پدر", "Father's Day", false], [8, 1, 1, "تعطیل مدنی", "Civic Holiday", true],
    [9, 1, 1, "روز کارگر", "Labour Day", true], [10, 1, 2, "روز شکرگزاری", "Thanksgiving", true],
    [11, 0, 1, "پایان ساعت تابستانی (یک ساعت عقب)", "Daylight saving time ends", false],
  ];
  const HOLIDAY_LAYERS = [["hol-iran", "Persian occasions", "مناسبت‌های ایرانی", "teal"], ["hol-canada", "Canadian holidays", "تعطیلات کانادا", "red"]];
  function easter(y) {
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
    const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114;
    return new Date(y, Math.floor(n / 31) - 1, (n % 31) + 1);
  }
  const same = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  const shift = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  /* the nth weekday of a month (nth -1 = the last one) */
  function nthWeekday(y, m, wd, nth) {
    if (nth > 0) { const first = new Date(y, m - 1, 1); return new Date(y, m - 1, 1 + ((wd - first.getDay() + 7) % 7) + (nth - 1) * 7); }
    const last = new Date(y, m, 0); return new Date(y, m - 1, last.getDate() - ((last.getDay() - wd + 7) % 7));
  }
  function holidaysOn(d, layers = ["hol-iran", "hol-canada"]) {
    const out = [], on = new Set(layers);
    const add = (layer, fa, en, off) => out.push({ layer, fa, en, off: !!off, approx: false });
    if (on.has("hol-iran")) {
      const j = fromDate(d);
      for (const [m, dd, fa, en, off] of PERSIAN) if (m === j.m && dd === j.d) add("hol-iran", fa, en, off);
      // Chaharshanbe Suri: the evening before the year's last Wednesday
      const end = toDate(j.y, 12, monthDays(j.y, 12));
      const lastWed = shift(end, -((end.getDay() - 3 + 7) % 7));
      if (same(shift(lastWed, -1), d)) add("hol-iran", "چهارشنبه‌سوری", "Chaharshanbe Suri", false);
    }
    if (on.has("hol-canada")) {
      const y = d.getFullYear(), m = d.getMonth() + 1;
      for (const [mm, dd, fa, en, off] of CANADA) if (m === mm && d.getDate() === dd) add("hol-canada", fa, en, off);
      for (const [mm, wd, nth, fa, en, off] of CANADA_NTH) if (m === mm && same(nthWeekday(y, mm, wd, nth), d)) add("hol-canada", fa, en, off);
      const may25 = new Date(y, 4, 25), victoria = shift(may25, -(((may25.getDay() - 1 + 7) % 7) || 7));   // the Monday before 25 May
      if (same(victoria, d)) add("hol-canada", "روز ویکتوریا", "Victoria Day", true);
      if (new Date(y, 6, 1).getDay() === 0 && same(new Date(y, 6, 2), d)) add("hol-canada", "تعطیل روز کانادا", "Canada Day (observed)", true);
      const e = easter(y);
      if (same(shift(e, -2), d)) add("hol-canada", "جمعه‌ی نیک", "Good Friday", true);
      if (same(e, d)) add("hol-canada", "عید پاک", "Easter Sunday", false);
      if (same(shift(e, 1), d)) add("hol-canada", "دوشنبه‌ی عید پاک", "Easter Monday", false);
    }
    return out;
  }

  // ---- month names people type ("20 Azar", "۲۰ آذر") ---------------------------------------------
  const MONTH_WORDS = {};
  MONTHS.forEach((m, i) => { MONTH_WORDS[normalize(m)] = i + 1; MONTH_WORDS[m] = i + 1; });   // typed text isn't normalised
  EN_MONTHS.forEach((m, i) => { MONTH_WORDS[m.toLowerCase()] = i + 1; });
  Object.assign(MONTH_WORDS, { amordad: 5, esfan: 12 });
  const MONTH_RE = Object.keys(MONTH_WORDS).sort((a, b) => b.length - a.length).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
  const monthWord = (w) => MONTH_WORDS[normalize(w)] || 0;

  const api = { MONTHS, EN_MONTHS, WEEKDAYS, SHORT_DAYS, SHORT_BY_DAY, MIN_YEAR, MAX_YEAR, digits, latin, normalize,
    fromDate, toDate, valid, isLeap, monthDays, addMonths, holidaysOn, HOLIDAY_LAYERS, MONTH_RE, monthWord };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.Jalali = api;
})(typeof window !== "undefined" ? window : globalThis);
