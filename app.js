/* ATOM Calendar - Day, 3-Day, Week, Month and Agenda views with a live "now" line; calendar
 * layers you can switch on and off; and every timed task (To-do) and timed habit (Habits) drawn in
 * its slot straight from its own document. Ticking one off here writes it back there.
 * Data: calendar.json (events), todos.json and habits.json (read, completions written back). */
(function () {
  "use strict";
  const { $, $$, esc, icon, habitIcon, dkey, parseKey, today, addDays, startOfWeek, WD, WDL, MON, MONTHS, shortClock, clock, minsLabel,
          openSheet, closeSheet, toast, haptic, nearestColor } = Kit;

  const VIEWS = { day: ["Day", "day"], three: ["3 Day", "three"], week: ["Week", "week"], month: ["Month", "month"], agenda: ["Agenda", "agenda"] };
  let view = localStorage.getItem("cal.view") || (innerWidth < 700 ? "three" : "week");
  let anchor = today();
  let persian = localStorage.getItem("cal.persian") === "1";
  let hidden = new Set(JSON.parse(localStorage.getItem("cal.hidden") || "[]"));
  let scrolledFor = "";
  const H = () => (innerWidth < 700 ? 46 : 52);              // one hour, in pixels
  const tk = () => dkey(today());

  const layers = () => Hub.layers();
  const layerColor = (id) => (layers().find((l) => l.id === id) || { color: "violet" }).color;
  const saveHidden = () => { try { localStorage.setItem("cal.hidden", JSON.stringify([...hidden])); } catch (e) { /* */ } };

  // ---- data for a day -----------------------------------------------------------------------------
  function items(d) {
    const all = Model.itemsOn(d, { events: Hub.events(), tasks: hidden.has("tasks") ? [] : Hub.tasks(),
      habitsDoc: hidden.has("habits") ? null : Hub.habits.doc, ws: Hub.weekStart(), todayKey: tk() });
    return all.filter((x) => x.kind !== "event" || !hidden.has(x.layer));
  }
  function range() {
    if (view === "day") return [anchor];
    if (view === "three") return [0, 1, 2].map((i) => addDays(anchor, i));
    if (view === "week") { const s = startOfWeek(anchor, Hub.weekStart()); return [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(s, i)); }
    return [];
  }

  // ---- chrome -------------------------------------------------------------------------------------
  function title() {
    if (view === "month" || view === "agenda") {
      if (persian && view === "month") { const j = Jalali.fromDate(anchor); return `${Jalali.MONTHS[j.m - 1]} ${Jalali.digits(j.y)}`; }
      return view === "agenda" ? "Agenda" : `${MONTHS[anchor.getMonth()]} ${anchor.getFullYear()}`;
    }
    const r = range(), a = r[0], b = r[r.length - 1];
    if (r.length === 1) return `${WDL[a.getDay()]}, ${a.getDate()} ${MON[a.getMonth()]}`;
    if (a.getMonth() === b.getMonth()) return innerWidth < 700 ? `${MON[a.getMonth()]} ${a.getFullYear()}` : `${MONTHS[a.getMonth()]} ${a.getFullYear()}`;
    return innerWidth < 700 ? `${MON[a.getMonth()]} – ${MON[b.getMonth()]}` : `${MON[a.getMonth()]} – ${MON[b.getMonth()]} ${b.getFullYear()}`;
  }
  const wide = () => innerWidth >= 900;                   // Week needs the width; a phone gets Day / 3 Day
  function renderChrome() {
    if (view === "week" && !wide()) view = "three";
    const t = today(), r = range();
    $("#title").textContent = $("#small").textContent = title();
    $("#eyebrow").textContent = r.length > 1 ? `${r[0].getDate()} ${MON[r[0].getMonth()]} – ${r[r.length - 1].getDate()} ${MON[r[r.length - 1].getMonth()]}` : `${WD[t.getDay()]} ${t.getDate()} ${MON[t.getMonth()]}`;
    $("#tabbar").innerHTML = Object.entries(VIEWS).filter(([id]) => id !== "week" || wide())
      .map(([id, [n, ic]]) => `<button data-view="${id}" class="${view === id ? "on" : ""}">${icon(ic)}${n}</button>`).join("");
    $("#stepper").hidden = view === "agenda";
    $("#strip").innerHTML = view === "day" ? weekStrip() : "";
  }
  function weekStrip() {
    const s0 = startOfWeek(anchor, Hub.weekStart()), k0 = tk(), ka = dkey(anchor);
    return `<div class="wstrip">${[0, 1, 2, 3, 4, 5, 6].map((i) => {
      const d = addDays(s0, i), k = dkey(d), any = items(d).some((x) => x.kind !== "habit");
      return `<button data-goto="${k}" class="${k === ka ? "sel" : ""} ${k === k0 ? "today" : ""}" aria-label="${WDL[d.getDay()]} ${d.getDate()}"><span>${WD[d.getDay()][0]}</span><b class="mono">${d.getDate()}</b><i ${any ? "" : 'style="opacity:0"'}></i></button>`;
    }).join("")}</div>`;
  }
  function layerRows() {
    const rows = layers().map((l) => [l.id, l.name, l.color]).concat([["tasks", "Tasks (To-do)", "red"], ["habits", "Habits", "teal"]]);
    return rows.map(([id, name, c]) => `<button class="kv tap layer-row c-${c}" data-layer="${id}" aria-pressed="${!hidden.has(id)}">
      <span style="display:flex;align-items:center;gap:12px"><span class="ldot"></span>${esc(name)}</span><span class="toggle ${hidden.has(id) ? "" : "on"}"><i></i></span></button>`).join("");
  }
  // ---- time grid (day / 3 day / week) ---------------------------------------------------------------
  function block(it, k) {
    const h = H(), top = (it.start / 60) * h, height = Math.max(22, ((it.end - it.start) / 60) * h - 2);
    const left = `calc(${(it.col / it.cols) * 100}% + 1px)`, width = `calc(${100 / it.cols}% - 3px)`;
    const pos = `top:${top}px;height:${height}px;left:${left};width:${width}`;
    const time = `${shortClock(Model.hhmm(it.start))}${it.end - it.start >= 45 ? "–" + shortClock(Model.hhmm(it.end % 1440)) : ""}`;
    const short = height < 36;
    if (it.kind === "event") {
      return `<div class="blk ev c-${layerColor(it.layer)}${short ? " short" : ""}" style="${pos}" data-ev="${it.id}" data-day="${k}" title="${esc(it.title)}">
        <b>${esc(it.title)}</b><span class="mono">${time}</span>${!short && it.src.location ? `<span class="loc">${esc(it.src.location)}</span>` : ""}</div>`;
    }
    if (it.kind === "task") {
      return `<div class="blk tk c-${it.color}${it.done ? " done" : ""}${it.future ? " future" : ""}${it.overdue ? " overdue" : ""}${short ? " short" : ""}" style="${pos}" data-task="${it.id}" data-day="${k}" title="${esc(it.title)}">
        ${it.future ? `<span class="mini-check">${icon("repeat", "sm")}</span>` : `<button class="mini-check ${it.done ? "on" : ""}" data-tcheck="${it.id}" aria-label="${it.done ? "Reopen" : "Complete"} ${esc(it.title)}">${icon("check")}</button>`}
        <b>${esc(it.title)}</b><span class="mono">${time}</span></div>`;
    }
    const c = nearestColor(it.color), missed = !it.done && k < tk();
    return `<div class="blk hb c-${c}${it.done ? " done" : ""}${missed ? " missed" : ""}${it.optional ? " opt" : ""}${short ? " short" : ""}" style="${pos}" data-hab="${it.id}" data-day="${k}" title="${esc(it.title)}">
      <button class="mini-check ${it.done ? "on" : ""}" data-hcheck="${it.id}" data-day="${k}" aria-label="${it.done ? "Undo" : "Check"} ${esc(it.title)}">${it.done ? icon("check") : habitIcon(it.src.icon)}</button>
      <b>${esc(it.title)}</b><span class="mono">${time}</span></div>`;
  }
  function renderGrid() {
    const days = range(), k0 = tk(), h = H();
    const cols = days.map((d) => ({ d, k: dkey(d), items: items(d) }));
    const head = cols.map(({ d, k }) => {
      const j = persian ? Jalali.fromDate(d) : null;
      return `<button class="dh ${k === k0 ? "today" : ""}" data-goto="${k}" data-to="day"><span>${WD[d.getDay()]}</span><b class="mono">${d.getDate()}</b>${j ? `<small>${Jalali.digits(j.d)}</small>` : ""}</button>`;
    }).join("");
    const allDay = cols.map(({ k, items: its }) => `<div class="ad" data-day="${k}">${its.filter((x) => x.allDay).map((x) =>
      `<button class="chipev c-${layerColor(x.layer)}" data-ev="${x.id}" data-day="${k}">${esc(x.title)}</button>`).join("")}</div>`).join("");
    const hasAllDay = cols.some((c) => c.items.some((x) => x.allDay));
    let gut = "";
    for (let i = 1; i < 24; i++) gut += `<span style="top:${i * h}px">${shortClock(Model.hhmm(i * 60))}</span>`;
    const now = new Date(), nowM = now.getHours() * 60 + now.getMinutes();
    const body = cols.map(({ k, items: its }) => {
      const timed = Model.layoutDay(its);
      return `<div class="col ${k === k0 ? "today" : ""}" data-col="${k}">${timed.map((it) => block(it, k)).join("")}
        ${k === k0 ? `<div class="now" style="top:${(nowM / 60) * h}px"><i></i></div>` : ""}</div>`;
    }).join("");
    $("#page").innerHTML = `<div class="tg" style="--cols:${days.length};--hour:${h}px">
      ${view === "day" ? "" : `<div class="tg-head"><div class="gut-h"></div>${head}</div>`}
      ${hasAllDay ? `<div class="tg-allday"><div class="gut-h mono">all-day</div>${allDay}</div>` : ""}
      <div class="tg-body" style="height:${24 * h}px"><div class="gut mono">${gut}</div>${body}</div></div>`;
    const key = view + dkey(days[0]);
    if (scrolledFor !== key) {
      scrolledFor = key;
      const target = days.some((d) => dkey(d) === k0) ? Math.max(0, nowM - 120) : 7 * 60;
      const bodyTop = $(".tg-body").getBoundingClientRect().top + scrollY - $(".top").offsetHeight - 70;
      scrollTo({ top: bodyTop + (target / 60) * h });
    }
  }

  // ---- month ----------------------------------------------------------------------------------------
  function renderMonth() {
    let first, count, start, ws = Hub.weekStart(), wdNames;
    if (persian) {
      const j = Jalali.fromDate(anchor);
      first = Jalali.toDate(j.y, j.m, 1); count = Jalali.monthDays(j.y, j.m);
      start = addDays(first, -((first.getDay() + 1) % 7));          // Saturday first
      wdNames = Jalali.SHORT_DAYS;
    } else {
      first = new Date(anchor.getFullYear(), anchor.getMonth(), 1); count = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
      start = startOfWeek(first, ws);
      wdNames = [0, 1, 2, 3, 4, 5, 6].map((i) => WD[(ws + i) % 7]);
    }
    const lead = Math.round((first - start) / 864e5), weeks = Math.ceil((lead + count) / 7), k0 = tk();
    let cells = "";
    for (let i = 0; i < weeks * 7; i++) {
      const d = addDays(start, i), k = dkey(d), out = i < lead || i >= lead + count;
      const all = items(d), its = all.filter((x) => x.kind !== "habit"), shown = its.slice(0, innerWidth < 700 ? 2 : 3);
      const hab = all.filter((x) => x.kind === "habit" && !x.optional), habDone = hab.filter((x) => x.done).length;
      const num = persian ? Jalali.digits(Jalali.fromDate(d).d) : d.getDate();
      cells += `<button class="mc ${out ? "out" : ""} ${k === k0 ? "today" : ""} ${k === dkey(anchor) ? "sel" : ""}" data-goto="${k}" ${wide() ? 'data-to="day"' : "data-pick"}>
        <span class="mn mono">${num}</span>
        ${shown.map((x) => {
          const c = x.kind === "event" ? layerColor(x.layer) : x.kind === "task" ? x.color : nearestColor(x.color);
          return `<span class="mchip ${x.kind} c-${c}${x.done ? " done" : ""}">${x.kind === "event" && !x.allDay ? `<i></i>` : x.kind === "task" ? icon("check", "sm") : x.kind === "habit" ? `<i class="r"></i>` : ""}${esc(x.title)}</span>`;
        }).join("")}${its.length > shown.length ? `<span class="more mono">+${its.length - shown.length}</span>` : ""}
        ${hab.length && k <= k0 ? `<span class="mhab mono c-teal" title="Habits done"><i style="--p:${habDone / hab.length}"></i>${habDone}/${hab.length}</span>` : ""}
        ${its.length ? `<span class="dots">${its.slice(0, 4).map((x) => `<i class="c-${x.kind === "event" ? layerColor(x.layer) : x.kind === "task" ? x.color : nearestColor(x.color)}"></i>`).join("")}</span>` : ""}
      </button>`;
    }
    const ka = dkey(anchor), dayItems = wide() ? [] : items(anchor);
    const list = wide() ? "" : `<div class="section-label"><span>${esc(Kit.dayLabel(ka))}</span><span class="count">${dayItems.length || ""}</span><span class="grow"></span>
        <button class="btn ghost sm" data-goto="${ka}" data-to="day">Open day</button></div>
      ${dayItems.length ? `<div class="list">${dayItems.map((x) => agRow(x, ka)).join("")}</div>` : `<div class="faint" style="padding:4px 4px 12px;font-size:14px">Nothing on this day</div>`}`;
    $("#page").innerHTML = `<div class="month"><div class="mwd">${wdNames.map((w) => `<span>${w}</span>`).join("")}</div><div class="mgrid" style="--weeks:${weeks}">${cells}</div></div>${list}`;
  }

  // ---- agenda ---------------------------------------------------------------------------------------
  function renderAgenda() {
    const t = today(), k0 = tk();
    let html = "", n = 0;
    for (let i = 0; i < 60; i++) {
      const d = addDays(t, i), k = dkey(d), its = items(d);
      if (!its.length) continue;
      n += its.length;
      html += `<div class="ag-day"><div class="section-label ${k === k0 ? "red" : ""}"><span>${i === 0 ? "Today" : i === 1 ? "Tomorrow" : WDL[d.getDay()]}</span><span class="sub">${WD[d.getDay()]} ${d.getDate()} ${MON[d.getMonth()]}</span></div>
        <div class="list ag-list">${its.map((x) => agRow(x, k)).join("")}</div></div>`;
    }
    $("#page").innerHTML = n ? `<div class="agenda">${html}</div>` : `<div class="empty">${icon("calendar")}<h3>Nothing in the next 60 days</h3><p>Tap + to add an event.</p></div>`;
  }
  function agRow(x, k) {
    const time = x.allDay ? "all day" : `${shortClock(Model.hhmm(x.start))}`;
    const end = x.allDay ? "" : shortClock(Model.hhmm(x.end % 1440));
    if (x.kind === "event") {
      return `<div class="ag-row c-${layerColor(x.layer)}" data-ev="${x.id}" data-day="${k}"><span class="ag-time mono">${time}<small>${end}</small></span><span class="ag-lead"><span class="ag-bar"></span></span>
        <span class="ag-main"><b>${esc(x.title)}</b>${x.src.location ? `<span class="meta"><span>${esc(x.src.location)}</span></span>` : ""}</span></div>`;
    }
    if (x.kind === "task") {
      return `<div class="ag-row c-${x.color}${x.done ? " done" : ""}" data-task="${x.id}" data-day="${k}"><span class="ag-time mono">${time}<small>${end}</small></span>
        ${x.future ? `<span class="check c-gray" style="opacity:.5">${icon("repeat", "sm")}</span>` : `<button class="check c-${x.color} ${x.done ? "on" : ""}" data-tcheck="${x.id}" aria-label="Complete">${icon("check")}</button>`}
        <span class="ag-main"><b>${esc(x.title)}</b><span class="meta"><span>${icon("todo")}To-do</span>${x.src.repeat ? `<span>${icon("repeat")}${esc(Model.repeatLabel(x.src.repeat))}</span>` : ""}</span></span></div>`;
    }
    const c = nearestColor(x.color);
    return `<div class="ag-row c-${c}${x.done ? " done" : ""}" data-hab="${x.id}" data-day="${k}" ${x.optional ? 'style="opacity:.55"' : ""}><span class="ag-time mono">${time}<small>${end}</small></span>
      <button class="check c-${c} ${x.done ? "on" : ""}" data-hcheck="${x.id}" data-day="${k}" aria-label="Check">${icon("check")}</button>
      <span class="ag-main"><b>${esc(x.title)}</b><span class="meta"><span>${icon("habits")}Habit${x.optional ? " · optional" : ""}</span></span></span></div>`;
  }

  function render() {
    renderChrome();
    document.body.dataset.calView = view;
    if (view === "month") renderMonth(); else if (view === "agenda") renderAgenda(); else renderGrid();
    document.documentElement.style.setProperty("--toph", $(".top").offsetHeight + "px");
  }

  // ---- event editor ---------------------------------------------------------------------------------
  const REPEATS = [["none", "Never"], ["daily", "Every day"], ["weekly", "Every week"], ["monthly", "Every month"], ["yearly", "Every year"]];
  function editEvent(id, preset = {}) {
    const ex = id ? Hub.cal.get(id) : null;
    const occ = preset.occurrence;
    const e = ex ? Object.assign({}, ex, { skip: [...(ex.skip || [])] }) : Object.assign({ id: Hub.uid("e"), title: "", day: dkey(anchor), start: "", end: "", location: "", notes: "",
      repeat: "none", until: "", skip: [], cal: layers()[0] ? layers()[1] ? "personal" : layers()[0].id : "personal", createdAt: Date.now() }, preset.event || {});
    if (!ex && !e.start && preset.allDay !== true) { const h0 = Math.min(22, new Date().getHours() + 1); e.start = Model.hhmm(h0 * 60); e.end = Model.hhmm(h0 * 60 + 60); }
    let allDay = !e.start;
    openSheet(ex ? "Event" : "New event", `
      <div class="stack">
        <input class="input" id="v-title" value="${esc(e.title)}" placeholder="Title" maxlength="200" style="font-size:17px;font-weight:550" autofocus>
        <div class="field"><span>Calendar</span><div class="chips" id="v-cal">${layers().map((l) => `<button type="button" class="chip c-${l.color} ${e.cal === l.id ? "on" : ""}" data-l="${l.id}"><span class="sw"></span>${esc(l.name)}</button>`).join("")}</div></div>
        <div class="kv card" style="padding:10px 12px"><span>All day</span><button type="button" class="toggle ${allDay ? "on" : ""}" id="v-allday" aria-pressed="${allDay}"><i></i></button></div>
        <label class="field"><span>Date</span><input class="input mono" type="date" id="v-day" value="${esc(e.day)}"></label>
        <div class="row-fields" id="v-times" ${allDay ? "hidden" : ""}>
          <label class="field"><span>Starts</span><input class="input mono" type="time" id="v-start" value="${esc(e.start || "09:00")}"></label>
          <label class="field"><span>Ends</span><input class="input mono" type="time" id="v-end" value="${esc(e.end || "10:00")}"></label>
        </div>
        <div class="row-fields">
          <label class="field"><span>Repeat</span><select class="input" id="v-repeat">${REPEATS.map(([v, n]) => `<option value="${v}" ${e.repeat === v ? "selected" : ""}>${n}</option>`).join("")}</select></label>
          <label class="field"><span>Until</span><input class="input mono" type="date" id="v-until" value="${esc(e.until || "")}" ${e.repeat === "none" ? "disabled" : ""}></label>
        </div>
        <label class="field"><span>Location</span><input class="input" id="v-loc" value="${esc(e.location || "")}" placeholder="Optional" maxlength="200"></label>
        <label class="field"><span>Notes</span><textarea class="input" id="v-notes" maxlength="2000">${esc(e.notes || "")}</textarea></label>
        <div class="err" id="v-err"></div>
        ${ex ? `<div style="display:flex;gap:8px"><button class="btn danger" id="v-del" style="flex:1">${icon("trash", "sm")} Delete event</button></div>` : ""}
      </div>`, (el) => {
      el.querySelector(".sheet-head h2").insertAdjacentHTML("afterend", `<button class="btn sm" id="v-save">${ex ? "Save" : "Add"}</button>`);

      $("#v-cal", el).onclick = (ev) => { const b = ev.target.closest("[data-l]"); if (!b) return; e.cal = b.dataset.l; $$("#v-cal .chip", el).forEach((x) => x.classList.toggle("on", x === b)); };
      $("#v-allday", el).onclick = (ev) => { allDay = !allDay; ev.currentTarget.classList.toggle("on", allDay); $("#v-times", el).hidden = allDay; };
      $("#v-repeat", el).onchange = () => { $("#v-until", el).disabled = $("#v-repeat", el).value === "none"; };
      $("#v-start", el).onchange = () => {                     // keep the length when the start moves
        const s = Model.mins($("#v-start", el).value), len = (Model.mins(e.end) ?? 0) - (Model.mins(e.start) ?? 0);
        if (s != null && len > 0) $("#v-end", el).value = Model.hhmm(Math.min(1439, s + len));
        e.start = $("#v-start", el).value; e.end = $("#v-end", el).value;
      };
      $("#v-save", el).onclick = () => {
        const t = $("#v-title", el).value.trim();
        if (!t) { $("#v-err", el).textContent = "Give it a title."; $("#v-title", el).focus(); return; }
        const s = allDay ? "" : $("#v-start", el).value, en = allDay ? "" : $("#v-end", el).value;
        if (s && en && Model.mins(en) <= Model.mins(s)) { $("#v-err", el).textContent = "It has to end after it starts."; return; }
        Object.assign(e, { title: t, day: $("#v-day", el).value || e.day, start: s, end: en, repeat: $("#v-repeat", el).value, location: $("#v-loc", el).value.trim(),
                           notes: $("#v-notes", el).value.trim() });
        e.until = e.repeat === "none" ? "" : $("#v-until", el).value || "";
        Hub.cal.put(e, `${ex ? "Edit" : "Add"} ${t.slice(0, 40)}`);
        closeSheet(); anchor = parseKey(e.day); render(); toast(ex ? "Saved" : `Added · ${Kit.dayLabel(e.day)}`);
      };
      const del = $("#v-del", el);
      if (del) del.onclick = () => {
        const before = JSON.parse(JSON.stringify(ex));
        if (ex.repeat && ex.repeat !== "none" && occ && !del.dataset.choice) {
          del.dataset.choice = "1";
          del.outerHTML = `<button class="btn danger" id="v-del-one">Only ${Kit.dayLabel(occ)}</button><button class="btn danger" id="v-del-all">All</button>`;
          $("#v-del-one", el).onclick = () => { Hub.cal.put(Object.assign(ex, { skip: [...new Set([...(ex.skip || []), occ])] }), `Skip ${ex.title.slice(0, 30)}`); done(); };
          $("#v-del-all", el).onclick = () => { Hub.cal.remove(ex.id, `Delete ${ex.title.slice(0, 40)}`); done(); };
          return;
        }
        Hub.cal.remove(ex.id, `Delete ${ex.title.slice(0, 40)}`); done();
        function done() { closeSheet(); render(); toast("Deleted", () => { Hub.cal.put(before, "Undo delete"); render(); }); }
      };
    });
  }

  // ---- tasks and habits on the calendar -------------------------------------------------------------
  function toggleTask(id) {
    const t = Hub.todo.get(id);
    if (!t) return;
    const r = Hub.completeTask(id, !t.done);
    haptic(10); render();
    if (r) toast(r.next ? `Done · next ${Kit.dayLabel(r.next)}` : t.done ? "Completed in To-do" : "Reopened", () => { r.undo(); render(); });
  }
  function toggleHabit(id, k) {
    const h = Hub.habits.doc.habits[id];
    if (!h) return;
    const info = Model.habitInfo(h), v = Model.value(Hub.habits.doc, h, k);
    const r = Hub.setHabit(h, k, v >= info.target ? 0 : info.target);
    haptic(10); render();
    toast(v >= info.target ? `${h.name} unchecked` : `${h.name} done`, () => { r.undo(); render(); });
  }
  function taskSheet(id, k) {
    const t = Hub.todo.get(id);
    if (!t) return;
    const p = Model.prioOf(t), pr = Hub.projects().find((x) => x.id === t.project);
    openSheet(t.title, `<div class="stack">
      <div class="meta" style="font-size:13px">${t.due ? `<span>${icon("calendar")}${esc(Kit.dayLabel(t.due))} ${t.time ? esc(shortClock(t.time)) : ""}</span>` : ""}${t.dur ? `<span>${icon("hourglass")}${minsLabel(t.dur)}</span>` : ""}
        ${p < 4 ? `<span class="badge c-${Model.PRIO_COLOR[p]}">P${p}</span>` : ""}${pr ? `<span>${icon("folder")}${esc(pr.name)}</span>` : ""}${t.repeat ? `<span>${icon("repeat")}${esc(Model.repeatLabel(t.repeat))}</span>` : ""}</div>
      ${t.notes ? `<div class="muted">${esc(t.notes)}</div>` : ""}
      ${k > t.due && t.repeat ? `<div class="help">This is a future repeat. It can be ticked off once it's the next one due.</div>` : ""}
      ${k > t.due && t.repeat ? "" : `<button class="btn block" id="ts-done">${t.done ? "Reopen" : "Complete"}</button>`}</div>`, (el) => {
      const b = $("#ts-done", el); if (b) b.onclick = () => { closeSheet(); toggleTask(id); };
    });
  }
  function habitSheet(id, k) { Widgets.habitSheet(Hub.habits.doc.habits[id], k, render); }

  // ---- calendars (layers) ---------------------------------------------------------------------------
  function layersSheet() {
    const list = layers().map((l) => Object.assign({}, l));
    const draw = () => list.map((l, i) => `<div class="kv" style="gap:10px"><div class="swatches" data-i="${i}" style="gap:6px">${Kit.COLORS.map((c) => `<button type="button" class="swatch c-${c} ${l.color === c ? "on" : ""}" data-c="${c}" style="width:24px;height:24px;border-radius:7px">${icon("check", "sm")}</button>`).join("")}</div>
      <input class="input" data-name="${i}" value="${esc(l.name)}" style="height:36px;flex:1;min-width:0"></div>`).join("");
    openSheet("Calendars", `<div class="stack">
      <div class="section-label" style="margin-top:0">Show</div><div class="list layers-big">${layerRows()}</div>
      <div class="section-label">Names and colours</div><div class="list" id="ly">${draw()}</div>
      <button class="btn ghost sm" id="ly-add" style="justify-self:start">${icon("plus", "sm")} Add calendar</button>
      <button class="btn" id="ly-save">Save</button></div>`, (el) => {
      el.addEventListener("click", (e) => {
        const sw = e.target.closest(".swatch");
        if (sw) { const i = +sw.parentNode.dataset.i; list[i].color = sw.dataset.c; $("#ly", el).innerHTML = draw(); return; }
        const ly = e.target.closest("[data-layer]");
        if (ly) { toggleLayer(ly.dataset.layer); $(".layers-big", el).innerHTML = layerRows(); }
      });
      $("#ly", el).oninput = (e) => { const i = e.target.dataset.name; if (i != null) list[+i].name = e.target.value; };
      $("#ly-add", el).onclick = () => { list.push({ id: Hub.uid("c"), name: "New calendar", color: Kit.COLORS[list.length % 5] }); $("#ly", el).innerHTML = draw(); };
      $("#ly-save", el).onclick = () => { Hub.cal.setSetting("layers", list.filter((l) => l.name.trim())); closeSheet(); render(); };
    });
  }
  function toggleLayer(id) { hidden.has(id) ? hidden.delete(id) : hidden.add(id); saveHidden(); render(); }

  // ---- navigation -----------------------------------------------------------------------------------
  function step(dir) {
    if (view === "day") anchor = addDays(anchor, dir);
    else if (view === "three") anchor = addDays(anchor, 3 * dir);
    else if (view === "week") anchor = addDays(anchor, 7 * dir);
    else if (view === "month") {
      if (persian) { const j = Jalali.fromDate(anchor), n = Jalali.addMonths(j.y, j.m, dir); anchor = Jalali.toDate(n.y, n.m, 1); }
      else anchor = new Date(anchor.getFullYear(), anchor.getMonth() + dir, 1);
    }
    render();
  }
  function setView(v) { view = v; try { localStorage.setItem("cal.view", v); } catch (e) { /* */ } render(); if (v === "month" || v === "agenda") scrollTo({ top: 0 }); }

  function settings() {
    Hub.settingsSheet({ extra: `<div class="stack"><div class="section-label" style="margin:6px 2px -4px">Calendar</div>
      <div class="kv card" style="padding:10px 12px"><span>Iranian calendar dates</span><button type="button" class="toggle ${persian ? "on" : ""}" id="s-fa" aria-pressed="${persian}"><i></i></button></div>
      <div class="help">Tasks with a time (from To-do) and habits with a time of day (from Habits) appear here by themselves. Ticking one off here ticks it off there.</div></div>`,
    mount: (el) => { $("#s-fa", el).onclick = (e) => { persian = !persian; localStorage.setItem("cal.persian", persian ? "1" : "0"); e.currentTarget.classList.toggle("on", persian); render(); }; } });
  }

  function bind() {
    $("#btn-settings").innerHTML = icon("settings"); $("#btn-settings").onclick = settings;
    $("#btn-prev").innerHTML = icon("left"); $("#btn-next").innerHTML = icon("right");
    $("#btn-add").innerHTML = icon("plus"); $("#btn-layers").innerHTML = icon("layers");
    $("#btn-prev").onclick = () => step(-1); $("#btn-next").onclick = () => step(1);
    $("#btn-today").onclick = () => { anchor = today(); scrolledFor = ""; render(); };
    $("#btn-add").onclick = () => editEvent(null, { event: { day: dkey(view === "agenda" || view === "month" ? anchor : range()[0] || anchor) } });
    $("#btn-layers").onclick = layersSheet;
    document.addEventListener("click", (e) => {
      const v = e.target.closest("[data-view]"); if (v) return setView(v.dataset.view);
      const tc = e.target.closest("[data-tcheck]"); if (tc) return toggleTask(tc.dataset.tcheck);
      const hc = e.target.closest("[data-hcheck]"); if (hc) return toggleHabit(hc.dataset.hcheck, hc.dataset.day);
      const ev = e.target.closest("[data-ev]"); if (ev) return editEvent(ev.dataset.ev, { occurrence: ev.dataset.day });
      const ts = e.target.closest("[data-task]"); if (ts) return taskSheet(ts.dataset.task, ts.dataset.day);
      const hb = e.target.closest("[data-hab]"); if (hb) return habitSheet(hb.dataset.hab, hb.dataset.day);
      const go = e.target.closest("[data-goto]");
      if (go && go.hasAttribute("data-pick")) {                // month on a phone: pick, then a second tap opens it
        const k = go.dataset.goto;
        if (k === dkey(anchor)) { view = "day"; localStorage.setItem("cal.view", "day"); scrolledFor = ""; }
        anchor = parseKey(k); haptic(4); return render();
      }
      if (go) { anchor = parseKey(go.dataset.goto); if (go.dataset.to === "day" && view !== "day") { view = "day"; localStorage.setItem("cal.view", "day"); } scrolledFor = ""; return render(); }
      const col = e.target.closest(".col");
      if (col && !e.target.closest(".blk")) {                  // a tap on an empty slot: a new event there
        const y = e.clientY - col.getBoundingClientRect().top, m = Math.max(0, Math.min(23 * 60, Math.floor((y / H()) * 2) * 30));
        return editEvent(null, { event: { day: col.dataset.col, start: Model.hhmm(m), end: Model.hhmm(Math.min(1439, m + 60)) } });
      }
      const ad = e.target.closest(".ad");
      if (ad && !e.target.closest(".chipev")) return editEvent(null, { event: { day: ad.dataset.day }, allDay: true });
    });
    // swipe sideways between days / weeks / months on a phone
    let sx = 0, sy = 0, st = 0;
    $("#page").addEventListener("touchstart", (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; st = Date.now(); }, { passive: true });
    $("#page").addEventListener("touchend", (e) => {
      if (view === "agenda") return;
      const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
      if (Math.abs(dx) > 70 && Math.abs(dx) > 2 * Math.abs(dy) && Date.now() - st < 600) step(dx < 0 ? 1 : -1);
    }, { passive: true });
    document.addEventListener("keydown", (e) => {
      if (e.target.matches("input, textarea, select") || Kit.sheetOpen) return;
      const map = { d: "day", "3": "three", w: "week", m: "month", a: "agenda" };
      if (map[e.key]) setView(map[e.key]);
      if (e.key === "ArrowLeft" || e.key === "j") step(-1);
      if (e.key === "ArrowRight" || e.key === "k") step(1);
      if (e.key === "t") { anchor = today(); scrolledFor = ""; render(); }
      if (e.key === "n") $("#btn-add").click();
    });
    // the now line moves every minute
    setInterval(() => {
      const n = $(".col.today .now");
      if (n) { const d = new Date(); n.style.top = `${((d.getHours() * 60 + d.getMinutes()) / 60) * H()}px`; }
    }, 30000);
    let lastW = innerWidth;
    addEventListener("resize", () => { if (Math.abs(innerWidth - lastW) > 40) { lastW = innerWidth; render(); } });
  }

  bind();
  Hub.init("cal", (app, statusOnly) => { if (statusOnly) return; if (!Kit.sheetOpen) render(); });
  render();
  Kit.loadHabitIcons();
  Kit.onHabitIcons(render);
  Kit.registerSW();
})();
