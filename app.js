// whatson: listing page. Reads EVENTS and META from events.js (replaced every Monday).
// Layout and interaction from the Gemini 4 Argon design (18 Nov 2026); dates, live state and calendar links use the real clock.

// App waiting list (30 Nov 2026). The owner sets this to the sign-up form link once the ICO data protection fee check
// is done (done 30 Nov 2026). While it is empty, the waiting-list card and the link in the install bar stay hidden.
const WAITLIST_URL = "https://docs.google.com/forms/d/e/1FAIpQLSflGzaEvcTeASu1brds_N9xTJx6mT1alc272tkUST6B-eZDpg/viewform";
function whatsonWaitlistUrl() { return typeof WAITLIST_URL === "string" && /^https:\/\//.test(WAITLIST_URL) ? WAITLIST_URL : ""; }

(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var els = { eyebrow: $("eyebrow"), lede: $("lede"), updated: $("updated"), days: $("days"), q: $("q"), clearQ: $("clear-q"), room: $("room"), list: $("list"), toast: $("toast") };

  function iso(d) { return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
  function dateOf(s) { var p = s.split("-"); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function addDays(s, n) { var d = dateOf(s); d.setDate(d.getDate() + n); return iso(d); }
  function longDate(s) { return dateOf(s).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" }); }
  function shortDay(s) { return dateOf(s).toLocaleDateString("en-GB", { weekday: "short" }); }
  function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;"); }
  function slug(s) { return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40); }
  function hhmm(m) { m = ((m % 1440) + 1440) % 1440; return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0"); }
  function nowMins() { var n = new Date(); return n.getHours() * 60 + n.getMinutes(); }

  // "19:00-21:00", "19:30 (doors 19:00)", "17:30 or 18:00", "TBC" ...
  function parseTime(t) {
    t = (t || "").trim();
    var m = /^(\d{1,2}):(\d{2})(?:\s*-\s*(\d{1,2}):(\d{2}))?\s*(?:\(([^)]*)\))?$/.exec(t);
    if (m) {
      var start = +m[1] * 60 + +m[2], end = null, sub = [];
      if (m[3] !== undefined) { end = +m[3] * 60 + +m[4]; if (end <= start) end += 1440; sub.push("until " + hhmm(end)); }
      if (m[5]) sub.push(m[5]);
      return { tbc: false, start: start, end: end, main: hhmm(start), sub: sub.join(" · ") };
    }
    var f = /(\d{1,2}):(\d{2})/.exec(t);
    if (f) {
      var s = +f[1] * 60 + +f[2];
      return { tbc: false, start: s, end: null, main: hhmm(s), sub: t.replace(f[0], "").trim().replace(/^\(|\)$/g, "") };
    }
    return { tbc: true, start: null, end: null, main: /^tbc$/i.test(t) || !t ? "Time TBC" : t, sub: "" };
  }
  function hasRoom(l) { return !/^(not specified|tbc|online|location by dm|location in |dm |sent to whatsapp|see the society)/i.test(l) && !/room tbc|group ?chat|whatsapp/i.test(l); }
  function notAnnounced(l) { return /^(not specified|tbc)$/i.test(l.trim()); }
  function endMins(e) { return e.time.end !== null ? e.time.end : e.time.start + 120; }

  // ---------- data ----------
  var today = new Date(); today.setHours(0, 0, 0, 0);
  var todayIso = iso(today);
  var week = [];
  for (var i = 0; i < 7; i++) week.push(addDays(todayIso, i));
  var lastDay = week[6];
  var seen = {};
  function toEvent(e) {
    var id = "ev-" + e.d + "-" + slug(e.s) + "-" + slug(e.e), n = 2;
    while (seen[id]) id = id.replace(/-\d+$/, "") + "-" + n++;
    seen[id] = true;
    var s = e.s.trim(), name = e.e.trim(), l = e.l.trim();
    return { id: id, d: e.d, time: parseTime(e.t), soc: s, name: name, loc: l, room: hasRoom(l), handle: e.h,
      blob: (s + " " + name + " " + l + " @" + e.h).toLowerCase(), raw: e, key: saveKey(e) };
  }
  function byWhen(a, b) {
    return a.d < b.d ? -1 : a.d > b.d ? 1 : (a.time.tbc ? 9999 : a.time.start) - (b.time.tbc ? 9999 : b.time.start) || a.soc.localeCompare(b.soc);
  }

  // ---------- saved events (30 Nov 2026): kept ONLY on this device, in localStorage "uwo-saved" ----------
  // Key: "<university path>|<date>|<handle>|<event name>", handle and name lower-cased with every run of other
  // characters collapsed to "-". It does not depend on row order or the listing's id, so a saved event keeps its
  // state through the 60-second refresh and the weekly rebuild of events.js.
  var SAVED_KEY = "uwo-saved";
  var uniPath = location.pathname.replace(/index\.html$/, "");   // "/warwick/"
  if (uniPath.slice(-1) !== "/") uniPath += "/";
  if (uniPath === "/birmingham/") uniPath = "/";   // Birmingham was the homepage until 23 Dec 2026: "/" keeps its saved events and counts
  var uniSlug = (/^\/([a-z]+)\/$/.exec(uniPath) || [0, "uob"])[1];
  function norm(s) { return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""); }
  function saveKey(e) { return uniPath + "|" + e.d + "|" + norm(e.h) + "|" + norm(e.e); }
  var savedMem = null;   // in-memory copy, so saving still works during this visit when storage is blocked
  function readSaved() {
    if (savedMem) return savedMem;
    var o = null;
    try { o = JSON.parse(localStorage.getItem(SAVED_KEY) || "{}"); } catch (err) { o = null; }
    savedMem = o && typeof o === "object" && !Array.isArray(o) ? o : {};
    return savedMem;
  }
  function writeSaved(o) {
    savedMem = o;
    try { localStorage.setItem(SAVED_KEY, JSON.stringify(o)); } catch (err) {}
  }
  (function prunePast() {   // saved events drop off after their date (any university's: past is past)
    var o = readSaved(), changed = false;
    Object.keys(o).forEach(function (k) {
      var v = o[k];
      if (!v || typeof v !== "object" || typeof v.d !== "string" || v.d < todayIso) { delete o[k]; changed = true; }
    });
    if (changed) writeSaved(o);
  })();
  function isSaved(e) { return Object.prototype.hasOwnProperty.call(readSaved(), e.key); }

  var events = EVENTS.filter(function (e) { return e.d >= todayIso; }).map(toEvent).sort(byWhen);

  var state = { day: todayIso, q: "", room: false, menu: null, target: null, saved: false };
  try { state.room = localStorage.getItem("whatson.room") === "1"; } catch (e) {}
  els.room.checked = state.room;
  function inDay(e, day) { return day === "later" ? e.d > lastDay : e.d === day; }

  // Upcoming saved events of THIS university: the current listing when the event is still in it, otherwise the copy
  // kept when it was saved (so an event that drops out of a rebuilt list stays visible until its date).
  var savedExtra = [];
  function savedEvents() {
    var o = readSaved(), have = {}, out = [];
    events.forEach(function (e) { if (isSaved(e)) { have[e.key] = true; out.push(e); } });
    savedExtra = savedExtra.filter(function (e) { return o[e.key] && !have[e.key]; });
    savedExtra.forEach(function (e) { have[e.key] = true; });
    Object.keys(o).forEach(function (k) {
      var v = o[k];
      if (k.indexOf(uniPath + "|") !== 0 || have[k] || !v || !/^\d{4}-\d{2}-\d{2}$/.test(v.d) || v.d < todayIso) return;
      if ([v.d, v.s, v.e, v.h].some(function (x) { return typeof x !== "string" || !x.trim(); })) return;
      var e = toEvent({ d: v.d, t: typeof v.t === "string" ? v.t : "", s: v.s, e: v.e, l: typeof v.l === "string" ? v.l : "", h: v.h });
      if (e.key === k) { savedExtra.push(e); have[k] = true; }
    });
    return out.concat(savedExtra).sort(byWhen);
  }
  function findEvent(id) { return events.concat(savedExtra).filter(function (x) { return x.id === id; })[0]; }
  function toggleSave(e) {
    var o = readSaved(), now = !isSaved(e), r = e.raw;
    if (now) o[e.key] = { d: r.d, t: r.t, s: r.s, e: r.e, l: r.l, h: r.h, savedAt: new Date().toISOString() };
    else delete o[e.key];
    writeSaved(o);
    if (now) {
      // Anonymous count of saves per event: the event, never the visitor. Nothing is sent if GoatCounter is blocked.
      try {
        if (window.goatcounter && typeof window.goatcounter.count === "function") {
          window.goatcounter.count({ path: "save/" + uniSlug + "/" + e.d + "/" + slug(e.name), title: "Save: " + e.name + " (" + e.soc + ")", event: true });
        }
      } catch (err) {}
    }
    return now;
  }

  // "Saved (n)" control beside the room filter (added here, so the ten listing pages need no extra markup)
  var HEART = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20.5s-7.5-4.6-9.3-9.2C1.4 8 3.4 4.5 7 4.5c2.1 0 3.6 1.2 5 3 1.4-1.8 2.9-3 5-3 3.6 0 5.6 3.5 4.3 6.8-1.8 4.6-9.3 9.2-9.3 9.2Z"/></svg>';
  var savedBtn = document.createElement("button");
  savedBtn.type = "button"; savedBtn.className = "saved-btn"; savedBtn.id = "saved-btn";
  (function placeSavedBtn() {
    var roomLabel = els.room.closest("label"), tools = roomLabel && roomLabel.parentNode;
    if (!tools) return;
    var end = document.createElement("div");
    end.className = "tools-end";
    tools.insertBefore(end, roomLabel);
    end.appendChild(roomLabel);
    end.appendChild(savedBtn);
  })();
  function renderSavedBtn() {
    var n = savedEvents().length;
    savedBtn.setAttribute("aria-pressed", String(state.saved));
    savedBtn.innerHTML = HEART + "<span>Saved (" + n + ")</span>";
  }
  function count(day) { return events.filter(function (e) { return inDay(e, day) && (!state.room || e.room); }).length; }
  if (!events.some(function (e) { return e.d === todayIso; })) {
    var next = events[0];
    if (next) state.day = next.d > lastDay ? "later" : next.d;
  }
  // A new university page before its first weekly list: no events at all and no posts counted yet.
  // META.updated then says when listings arrive, e.g. "listings arrive Monday 30 November 2026".
  var comingSoon = !EVENTS.length && !META.posts;
  function cap(s) { s = String(s || ""); return s.charAt(0).toUpperCase() + s.slice(1); }
  if (comingSoon) [".day-rail-wrap", ".tools"].forEach(function (sel) { var n = document.querySelector(sel); if (n) n.style.display = "none"; });

  // Break notice (18 Dec 2026): posting is paused and each account resumes on the Monday its own teaching starts
  // (21 Dec 2026; same dates as go-live-dates.json in the owner's scripts folder; "" = Birmingham; [month - 1, day] of 2027).
  // It is added here, under the intro on every university page, and hides itself from BREAK_UNTIL (device's
  // local midnight), so nothing needs removing. While it shows and a page has no upcoming events, it stands in
  // for the empty list.
  var TERM_STARTS = {
    "warwick": [0, 11], "edinburgh": [0, 11], "ucl": [0, 11], "imperial": [0, 11], "lse": [0, 11], "exeter": [0, 11], "glasgow": [0, 11], "lancaster": [0, 11],
    "": [0, 18], "bristol": [0, 18], "aston": [0, 18],
    "nottingham": [0, 25], "kcl": [0, 25], "qmul": [0, 25], "southampton": [0, 25], "leeds": [0, 25], "newcastle": [0, 25],
    "manchester": [1, 1], "sussex": [1, 1], "liverpool": [1, 1], "bath": [1, 1], "cardiff": [1, 1],
    "york": [1, 8], "sheffield": [1, 8], "loughborough": [1, 8]
  };
  var termStart = TERM_STARTS[uniPath.replace(/\//g, "")] || [0, 11];
  var BREAK_UNTIL = new Date(2027, termStart[0], termStart[1]);
  var onBreak = today < BREAK_UNTIL;
  var breakOnly = onBreak && !events.length;
  if (onBreak) {
    var note = document.createElement("aside");
    note.className = "break-note";
    note.setAttribute("role", "note");
    note.innerHTML = "<b>" + (comingSoon ? "Coming soon." : "We&rsquo;re on a break between terms.") + "</b> " +
      "<span>Listings " + (comingSoon ? "start" : "are back") + " for term 2 on Monday " + termStart[1] + "&nbsp;" + (termStart[0] ? "February" : "January") + ".</span>" +
      (comingSoon ? " <span>Societies can message us on Instagram (link at the bottom of the page) to be included.</span>" : "");
    var introEl = document.querySelector(".intro");
    if (introEl) { var noteWrap = document.createElement("div"); noteWrap.className = "wrap"; noteWrap.appendChild(note); introEl.parentNode.insertBefore(noteWrap, introEl.nextSibling); }
    if (breakOnly && !comingSoon) [".day-rail-wrap", ".tools"].forEach(function (sel) { var n = document.querySelector(sel); if (n) n.style.display = "none"; });
  }

  function status(e, mins) {
    if (e.d !== todayIso || e.time.tbc) return "";
    if (mins >= e.time.start && mins < endMins(e)) return "live";
    if (mins >= endMins(e)) return "done";
    return "";
  }

  // ---------- header ----------
  function renderSummary() {
    if (breakOnly) {
      els.eyebrow.textContent = comingSoon ? "Coming soon" : "Between terms";
      els.lede.textContent = "Times and rooms for every society event we can find.";
      els.updated.textContent = "";
      return;
    }
    if (comingSoon) {
      els.eyebrow.textContent = "Coming soon";
      els.lede.textContent = "We are just getting started here.";
      els.updated.textContent = cap(META.updated) + ".";
      return;
    }
    var mins = nowMins();
    var todays = events.filter(function (e) { return e.d === todayIso; });
    var live = todays.filter(function (e) { return status(e, mins) === "live"; }).length;
    var nWeek = events.filter(function (e) { return e.d <= lastDay; }).length;
    els.eyebrow.textContent = longDate(todayIso);
    els.lede.innerHTML = (todays.length ? todays.length + (todays.length === 1 ? " event" : " events") + " today" +
      (live ? ' (<span class="intro-live">' + live + " on now</span>)" : "") + " and " : "") +
      nWeek + " over the next seven days, from " + META.accounts + " " + (META.uni || "University of Birmingham") + " society accounts.";
    els.updated.textContent = "List updated " + META.updated + ".";
  }

  // ---------- day rail ----------
  function renderDays() {
    var searching = !!state.q.trim() || state.saved;
    els.days.innerHTML = week.concat(["later"]).map(function (k, idx) {
      var n = count(k), pressed = !searching && state.day === k;
      var top = k === "later" ? "From " + dateOf(addDays(lastDay, 1)).getDate() + " " + dateOf(addDays(lastDay, 1)).toLocaleDateString("en-GB", { month: "short" }) : idx === 0 ? "Today" : shortDay(k);
      var num = k === "later" ? "Later" : String(dateOf(k).getDate());
      var label = (k === "later" ? "Later" : longDate(k)) + ", " + n + (n === 1 ? " event" : " events");
      return '<button type="button" class="day-btn" data-day="' + k + '" aria-pressed="' + pressed + '" aria-label="' + esc(label) + '"' + (!n && !pressed ? " disabled" : "") + ">" +
        '<span class="d-top">' + esc(top) + '</span><span class="d-row"><span class="d-num">' + esc(num) + '</span><span class="d-cnt">' + n + "</span></span></button>";
    }).join("");
  }

  // ---------- calendar links (UK time) ----------
  function stamp(e, mins, dashed) {
    var day = mins >= 1440 ? addDays(e.d, 1) : e.d, t = hhmm(mins);
    return dashed ? day + "T" + t + ":00" : day.replace(/-/g, "") + "T" + t.replace(":", "") + "00";
  }
  function calTitle(e) { return e.name + " (" + e.soc + ")"; }
  function calNote(e) { return "Listed on whatson. Check the society's Instagram before you go: https://www.instagram.com/" + e.handle + "/"; }
  function googleUrl(e) {
    var enc = encodeURIComponent, dates = e.time.tbc
      ? e.d.replace(/-/g, "") + "/" + addDays(e.d, 1).replace(/-/g, "")
      : stamp(e, e.time.start) + "/" + stamp(e, endMins(e));
    return "https://calendar.google.com/calendar/render?action=TEMPLATE&text=" + enc(calTitle(e)) + "&dates=" + dates +
      "&ctz=Europe/London" + (e.room ? "&location=" + enc(e.loc) : "") + "&details=" + enc(calNote(e));
  }
  function outlookUrl(e) {
    var enc = encodeURIComponent, when = e.time.tbc
      ? "&allday=true&startdt=" + e.d + "&enddt=" + addDays(e.d, 1)
      : "&startdt=" + enc(stamp(e, e.time.start, true)) + "&enddt=" + enc(stamp(e, endMins(e), true));
    return "https://outlook.office.com/calendar/deeplink/compose?path=/calendar/action/compose&rru=addevent&subject=" + enc(calTitle(e)) +
      when + (e.room ? "&location=" + enc(e.loc) : "") + "&body=" + enc(calNote(e));
  }
  function downloadIcs(e) {
    function x(s) { return s.replace(/\\/g, "\\\\").replace(/([,;])/g, "\\$1").replace(/\n/g, "\\n"); }
    var when = e.time.tbc
      ? ["DTSTART;VALUE=DATE:" + e.d.replace(/-/g, ""), "DTEND;VALUE=DATE:" + addDays(e.d, 1).replace(/-/g, "")]
      : ["DTSTART;TZID=Europe/London:" + stamp(e, e.time.start), "DTEND;TZID=Europe/London:" + stamp(e, endMins(e))];
    var ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//whatson//EN", "BEGIN:VEVENT", "UID:" + e.id + "@uobwhatson.co.uk",
      "DTSTAMP:" + new Date().toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z"].concat(when, [
      "SUMMARY:" + x(calTitle(e)), e.room ? "LOCATION:" + x(e.loc) : "", "DESCRIPTION:" + x(calNote(e)), "END:VEVENT", "END:VCALENDAR"])
      .filter(Boolean).join("\r\n");
    var a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([ics], { type: "text/calendar" }));
    a.download = slug(e.name) + ".ics";
    document.body.appendChild(a); a.click(); a.remove();
    toast("Calendar file saved. Open it to add the event.");
  }

  // ---------- rows ----------
  var PIN = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 10c0 5.5-8 12-8 12s-8-6.5-8-12a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.6"/></svg>';
  var INFO = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 8v4m0 4h.01"/></svg>';
  var CAL = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18M12 14v4M10 16h4"/></svg>';
  var LINK = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>';

  // Booking (23 Dec 2026): b = signup | ticket | members | full, u = the link or "bio", x = last day to book, p = post id.
  // Written by publish-scripted.js; rows without b show nothing. Links open the society's own form or ticket page.
  function bookHtml(e) {
    var r = e.raw, ticket = r.b === "ticket";
    if (r.b === "members") return '<div class="ev-book"><span class="book-note">Members only</span></div>';
    if (!ticket && r.b !== "signup" && r.b !== "full") return "";
    var post = /^[\w-]{5,20}$/.test(r.p || "") ? "https://www.instagram.com/p/" + r.p + "/" : "";
    var bio = "https://www.instagram.com/" + encodeURIComponent(e.handle) + "/";
    function link(cls, url, text) {
      return '<a class="' + cls + '" href="' + esc(url) + '" target="_blank" rel="noopener nofollow" data-book="' + esc(e.id) + '" aria-label="' + esc(text + ": " + e.name) + '">' + text + ' <span aria-hidden="true">↗</span></a>';
    }
    var see = post ? link("book-link", post, "See the post") : link("book-link", bio, "See their Instagram"), html;
    if (r.b === "full") html = '<span class="book-note">Sold out or full</span>' + see;
    else if (/^\d{4}-\d{2}-\d{2}$/.test(r.x || "") && r.x < todayIso) html = '<span class="book-note">' + (ticket ? "Tickets were" : "Sign-up was") + " due by " + dateOf(r.x).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) + "</span>" + see;
    else if (/^https:\/\//.test(r.u || "")) html = link("book-btn", r.u, ticket ? "Get tickets" : "Sign up");
    else if (r.u === "bio") html = '<span class="book-note">' + (ticket ? "Tickets needed" : "Sign-up needed") + "</span>" + link("book-link", bio, "Link in their bio");
    else html = '<span class="book-note">' + (ticket ? "Tickets needed" : "Sign-up needed") + "</span>" + see;
    return '<div class="ev-book">' + html + "</div>";
  }
  function row(e, mins) {
    var st = status(e, mins), open = state.menu === e.id;
    var cls = "ev" + (st === "live" ? " is-live" : st === "done" ? " done" : "") + (open ? " menu-open" : "") + (state.target === e.id ? " is-target" : "");
    var loc = e.room ? e.loc : notAnnounced(e.loc) ? "Room not announced. Check the society's Instagram." : e.loc;
    var menu = open ? '<div class="cal-menu" role="menu" aria-label="Add to calendar"><p>Add to calendar</p>' +
      '<a role="menuitem" href="' + esc(googleUrl(e)) + '" target="_blank" rel="noopener" data-close>Google Calendar <span>↗</span></a>' +
      '<a role="menuitem" href="' + esc(outlookUrl(e)) + '" target="_blank" rel="noopener" data-close>Outlook (uni account) <span>↗</span></a>' +
      '<button type="button" role="menuitem" data-ics="' + esc(e.id) + '">Apple or other <span>.ics</span></button></div>' : "";
    return '<article class="' + cls + '" id="' + esc(e.id) + '">' +
      '<div class="ev-time"><b' + (e.time.tbc ? ' class="tbc"' : "") + ">" + esc(e.time.main) + "</b>" + (e.time.sub ? "<span>" + esc(e.time.sub) + "</span>" : "") + "</div>" +
      '<div class="ev-body"><h3 class="ev-title">' + esc(e.name) + (st === "live" ? '<span class="badge-live"><i aria-hidden="true"></i>On now</span>' : "") + "</h3>" +
      '<div class="ev-soc">' + (window.whatsonLogos ? whatsonLogos.html(whatsonLogos.forSociety(e.soc, e.handle)) : "") +
      '<a href="https://www.instagram.com/' + encodeURIComponent(e.handle) + '/" target="_blank" rel="noopener" title="@' + esc(e.handle) + ' on Instagram">' +
      esc(e.soc) + '<span class="ig-arr" aria-hidden="true">↗</span></a></div>' + bookHtml(e) + "</div>" +
      '<div class="ev-loc' + (e.room ? "" : " none") + '">' + (e.room ? PIN : INFO) + "<span>" + esc(loc) + "</span></div>" +
      '<div class="ev-acts"><button type="button" class="icon-btn save-btn" data-save="' + esc(e.id) + '" aria-pressed="' + isSaved(e) + '" aria-label="Save ' + esc(e.name) + '" title="Save on this device">' + HEART + "</button>" +
      '<button type="button" class="icon-btn" data-cal="' + esc(e.id) + '" aria-label="Add ' + esc(e.name) + ' to calendar" aria-haspopup="menu" aria-expanded="' + open + '" title="Add to calendar">' + CAL + "</button>" +
      '<button type="button" class="icon-btn" data-copy="' + esc(e.id) + '" aria-label="Copy link to ' + esc(e.name) + '" title="Copy link to this event">' + LINK + "</button>" + menu + "</div></article>";
  }
  function dayHead(d, n) {
    var label = (d === todayIso ? "Today · " : d === week[1] ? "Tomorrow · " : "") + longDate(d);
    return '<div class="day-head"><h2>' + esc(label) + "</h2><span>" + n + (n === 1 ? " event" : " events") + "</span></div>";
  }

  // App waiting-list card: only when WAITLIST_URL is set, never above the listings, gone for good once dismissed.
  var waitlistDismissed = false;
  try { waitlistDismissed = localStorage.getItem("uwo-waitlist-dismissed") === "1"; } catch (err) {}
  var CLOSE_X = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12"/></svg>';
  function waitlistCard() {
    var url = whatsonWaitlistUrl();
    if (!url || waitlistDismissed) return "";
    return '<aside class="waitlist-card" aria-labelledby="waitlist-title">' +
      '<button type="button" class="icon-btn waitlist-close" data-waitlist-close aria-label="Dismiss the app waiting list" title="Dismiss">' + CLOSE_X + "</button>" +
      '<h2 id="waitlist-title">Get the What&rsquo;s On app first</h2>' +
      "<p>We&rsquo;re building a proper What&rsquo;s On app. Join the waiting list and we&rsquo;ll email you when it launches.</p>" +
      '<div class="waitlist-acts"><a class="waitlist-join" href="' + esc(url) + '" target="_blank" rel="noopener">Join the waiting list</a>' +
      '<a class="waitlist-privacy" href="/privacy.html">How we use your details</a></div></aside>';
  }
  // Put the card after the third day of a multi-day list, otherwise at the end.
  function withWaitlist(html) {
    var card = waitlistCard();
    if (!card) return html;
    var heads = 0, at = -1, re = /<div class="day-head">/g, m;
    while ((m = re.exec(html))) { if (++heads === 4) { at = m.index; break; } }
    return at < 0 ? html + card : html.slice(0, at) + card + html.slice(at);
  }

  function renderSavedList(mins) {
    var rows = savedEvents();
    var html = '<div class="search-banner saved-banner">Your saved ' + esc(META.uni || "University of Birmingham") + " events, kept only on this device.</div>";
    if (!rows.length) {
      els.list.innerHTML = withWaitlist(html + '<div class="empty"><b>Nothing saved yet</b><span>Tap &#9825; on an event to save it here.</span>' +
        '<button type="button" id="saved-back">Back to the list</button></div>');
      return;
    }
    var cur = null;
    rows.forEach(function (e) {
      if (e.d !== cur) { cur = e.d; html += dayHead(cur, rows.filter(function (r) { return r.d === cur; }).length); }
      html += row(e, mins);
    });
    els.list.innerHTML = withWaitlist(html);
  }

  function renderList() {
    if (breakOnly) { els.list.innerHTML = withWaitlist(""); return; }
    if (comingSoon) {
      els.list.innerHTML = withWaitlist('<div class="empty"><b>No events listed yet</b><span>The first weekly list will appear here, with times and rooms. ' +
        "Societies can message us on Instagram (link at the bottom of the page) to be included.</span></div>");
      return;
    }
    renderSavedBtn();
    var mins = nowMins(), q = state.q.trim().toLowerCase();
    if (state.saved) { renderSavedList(mins); return; }
    var rows = events.filter(function (e) {
      if (state.room && !e.room) return false;
      if (q) return q.split(/\s+/).every(function (w) { return e.blob.indexOf(w) > -1; });
      return inDay(e, state.day);
    });
    if (!rows.length) {
      var why = q ? "Nothing coming up matches “" + esc(state.q.trim()) + "”" + (state.room ? " with a room." : ".")
        : state.room ? "No events with a room for this day yet." : "Societies often announce a day or two ahead. Try another day.";
      els.list.innerHTML = withWaitlist('<div class="empty"><b>' + (q ? "No matching events" : "Nothing listed yet") + "</b><span>" + why + "</span>" +
        (q || state.room ? '<button type="button" id="reset">Clear search and filter</button>' : "") + "</div>");
      return;
    }
    var html = q ? '<div class="search-banner">' + rows.length + (rows.length === 1 ? " event matches" : " events match") + ", from today onwards</div>" : "";
    var cur = null;
    rows.forEach(function (e) {
      if (e.d !== cur) { cur = e.d; html += dayHead(cur, rows.filter(function (r) { return r.d === cur; }).length); }
      html += row(e, mins);
    });
    els.list.innerHTML = withWaitlist(html);
  }
  function render() { renderSummary(); renderDays(); renderList(); }

  // ---------- copy / share ----------
  var toastTimer;
  function toast(msg) {
    els.toast.textContent = msg; els.toast.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { els.toast.hidden = true; }, 2200);
  }
  function copyLink(e, btn) {
    var url = location.origin + location.pathname + "#" + e.id;
    var text = e.name + " – " + e.soc + ", " + longDate(e.d) + (e.time.tbc ? "" : " at " + e.time.main) + (e.room ? ", " + e.loc : "");
    if (navigator.share && matchMedia("(pointer: coarse)").matches) { navigator.share({ title: e.name, text: text, url: url }).catch(function () {}); return; }
    var done = function () { toast("Link copied"); btn.classList.add("copied"); setTimeout(function () { btn.classList.remove("copied"); }, 1200); };
    (navigator.clipboard ? navigator.clipboard.writeText(text + "\n" + url) : Promise.reject()).then(done, function () { toast("Could not copy. Long-press the event to select it."); });
  }

  // ---------- links into the page: #event-id, #YYYY-MM-DD or #later ----------
  function openHash() {
    var h = decodeURIComponent(location.hash.slice(1));
    if (!h) return;
    if (h === "saved") {
      state.saved = true; state.menu = null; state.target = null;
      state.q = ""; els.q.value = ""; els.clearQ.hidden = true;
      render();
      return;
    }
    var e = events.filter(function (x) { return x.id === h; })[0];
    if (e) {
      if (state.room && !e.room) { state.room = false; els.room.checked = false; }
      state.day = e.d > lastDay ? "later" : e.d; state.target = e.id;
    } else if (h === "later" || week.indexOf(h) > -1) state.day = h;
    else return;
    state.saved = false; state.q = ""; els.q.value = ""; els.clearQ.hidden = true;
    render();
    if (e) requestAnimationFrame(function () { var r = $(e.id); if (r) r.scrollIntoView({ block: "center" }); });
  }

  // ---------- events ----------
  els.days.addEventListener("click", function (ev) {
    var b = ev.target.closest(".day-btn"); if (!b || b.disabled) return;
    state.day = b.dataset.day; state.menu = null; state.target = null; state.saved = false;
    state.q = ""; els.q.value = ""; els.clearQ.hidden = true;
    history.replaceState(null, "", "#" + state.day);
    render();
  });
  function leaveSaved() {
    if (!state.saved) return;
    state.saved = false;
    if (location.hash === "#saved") history.replaceState(null, "", location.pathname + location.search);
  }
  savedBtn.addEventListener("click", function () {
    state.menu = null; state.target = null;
    if (state.saved) { leaveSaved(); }
    else {
      state.saved = true;
      state.q = ""; els.q.value = ""; els.clearQ.hidden = true;
      history.replaceState(null, "", "#saved");
    }
    render();
  });
  els.q.addEventListener("input", function () { state.q = els.q.value; state.menu = null; els.clearQ.hidden = !state.q; if (state.q) leaveSaved(); render(); });
  els.q.addEventListener("keydown", function (ev) { if (ev.key === "Escape" && els.q.value) { ev.preventDefault(); els.clearQ.click(); } });
  els.clearQ.addEventListener("click", function () { els.q.value = ""; state.q = ""; els.clearQ.hidden = true; els.q.focus(); render(); });
  els.room.addEventListener("change", function () {
    state.room = els.room.checked; state.menu = null;
    try { localStorage.setItem("whatson.room", state.room ? "1" : "0"); } catch (e) {}
    render();
  });
  els.list.addEventListener("click", function (ev) {
    var t = ev.target;
    if (t.closest("#reset")) { state.q = ""; els.q.value = ""; els.clearQ.hidden = true; state.room = false; els.room.checked = false; try { localStorage.setItem("whatson.room", "0"); } catch (e) {} render(); return; }
    if (t.closest("#saved-back")) { leaveSaved(); render(); return; }
    if (t.closest("[data-waitlist-close]")) {
      waitlistDismissed = true;
      try { localStorage.setItem("uwo-waitlist-dismissed", "1"); } catch (e) {}
      var card = t.closest(".waitlist-card"); if (card) card.remove();
      return;
    }
    var sv = t.closest("[data-save]");
    if (sv) {
      var e0 = findEvent(sv.dataset.save);
      if (!e0) return;
      var on = toggleSave(e0);
      if (state.saved) {
        // the row leaves the Saved list: re-render and keep keyboard focus nearby
        var next = sv.closest(".ev"), nextId = null;
        while (next && (next = next.nextElementSibling)) if (next.classList.contains("ev")) { nextId = next.id; break; }
        renderList();
        var f = nextId && $(nextId) ? $(nextId).querySelector("[data-save]") : null;
        (f || savedBtn).focus();
      } else {
        sv.setAttribute("aria-pressed", String(on));   // update in place so focus stays on the button
        renderSavedBtn();
      }
      if (on) toast("Saved on this device. Find it under Saved.");
      return;
    }
    var cal = t.closest("[data-cal]");
    if (cal) { ev.stopPropagation(); state.menu = state.menu === cal.dataset.cal ? null : cal.dataset.cal; renderList(); return; }
    var book = t.closest("[data-book]");
    if (book) {   // anonymous count per event, like saves; the link itself opens as normal
      var eb = findEvent(book.dataset.book);
      try {
        if (eb && window.goatcounter && typeof window.goatcounter.count === "function") {
          window.goatcounter.count({ path: "book/" + uniSlug + "/" + eb.d + "/" + slug(eb.name), title: "Sign-up link: " + eb.name + " (" + eb.soc + ")", event: true });
        }
      } catch (err) {}
      return;
    }
    var ics = t.closest("[data-ics]");
    if (ics) { ev.stopPropagation(); var e1 = findEvent(ics.dataset.ics); state.menu = null; renderList(); if (e1) downloadIcs(e1); return; }
    if (t.closest("[data-close]")) { setTimeout(function () { state.menu = null; renderList(); }, 0); return; }
    var cp = t.closest("[data-copy]");
    if (cp) { var e2 = findEvent(cp.dataset.copy); if (e2) copyLink(e2, cp); }
  });
  document.addEventListener("click", function (ev) {
    if (state.menu && !ev.target.closest(".cal-menu") && !ev.target.closest("[data-cal]")) { state.menu = null; renderList(); }
  });
  document.addEventListener("keydown", function (ev) { if (ev.key === "Escape" && state.menu) { state.menu = null; renderList(); } });
  window.addEventListener("hashchange", openHash);
  // saved in another tab: read the store again
  window.addEventListener("storage", function (ev) { if (ev.key === SAVED_KEY || ev.key === null) { savedMem = null; if (!state.menu) renderList(); } });
  // keep "On now" and finished events current while the page stays open
  setInterval(function () { if (!state.menu) { renderSummary(); renderList(); } }, 60000);

  render();
  openHash();
})();

