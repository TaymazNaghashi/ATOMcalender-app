/* ATOM Calendar engine - the calendar's own rules (no DOM), the same as atom_calendar.py on ATOM:
 *   - recurrence: structured rules (every N days / weeks on chosen weekdays / months on a day or the
 *     nth weekday / years) anchored to the Gregorian OR the Jalali calendar, with 31 -> 30 and
 *     Esfand 30 -> 29 clamping; all whole-day arithmetic (no DST drift)
 *   - multi-day (endDay) and past-midnight events (end < start), optional IANA time zone per event
 *   - one day's items: events + timed tasks + task deadlines (all day) + timed habits + holidays
 *   - conflicts and free slots, bilingual search, bilingual quick-add, .ics import / export, reminders
 * Calendar-only (lives in web/apps/calendar/app, not web/kit): Model (web/kit) is used for habit rules.
 * Runs in the browser (window.CalX) and in Node (tools/test_calx.js).
 *
 * Event fields (all additive; older apps ignore the new ones):
 *   {id, title, day, start, end, location, notes, repeat, until, skip, cal,
 *    rule: {freq, n, days, nth, wd, dom}, repeatCal, endDay, tz, reminders: [min], parentId, recurrenceId, icsUid}
 */
(function (root) {
  "use strict";
  const J = root.Jalali || (typeof require === "function" ? require("./jalali.js") : null);
  const M = () => root.Model || null;

  // ---- whole-day date helpers (local dates; differences via UTC so DST never shortens a day) --------
  const pad = (n) => String(n).padStart(2, "0");
  const dkey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseKey = (k) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(J.latin(k || ""));
    if (!m) throw new RangeError(`bad date ${k}`);
    const d = new Date(+m[1], +m[2] - 1, +m[3]);
    if (d.getMonth() !== +m[2] - 1) throw new RangeError(`bad date ${k}`);
    return d;
  };
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const dayNum = (d) => Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);
  const daysBetween = (a, b) => dayNum(b) - dayNum(a);
  const daysIn = (y, m) => new Date(y, m + 1, 0).getDate();
  const weekStartOf = (d, ws) => addDays(d, -((d.getDay() - ws + 7) % 7));
  const mins = (t) => { if (!t) return null; const m = /^(\d{1,2}):(\d{2})$/.exec(J.latin(t)); if (!m) throw new RangeError(`bad time ${t}`); return +m[1] * 60 + +m[2]; };
  const hhmm = (m) => `${pad(Math.floor(m / 60) % 24)}:${pad(m % 60)}`;
  const FREQS = ["day", "week", "month", "year"];

  // ---- recurrence -------------------------------------------------------------------------------
  function ruleOf(e) {
    if (e.rule && FREQS.includes(e.rule.freq)) return e.rule;
    return { daily: { freq: "day" }, weekly: { freq: "week" }, monthly: { freq: "month" }, yearly: { freq: "year" } }[e.repeat || "none"] || null;
  }
  function monthParts(d, cal) {
    if (cal === "jalali") { const j = J.fromDate(d); return { y: j.y, m: j.m, d: j.d, count: J.monthDays(j.y, j.m) }; }
    return { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate(), count: daysIn(d.getFullYear(), d.getMonth()) };
  }
  function nthWeekdayDay(y, m, nth, wd, cal) {
    const first = cal === "jalali" ? J.toDate(y, m, 1) : new Date(y, m - 1, 1);
    const count = cal === "jalali" ? J.monthDays(y, m) : daysIn(y, m - 1);
    if (nth > 0) { const day = 1 + ((wd - first.getDay() + 7) % 7) + (nth - 1) * 7; return day <= count ? day : null; }
    const last = addDays(first, count - 1);
    return count - ((last.getDay() - wd + 7) % 7);
  }
  function spanDays(e) {
    let span = 0;
    if (e.endDay) { try { span = Math.max(0, daysBetween(parseKey(e.day), parseKey(e.endDay))); } catch (err) { span = 0; } }
    const s = mins(e.start), en = mins(e.end);
    if (s != null && en != null && en <= s && !span) span = 1;
    return span;
  }
  const parsedCache = new WeakMap();
  /* parsed once per version of the event: a new skip list or edit (updatedAt) re-parses (C1) */
  function parse(e) {
    let p = parsedCache.get(e);
    const sig = `${e.day}|${e.until}|${(e.skip || []).join()}|${e.updatedAt}|${e.repeat}|${JSON.stringify(e.rule || null)}|${e.repeatCal}|${e.endDay}|${e.start}|${e.end}`;
    if (!p || p.sig !== sig) {
      p = { sig, start: parseKey(e.day), until: e.until ? J.latin(e.until) : "", skip: new Set(e.skip || []), rule: ruleOf(e),
            cal: e.repeatCal === "jalali" ? "jalali" : "gregorian", span: spanDays(e), s: mins(e.start), en: mins(e.end) };
      parsedCache.set(e, p);
    }
    return p;
  }
  /* does an occurrence of e start on date d? */
  function startsOn(e, d) {
    const p = parse(e), k = dkey(d);
    if (d < p.start || p.skip.has(k) || (p.until && k > p.until)) return false;
    const r = p.rule;
    if (!r) return k === dkey(p.start);
    const n = Math.max(1, +r.n || 1), s = p.start;
    if (r.freq === "day") return daysBetween(s, d) % n === 0;
    if (r.freq === "week") {
      const days = r.days && r.days.length ? r.days : [s.getDay()];
      if (!days.includes(d.getDay())) return false;
      const ws = p.cal === "jalali" ? 6 : 1;
      return Math.floor(daysBetween(weekStartOf(s, ws), weekStartOf(d, ws)) / 7) % n === 0;
    }
    const a = monthParts(s, p.cal), b = monthParts(d, p.cal);
    if (r.freq === "month") {
      if (((b.y * 12 + b.m) - (a.y * 12 + a.m)) % n) return false;
      if (r.nth) return b.d === nthWeekdayDay(b.y, b.m, +r.nth, r.wd != null ? +r.wd : s.getDay(), p.cal);
      return b.d === Math.min(+r.dom || a.d, b.count);
    }
    if (r.freq === "year") return (b.y - a.y) % n === 0 && b.m === a.m && b.d === Math.min(a.d, b.count);
    return false;
  }
  function nextOccurrence(e, from, limit = 800) {
    for (let i = 0; i <= limit; i++) { const d = addDays(from, i); if (startsOn(e, d)) return d; }
    return null;
  }

  // ---- time zones -----------------------------------------------------------------------------------
  function tzOffset(tz, ms) {
    const f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
    const p = Object.fromEntries(f.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
    return (Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second) - ms) / 60000;
  }
  /* wall time in zone tz -> a Date (this device's clock) */
  function zoned(d, m, tz) {
    const guess = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), Math.floor(m / 60), m % 60);
    let t = guess - tzOffset(tz, guess) * 60000;
    const off2 = tzOffset(tz, t);
    t = guess - off2 * 60000;
    return new Date(t);
  }
  const validZone = (tz) => { try { new Intl.DateTimeFormat("en", { timeZone: tz }); return true; } catch (e) { return false; } };
  const deviceZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (e) { return ""; } };

  // ---- the pieces of an event on one day --------------------------------------------------------------
  function split(d, sd, sm, ed, em, occ) {
    const k = dkey(d), ks = dkey(sd), ke = dkey(ed);
    if (k < ks || k > ke || (k === ke && em <= 0 && ks !== ke)) return [];
    const a = k === ks ? sm : 0;
    let b = k === ke ? em : 1440;
    if (b <= a && ks === ke) b = Math.min(1440, a + 60);
    return [{ a, b: Math.min(1440, b), occ, part: k === ks ? "start" : "cont" }];
  }
  function pieces(e, d) {
    const p = parse(e), out = [];
    if (p.s != null && e.tz && e.tz !== deviceZone() && validZone(e.tz)) {
      for (let back = p.span + 1; back >= -1; back--) {
        const occ = addDays(d, -back);
        if (!startsOn(e, occ)) continue;
        const st = zoned(occ, p.s, e.tz);
        const endM = p.en != null && (p.en > p.s || p.span) ? p.en : p.s + 60;
        const en = zoned(addDays(occ, p.span), endM, e.tz);
        const sd = new Date(st.getFullYear(), st.getMonth(), st.getDate()), ed = new Date(en.getFullYear(), en.getMonth(), en.getDate());
        out.push(...split(d, sd, st.getHours() * 60 + st.getMinutes(), ed, en.getHours() * 60 + en.getMinutes(), occ));
      }
      return out;
    }
    for (let back = p.span; back >= 0; back--) {
      const occ = addDays(d, -back);
      if (!startsOn(e, occ)) continue;
      if (p.s == null) { out.push({ a: null, b: null, occ, part: back ? "cont" : "start" }); continue; }
      const endM = p.en != null && (p.en > p.s || p.span) ? p.en : p.s + 60;
      out.push(...split(d, occ, p.s, addDays(occ, p.span), endM, occ));
    }
    return out;
  }

  // ---- repeating tasks (projection only; whole-day maths, so DST can't skip a fortnightly task) ---
  function taskNext(rule, k) {
    const d = parseKey(k), n = Math.max(1, +rule.n || 1);
    switch (rule.freq) {
      case "day": return dkey(addDays(d, n));
      case "week":
        if (rule.days && rule.days.length) {
          const ws = weekStartOf(d, 1);
          for (let i = 1; i <= 7 * n + 7; i++) {
            const x = addDays(d, i);
            if (rule.days.includes(x.getDay()) && Math.floor(daysBetween(ws, weekStartOf(x, 1)) / 7) % n === 0) return dkey(x);
          }
        }
        return dkey(addDays(d, 7 * n));
      case "month": {
        if (rule.nth) {
          for (let i = 1; i < 25; i++) {
            const t = new Date(d.getFullYear(), d.getMonth() + i, 1), day = nthWeekdayDay(t.getFullYear(), t.getMonth() + 1, +rule.nth, +rule.wd || 0, "gregorian");
            if (day && i % n === 0) return dkey(new Date(t.getFullYear(), t.getMonth(), day));
          }
          return dkey(addDays(d, 30));
        }
        const t = new Date(d.getFullYear(), d.getMonth() + n, 1), dom = +rule.dom || d.getDate();
        return dkey(new Date(t.getFullYear(), t.getMonth(), Math.min(dom, daysIn(t.getFullYear(), t.getMonth()))));
      }
      case "year": { const y = d.getFullYear() + n, m = d.getMonth(); return dkey(new Date(y, m, Math.min(d.getDate(), daysIn(y, m)))); }
      default: return dkey(addDays(d, 1));
    }
  }
  function taskOn(t, k) {
    if (t.due === k) return { on: true, future: false };
    const r = t.repeat;
    if (!r || t.done || r.after || !(k > t.due)) return { on: false, future: false };   // "after done" has no fixed dates
    let x = t.due, guard = 0;
    while (x < k && guard++ < 3000) x = taskNext(r, x);
    return { on: x === k, future: x === k };
  }

  // ---- one day ------------------------------------------------------------------------------------
  const PRIO_COLOR = ["red", "red", "amber", "blue", "gray"];
  function itemsOn(d, { events = [], tasks = [], habitsDoc = null, ws = 1, todayKey = dkey(new Date()), holidays = [], deadlines = true, onError } = {}) {
    const k = dkey(d), out = [];
    for (const e of events) {
      if (!e || e.deleted) continue;
      let ps;
      try { ps = pieces(e, d); } catch (err) { if (onError) onError(e, err); continue; }      // a bad record never blanks the view
      for (const p of ps) {
        out.push({ kind: "event", id: e.id, title: e.title || "", layer: e.cal || "personal", occurrence: dkey(p.occ), part: p.part,
                   allDay: p.a == null || (p.part === "cont" && p.a === 0 && p.b === 1440), start: p.a, end: p.b, src: e });
      }
    }
    const Model = M();
    for (const t of tasks) {
      if (!t || t.deleted || !t.due) continue;
      if (!t.time && !deadlines) continue;
      let on;
      try { on = taskOn(t, k); } catch (err) { if (onError) onError(t, err); continue; }
      if (!on.on) continue;
      const color = Model ? Model.PRIO_COLOR[Model.prioOf(t)] : PRIO_COLOR[t.prio || 4];
      let s = null;
      try { s = t.time ? mins(t.time) : null; } catch (err) { s = null; }
      out.push({ kind: "task", id: t.id, title: t.title || "", color, allDay: s == null, deadline: s == null,
                 start: s, end: s == null ? null : Math.min(1440, s + Math.max(15, +t.dur || 30)),
                 done: !!t.done && !on.future, future: on.future, overdue: !t.done && k < todayKey, src: t });
    }
    if (habitsDoc && Model) {
      const ws2 = (habitsDoc.settings && habitsDoc.settings.weekStart === 0) ? 0 : ws;
      for (const h of Object.values(habitsDoc.habits || {})) {
        if (!h || h.deleted || h.archived || !h.time) continue;
        try {
          const info = Model.habitInfo(h);
          if (info.rest.has(k) || !Model.scheduledOn(h, d, info)) continue;
          let optional = false;
          if (info.sched === "quota" && k >= todayKey) {
            const st = Model.habitToday(habitsDoc, h, d, ws2);
            if (!st) continue;
            optional = st.state === "optional";
          } else if (info.sched === "quota" && !Model.doneOn(habitsDoc, h, k, info)) continue;
          const s = mins(info.time);
          out.push({ kind: "habit", id: h.id, title: h.name || "", color: h.color, start: s, end: Math.min(1440, s + Math.max(15, info.dur)),
                     done: Model.doneOn(habitsDoc, h, k, info), optional, src: h });
        } catch (err) { if (onError) onError(h, err); }
      }
    }
    for (const h of holidays.length ? J.holidaysOn(d, holidays) : []) {
      out.push({ kind: "holiday", id: `${h.layer}:${k}:${h.en}`, title: h.en, titleFa: h.fa, layer: h.layer, allDay: true,
                 start: null, end: null, off: h.off, approx: h.approx });
    }
    return out.sort((a, b) => (!!a.allDay === !!b.allDay ? 0 : a.allDay ? -1 : 1) || (a.start ?? -1) - (b.start ?? -1) ||
      String(a.title || "").localeCompare(String(b.title || "")));
  }

  /* A copy of the event (or of its occurrence on day `occ`, if it repeats) `days` and `minutes` later, as long as
     it was. Only a drag in the app needs it, so the Python engine has no twin. */
  function moved(e, occ, days, minutes = 0) {
    const out = JSON.parse(JSON.stringify(e)), s = mins(e.start), en = mins(e.end);
    const first = parseKey(e.day), from = ruleOf(e) ? parseKey(occ) : first;
    const at = (s == null ? 0 : s + minutes), shift = days + Math.floor(at / 1440);
    const wrap = (m) => ((m % 1440) + 1440) % 1440;
    const day = addDays(from, shift);
    out.day = dkey(day);
    if (s != null) { out.start = hhmm(wrap(at)); if (en != null) out.end = hhmm(wrap(en + minutes)); }
    if (e.endDay) {
      const last = addDays(from, daysBetween(first, parseKey(e.endDay)) + days + (s == null || en == null ? shift - days : Math.floor((en + minutes) / 1440)));
      if (daysBetween(day, last) > 0) out.endDay = dkey(last); else delete out.endDay;
    }
    if (ruleOf(e)) {                                           // its own event now, like "this event only" in the editor
      Object.assign(out, { repeat: "none", until: "", skip: [], parentId: e.id, recurrenceId: occ });
      delete out.rule; delete out.repeatCal;
    }
    return out;
  }

  // ---- conflicts and free time --------------------------------------------------------------------
  function conflicts(day, start, end, excludeId, ctx) {
    const s = mins(start);
    if (s == null) return [];
    let en = end ? mins(end) : s + 60;
    const d = parseKey(day), hits = [];
    const ranges = en > s ? [[d, s, en]] : [[d, s, 1440], [addDays(d, 1), 0, en]];
    for (const [dd, a, b] of ranges) {
      for (const x of itemsOn(dd, Object.assign({}, ctx, { holidays: [] }))) {
        if (x.allDay || x.id === excludeId || x.optional || x.done) continue;
        if (x.start < b && a < x.end) hits.push(Object.assign({}, x, { day: dkey(dd) }));
      }
    }
    return hits;
  }
  function freeSlots(day, minutes, [lo, hi] = [9 * 60, 18 * 60], ctx = {}, now = new Date()) {
    const d = parseKey(day);
    if (dkey(d) === dkey(now)) lo = Math.max(lo, Math.ceil((now.getHours() * 60 + now.getMinutes()) / 15) * 15);
    const busy = itemsOn(d, Object.assign({}, ctx, { holidays: [] })).filter((x) => !x.allDay && !x.optional).map((x) => [x.start, x.end]).sort((a, b) => a[0] - b[0]);
    const out = [];
    let cur = lo;
    for (const [a, b] of busy) {
      if (a > cur && Math.min(a, hi) - cur >= minutes) out.push([cur, Math.min(a, hi)]);
      cur = Math.max(cur, b);
      if (cur >= hi) break;
    }
    if (hi - cur >= minutes) out.push([cur, hi]);
    return out;
  }

  // ---- search -------------------------------------------------------------------------------------------
  function search(query, { events = [], tasks = [], habits = [], today = new Date(), ahead = 365 } = {}) {
    const terms = J.normalize(query).split(" ").filter(Boolean);
    if (!terms.length) return [];
    const hit = (...texts) => { const hay = texts.filter(Boolean).map(J.normalize).join(" "); return terms.every((t) => hay.includes(t)); };
    const out = [];
    for (const e of events) {
      if (!e || e.deleted || !hit(e.title, e.location, e.notes)) continue;
      let next = null;
      try { next = nextOccurrence(e, today, ahead); } catch (err) { /* bad record */ }
      out.push({ kind: "event", item: e, day: next ? dkey(next) : null, last: e.day });
    }
    for (const t of tasks) if (t && !t.deleted && hit(t.title, t.notes)) out.push({ kind: "task", item: t, day: t.due || null });
    for (const h of habits) if (h && !h.deleted && hit(h.name, h.description)) out.push({ kind: "habit", item: h, day: null });
    return out.sort((a, b) => (a.day == null) - (b.day == null) || String(a.day || "").localeCompare(String(b.day || "")));
  }

  // ---- quick add (English and Farsi) -------------------------------------------------------------------
  const EN_WD = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
  const FA_WD = { "یکشنبه": 0, "دوشنبه": 1, "سهشنبه": 2, "چهارشنبه": 3, "پنجشنبه": 4, "جمعه": 5, "شنبه": 6 };
  const EN_MON = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  /* "next Tue 3pm-4pm standup", "فردا ساعت ۵ عصر جلسه", "۲۰ آذر دندانپزشکی", "dentist 20 Azar 10:30"
     -> {title, day, start, end, repeat, repeatCal} (fields it didn't find are left out) */
  function parseQuick(text, { today = new Date(), persian = false } = {}) {
    let s = " " + J.latin(text || "").replace(/\u200c/g, " ") + " ";
    const out = {};
    const take = (re, fn) => { const m = re.exec(s); if (!m) return false; fn(m); s = s.slice(0, m.index) + " " + s.slice(m.index + m[0].length); return true; };
    const t0 = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const PM = "(pm|p\\.m\\.|عصر|بعدازظهر|بعد از ظهر|شب)", AM = "(am|a\\.m\\.|صبح|بامداد)";
    const clock = (h, m, am, pm) => { h = +h; m = +(m || 0); if (pm && h < 12) h += 12; if (am && h === 12) h = 0; return h < 24 && m < 60 ? h * 60 + m : null; };
    // times: ranges first
    take(new RegExp(`\\s(?:from\\s+|از\\s+)?(?:ساعت\\s*)?(\\d{1,2})(?::(\\d{2}))?\\s*(?:${AM}|${PM})?\\s*(?:-|–|to|تا)\\s*(?:ساعت\\s*)?(\\d{1,2})(?::(\\d{2}))?\\s*(?:${AM}|${PM})?(?=\\s)`, "i"), (m) => {
      // groups: 1 h, 2 m, 3 am, 4 pm | 5 h, 6 m, 7 am, 8 pm. "3-4pm" / "از ۳ تا ۴ عصر": the first time takes the second's half of day
      const pm1 = !!m[4] || (!m[3] && !!m[8] && +m[1] <= +m[5]), am1 = !!m[3] || (!m[4] && !!m[7]);
      const a = clock(m[1], m[2], am1, pm1), b = clock(m[5], m[6], m[7], m[8]);
      if (a != null && b != null) { out.start = hhmm(a); out.end = hhmm(b); }
    });
    if (!out.start) {
      take(new RegExp(`\\s(?:at\\s+|ساعت\\s*)(\\d{1,2})(?::(\\d{2}))?\\s*(?:${AM}|${PM})?(?=\\s)`, "i"), (m) => { const a = clock(m[1], m[2], m[3], m[4]); if (a != null) out.start = hhmm(a); }) ||
      take(new RegExp(`\\s(\\d{1,2})(?::(\\d{2}))?\\s*(?:${AM}|${PM})(?=\\s)`, "i"), (m) => { const a = clock(m[1], m[2], m[3], m[4]); if (a != null) out.start = hhmm(a); }) ||
      take(/\s(\d{1,2}):(\d{2})(?=\s)/, (m) => { const a = clock(m[1], m[2]); if (a != null) out.start = hhmm(a); });
    }
    if (out.start && !out.end) out.end = hhmm(Math.min(1439, mins(out.start) + 60));
    // repeats
    take(/\s(?:every|each|هر)\s+(?:(\d+)\s+)?(day|week|month|year|روز|هفته|ماه|سال)s?(?=\s)/i, (m) => {
      const f = { day: "day", "روز": "day", week: "week", "هفته": "week", month: "month", "ماه": "month", year: "year", "سال": "year" }[m[2].toLowerCase()];
      out.repeat = { day: "daily", week: "weekly", month: "monthly", year: "yearly" }[f];
      if (m[1] && +m[1] > 1) out.rule = { freq: f, n: +m[1] };
    });
    // dates
    const setDay = (d) => { out.day = dkey(d); };
    take(new RegExp(`\\s(\\d{1,2})\\s*(${J.MONTH_RE})(?:\\s+(1[2-4]\\d\\d))?(?=\\s)`, "i"), (m) => {
      const jm = J.monthWord(m[2]), jd = +m[1];
      let jy = m[3] ? +m[3] : J.fromDate(t0).y;
      if (!m[3] && J.valid(jy, jm, jd) && J.toDate(jy, jm, jd) < t0) jy += 1;
      if (J.valid(jy, jm, jd)) { setDay(J.toDate(jy, jm, jd)); if (out.repeat) out.repeatCal = "jalali"; }
    }) ||
    take(/\s(\d{4})-(\d{1,2})-(\d{1,2})(?=\s)/, (m) => {
      const y = +m[1], mo = +m[2], d = +m[3];
      if (y < 1700 ? J.valid(y, mo, d) : true) setDay(y < 1700 ? J.toDate(y, mo, d) : new Date(y, mo - 1, d));
    }) ||
    take(new RegExp(`\\s(?:on\\s+)?(\\d{1,2})\\s+(${EN_MON.join("|")})[a-z]*(?:\\s+(\\d{4}))?(?=\\s)`, "i"), (m) => {
      const mo = EN_MON.indexOf(m[2].toLowerCase().slice(0, 3));
      let d = new Date(m[3] ? +m[3] : t0.getFullYear(), mo, +m[1]);
      if (!m[3] && d < t0) d = new Date(t0.getFullYear() + 1, mo, +m[1]);
      setDay(d);
    }) ||
    take(new RegExp(`\\s(?:on\\s+)?(${EN_MON.join("|")})[a-z]*\\s+(\\d{1,2})(?:\\s+(\\d{4}))?(?=\\s)`, "i"), (m) => {
      const mo = EN_MON.indexOf(m[1].toLowerCase().slice(0, 3));
      let d = new Date(m[3] ? +m[3] : t0.getFullYear(), mo, +m[2]);
      if (!m[3] && d < t0) d = new Date(t0.getFullYear() + 1, mo, +m[2]);
      setDay(d);
    }) ||
    take(/\s(today|tonight|امروز|امشب)(?=\s)/i, () => setDay(t0)) ||
    take(/\s(day after tomorrow|پس\s?فردا)(?=\s)/i, () => setDay(addDays(t0, 2))) ||
    take(/\s(tomorrow|tmrw|فردا)(?=\s)/i, () => setDay(addDays(t0, 1))) ||
    take(new RegExp(`\\s(next\\s+|on\\s+)?(${EN_WD.map((w) => w.slice(0, 3) + "(?:" + w.slice(3) + ")?").join("|")})(?=\\s)`, "i"), (m) => {
      const wd = EN_WD.findIndex((w) => w.startsWith(m[2].toLowerCase().slice(0, 3)));
      setDay(addDays(t0, ((wd - t0.getDay() + 7) % 7) || 7));     // the next one after today (calendar days: DST-safe)
    }) ||
    take(new RegExp(`\\s(${Object.keys(FA_WD).sort((a, b) => b.length - a.length).join("|")})(?:\\s+(?:بعد|آینده))?(?=\\s)`), (m) => {
      const wd = FA_WD[m[1]];
      setDay(addDays(t0, ((wd - t0.getDay() + 7) % 7) || 7));
    });
    if (out.repeat && !out.repeatCal) out.repeatCal = persian ? "jalali" : "gregorian";
    const title = s.replace(/\s+/g, " ").trim().replace(/^(on|at|در|روز)\s+/i, "");
    if (title) out.title = title;
    return out;
  }

  // ---- reminders ----------------------------------------------------------------------------------------------
  const MORNING = 8 * 60;
  /* [{at: Date, event, occurrence}] for reminders firing in (since, until] */
  function remindersBetween(events, since, until) {
    const out = [], evs = events.filter((e) => e && !e.deleted && Array.isArray(e.reminders) && e.reminders.length);
    if (!evs.length) return out;
    const longest = Math.max(...evs.map((e) => Math.max(...e.reminders)));
    let d = new Date(since.getFullYear(), since.getMonth(), since.getDate());
    const last = addDays(new Date(until.getFullYear(), until.getMonth(), until.getDate()), Math.floor(longest / 1440) + 1);
    for (; d <= last; d = addDays(d, 1)) {
      for (const e of evs) {
        let ps; try { ps = pieces(e, d); } catch (err) { continue; }
        for (const p of ps) {
          if (p.part === "cont") continue;
          const base = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, p.a == null ? MORNING : p.a);
          for (const before of e.reminders) {
            const at = new Date(base.getTime() - before * 60000);
            if (at > since && at <= until) out.push({ at, event: e, occurrence: dkey(p.occ) });
          }
        }
      }
    }
    return out.sort((a, b) => a.at - b.at);
  }

  // ---- iCalendar ------------------------------------------------------------------------------------------------
  const ICS_WD = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
  const ICS_FREQ = { DAILY: "day", WEEKLY: "week", MONTHLY: "month", YEARLY: "year" };
  const unesc = (v) => v.replace(/\\([\\;,nN])/g, (_, c) => (c === "n" || c === "N" ? "\n" : c));
  const esc = (v) => String(v || "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
  function icsWhen(value, params) {
    const v = value.trim();
    if (params.VALUE === "DATE" || /^\d{8}$/.test(v)) return { day: new Date(+v.slice(0, 4), +v.slice(4, 6) - 1, +v.slice(6, 8)), time: "" };
    const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/.exec(v);
    if (!m) throw new RangeError(`bad ics time ${v}`);
    let dt;
    if (m[7]) dt = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]));
    else if (params.TZID && validZone(params.TZID)) dt = zoned(new Date(+m[1], +m[2] - 1, +m[3]), +m[4] * 60 + +m[5], params.TZID);
    else dt = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
    return { day: new Date(dt.getFullYear(), dt.getMonth(), dt.getDate()), time: hhmm(dt.getHours() * 60 + dt.getMinutes()) };
  }
  function icsDuration(v) {
    const m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(v.trim());
    if (!m) return null;
    return (m[1] === "-" ? -1 : 1) * ((((+m[2] || 0) * 7 + (+m[3] || 0)) * 24 + (+m[4] || 0)) * 60 + (+m[5] || 0));
  }
  function parseICS(text) {
    const lines = text.replace(/\r\n/g, "\n").replace(/\n[ \t]/g, "").split("\n");
    const out = [];
    let cur = null, alarm = null;
    for (const line of lines) {
      const i = line.indexOf(":");
      if (i < 0) continue;
      let head = line.slice(0, i), value = line.slice(i + 1);
      while ((head.split('"').length - 1) % 2 && value.includes(":")) { const j = value.indexOf(":"); head += ":" + value.slice(0, j); value = value.slice(j + 1); }
      const parts = head.split(";"), name = parts[0].toUpperCase(), params = {};
      for (const p of parts.slice(1)) { const j = p.indexOf("="); if (j > 0) params[p.slice(0, j).toUpperCase()] = p.slice(j + 1).replace(/"/g, ""); }
      const V = value.toUpperCase();
      if (name === "BEGIN" && V === "VEVENT") { cur = { ex: [], rem: [] }; alarm = null; }
      else if (name === "BEGIN" && V === "VALARM" && cur) alarm = {};
      else if (name === "END" && V === "VALARM" && cur) { if (alarm && alarm.mins != null && alarm.mins <= 0) cur.rem.push(-alarm.mins); alarm = null; }
      else if (name === "END" && V === "VEVENT" && cur) { const e = finishICS(cur); if (e) out.push(e); cur = null; }
      else if (!cur) continue;
      else if (alarm) { if (name === "TRIGGER") alarm.mins = icsDuration(value); }
      else if (name === "DTSTART" || name === "DTEND" || name === "RECURRENCE-ID") { try { cur[name] = icsWhen(value, params); } catch (e) { /* skip */ } }
      else if (name === "DURATION") cur.DURATION = icsDuration(value);
      else if (name === "EXDATE") for (const v of value.split(",")) { try { cur.ex.push(dkey(icsWhen(v, params).day)); } catch (e) { /* skip */ } }
      else if (["SUMMARY", "LOCATION", "DESCRIPTION", "UID", "RRULE", "STATUS"].includes(name)) cur[name] = name === "RRULE" ? value : unesc(value);
    }
    return out;
  }
  function finishICS(c) {
    if (!c.DTSTART || String(c.STATUS || "").toUpperCase() === "CANCELLED") return null;
    const day = c.DTSTART.day, start = c.DTSTART.time;
    const e = { title: (c.SUMMARY || "(no title)").slice(0, 200), day: dkey(day), start, end: "", location: (c.LOCATION || "").slice(0, 200),
                notes: (c.DESCRIPTION || "").slice(0, 2000), repeat: "none", until: "", skip: [...new Set(c.ex)].sort() };
    let end = c.DTEND;
    if (!end && c.DURATION != null) {
      if (start) { const t = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, mins(start) + c.DURATION); end = { day: new Date(t.getFullYear(), t.getMonth(), t.getDate()), time: hhmm(t.getHours() * 60 + t.getMinutes()) }; }
      else end = { day: addDays(day, Math.max(1, Math.floor(c.DURATION / 1440))), time: "" };
    }
    if (end) {
      let eday = end.day;
      if (!start) eday = addDays(eday, -1);                       // all-day DTEND is exclusive
      else if (end.time) e.end = end.time;
      const overnight = start && end.time && daysBetween(day, eday) === 1 && end.time < start;
      if (daysBetween(day, eday) > 0 && !overnight) e.endDay = dkey(eday);
    }
    if (c.UID) e.icsUid = c.UID.slice(0, 200);
    if (c.rem.length) e.reminders = [...new Set(c.rem)].sort((a, b) => a - b).slice(0, 5);
    if (c["RECURRENCE-ID"]) e._recurrence = dkey(c["RECURRENCE-ID"].day);
    if (c.RRULE) {
      const parts = Object.fromEntries(c.RRULE.toUpperCase().split(";").filter((p) => p.includes("=")).map((p) => p.split("=")));
      const freq = ICS_FREQ[parts.FREQ];
      if (freq) {
        const rule = { freq, n: Math.max(1, +parts.INTERVAL || 1) };
        const byday = (parts.BYDAY || "").split(",").filter(Boolean);
        if (freq === "week" && byday.length) rule.days = [...new Set(byday.map((x) => ICS_WD.indexOf(x.slice(-2))).filter((x) => x >= 0))].sort();
        if (freq === "month" && byday.length) { const m = /^([+-]?\d)?(SU|MO|TU|WE|TH|FR|SA)$/.exec(byday[0]); if (m && m[1]) { rule.nth = +m[1]; rule.wd = ICS_WD.indexOf(m[2]); } }
        e.repeat = { day: "daily", week: "weekly", month: "monthly", year: "yearly" }[freq];
        if (rule.n > 1 || rule.days || rule.nth) e.rule = rule;
        e.repeatCal = "gregorian";
        if (parts.UNTIL) { try { e.until = dkey(icsWhen(parts.UNTIL, {}).day); } catch (err) { /* skip */ } }
        else if (parts.COUNT) {
          const n = +parts.COUNT, probe = Object.assign({}, e, { skip: [] });   // EXDATEs still count
          let seen = 0;
          for (let i = 0, d = day; i < 366 * 30; i++, d = addDays(d, 1)) if (startsOn(probe, d) && ++seen === n) { e.until = dkey(d); break; }
        }
      }
    }
    return e;
  }
  /* merge parsed .ics events into existing ones: [{op: "add"|"update", event}] (dedupe by icsUid) */
  function planImport(parsed, existing, { uid, layer, now = Date.now() }) {
    const byUid = new Map(existing.filter((e) => e && !e.deleted && e.icsUid).map((e) => [e.icsUid, e]));
    const ops = [];
    for (const e of parsed.filter((x) => !x._recurrence)) {
      const old = e.icsUid && byUid.get(e.icsUid);
      const ev = old ? Object.assign({}, old, e, { cal: old.cal || layer }) : Object.assign({}, e, { id: uid("e"), cal: layer, createdAt: now });
      ops.push({ op: old ? "update" : "add", event: ev });
      if (e.icsUid) byUid.set(e.icsUid, ev);
    }
    for (const x0 of parsed.filter((x) => x._recurrence)) {
      const x = Object.assign({}, x0), occ = x._recurrence;
      delete x._recurrence;
      const parent = byUid.get(x.icsUid);
      if (parent) {
        parent.skip = [...new Set([...(parent.skip || []), occ])].sort();
        if (!ops.some((o) => o.event === parent)) ops.push({ op: "update", event: parent });
        Object.assign(x, { parentId: parent.id, recurrenceId: occ, icsUid: `${x.icsUid}#${occ}` });
      }
      const old = byUid.get(x.icsUid);
      const ev = old ? Object.assign({}, old, x) : Object.assign({}, x, { id: uid("e"), cal: layer, createdAt: now });
      ops.push({ op: old ? "update" : "add", event: ev });
      byUid.set(x.icsUid, ev);
    }
    return ops;
  }
  function fold(line) {
    const out = [];
    let cur = "", n = 0;
    for (const ch of line) {
      const len = new TextEncoder().encode(ch).length;
      if (n + len > 75) { out.push(cur); cur = " "; n = 1; }
      cur += ch; n += len;
    }
    out.push(cur);
    return out.join("\r\n");
  }
  function exportICS(events, { years = 3, now = new Date() } = {}) {
    const stamp = now.toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
    const dt = (k, t) => k.replace(/-/g, "") + (t ? "T" + t.replace(":", "") + "00" : "");
    const out = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//ATOM//Calendar//EN", "CALSCALE:GREGORIAN"];
    for (const e of events) {
      if (!e || e.deleted) continue;
      let p; try { p = parse(e); } catch (err) { continue; }
      const start = e.start || "", day = p.start;
      out.push("BEGIN:VEVENT", `UID:${e.icsUid || e.id + "@atom"}`, `DTSTAMP:${stamp}`);
      if (start) {
        out.push(`DTSTART:${dt(e.day, start)}`, `DTEND:${dt(dkey(addDays(day, p.span)), e.end || hhmm(Math.min(1439, p.s + 60)))}`);
      } else {
        out.push(`DTSTART;VALUE=DATE:${dt(e.day, "")}`, `DTEND;VALUE=DATE:${dt(dkey(addDays(day, p.span + 1)), "")}`);
      }
      out.push(`SUMMARY:${esc(e.title)}`);
      if (e.location) out.push(`LOCATION:${esc(e.location)}`);
      if (e.notes) out.push(`DESCRIPTION:${esc(e.notes)}`);
      const r = p.rule;
      if (r && p.cal === "jalali" && (r.freq === "month" || r.freq === "year")) {
        const dates = [], lastD = addDays(day, 366 * years);
        for (let d = addDays(day, 1); d <= lastD && dates.length < 500; d = addDays(d, 1)) {
          if (p.until && dkey(d) > p.until) break;
          if (startsOn(e, d)) dates.push(dt(dkey(d), start));
        }
        if (dates.length) out.push(`RDATE${start ? "" : ";VALUE=DATE"}:${dates.join(",")}`);
      } else if (r) {
        let rr = `RRULE:FREQ=${{ day: "DAILY", week: "WEEKLY", month: "MONTHLY", year: "YEARLY" }[r.freq]}`;
        if ((+r.n || 1) > 1) rr += `;INTERVAL=${r.n}`;
        if (r.freq === "week" && r.days && r.days.length) rr += ";BYDAY=" + r.days.map((x) => ICS_WD[x]).join(",");
        if (r.freq === "month" && r.nth) rr += `;BYDAY=${+r.nth}${ICS_WD[r.wd != null ? +r.wd : day.getDay()]}`;
        if (e.until) rr += `;UNTIL=${e.until.replace(/-/g, "")}${start ? "T235959" : ""}`;
        out.push(rr);
      }
      for (const sk of [...(e.skip || [])].sort()) out.push(`EXDATE${start ? "" : ";VALUE=DATE"}:${dt(sk, start)}`);
      for (const m of e.reminders || []) out.push("BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${esc(e.title)}`, `TRIGGER:-PT${+m}M`, "END:VALARM");
      out.push("END:VEVENT");
    }
    out.push("END:VCALENDAR");
    return out.map(fold).join("\r\n") + "\r\n";
  }

  const api = { moved, dkey, parseKey, addDays, daysBetween, weekStartOf, mins, hhmm, ruleOf, parse, startsOn, nextOccurrence, spanDays, pieces,
    taskNext, taskOn, itemsOn, conflicts, freeSlots, search, parseQuick, remindersBetween, parseICS, planImport, exportICS,
    zoned, validZone, deviceZone };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.CalX = api;
})(typeof window !== "undefined" ? window : globalThis);
