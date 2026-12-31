/* ATOM Calendar - Day, 3-Day, Week, Month and Agenda views with a live "now" line; calendar layers
 * you can switch on and off; Persian occasions and Canadian holidays; English or Farsi (Jalali dates,
 * right-to-left layout, Persian digits, Rubik). Events only: the user keeps tasks and habits out of it.
 * Rules live in calx.js (recurrence, spans, conflicts, search, quick add, .ics, reminders) and
 * i18n.js (strings and formatting). Data: calendar.json (events). */
(function () {
/* app.js 1/2: views - one closure with the other parts in this folder (parts.json; built by web/tools/publish.py) */
  "use strict";
  const { $, $$, esc, icon, dkey, parseKey, today, addDays, openSheet, closeSheet, toast, haptic } = Kit;
  const T = I18n.t, F = I18n;

  const VIEWS = ["day", "three", "week", "month", "agenda"];
  const VIEW_ICON = { day: "day", three: "three", week: "week", month: "month", agenda: "agenda" };
  const readJSON = (k, dflt) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? dflt : v; } catch (e) { return dflt; } };
  const store = (k, v) => { try { localStorage.setItem(k, typeof v === "string" ? v : JSON.stringify(v)); } catch (e) { /* private mode */ } };
  let view = VIEWS.includes(localStorage.getItem("cal.view")) ? localStorage.getItem("cal.view") : (innerWidth < 700 ? "three" : "week");
  let anchor = today();
  let persian = localStorage.getItem("cal.persian") === "1";
  let hidden = new Set(Array.isArray(readJSON("cal.hidden", [])) ? readJSON("cal.hidden", []) : []);
  /* holiday layers on this device; older saves named layers that no longer exist (they're dropped, and the
     old "International" layer becomes the Canadian one) */
  const HOL_IDS = Jalali.HOLIDAY_LAYERS.map(([id]) => id);
  let holidayLayers = (() => {
    const saved = readJSON("cal.holidays", null);
    if (!Array.isArray(saved)) return new Set(HOL_IDS);
    return new Set(saved.map((id) => (id === "hol-world" ? "hol-canada" : id)).filter((id) => HOL_IDS.includes(id)));
  })();
  let scrolledFor = "";
  const H = () => (innerWidth < 700 ? 46 : 52);              // one hour, in pixels
  const tk = () => dkey(today());
  const rtl = () => false;   // layout stays left-to-right in Farsi too: swipes and arrow keys mean the same thing

  const layers = () => Hub.layers();
  const defaultLayer = () => { const ls = layers(); return (ls.find((l) => l.id === "personal") || ls[0] || { id: "personal" }).id; };
  const layerColor = (id) => (layers().find((l) => l.id === id) || { color: "violet" }).color;
  const HOL_COLOR = Object.fromEntries(Jalali.HOLIDAY_LAYERS.map(([id, , , c]) => [id, c]));
  const saveHidden = () => store("cal.hidden", [...hidden]);
  const ws = () => (persian ? 6 : Hub.weekStart());             // the Iranian week starts on Saturday
  const weekend = (d) => (persian ? d.getDay() === 5 : d.getDay() === 0 || d.getDay() === 6);
  /* text people typed (titles, places, calendar names) keeps its own direction: an English title in the Farsi
     layout still reads left to right and is cut at its end. Put dir="auto" on the box that holds it. */
  const bdi = (s) => `<bdi>${esc(s)}</bdi>`;
  const contMark = () => `<span class="cont-mark">↳ </span>`;   // "continues from the day before"
  const flip = (name) => icon(name).replace("<svg", "<svg data-flip");

  function applyLocale() {
    F.set(persian);
    document.title = T("calendar");
  }

  // ---- data for a day -----------------------------------------------------------------------------
  const bad = new Set();
  function ctx() {
    return { events: Hub.events(), tasks: [], deadlines: false, habitsDoc: null, ws: Hub.weekStart(), todayKey: tk(),
             onError: (x, err) => { if (!bad.has(x.id)) { bad.add(x.id); console.warn("calendar: skipped a bad record", x.id, err.message); } } };
  }
  function items(d, c = ctx()) {
    const all = CalX.itemsOn(d, Object.assign({}, c, { holidays: [...holidayLayers] }));
    return all.filter((x) => x.kind !== "event" || !hidden.has(x.layer));
  }
  const titleOf = (x) => (x.kind === "holiday" && persian ? x.titleFa : x.title);
  function range() {
    if (view === "day") return [anchor];
    if (view === "three") return [0, 1, 2].map((i) => addDays(anchor, i));
    if (view === "week") { const s = CalX.weekStartOf(anchor, ws()); return [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(s, i)); }
    return [];
  }

  // ---- chrome -------------------------------------------------------------------------------------
  const wide = () => innerWidth >= 900;                   // Week needs the width; a phone gets Day / 3 Day
  function title() {
    if (view === "agenda") return T("agenda");
    if (view === "month") return F.monthTitle(anchor);
    const r = range();
    return F.rangeTitle(r[0], r[r.length - 1], innerWidth < 700);
  }
  function renderChrome() {
    if (view === "week" && !wide()) view = "three";
    const r = range();
    $("#title").textContent = $("#small").textContent = title();
    $("#eyebrow").textContent = r.length > 1 ? `${F.shortDate(r[0])} – ${F.shortDate(r[r.length - 1])}` : F.longDate(today());
    $("#tabbar").innerHTML = VIEWS.filter((id) => id !== "week" || wide())
      .map((id) => `<button data-view="${id}" class="${view === id ? "on" : ""}">${icon(VIEW_ICON[id])}${esc(T(id))}</button>`).join("");
    $("#stepper").hidden = view === "agenda";
    Kit.patch($("#strip"), view === "day" ? weekStrip() : "");     // in place, like #page: outlines don't flash
    $("#btn-today").textContent = T("today");
    $("#btn-layers").innerHTML = `${icon("layers", "sm")} ${esc(T("calendars"))}`;
    // the language switch names the language it switches TO, in that language's own script
    const lb = $("#btn-lang");
    lb.textContent = persian ? "EN" : "فا";
    lb.setAttribute("aria-label", persian ? "Switch to English" : "تغییر به فارسی");
    lb.setAttribute("lang", persian ? "en" : "fa");
    for (const [id, key] of [["#btn-settings", "settings"], ["#btn-layers", "calendars"], ["#btn-add", "newEvent"], ["#btn-prev", "prev"], ["#btn-next", "next"], ["#btn-search", "search"]]) {
      const b = $(id); if (b) b.setAttribute("aria-label", T(key));
    }
  }
  function weekStrip() {
    const s0 = CalX.weekStartOf(anchor, ws()), k0 = tk(), ka = dkey(anchor), c = ctx();
    return `<div class="wstrip">${[0, 1, 2, 3, 4, 5, 6].map((i) => {
      const d = addDays(s0, i), k = dkey(d), any = items(d, c).some((x) => x.kind === "event");
      return `<button data-goto="${k}" class="${k === ka ? "sel" : ""} ${k === k0 ? "today" : ""} ${weekend(d) ? "wkend" : ""}" aria-label="${esc(F.longDate(d))}"><span>${esc(F.weekdayLetter(d))}</span><b class="mono">${F.dayNum(d)}</b><i ${any ? "" : 'style="opacity:0"'}></i></button>`;
    }).join("")}</div>`;
  }
  function layerRows() {
    const rows = layers().map((l) => [l.id, F.layerName(l), l.color]);
    return rows.map(([id, name, c]) => toggleRow(id, name, c, !hidden.has(id))).join("");
  }
  function holidayRows() {
    return Jalali.HOLIDAY_LAYERS.map(([id]) => toggleRow(id, T(id.replace("-", "_")), HOL_COLOR[id], holidayLayers.has(id))).join("");
  }
  const toggleRow = (id, name, c, on) => `<button class="kv tap layer-row c-${c}" data-layer="${id}" aria-pressed="${on}">
      <span style="display:flex;align-items:center;gap:12px"><span class="ldot"></span><span dir="auto">${esc(name)}</span></span><span class="toggle ${on ? "on" : ""}"><i></i></span></button>`;

  // ---- time grid (day / 3 day / week) ---------------------------------------------------------------
  function block(it, k) {
    const h = H(), top = (it.start / 60) * h, height = Math.max(22, ((it.end - it.start) / 60) * h - 2);
    const start = `calc(${(it.col / it.cols) * 100}% + 1px)`, width = `calc(${100 / it.cols}% - 3px)`;
    const pos = `top:${top}px;height:${height}px;inset-inline-start:${start};width:${width}`;   // mirrors in Farsi
    const time = `${F.shortClock(CalX.hhmm(it.start))}${it.end - it.start >= 45 ? "–" + F.shortClock(CalX.hhmm(it.end % 1440)) : ""}`;
    const short = height < 36;
    const cont = it.part === "cont" ? contMark() : "";
    return `<div class="blk ev c-${layerColor(it.layer)}${short ? " short" : ""}" style="${pos}" data-ev="${it.id}" data-day="${it.occurrence}" data-start="${it.start}" data-len="${it.end - it.start}" title="${esc(it.title)}">
      <b dir="auto">${cont}${esc(it.title)}</b><span class="mono time">${time}</span>${!short && it.src.location ? `<span class="loc" dir="auto">${esc(it.src.location)}</span>` : ""}</div>`;
  }
  function allDayChip(x, k) {
    if (x.kind === "holiday") return `<span class="chipev hol c-${HOL_COLOR[x.layer]}${x.off ? " off" : ""}" dir="auto" title="${esc(x.off ? T("dayOff") : T("holiday"))}">${esc(titleOf(x))}</span>`;
    return `<button class="chipev c-${layerColor(x.layer)}" dir="auto" data-ev="${x.id}" data-day="${x.occurrence}">${x.part === "cont" ? contMark() : ""}${esc(x.title)}</button>`;
  }
  function renderGrid() {
    const days = range(), k0 = tk(), h = H(), c = ctx();
    const cols = days.map((d) => ({ d, k: dkey(d), items: items(d, c) }));
    const head = cols.map(({ d, k }) => `<button class="dh ${k === k0 ? "today" : ""} ${weekend(d) ? "wkend" : ""}" data-goto="${k}" data-to="day"><span>${esc(F.weekday(d))}</span><b class="mono">${F.dayNum(d)}</b></button>`).join("");
    const allDay = cols.map(({ k, items: its }) => `<div class="ad" data-day="${k}">${its.filter((x) => x.allDay).map((x) => allDayChip(x, k)).join("")}</div>`).join("");
    const hasAllDay = cols.some((col) => col.items.some((x) => x.allDay));
    let gut = "";
    for (let i = 1; i < 24; i++) gut += `<span style="top:${i * h}px">${F.gutter(i)}</span>`;
    const now = new Date(), nowM = now.getHours() * 60 + now.getMinutes();
    const body = cols.map(({ k, items: its }) => {
      const timed = Model.layoutDay(its.filter((x) => !x.allDay));
      return `<div class="col ${k === k0 ? "today" : ""}" data-col="${k}">${timed.map((it) => block(it, k)).join("")}
        ${k === k0 ? `<div class="now" style="top:${(nowM / 60) * h}px"><i></i></div>` : ""}</div>`;
    }).join("");
    Kit.patch($("#page"), `<div class="tg" style="--cols:${days.length};--hour:${h}px">
      ${view === "day" ? "" : `<div class="tg-head"><div class="gut-h"></div>${head}</div>`}
      ${hasAllDay ? `<div class="tg-allday"><div class="gut-h mono">${esc(T("allDay"))}</div>${allDay}</div>` : ""}
      <div class="tg-body" style="height:${24 * h}px"><div class="gut mono">${gut}</div>${body}</div></div>`);
    // a new view / day range opens at the top (the user doesn't want it jumping to the current time)
    const key = view + dkey(days[0]);
    if (scrolledFor !== key) { scrolledFor = key; scrollTo({ top: 0 }); }
  }

  // ---- month ----------------------------------------------------------------------------------------
  function renderMonth() { Kit.patch($("#page"), monthHTML()); }
  /* how many events fit in a day of the month: on a big screen its rows fill the height (app.css .mgrid) */
  function perDay(weeks) {
    const row = Math.max(108, (innerHeight - 292) / weeks);
    return Math.max(3, Math.floor((row - 34) / 23) - 1);
  }
  function monthHTML() {
    let first, count;
    if (persian) { const j = Jalali.fromDate(anchor); first = Jalali.toDate(j.y, j.m, 1); count = Jalali.monthDays(j.y, j.m); }
    else { first = new Date(anchor.getFullYear(), anchor.getMonth(), 1); count = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate(); }
    const start = CalX.weekStartOf(first, ws());
    const wdNames = [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(start, i));
    const lead = CalX.daysBetween(start, first), weeks = Math.ceil((lead + count) / 7), k0 = tk(), c = ctx();
    let cells = "";
    for (let i = 0; i < weeks * 7; i++) {
      const d = addDays(start, i), k = dkey(d), out = i < lead || i >= lead + count;
      const its = items(d, c), shown = its.slice(0, innerWidth < 700 ? 2 : perDay(weeks));
      cells += `<button class="mc ${out ? "out" : ""} ${k === k0 ? "today" : ""} ${k === dkey(anchor) ? "sel" : ""} ${weekend(d) ? "wkend" : ""}" data-goto="${k}" ${wide() ? 'data-to="day"' : "data-pick"}>
        <span class="mn mono">${F.dayNum(d)}</span>
        ${shown.map((x) => {
          const col = x.kind === "event" ? layerColor(x.layer) : HOL_COLOR[x.layer];
          return `<span class="mchip ${x.kind} c-${col}"${x.kind === "event" ? ` data-mv="${x.id}" data-occ="${x.occurrence}"` : ""}>${x.kind === "event" && !x.allDay ? "<i></i>" : ""}<span class="mt" dir="auto">${esc(titleOf(x))}</span></span>`;
        }).join("")}${its.length > shown.length ? `<span class="more mono">+${F.num(its.length - shown.length)}</span>` : ""}
        ${its.length ? `<span class="dots">${its.slice(0, 4).map((x) => `<i class="c-${x.kind === "event" ? layerColor(x.layer) : HOL_COLOR[x.layer]}"></i>`).join("")}</span>` : ""}
      </button>`;
    }
    const ka = dkey(anchor), dayItems = wide() ? [] : items(anchor, c);
    const dayAction = Kit.widget ? Kit.widgetButton({ command: `add event ${ka} ` }, "plus", T("newEvent"))
      : `<button class="btn ghost sm" data-goto="${ka}" data-to="day">${esc(T("openDay"))}</button>`;
    const list = wide() ? "" : `<div class="section-label"><span>${esc(F.dayLabel(anchor))}</span><span class="count">${dayItems.length ? F.num(dayItems.length) : ""}</span><span class="grow"></span>
        ${dayAction}</div>
      ${dayItems.length ? `<div class="list">${dayItems.map((x) => agRow(x)).join("")}</div>` : `<div class="faint" style="padding:4px 4px 12px;font-size:14px">${esc(T("nothingDay"))}</div>`}`;
    return `<div class="month"><div class="mwd">${wdNames.map((d) => `<span class="${weekend(d) ? "wkend" : ""}">${esc(persian ? Jalali.SHORT_BY_DAY[d.getDay()] : F.weekday(d))}</span>`).join("")}</div><div class="mgrid" style="--weeks:${weeks}" style="--weeks:${weeks}">${cells}</div></div>${list}`;
  }
  /* ?widget: the card beside ATOM's island - the month and the picked day (the big view has the rest) */
  function renderWidget() {
    view = "month";                                       // in memory only: the big view keeps its own
    const lang = `<button class="btn ghost sm lang-btn" data-w="lang" lang="${persian ? "en" : "fa"}" aria-label="${persian ? "Switch to English" : "تغییر به فارسی"}">${persian ? "EN" : "فا"}</button>`;
    const head = Kit.widgetHead(T("calendar"), "", lang + Kit.widgetButton({ stage: true }, "expand", T("calendar")));
    const nav = `<div class="w-month"><b dir="auto">${esc(F.monthTitle(anchor))}</b><span class="grow"></span><button class="btn ghost sm" data-w="today">${esc(T("today"))}</button>
      <button class="icon-btn" data-w="-1" aria-label="${esc(T("prev"))}">${flip("left")}</button><button class="icon-btn" data-w="1" aria-label="${esc(T("next"))}">${flip("right")}</button></div>`;
    Kit.patch($("#page"), head + nav + monthHTML());
  }

  // ---- agenda ---------------------------------------------------------------------------------------
  function renderAgenda() {
    const t = today(), k0 = tk(), c = ctx();
    let html = "", n = 0;
    for (let i = 0; i < 60; i++) {
      const d = addDays(t, i), k = dkey(d), its = items(d, c);
      if (!its.length) continue;
      n += its.length;
      html += `<div class="ag-day" data-drop="${k}"><div class="section-label ${k === k0 ? "red" : ""}"><span>${esc(i < 2 ? F.dayLabel(d) : F.weekday(d, true))}</span><span class="sub">${esc(F.shortDate(d))}</span></div>
        <div class="list ag-list">${its.map((x) => agRow(x)).join("")}</div></div>`;
    }
    Kit.patch($("#page"), n ? `<div class="agenda">${html}</div>` : `<div class="empty">${icon("calendar")}<h3>${esc(T("nothing60"))}</h3><p>${esc(T("tapPlus"))}</p></div>`);
  }
  function agRow(x) {
    const fmt = persian ? F.clock : F.shortClock;          // Farsi: ۹:۳۰ (24 h); English: 9:30a
    const time = x.allDay ? T("allDay") : fmt(CalX.hhmm(x.start));
    const end = x.allDay ? "" : fmt(CalX.hhmm(x.end % 1440));
    if (x.kind === "holiday") {
      return `<div class="ag-row c-${HOL_COLOR[x.layer]}"><span class="ag-time mono">${esc(time)}</span><span class="ag-lead"><span class="ag-bar hol"></span></span>
        <span class="ag-main"><b dir="auto">${esc(titleOf(x))}</b><span class="meta"><span>${esc(x.off ? T("dayOff") : T("holiday"))}</span></span></span></div>`;
    }
    return `<div class="ag-row c-${layerColor(x.layer)}" data-ev="${x.id}" data-day="${x.occurrence}"><span class="ag-time mono">${esc(time)}<small>${esc(end)}</small></span><span class="ag-lead"><span class="ag-bar"></span></span>
      <span class="ag-main"><b dir="auto">${x.part === "cont" ? contMark() : ""}${esc(x.title)}</b>${x.src.location ? `<span class="meta"><span dir="auto">${esc(x.src.location)}</span></span>` : ""}</span></div>`;
  }

  function render() {
    applyLocale();
    if (Kit.widget) return renderWidget();
    renderChrome();
    document.body.dataset.calView = view;
    if (view === "month") renderMonth(); else if (view === "agenda") renderAgenda(); else renderGrid();
    document.documentElement.style.setProperty("--toph", $(".top").offsetHeight + "px");
  }

  // ---- writing events (one change per save: a detached occurrence and its series' skip go together) ---
  function writeEvents(list, message) {
    Hub.cal.change((d) => {
      for (const e of list) {
        const prev = d.events[e.id];
        e.updatedAt = Math.max(Date.now(), ((prev && prev.updatedAt) || 0) + 1);   // always newer than the copy it replaces
        d.events[e.id] = e;
      }
    }, message);
  }
  function removeEvent(id, message) {
    Hub.cal.change((d) => {
      const prev = d.events[id];
      d.events[id] = { id, deleted: true, updatedAt: Math.max(Date.now(), ((prev && prev.updatedAt) || 0) + 1) };
    }, message);
  }

  // ---- dual-calendar date picker ---------------------------------------------------------------------
  /* Farsi: day / month / year selects in the Jalali calendar; English: the native date input. Both show
     the same day in the other calendar underneath. The value is always an ISO Gregorian day. */
  function datePicker(id, key, disabled = false) {
    const d = key ? parseKey(key) : today();
    if (!persian) {
      return `<input class="input mono" type="date" id="${id}" value="${esc(key || "")}" ${disabled ? "disabled" : ""}>
        <div class="alt-date" id="${id}-alt" dir="auto">${key ? esc(F.altDate(d)) : ""}</div>`;
    }
    const j = Jalali.fromDate(d), years = [];
    for (let y = j.y - 5; y <= j.y + 10; y++) years.push(y);
    return `<div class="jdate" id="${id}" data-jdate data-empty="${key ? "" : "1"}">
        <select class="input mono" data-part="d" ${disabled ? "disabled" : ""}>${Array.from({ length: 31 }, (_, i) => `<option value="${i + 1}" ${i + 1 === j.d ? "selected" : ""}>${Jalali.digits(i + 1)}</option>`).join("")}</select>
        <select class="input" data-part="m" ${disabled ? "disabled" : ""}>${Jalali.MONTHS.map((m, i) => `<option value="${i + 1}" ${i + 1 === j.m ? "selected" : ""}>${m}</option>`).join("")}</select>
        <select class="input mono" data-part="y" ${disabled ? "disabled" : ""}>${years.map((y) => `<option value="${y}" ${y === j.y ? "selected" : ""}>${Jalali.digits(y)}</option>`).join("")}</select>
      </div><div class="alt-date" id="${id}-alt" dir="auto">${key ? esc(F.altDate(d)) : ""}</div>`;
  }
  /* -> ISO day, "" (empty) or null (a day that doesn't exist, e.g. 30 Esfand of a common year) */
  function pickerValue(el, id) {
    const box = $("#" + id, el);
    if (!box) return "";
    if (!box.hasAttribute("data-jdate")) return box.value || "";
    if (box.dataset.empty === "1") return "";
    const part = (p) => +box.querySelector(`[data-part="${p}"]`).value;
    const y = part("y"), m = part("m"), d = part("d");
    return Jalali.valid(y, m, d) ? dkey(Jalali.toDate(y, m, d)) : null;
  }
  function setPicker(el, id, key) {
    const box = $("#" + id, el);
    if (!box || !key) return;
    if (!box.hasAttribute("data-jdate")) box.value = key;
    else {
      const j = Jalali.fromDate(parseKey(key));
      box.dataset.empty = "";
      box.querySelector('[data-part="y"]').value = j.y;
      box.querySelector('[data-part="m"]').value = j.m;
      box.querySelector('[data-part="d"]').value = j.d;
    }
    syncAlt(el, id);
  }
  function syncAlt(el, id) {
    const v = pickerValue(el, id), alt = $("#" + id + "-alt", el);
    if (alt) alt.textContent = v === null ? T("badDate") : v ? F.altDate(parseKey(v)) : "";
  }
  function bindPicker(el, id) {
    const box = $("#" + id, el);
    if (!box) return;
    box.addEventListener("change", () => { box.dataset.empty = ""; syncAlt(el, id); });
  }