// University switcher in the header (the options are listed in each listing page's index.html)
(function () {
  var s = document.getElementById("uni");
  if (s) s.addEventListener("change", function () { if (s.value) location.href = s.value; });
})();

// Installable app (30 Nov 2026): service worker, remembered university, install hint.
// The installed app opens "/?source=pwa"; the welcome page (root index.html) sends it on to the saved "uwo-home".
(function () {
  "use strict";
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(function () {});

  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

  // Remember this listing page ("/birmingham/" or "/warwick/") as the student's university.
  var home = location.pathname.replace(/index\.html$/, "");
  if (home.slice(-1) !== "/") home += "/";
  if (/^\/[a-z]+\/$/.test(home)) set("uwo-home", home);

  // Install hint: a slim bar at the bottom, never inside the installed app, gone for good once dismissed.
  var standalone = window.navigator.standalone === true || (window.matchMedia && matchMedia("(display-mode: standalone)").matches);
  if (standalone || get("uwo-install-dismissed") === "1") return;

  var CLOSE = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12"/></svg>';
  var SHARE = '<svg class="share-ico" role="img" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-label="Share"><path d="M12 3v12M8 7l4-4 4 4"/><path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1"/></svg>';
  var bar = null;
  function show(html, onInstall) {
    if (bar) return;
    bar = document.createElement("div");
    bar.className = "install-bar";
    bar.setAttribute("role", "region");
    bar.setAttribute("aria-label", "Install the app");
    var wl = whatsonWaitlistUrl();
    if (wl) html += ' <a class="install-wl" href="' + wl.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;") +
      '" target="_blank" rel="noopener">Join the app waiting list</a>';
    bar.innerHTML = '<img src="/icons/icon-192.png" alt="">' + "<p>" + html + "</p>" +
      (onInstall ? '<button type="button" class="install-btn">Install app</button>' : "") +
      '<button type="button" class="install-close" aria-label="Dismiss" title="Dismiss">' + CLOSE + "</button>";
    bar.querySelector(".install-close").addEventListener("click", function () { set("uwo-install-dismissed", "1"); hide(); });
    if (onInstall) bar.querySelector(".install-btn").addEventListener("click", onInstall);
    document.body.appendChild(bar);
    document.body.classList.add("has-install-bar");
  }
  function hide() {
    if (bar) bar.remove();
    bar = null;
    document.body.classList.remove("has-install-bar");
  }

  // iPhone and iPad: Safari has no install prompt, so explain Add to Home Screen.
  // Only real Safari: Chrome, Firefox, Edge and in-app browsers (Instagram, Facebook, Google app) are left out.
  var ua = navigator.userAgent;
  var ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  var safari = /Safari\//.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|GSA\/|Instagram|FBAN|FBAV|Line\//.test(ua);
  if (ios && safari) {
    setTimeout(function () {
      show("<b>Add What&rsquo;s On to your home screen:</b> tap Share " + SHARE + ", then Add to Home Screen.");
    }, 2500);
    return;
  }

  // Android and desktop Chrome / Edge: keep the browser's install prompt for our own button.
  var deferred = null;
  window.addEventListener("beforeinstallprompt", function (ev) {
    ev.preventDefault();
    deferred = ev;
    show("<b>What&rsquo;s On as an app:</b> this week&rsquo;s society events, one tap away.", function () {
      if (!deferred) return;
      deferred.prompt();
      deferred.userChoice.then(function (choice) {
        if (choice && choice.outcome === "dismissed") set("uwo-install-dismissed", "1");
      }).catch(function () {});
      deferred = null;
      hide();
    });
  });
  window.addEventListener("appinstalled", function () { deferred = null; hide(); });
})();