/* app.js: dragging events with a mouse or pen - one closure with the other parts in this folder (parts.json).
   A finger keeps scrolling and swiping. In the time grid an event moves to another time and day; on a month,
   the all-day row, the week strip and the agenda it moves to another day and keeps its time. */
  const DRAG_PX = 5, SNAP = 15, FLIP_MS = 650, EDGE = 56;
  let drag = null;

  const dropDay = (el) => el && (el.dataset.col || el.dataset.day || el.dataset.goto || el.dataset.drop);
  const DROPS = ".col, .ad, .mc, .dh, .wstrip [data-goto], .ag-day";
  const FLIPS = "#btn-prev, #btn-next, [data-w='-1'], [data-w='1']";

  function dragStart(e) {
    if (drag || e.button !== 0 || e.pointerType === "touch" || Kit.sheetOpen) return;
    const el = e.target.closest("[data-ev], [data-mv]");
    if (!el || el.closest(".sheet")) return;
    const id = el.dataset.ev || el.dataset.mv, ev = Hub.cal.get(id);
    if (!ev) return;
    const r = el.getBoundingClientRect(), col = el.closest(".col"), home = el.closest(DROPS);
    drag = { el, id, occ: el.dataset.day || el.dataset.occ, from: dropDay(home) || dkey(anchor), pid: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY,
             rect: r, scroll0: scrollY, timed: !!col, on: false, start: 0, len: 0, days: 0, mins: 0, over: null };
    if (col) { drag.start = +el.dataset.start; drag.len = +el.dataset.len; }
  }
  function dragLift() {
    const d = drag, ghost = document.createElement("div");
    d.on = true;
    ghost.className = "drag-ghost" + (d.timed ? "" : " pill");
    const copy = d.timed ? d.el.cloneNode(true) : document.createElement("span");
    if (d.timed) { ghost.style.width = d.rect.width + "px"; ghost.style.height = d.rect.height + "px"; }
    else { copy.className = "chipev c-" + layerColor(Hub.cal.get(d.id).cal || "personal"); copy.dir = "auto"; copy.textContent = Hub.cal.get(d.id).title; }
    ghost.append(copy);
    document.body.append(ghost);
    d.el.classList.add("held");
    document.body.classList.add("dragging");
    d.ghost = ghost;
    try { document.documentElement.setPointerCapture(d.pid); } catch (e) { /* the pointer is already gone */ }
    d.raf = requestAnimationFrame(dragEdge);
  }
  /* near the top or bottom of the page it scrolls; every frame only while an event is held */
  function dragEdge() {
    if (!drag || !drag.on) return;
    const top = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--toph")) || 0;
    const up = top + EDGE - drag.y, down = drag.y - (innerHeight - EDGE), was = scrollY;
    if (view !== "month" && (up > 0 || down > 0)) {
      scrollBy({ top: up > 0 ? -Math.min(14, up / 4) : Math.min(14, down / 4), behavior: "instant" });
      if (scrollY !== was) dragOver();
    }
    drag.raf = requestAnimationFrame(dragEdge);
  }
  function dragMove(e) {
    if (!drag || e.pointerId !== drag.pid) return;
    drag.x = e.clientX; drag.y = e.clientY;
    if (!drag.on) {
      if (!(e.buttons & 1)) { drag = null; return; }              // let go somewhere we couldn't see
      if (Math.hypot(drag.x - drag.x0, drag.y - drag.y0) < DRAG_PX) return;
      dragLift();
    }
    dragOver();
  }
  /* what's under the pointer: the day (and time) it would land on */
  function dragOver() {
    const d = drag, gx = d.timed ? d.rect.left + d.x - d.x0 : d.x + 12, gy = d.timed ? d.rect.top + d.y - d.y0 : d.y + 10;
    d.ghost.style.transform = `translate(${gx}px, ${gy}px)`;
    const hit = document.elementFromPoint(d.x, d.y);
    const flipper = hit && hit.closest(FLIPS);                     // resting on an arrow turns the page
    if (flipper !== d.flipper) {
      clearInterval(d.flip); d.flipper = flipper;
      if (flipper) d.flip = setInterval(() => step(flipper.id === "btn-prev" || flipper.dataset.w === "-1" ? -1 : 1), FLIP_MS);
    }
    // through the floating bars too: the page scrolls while the pointer rests over them
    const over = document.elementsFromPoint(d.x, d.y).map((x) => x.closest(DROPS)).find(Boolean) || null, day = dropDay(over);
    $$(".drop-on").forEach((x) => { if (x !== over) x.classList.remove("drop-on"); });
    d.over = day ? over : null;
    d.days = day ? CalX.daysBetween(parseKey(d.from), parseKey(day)) : 0;
    d.mins = 0;
    const inGrid = d.timed && over && over.classList.contains("col");
    if (inGrid) {
      const y = gy - over.getBoundingClientRect().top;
      const to = Math.max(0, Math.min(1440 - SNAP, Math.round(y / H() * 60 / SNAP) * SNAP));
      d.mins = Math.abs(gy - d.rect.top) < 6 && scrollY === d.scroll0 ? 0 : to - d.start;
      if (!d.slot || !d.slot.isConnected || d.slot.parentNode !== over) {
        if (d.slot) d.slot.remove();
        d.slot = document.createElement("div"); d.slot.className = "drop-slot"; over.append(d.slot);
      }
      const at = d.start + d.mins;
      d.slot.style.top = at / 60 * H() + "px";
      d.slot.style.height = Math.max(22, Math.min(d.len, 1440 - at) / 60 * H() - 2) + "px";
      const label = $(".time", d.ghost);
      if (label) label.textContent = `${F.shortClock(CalX.hhmm(at))}${d.len >= 45 ? "–" + F.shortClock(CalX.hhmm((at + d.len) % 1440)) : ""}`;
    } else {
      if (d.slot) { d.slot.remove(); d.slot = null; }
      if (d.over) d.over.classList.add("drop-on");
    }
  }
  function dragEnd(e, drop) {
    if (!drag || (e && e.pointerId !== undefined && e.pointerId !== drag.pid)) return;
    const d = drag;
    drag = null;
    if (!d.on) return;
    cancelAnimationFrame(d.raf); clearInterval(d.flip);
    if (d.slot) d.slot.remove();
    $$(".drop-on, .held").forEach((x) => x.classList.remove("drop-on", "held"));
    document.body.classList.remove("dragging");
    try { document.documentElement.releasePointerCapture(d.pid); } catch (err) { /* already released */ }
    // the click that follows letting go isn't a tap on whatever is under it
    const eat = (c) => { c.stopPropagation(); c.preventDefault(); };
    addEventListener("click", eat, { capture: true, once: true });
    setTimeout(() => removeEventListener("click", eat, true), 60);
    if (drop && d.over && (d.days || d.mins)) { d.ghost.remove(); moveEvent(d.id, d.occ, d.days, d.mins); return; }
    // nowhere, or back where it was: it glides home
    const back = d.ghost.animate([{ transform: d.ghost.style.transform, opacity: 1 }, { transform: `translate(${d.rect.left}px, ${d.rect.top}px)`, opacity: 0.4 }],
      { duration: matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 170, easing: "cubic-bezier(.2,.8,.2,1)" });
    back.onfinish = back.oncancel = () => d.ghost.remove();
    render();                                                      // whatever synced in meanwhile
  }
  /* One event `days` and `mins` later. Of a repeating one only this occurrence moves (the editor changes the
     whole series); the toast says so, and Undo puts everything back. */
  function moveEvent(id, occ, days, mins) {
    const ex = Hub.cal.get(id);
    if (!ex) { render(); return; }
    const before = JSON.parse(JSON.stringify(ex)), out = CalX.moved(before, occ, days, mins);
    const name = ex.title.slice(0, 30);
    let undo;
    if (CalX.ruleOf(ex)) {
      Object.assign(out, { id: Hub.uid("e"), createdAt: Date.now() });
      writeEvents([Object.assign(JSON.parse(JSON.stringify(ex)), { skip: [...new Set([...(ex.skip || []), occ])] }), out], `Move ${name} on ${occ}`);
      undo = [before, { id: out.id, deleted: true }];
    } else {
      writeEvents([out], `Move ${name}`);
      undo = [before];
    }
    if (Kit.widget) anchor = parseKey(out.day);                     // the card lists the day it went to
    haptic(6); render();
    const when = F.dayLabel(parseKey(out.day)) + (out.start && mins ? ` ${F.shortClock(out.start)}` : "");
    toast(T(CalX.ruleOf(ex) ? "movedOne" : "moved", when), () => { writeEvents(undo, "Undo move"); render(); });
  }
  function bindDragging() {
    document.addEventListener("pointerdown", dragStart);
    document.addEventListener("pointermove", dragMove);
    document.addEventListener("pointerup", (e) => dragEnd(e, true));
    document.addEventListener("pointercancel", (e) => dragEnd(e, false));
    addEventListener("blur", () => dragEnd(null, false));
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && drag && drag.on) { e.stopPropagation(); dragEnd(null, false); } }, true);
  }

/* app.js 2/2: editing - one closure with the other parts in this folder (parts.json; built by web/tools/publish.py) */
  // ---- event editor ---------------------------------------------------------------------------------
  const REPEATS = ["none", "daily", "weekly", "monthly", "yearly"];
  const FREQ_OF = { daily: "day", weekly: "week", monthly: "month", yearly: "year" };
  const UNIT = { daily: "unitDay", weekly: "unitWeek", monthly: "unitMonth", yearly: "unitYear" };
  const REMINDERS = [[0, "remAt"], [10, "rem10"], [30, "rem30"], [60, "rem60"], [1440, "rem1440"]];
  const ZONES = ["Asia/Tehran", "Europe/London", "Europe/Berlin", "Europe/Istanbul", "Asia/Dubai", "America/New_York", "America/Toronto", "America/Los_Angeles", "Australia/Sydney", "UTC"];

  function editEvent(id, preset = {}) {
    const ex = id ? Hub.cal.get(id) : null;
    const occ = preset.occurrence;
    const recurring = ex && CalX.ruleOf(ex);
    const e = ex ? JSON.parse(JSON.stringify(ex)) : Object.assign({ id: Hub.uid("e"), title: "", day: dkey(anchor), start: "", end: "", location: "", notes: "",
      repeat: "none", until: "", skip: [], cal: defaultLayer(), createdAt: Date.now() }, preset.event || {});
    if (!ex && !e.start && preset.allDay !== true) { const h0 = Math.min(22, new Date().getHours() + 1); e.start = CalX.hhmm(h0 * 60); e.end = CalX.hhmm(h0 * 60 + 60); }
    const shownDay = recurring && occ ? occ : e.day;
    const rule = CalX.ruleOf(e) || {};
    const st = { allDay: !e.start, multi: !!e.endDay, repeat: REPEATS.includes(e.repeat) ? e.repeat : "none", every: rule.n || 1,
                 days: new Set(rule.days || [parseKey(shownDay).getDay()]), monthMode: rule.nth ? "nth" : "day",
                 repeatCal: e.repeatCal || (persian ? "jalali" : "gregorian"), reminders: new Set(e.reminders || []), confirmed: false, choice: null };
    const occDate = parseKey(shownDay), nthOf = Math.ceil(occDate.getDate() / 7) > 4 ? -1 : Math.ceil(occDate.getDate() / 7);
    const wdChips = () => [0, 1, 2, 3, 4, 5, 6].map((i) => (ws() + i) % 7).map((wd) =>
      `<button type="button" class="chip ${st.days.has(wd) ? "on" : ""}" data-wd="${wd}">${esc(persian ? Jalali.SHORT_BY_DAY[wd] : F.EN_WD3[wd])}</button>`).join("");
    const nthLabel = () => T("onNth", T("nth" + (rule.nth || nthOf)), F.weekday(occDate, true));
    openSheet(T(ex ? "event" : "newEvent"), `
      <div class="stack">
        ${ex ? "" : `<label class="field"><span>${esc(T("quick"))}</span><input class="input" id="v-quick" dir="auto" placeholder="${esc(T("quickPh"))}" maxlength="200"></label>`}
        <input class="input" id="v-title" dir="auto" value="${esc(e.title)}" placeholder="${esc(T("title"))}" maxlength="200" style="font-size:17px;font-weight:550" ${ex ? "autofocus" : ""}>
        <div class="field"><span>${esc(T("calendar"))}</span><div class="chips" id="v-cal">${layers().map((l) => `<button type="button" class="chip c-${l.color} ${e.cal === l.id ? "on" : ""}" data-l="${l.id}"><span class="sw"></span>${bdi(F.layerName(l))}</button>`).join("")}</div></div>
        <div class="kv card" style="padding:10px 12px"><span>${esc(T("allDayLong"))}</span><button type="button" class="toggle ${st.allDay ? "on" : ""}" id="v-allday" aria-pressed="${st.allDay}"><i></i></button></div>
        <div class="field"><span>${esc(T("date"))}</span>${datePicker("v-day", shownDay)}</div>
        <div class="row-fields" id="v-times" ${st.allDay ? "hidden" : ""}>
          <label class="field"><span>${esc(T("starts"))}</span><input class="input mono" type="time" id="v-start" value="${esc(e.start || "09:00")}"></label>
          <label class="field"><span>${esc(T("ends"))}</span><input class="input mono" type="time" id="v-end" value="${esc(e.end || "10:00")}"></label>
        </div>
        <div class="help" id="v-overnight" hidden>${esc(T("endsNextDay"))}</div>
        <div class="kv card" style="padding:10px 12px"><span>${esc(T("multiDay"))}</span><button type="button" class="toggle ${st.multi ? "on" : ""}" id="v-multi" aria-pressed="${st.multi}"><i></i></button></div>
        <div class="field" id="v-endday-wrap" ${st.multi ? "" : "hidden"}><span>${esc(T("lastDay"))}</span>${datePicker("v-endday", e.endDay || shownDay)}</div>
        <div class="row-fields">
          <label class="field"><span>${esc(T("repeat"))}</span><select class="input" id="v-repeat">${REPEATS.map((v) => `<option value="${v}" ${st.repeat === v ? "selected" : ""}>${esc(T(v === "none" ? "never" : v))}</option>`).join("")}</select></label>
          <label class="field" id="v-every-wrap"><span>${esc(T("every"))} <b id="v-unit"></b></span><input class="input mono" type="number" id="v-every" min="1" max="99" value="${st.every}"></label>
        </div>
        <div class="field" id="v-wd-wrap"><div class="chips wd-chips" id="v-wd">${wdChips()}</div></div>
        <div class="row-fields" id="v-month-wrap">
          <label class="field"><span>${esc(T("repeat"))}</span><select class="input" id="v-monthmode"><option value="day" ${st.monthMode === "day" ? "selected" : ""}></option><option value="nth" ${st.monthMode === "nth" ? "selected" : ""}>${esc(nthLabel())}</option></select></label>
          <label class="field"><span>${esc(T("followCal"))}</span><select class="input" id="v-repcal"><option value="jalali" ${st.repeatCal === "jalali" ? "selected" : ""}>${esc(T("jalali"))}</option><option value="gregorian" ${st.repeatCal === "gregorian" ? "selected" : ""}>${esc(T("gregorian"))}</option></select></label>
        </div>
        <div class="field" id="v-until-wrap"><span>${esc(T("until"))} <span class="faint">(${esc(T("optional"))})</span></span>${datePicker("v-until", e.until || "")}</div>
        <div class="field"><span>${esc(T("reminders"))}</span><div class="chips" id="v-rem">${REMINDERS.map(([m, k]) => `<button type="button" class="chip ${st.reminders.has(m) ? "on" : ""}" data-rem="${m}">${icon("bell", "sm")}${esc(T(k))}</button>`).join("")}</div></div>
        <label class="field"><span>${esc(T("location"))}</span><input class="input" id="v-loc" dir="auto" value="${esc(e.location || "")}" placeholder="${esc(T("optional"))}" maxlength="200"></label>
        <label class="field"><span>${esc(T("notes"))}</span><textarea class="input" id="v-notes" dir="auto" maxlength="2000">${esc(e.notes || "")}</textarea></label>
        <label class="field"><span>${esc(T("timeZone"))}</span><input class="input mono" id="v-tz" dir="ltr" list="v-tzs" value="${esc(e.tz || "")}" placeholder="${esc(CalX.deviceZone())}">
          <datalist id="v-tzs">${ZONES.map((z) => `<option value="${z}">`).join("")}</datalist><div class="alt-date">${esc(T("tzHelp"))}</div></label>
        <div><button type="button" class="btn ghost sm" id="v-free">${icon("search", "sm")} ${esc(T("findFree"))}</button><div class="slots" id="v-slots" style="margin-top:8px"></div></div>
        <div class="err" id="v-err" role="alert"></div>
        ${ex ? `<div style="display:flex;gap:8px"><button class="btn danger" id="v-del" style="flex:1">${icon("trash", "sm")} ${esc(T("delete"))}</button></div>` : ""}
      </div>`, (el) => {
      el.querySelector(".sheet-head h2").insertAdjacentHTML("afterend", `<button class="btn sm" id="v-save">${esc(T(ex ? "save" : "add"))}</button>`);
      const saveBtn = $("#v-save", el), err = $("#v-err", el);
      ["v-day", "v-endday", "v-until"].forEach((p) => bindPicker(el, p));

      function refresh() {
        const rep = $("#v-repeat", el).value, on = rep !== "none";
        $("#v-every-wrap", el).hidden = !on;
        $("#v-unit", el).textContent = on ? T(UNIT[rep]) : "";
        $("#v-wd-wrap", el).hidden = rep !== "weekly";
        $("#v-month-wrap", el).hidden = rep !== "monthly" && rep !== "yearly";
        $("#v-monthmode", el).closest(".field").hidden = rep !== "monthly";
        $("#v-until-wrap", el).hidden = !on;
        const day = pickerValue(el, "v-day");
        if (day) {
          const dd = parseKey(day), cal = $("#v-repcal", el).value;
          const dom = cal === "jalali" ? Jalali.fromDate(dd).d : dd.getDate();
          $('#v-monthmode option[value="day"]', el).textContent = T("onDay", F.num(dom));
        }
        const s = $("#v-start", el).value, en = $("#v-end", el).value;
        $("#v-overnight", el).hidden = st.allDay || st.multi || !s || !en || en > s;
        st.confirmed = false; saveBtn.textContent = T(ex ? "save" : "add");
      }
      refresh();
      el.addEventListener("change", refresh);
      el.addEventListener("input", (ev) => { if (ev.target.id !== "v-quick") { st.confirmed = false; saveBtn.textContent = T(ex ? "save" : "add"); } });

      const q = $("#v-quick", el);
      if (q) {
        q.focus();
        q.oninput = () => {                                   // fill the form from a sentence, live
          const p = CalX.parseQuick(q.value, { today: today(), persian });
          if (p.title) $("#v-title", el).value = p.title;
          if (p.day) setPicker(el, "v-day", p.day);
          if (p.start) { st.allDay = false; $("#v-allday", el).classList.remove("on"); $("#v-times", el).hidden = false; $("#v-start", el).value = p.start; $("#v-end", el).value = p.end; }
          if (p.repeat) { $("#v-repeat", el).value = p.repeat; $("#v-every", el).value = (p.rule && p.rule.n) || 1; }
          if (p.repeatCal) $("#v-repcal", el).value = p.repeatCal;
          refresh();
        };
      }
      $("#v-cal", el).onclick = (ev) => { const b = ev.target.closest("[data-l]"); if (!b) return; e.cal = b.dataset.l; $$("#v-cal .chip", el).forEach((x) => x.classList.toggle("on", x === b)); };
      $("#v-allday", el).onclick = (ev) => { st.allDay = !st.allDay; ev.currentTarget.classList.toggle("on", st.allDay); $("#v-times", el).hidden = st.allDay; refresh(); };
      $("#v-multi", el).onclick = (ev) => { st.multi = !st.multi; ev.currentTarget.classList.toggle("on", st.multi); $("#v-endday-wrap", el).hidden = !st.multi; refresh(); };
      $("#v-wd", el).onclick = (ev) => {
        const b = ev.target.closest("[data-wd]"); if (!b) return;
        const wd = +b.dataset.wd;
        if (st.days.has(wd) && st.days.size > 1) st.days.delete(wd); else st.days.add(wd);
        $("#v-wd", el).innerHTML = wdChips();
      };
      $("#v-rem", el).onclick = (ev) => {
        const b = ev.target.closest("[data-rem]"); if (!b) return;
        const m = +b.dataset.rem;
        st.reminders.has(m) ? st.reminders.delete(m) : st.reminders.add(m);
        b.classList.toggle("on", st.reminders.has(m));
        if (st.reminders.size) askNotify();
      };
      $("#v-start", el).onchange = () => {                     // keep the length when the start moves
        const s = CalX.mins($("#v-start", el).value), len = (CalX.mins(e.end) ?? 0) - (CalX.mins(e.start) ?? 0);
        if (s != null && len > 0) $("#v-end", el).value = CalX.hhmm((s + len) % 1440);
        e.start = $("#v-start", el).value; e.end = $("#v-end", el).value;
        refresh();
      };
      $("#v-free", el).onclick = () => {
        const day = pickerValue(el, "v-day");
        if (!day) { err.textContent = T("badDate"); return; }
        const s = CalX.mins($("#v-start", el).value), en = CalX.mins($("#v-end", el).value);
        const len = st.allDay || s == null || en == null ? 60 : ((en - s + 1440) % 1440) || 60;
        const c = ctx(); c.events = c.events.filter((x) => x.id !== e.id);
        const slots = CalX.freeSlots(day, len, [8 * 60, 21 * 60], c);
        $("#v-slots", el).innerHTML = slots.length ? slots.slice(0, 8).map(([a, b]) =>
          `<button type="button" class="chip" data-slot="${a}">${esc(F.shortClock(CalX.hhmm(a)))}–${esc(F.shortClock(CalX.hhmm(b)))}</button>`).join("")
          : `<span class="faint" style="font-size:13px">${esc(T("noFree"))}</span>`;
        $("#v-slots", el).onclick = (ev) => {
          const b = ev.target.closest("[data-slot]"); if (!b) return;
          const a = +b.dataset.slot;
          st.allDay = false; $("#v-allday", el).classList.remove("on"); $("#v-times", el).hidden = false;
          $("#v-start", el).value = CalX.hhmm(a); $("#v-end", el).value = CalX.hhmm(Math.min(1439, a + len));
          refresh();
        };
      };

      /* the form -> an event, or an error string */
      function build() {
        const t = $("#v-title", el).value.trim();
        if (!t) return T("needTitle");
        const day = pickerValue(el, "v-day");
        if (!day) return T("badDate");
        const s = st.allDay ? "" : $("#v-start", el).value, en = st.allDay ? "" : $("#v-end", el).value;
        if (s && en && s === en) return T("sameTime");
        const rep = $("#v-repeat", el).value;
        const out = Object.assign({}, e, { title: t, day, start: s, end: s ? en : "", repeat: rep, location: $("#v-loc", el).value.trim(), notes: $("#v-notes", el).value.trim() });
        delete out.rule; delete out.repeatCal; delete out.endDay; delete out.tz; delete out.reminders;
        if (st.multi) {
          const last = pickerValue(el, "v-endday");
          if (!last) return T("badDate");
          if (last < day) return T("endBefore");
          if (last > day) out.endDay = last;
        }
        if (rep !== "none") {
          const n = Math.max(1, Math.min(99, +$("#v-every", el).value || 1)), r = { freq: FREQ_OF[rep], n };
          if (rep === "weekly") { const days = [...st.days].sort(); if (days.length > 1 || days[0] !== parseKey(day).getDay()) r.days = days; }
          if (rep === "monthly" && $("#v-monthmode", el).value === "nth") { r.nth = nthOf; r.wd = parseKey(day).getDay(); }
          if (r.n > 1 || r.days || r.nth) out.rule = r;
          out.repeatCal = $("#v-repcal", el).value;
          const until = pickerValue(el, "v-until");
          if (until === null) return T("badDate");
          if (until && until < day) return T("untilBefore");
          out.until = until || "";
        } else out.until = "";
        const tz = $("#v-tz", el).value.trim();
        if (tz && s) { if (!CalX.validZone(tz)) return `${T("timeZone")}: ${tz}?`; if (tz !== CalX.deviceZone()) out.tz = tz; }
        if (st.reminders.size) out.reminders = [...st.reminders].sort((a, b) => a - b);
        return out;
      }

      saveBtn.onclick = () => {
        const out = build();
        if (typeof out === "string") { err.textContent = out; return; }
        // a recurring event opened on one of its days: this one, or all of them?
        if (recurring && occ && !st.choice) {
          err.innerHTML = `<div class="help" style="margin-bottom:8px">${esc(T("editWhich"))}</div><div style="display:flex;gap:8px;flex-wrap:wrap">
            <button class="btn sm" data-choice="one">${esc(T("thisOnly"))}</button><button class="btn ghost sm" data-choice="all">${esc(T("allEvents"))}</button></div>`;
          err.onclick = (ev) => { const b = ev.target.closest("[data-choice]"); if (!b) return; st.choice = b.dataset.choice; err.onclick = null; err.textContent = ""; saveBtn.click(); };
          return;
        }
        const only = st.choice === "one";
        if (only) {                                          // a detached copy of this one occurrence
          Object.assign(out, { id: Hub.uid("e"), repeat: "none", until: "", parentId: ex.id, recurrenceId: occ, skip: [], createdAt: Date.now() });
          delete out.rule; delete out.repeatCal;
        } else if (recurring && occ && out.day === occ) out.day = ex.day;   // the series keeps its first day
        if (!st.confirmed && out.start) {
          const c = ctx(); c.events = c.events.filter((x) => x.id !== e.id || only);
          const hits = CalX.conflicts(out.day, out.start, out.end, only ? ex.id : e.id, c).filter((h) => !(only && h.id === ex.id && h.occurrence === occ));
          if (hits.length) {
            st.confirmed = true;
            err.innerHTML = `${esc(T("overlaps"))}<div class="conflict-list">${hits.slice(0, 4).map((h) => `<span>${bdi(h.title)} · ${esc(F.shortClock(CalX.hhmm(h.start)))}–${esc(F.shortClock(CalX.hhmm(h.end % 1440)))}</span>`).join("")}</div>`;
            saveBtn.textContent = T("saveAnyway");
            return;
          }
        }
        if (only) writeEvents([Object.assign({}, ex, { skip: [...new Set([...(ex.skip || []), occ])] }), out], `Edit ${out.title.slice(0, 30)} on ${occ}`);
        else writeEvents([out], `${ex ? "Edit" : "Add"} ${out.title.slice(0, 40)}`);
        closeSheet(); anchor = parseKey(out.day); render();
        toast(ex ? T("saved") : T("added", F.dayLabel(parseKey(out.day))));
      };
      const del = $("#v-del", el);
      if (del) del.onclick = () => {
        const before = JSON.parse(JSON.stringify(ex));
        if (recurring && occ && !del.dataset.choice) {
          del.dataset.choice = "1";
          del.outerHTML = `<button class="btn danger" id="v-del-one">${esc(T("only", F.dayLabel(parseKey(occ))))}</button><button class="btn danger" id="v-del-all">${esc(T("all"))}</button>`;
          // a copy with the new skip (the stored object is never changed in place, so every view sees it at once)
          $("#v-del-one", el).onclick = () => { writeEvents([Object.assign(JSON.parse(JSON.stringify(ex)), { skip: [...new Set([...(ex.skip || []), occ])] })], `Skip ${ex.title.slice(0, 30)}`); done(); };
          $("#v-del-all", el).onclick = () => { removeEvent(ex.id, `Delete ${ex.title.slice(0, 40)}`); done(); };
          return;
        }
        removeEvent(ex.id, `Delete ${ex.title.slice(0, 40)}`); done();
        function done() { closeSheet(); render(); toast(T("deleted"), () => { writeEvents([before], "Undo delete"); render(); }); }
      };
    });
  }

  // ---- calendars (layers) ---------------------------------------------------------------------------
  function layersSheet() {
    const list = layers().map((l) => Object.assign({}, l));
    const draw = () => list.map((l, i) => `<div class="kv" style="gap:10px;flex-wrap:wrap"><div class="swatches" data-i="${i}" style="gap:6px">${Kit.COLORS.map((c) => `<button type="button" class="swatch c-${c} ${l.color === c ? "on" : ""}" data-c="${c}" aria-label="${c}">${icon("check", "sm")}</button>`).join("")}</div>
      <input class="input" dir="auto" data-name="${i}" value="${esc(F.layerName(l))}" style="height:44px;flex:1 1 160px;min-width:0"></div>`).join("");
    openSheet(T("calendars"), `<div class="stack">
      <div class="section-label" style="margin-top:0">${esc(T("show"))}</div><div class="list layers-big">${layerRows()}</div>
      <div class="section-label">${esc(T("holidaysHead"))}</div><div class="list layers-hol">${holidayRows()}</div>
      <div class="section-label">${esc(T("namesColours"))}</div><div class="list" id="ly">${draw()}</div>
      <button class="btn ghost sm" id="ly-add" style="justify-self:start">${icon("plus", "sm")} ${esc(T("addCal"))}</button>
      <button class="btn" id="ly-save">${esc(T("save"))}</button></div>`, (el) => {
      el.addEventListener("click", (e) => {
        const sw = e.target.closest(".swatch");
        if (sw) { const i = +sw.parentNode.dataset.i; list[i].color = sw.dataset.c; $("#ly", el).innerHTML = draw(); return; }
        const ly = e.target.closest("[data-layer]");
        if (ly) { toggleLayer(ly.dataset.layer); $(".layers-big", el).innerHTML = layerRows(); $(".layers-hol", el).innerHTML = holidayRows(); }
      });
      $("#ly", el).oninput = (e) => { const i = e.target.dataset.name; if (i != null) list[+i].name = e.target.value; };
      $("#ly-add", el).onclick = () => { list.push({ id: Hub.uid("c"), name: T("calendar"), color: Kit.COLORS[list.length % 5] }); $("#ly", el).innerHTML = draw(); };
      $("#ly-save", el).onclick = () => {
        // a default layer's name typed back in Farsi stays the English default (it shows translated anyway)
        const out = list.map((l) => { const fa = I18n.t("layer_" + l.id); return l.name === fa && persian ? Object.assign({}, l, { name: (layers().find((x) => x.id === l.id) || l).name }) : l; });
        Hub.cal.setSetting("layers", out.filter((l) => l.name.trim())); closeSheet(); render();
      };
    });
  }
  function toggleLayer(id) {
    if (id.startsWith("hol-")) { holidayLayers.has(id) ? holidayLayers.delete(id) : holidayLayers.add(id); store("cal.holidays", [...holidayLayers]); }
    else { hidden.has(id) ? hidden.delete(id) : hidden.add(id); saveHidden(); }
    render();
  }

  // ---- search ------------------------------------------------------------------------------------------
  function searchSheet() {
    openSheet(T("search"), `<div class="stack"><input class="input" id="q" dir="auto" placeholder="${esc(T("searchPh"))}" autofocus><div id="q-out"></div></div>`, (el) => {
      const run = () => {
        const q = $("#q", el).value;
        const found = CalX.search(q, { events: Hub.events(), tasks: [], habits: [], today: today() }).filter((r) => r.kind === "event");
        $("#q-out", el).innerHTML = !q.trim() ? "" : found.length ? `<div class="list">${found.slice(0, 40).map((r) => {
          const x = r.item, name = x.title || x.name, when = r.day ? F.dayLabel(parseKey(r.day)) : r.kind === "event" ? F.shortDate(parseKey(r.last)) : "";
          return `<button class="ag-row search-row" style="width:100%;text-align:start" data-hit="${r.kind}:${x.id}" data-day="${r.day || r.last || ""}">
            <span class="ag-time mono">${esc(when)}</span><span class="ag-main"><b dir="auto">${esc(name)}</b>${x.location ? `<span class="meta"><span dir="auto">${esc(x.location)}</span></span>` : ""}</span></button>`;
        }).join("")}</div>` : `<div class="faint" style="padding:4px">${esc(T("noResults"))}</div>`;
      };
      $("#q", el).oninput = run;
      $("#q-out", el).onclick = (ev) => {
        const b = ev.target.closest("[data-hit]"); if (!b) return;
        const [kind, id] = b.dataset.hit.split(":");
        closeSheet();
        if (b.dataset.day) { anchor = parseKey(b.dataset.day); scrolledFor = ""; if (view === "agenda") view = "day"; render(); }
        if (kind === "event") setTimeout(() => editEvent(id, { occurrence: b.dataset.day }), 320);
      };
    });
  }

  /* the widget card: its own month buttons; an event, or a second tap on the picked day, opens the big view */
  function widgetTap(e) {
    const w = e.target.closest("[data-w]");
    if (w) {
      const a = w.dataset.w;
      if (a === "lang") { haptic(4); setPersian(!persian); } else if (a === "today") { anchor = today(); render(); } else step(+a);
      return true;
    }
    const go = e.target.closest("[data-goto]");
    if (e.target.closest("[data-ev]") || (go && go.dataset.goto === dkey(anchor))) { Kit.toHost({ stage: true }); return true; }
    return false;
  }

  // ---- navigation -----------------------------------------------------------------------------------
  function step(dir) {
    if (view === "day") anchor = addDays(anchor, dir);
    else if (view === "three") anchor = addDays(anchor, 3 * dir);
    else if (view === "week") anchor = addDays(anchor, 7 * dir);
    else if (view === "month") {
      if (persian) {
        const j = Jalali.fromDate(anchor), n = Jalali.addMonths(j.y, j.m, dir);
        if (n.y < Jalali.MIN_YEAR || n.y > Jalali.MAX_YEAR) return;
        anchor = Jalali.toDate(n.y, n.m, 1);
      } else anchor = new Date(anchor.getFullYear(), anchor.getMonth() + dir, 1);
    }
    render();
  }
  function setView(v) { view = v; store("cal.view", v); render(); if (v === "month" || v === "agenda") scrollTo({ top: 0 }); }

  // ---- reminders (while the app is open; ATOM reminds on the laptop) --------------------------------------
  function askNotify() {
    if ("Notification" in window && Notification.permission === "default") { try { Notification.requestPermission(); } catch (e) { /* */ } }
  }
  let remLast = new Date(Math.max(Date.now() - 10 * 60000, +readJSON("cal.remLast", 0) || 0));
  function checkReminders() {
    const now = new Date();
    const due = CalX.remindersBetween(Hub.events(), remLast, now);
    remLast = now; store("cal.remLast", String(+now));
    for (const r of due) {
      const e = r.event, at = e.start ? ` · ${F.shortClock(e.start)}` : "";
      const body = `${F.dayLabel(parseKey(r.occurrence))}${at}${e.location ? " · " + e.location : ""}`;
      toast(`${e.title} — ${body}`);
      if ("Notification" in window && Notification.permission === "granted") {
        const opts = { body, tag: `${e.id}:${r.occurrence}:${+r.at}`, icon: "icon-192.png", lang: persian ? "fa" : "en", dir: "auto" };
        (navigator.serviceWorker && navigator.serviceWorker.ready ? navigator.serviceWorker.ready.then((reg) => reg.showNotification(e.title, opts)) : Promise.reject())
          .catch(() => { try { new Notification(e.title, opts); } catch (err) { /* */ } });
      }
    }
  }

  // ---- settings, .ics -------------------------------------------------------------------------------------
  function setPersian(on, sync = true) {
    persian = !!on;
    store("cal.persian", persian ? "1" : "0");
    if (sync) Hub.cal.setSetting("persian", persian);         // the laptop's calendar card follows it
    scrolledFor = ""; render();
  }
  function download(name, text, type) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  function importICS(file) {
    const reader = new FileReader();
    reader.onload = () => {
      const parsed = CalX.parseICS(String(reader.result || ""));
      if (!parsed.length) { toast(T("icsBad")); return; }
      const ops = CalX.planImport(parsed, Object.values(Hub.cal.doc.events), { uid: Hub.uid, layer: defaultLayer() });
      writeEvents(ops.map((o) => o.event), `Import ${file.name.slice(0, 40)}`);
      closeSheet(); render();
      toast(T("imported", F.num(ops.filter((o) => o.op === "add").length), F.num(ops.filter((o) => o.op === "update").length)));
    };
    reader.readAsText(file);
  }
  function settings() {
    const notif = "Notification" in window ? Notification.permission : "unsupported";
    Hub.settingsSheet({ title: T("settings"), extra: `<div class="stack"><div class="section-label" style="margin:6px 2px -4px">${esc(T("calendar"))}</div>
      <div class="kv card" style="padding:10px 12px"><span>${esc(T("persianDates"))}</span><button type="button" class="toggle ${persian ? "on" : ""}" id="s-fa" aria-pressed="${persian}"><i></i></button></div>
      <div class="help">${esc(T("weekStartSat"))}</div>
      <div class="kv card" style="padding:10px 12px"><span>${esc(T("notifications"))}</span><button type="button" class="toggle ${notif === "granted" ? "on" : ""}" id="s-notif" ${notif === "unsupported" || notif === "denied" ? "disabled" : ""}><i></i></button></div>
      <div class="help">${esc(T("notifHelp"))}</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><label class="btn ghost sm">${icon("download", "sm")} ${esc(T("importIcs"))}<input type="file" id="s-ics" accept=".ics,text/calendar" hidden></label>
        <button class="btn ghost sm" id="s-export">${icon("download", "sm")} ${esc(T("exportIcs"))}</button></div></div>`,
    mount: (el) => {
      $("#s-fa", el).onclick = (e) => { setPersian(!persian); e.currentTarget.classList.toggle("on", persian); };
      const n = $("#s-notif", el);
      if (n) n.onclick = () => { if ("Notification" in window) Notification.requestPermission().then((p) => n.classList.toggle("on", p === "granted")); };
      $("#s-ics", el).onchange = (e) => { const f = e.target.files && e.target.files[0]; if (f) importICS(f); };
      $("#s-export", el).onclick = () => download(`calendar-${tk()}.ics`, CalX.exportICS(Hub.events()), "text/calendar");
    } });
  }

  function bind() {
    bindDragging();
    $("#btn-settings").innerHTML = icon("settings"); $("#btn-settings").onclick = settings;
    $("#btn-prev").innerHTML = flip("left"); $("#btn-next").innerHTML = flip("right");
    $("#btn-add").innerHTML = icon("plus"); 
    const sb = $("#btn-search"); if (sb) { sb.innerHTML = icon("search"); sb.onclick = searchSheet; }
    $("#btn-prev").onclick = () => step(-1); $("#btn-next").onclick = () => step(1);
    $("#btn-today").onclick = () => { anchor = today(); scrolledFor = ""; render(); };
    $("#btn-add").onclick = () => editEvent(null, { event: { day: dkey(view === "agenda" || view === "month" ? anchor : range()[0] || anchor) } });
    $("#btn-layers").onclick = layersSheet;
    $("#btn-lang").onclick = () => { haptic(4); setPersian(!persian); };
    document.addEventListener("click", (e) => {
      if (e.target.closest(".sheet")) return;
      if (Kit.widget && widgetTap(e)) return;
      const v = e.target.closest("[data-view]"); if (v) return setView(v.dataset.view);
      const ev = e.target.closest("[data-ev]"); if (ev) return editEvent(ev.dataset.ev, { occurrence: ev.dataset.day });
      const go = e.target.closest("[data-goto]");
      if (go && go.hasAttribute("data-pick")) {                // month on a phone: pick, then a second tap opens it
        const k = go.dataset.goto;
        if (k === dkey(anchor)) { view = "day"; store("cal.view", "day"); scrolledFor = ""; }
        anchor = parseKey(k); haptic(4); return render();
      }
      if (go) { anchor = parseKey(go.dataset.goto); if (go.dataset.to === "day" && view !== "day") { view = "day"; store("cal.view", "day"); } scrolledFor = ""; return render(); }
      const col = e.target.closest(".col");
      if (col && !e.target.closest(".blk")) {                  // a tap on an empty slot: a new event there
        const y = e.clientY - col.getBoundingClientRect().top, m = Math.max(0, Math.min(23 * 60, Math.floor((y / H()) * 2) * 30));
        return editEvent(null, { event: { day: col.dataset.col, start: CalX.hhmm(m), end: CalX.hhmm(Math.min(1439, m + 60)) } });
      }
      const ad = e.target.closest(".ad");
      if (ad && !e.target.closest(".chipev")) return editEvent(null, { event: { day: ad.dataset.day }, allDay: true });
    });
    // swipe sideways between days / weeks / months on a phone (mirrored when the page reads right to left)
    let sx = 0, sy = 0, st = 0;
    $("#page").addEventListener("touchstart", (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; st = Date.now(); }, { passive: true });
    $("#page").addEventListener("touchend", (e) => {
      if (view === "agenda") return;
      const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
      if (Math.abs(dx) > 70 && Math.abs(dx) > 2 * Math.abs(dy) && Date.now() - st < 600) step((dx < 0) !== rtl() ? 1 : -1);
    }, { passive: true });
    document.addEventListener("keydown", (e) => {
      if (e.target.matches("input, textarea, select") || Kit.sheetOpen || Kit.widget) return;
      const map = { d: "day", "3": "three", w: "week", m: "month", a: "agenda" };
      if (map[e.key]) setView(map[e.key]);
      if (e.key === "ArrowLeft") step(rtl() ? 1 : -1);
      if (e.key === "ArrowRight") step(rtl() ? -1 : 1);
      if (e.key === "j") step(-1);
      if (e.key === "k") step(1);
      if (e.key === "t") { anchor = today(); scrolledFor = ""; render(); }
      if (e.key === "n") $("#btn-add").click();
      if (e.key === "/") { e.preventDefault(); searchSheet(); }
    });
    // every 30 s: the now line moves, reminders fire, and past midnight everything moves on a day
    let lastDay = tk();
    setInterval(() => {
      const k = tk();
      if (k !== lastDay) {
        if (dkey(anchor) === lastDay) anchor = today();
        lastDay = k; scrolledFor = "";
        if (!Kit.sheetOpen) render();
      }
      const n = $(".col.today .now");
      if (n) { const d = new Date(); n.style.top = `${((d.getHours() * 60 + d.getMinutes()) / 60) * H()}px`; }
      checkReminders();
    }, 30000);
    let lastW = innerWidth;
    addEventListener("resize", () => { if (Math.abs(innerWidth - lastW) > 40) { lastW = innerWidth; render(); } });
  }

  bind();
  Hub.init("cal", (app, statusOnly) => {
    if (statusOnly) return;
    const synced = Hub.cal.doc.settings.persian;            // the Farsi switch follows calendar.json across devices
    if (app === "cal" && typeof synced === "boolean" && synced !== persian) setPersian(synced, false);
    if (!Kit.sheetOpen && !(drag && drag.on)) render();      // an event in your hand: after you let go
  });
  if (typeof Hub.cal.doc.settings.persian === "boolean") { persian = Hub.cal.doc.settings.persian; store("cal.persian", persian ? "1" : "0"); }
  render();
  checkReminders();
  Kit.registerSW();
})();
