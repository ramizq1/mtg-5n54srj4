/* Interactive meeting transcript player. Data comes from data.js (window.MEETING). */
(() => {
  const M = window.MEETING;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const audio = $("#audio");
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const fmt = (t, forceH) => {
    t = Math.max(0, Math.floor(t || 0));
    const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
    return (h || forceH ? h + ":" + String(m).padStart(2, "0") : m) + ":" + String(s).padStart(2, "0");
  };
  const DUR = M.duration;
  const spk = (id) => M.speakers[id] || { name: id, color: "#888", initials: "?" };
  const initials = (id) => spk(id).initials || spk(id).name.split(/\s+/).map((x) => x[0]).join("").slice(0, 2).toUpperCase();
  const avatar = (id, sm) => `<span class="avatar${sm ? " sm" : ""}" style="background:${spk(id).color}">${esc(initials(id))}</span>`;
  const tsBtn = (t) => `<button class="ts" data-t="${t}">${fmt(t)}</button>`;
  const toast = (msg) => { const el = $("#toast"); el.textContent = msg; el.classList.add("show"); clearTimeout(toast._t); toast._t = setTimeout(() => el.classList.remove("show"), 1600); };
  const bsearch = (arr, t) => { let lo = 0, hi = arr.length - 1, ans = -1; while (lo <= hi) { const mid = (lo + hi) >> 1; if (arr[mid] <= t) { ans = mid; lo = mid + 1; } else hi = mid - 1; } return ans; };

  /* ---------- Header ---------- */
  document.title = M.title + " — Transcript";
  $("#title").textContent = M.title;
  if (M.eyebrow) $("#eyebrow").textContent = M.eyebrow;
  const nSpk = Object.keys(M.speakers).length;
  const wordCount = M.segments.reduce((n, s) => n + (s.w ? s.w.length : s.text.split(/\s+/).length), 0);
  $("#meta").innerHTML = [M.date, M.location, fmt(DUR, true) + " long", nSpk + " speakers", M.languages]
    .filter(Boolean).map((x) => `<span>${esc(x)}</span>`).join("");

  /* ---------- Theme ---------- */
  const root = document.documentElement;
  if (localStorage.getItem("pma-theme") === "light") root.classList.add("light");
  $("#theme").onclick = () => { root.classList.toggle("light"); localStorage.setItem("pma-theme", root.classList.contains("light") ? "light" : "dark"); drawWave(true); };

  /* ---------- Audio ---------- */
  if (M.audio) audio.src = M.audio;
  $("#dur").textContent = fmt(DUR);
  const seek = (t, play = true) => { audio.currentTime = Math.max(0, Math.min(DUR, t)); if (play) audio.play(); followNow(); };
  const setPlayIcon = () => { $("#play-icon").innerHTML = audio.paused ? '<path d="M8 5v14l11-7z"/>' : '<path d="M6 5h4v14H6zm8 0h4v14h-4z"/>'; };
  $("#play").onclick = () => (audio.paused ? audio.play() : audio.pause());
  $("#back").onclick = () => seek(audio.currentTime - 10, !audio.paused);
  $("#fwd").onclick = () => seek(audio.currentTime + 10, !audio.paused);
  audio.addEventListener("play", () => { setPlayIcon(); loop(); });
  audio.addEventListener("pause", setPlayIcon);
  const speed = $("#speed");
  speed.value = localStorage.getItem("pma-speed") || "1";
  audio.playbackRate = +speed.value;
  speed.onchange = () => { audio.playbackRate = +speed.value; localStorage.setItem("pma-speed", speed.value); };
  $("#vol").oninput = (e) => (audio.volume = +e.target.value);

  /* ---------- Waveform + speaker lanes ---------- */
  const wave = $("#wave"), lanes = $("#lanes"), area = $("#wave-area");
  const turnStarts = M.turns.map((t) => t[0]);
  const speakerAt = (t) => { const i = bsearch(turnStarts, t); return i >= 0 && t <= M.turns[i][1] + 1.5 ? M.turns[i][2] : null; };
  let lastDrawnX = -1;
  function drawWave(force) {
    const dpr = window.devicePixelRatio || 1, W = wave.clientWidth, H = wave.clientHeight;
    const px = Math.round((audio.currentTime / DUR) * W);
    if (!force && px === lastDrawnX) return;
    lastDrawnX = px;
    if (wave.width !== W * dpr) { wave.width = W * dpr; wave.height = H * dpr; }
    const c = wave.getContext("2d");
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, W, H);
    const css = getComputedStyle(root);
    const gold = css.getPropertyValue("--gold").trim(), faint = css.getPropertyValue("--faint").trim();
    const bw = 2, gap = 1, n = Math.floor(W / (bw + gap)), P = M.peaks;
    for (let i = 0; i < n; i++) {
      const a = Math.floor((i / n) * P.length), b = Math.max(a + 1, Math.floor(((i + 1) / n) * P.length));
      let v = 0; for (let j = a; j < b; j++) v = Math.max(v, P[j]);
      const h = Math.max(2, Math.pow(v, 0.8) * (H - 4)), x = i * (bw + gap);
      c.fillStyle = x < px ? gold : faint;
      c.globalAlpha = x < px ? 1 : 0.55;
      c.fillRect(x, (H - h) / 2, bw, h);
    }
    c.globalAlpha = 1;
    c.fillStyle = gold; c.fillRect(px - 1, 0, 2, H);
    if (force || !drawWave._lanes) drawLanes();
  }
  function drawLanes() {
    drawWave._lanes = true;
    const dpr = window.devicePixelRatio || 1, W = lanes.clientWidth, H = lanes.clientHeight;
    lanes.width = W * dpr; lanes.height = H * dpr;
    const c = lanes.getContext("2d"); c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.fillStyle = getComputedStyle(root).getPropertyValue("--card-2"); c.fillRect(0, 0, W, H);
    for (const [s, e, id] of M.turns) {
      c.fillStyle = spk(id).color;
      c.fillRect((s / DUR) * W, 0, Math.max(1, ((e - s) / DUR) * W), H);
    }
  }
  $("#ticks").innerHTML = (M.summary.chapters || []).map((ch) => `<i style="left:${(ch.t / DUR) * 100}%"></i>`).join("");
  const timeFromEvent = (e) => ((e.clientX - area.getBoundingClientRect().left) / area.clientWidth) * DUR;
  area.addEventListener("click", (e) => seek(timeFromEvent(e)));
  area.addEventListener("mousemove", (e) => {
    const t = timeFromEvent(e), id = speakerAt(t), tip = $("#wave-tip");
    const ch = currentChapter(t);
    tip.innerHTML = `${fmt(t)}${id ? " · " + esc(spk(id).name) : ""}${ch ? " · <span style='color:var(--muted)'>" + esc(ch.title) + "</span>" : ""}`;
    tip.style.left = Math.min(Math.max(e.clientX - area.getBoundingClientRect().left, 80), area.clientWidth - 80) + "px";
  });
  new ResizeObserver(() => drawWave(true)).observe(area);

  /* ---------- Transcript ---------- */
  const blocks = [];
  {
    let cur = null;
    M.segments.forEach((s, i) => {
      const brk = !cur || cur.spk !== s.spk || s.s - cur.e > 4 || s.s - cur.s > 90 || (s.lang !== "en") !== cur.ur;
      if (brk) { cur = { spk: s.spk, s: s.s, e: s.e, segs: [], ur: s.lang !== "en" }; blocks.push(cur); }
      cur.segs.push(i); cur.e = s.e;
    });
  }
  const wordStarts = [], wordEnds = [], wordEls = [], blockStarts = blocks.map((b) => b.s);
  const tr = $("#transcript");
  const wordsHTML = (s) => {
    const ws = s.w && s.w.length ? s.w : [[s.s, s.e, s.text]];
    return ws.map((w) => `<span class="w" data-t="${w[0]}" data-e="${w[1]}">${esc(w[2])}</span>`).join(" ");
  };
  tr.innerHTML = blocks.map((b, bi) => {
    const body = b.segs.map((i) => {
      const s = M.segments[i];
      if (s.lang !== "en") {
        return `<span class="urdu-wrap"><span class="urdu${s.lang === "ar" ? " arabic" : ""}"><span class="lang-tag">${s.lang === "ar" ? "عربی" : "اردو"}</span>${wordsHTML(s)}</span>` +
          (s.tr ? `<span class="trans"><span class="lang-tag">English</span>${esc(s.tr)}</span>` : "") + `</span>`;
      }
      return `<span class="sent">${wordsHTML(s)}</span> `;
    }).join("");
    return `<div class="block" data-b="${bi}" data-spk="${esc(b.spk)}">${avatar(b.spk)}
      <div class="who"><span class="name" style="color:${spk(b.spk).color}">${esc(spk(b.spk).name)}</span>
      <span class="when" data-t="${b.s}">${fmt(b.s)}</span><button class="copy-link" data-t="${b.s}">🔗 copy link</button></div>
      <div class="text">${body}</div></div>`;
  }).join("");
  const blockEls = $$(".block", tr);
  $$(".w", tr).forEach((el) => { wordStarts.push(+el.dataset.t); wordEls.push(el); });
  // word ends: the later of its own end and +0.6s, capped by the next word's start
  $$(".w", tr).forEach((el, i) => {
    const own = Math.max(+el.dataset.e || 0, wordStarts[i] + 0.6);
    wordEnds.push(Math.min(wordStarts[i + 1] ?? DUR, own));
  });
  // sort guard (Urdu/English passes are merged; keep monotone for binary search)
  const order = wordStarts.map((t, i) => i).sort((a, b) => wordStarts[a] - wordStarts[b]);
  const sStarts = order.map((i) => wordStarts[i]);

  tr.addEventListener("click", (e) => {
    const t = e.target.closest("[data-t]");
    if (!t) return;
    if (t.classList.contains("copy-link")) {
      const url = location.href.split("#")[0] + "#t=" + Math.floor(+t.dataset.t);
      navigator.clipboard?.writeText(url).then(() => toast("Link copied — opens at " + fmt(+t.dataset.t)));
      return;
    }
    if (window.getSelection().toString()) return; // allow text selection
    seek(+t.dataset.t);
  });

  /* ---------- Playback sync ---------- */
  let curWord = -1, curBlock = -1, curSpk = null, curCh = null, lastUserScroll = 0, forceScroll = false;
  const follow = $("#follow"), followBtn = $("#follow-btn");
  ["wheel", "touchmove"].forEach((ev) => window.addEventListener(ev, () => (lastUserScroll = Date.now()), { passive: true }));
  function followNow() {
    lastUserScroll = 0; forceScroll = true;
    if (curBlock >= 0) blockEls[curBlock]?.classList.remove("current");
    curBlock = -1;
  }
  followBtn.onclick = () => { followNow(); sync(); };
  function currentChapter(t) {
    const chs = M.summary.chapters || []; let c = null;
    for (const ch of chs) if (ch.t <= t) c = ch;
    return c;
  }
  function sync() {
    const t = audio.currentTime;
    $("#cur").textContent = fmt(t);
    drawWave();
    // word
    const k = bsearch(sStarts, t + 0.05), wi = k >= 0 ? order[k] : -1;
    const active = wi >= 0 && t < wordEnds[wi] + 0.4 ? wi : -1;
    if (active !== curWord) {
      if (curWord >= 0) wordEls[curWord].classList.remove("on");
      if (active >= 0) wordEls[active].classList.add("on");
      curWord = active;
    }
    // block
    const bi = bsearch(blockStarts, t + 0.05);
    if (bi !== curBlock) {
      if (curBlock >= 0) blockEls[curBlock]?.classList.remove("current");
      if (bi >= 0) blockEls[bi].classList.add("current");
      curBlock = bi;
      const userAway = Date.now() - lastUserScroll < 4000;
      const wanted = !audio.paused || forceScroll;
      forceScroll = false;
      if (wanted && bi >= 0 && follow.checked && !userAway && !blockEls[bi].classList.contains("hidden")) {
        const r = blockEls[bi].getBoundingClientRect();
        const top = window.scrollY + r.top - window.innerHeight * 0.38;
        window.scrollTo({ top, behavior: "smooth" });
      }
    }
    if (bi >= 0) {
      const r = blockEls[bi].getBoundingClientRect();
      followBtn.classList.toggle("show", follow.checked && !audio.paused && (r.bottom < 170 || r.top > window.innerHeight));
    }
    // now speaking
    const id = speakerAt(t);
    if (id !== curSpk) {
      curSpk = id;
      $("#now-speaking").innerHTML = id ? `<span class="label">Speaking</span>${avatar(id, true)}<b>${esc(spk(id).name)}</b>` : "";
    }
    const ch = currentChapter(t);
    if (ch !== curCh) {
      curCh = ch;
      $("#now-chapter").textContent = ch ? "§ " + ch.title : "";
      $$(".chapters li").forEach((li) => li.classList.toggle("current", ch && +li.dataset.t === ch.t));
    }
  }
  let raf = 0;
  function loop() { cancelAnimationFrame(raf); const step = () => { sync(); if (!audio.paused) raf = requestAnimationFrame(step); }; raf = requestAnimationFrame(step); }
  audio.addEventListener("seeked", sync);
  audio.addEventListener("timeupdate", () => audio.paused && sync());

  /* ---------- Sidebar ---------- */
  const S = M.summary;
  const talk = {};
  for (const [s, e, id] of M.turns) talk[id] = (talk[id] || 0) + (e - s);
  const totalTalk = Object.values(talk).reduce((a, b) => a + b, 0) || 1;
  const turnsCount = {};
  blocks.forEach((b) => (turnsCount[b.spk] = (turnsCount[b.spk] || 0) + 1));
  const urduSec = M.segments.filter((s) => s.lang === "ur").reduce((a, s) => a + (s.e - s.s), 0);
  const tabs = {
    summary: () => `
      <h3 class="section-title">Overview</h3>
      <div class="overview">${(S.overview || "").split(/\n\n+/).map((p) => `<p>${esc(p)}</p>`).join("")}</div>
      <div class="stats">
        <div class="stat"><b>${fmt(DUR, true)}</b><small>Duration</small></div>
        <div class="stat"><b>${nSpk}</b><small>Speakers</small></div>
        <div class="stat"><b>${wordCount.toLocaleString()}</b><small>Words spoken</small></div>
        <div class="stat"><b>${Math.round((urduSec / DUR) * 100)}%</b><small>Spoken in Urdu</small></div>
      </div>
      <h3 class="section-title">Key discussion points</h3>
      ${(S.topics || []).map((tp) => `<div class="topic"><h4><span>${esc(tp.title)}</span>${tsBtn(tp.t)}</h4>
        <ul>${tp.points.map(([txt, t]) => `<li><span>${esc(txt)}</span>${t != null ? tsBtn(t) : ""}</li>`).join("")}</ul></div>`).join("")}`,
    chapters: () => `<ul class="list chapters">${(S.chapters || []).map((ch, i) => `
      <li data-t="${ch.t}"><span class="num">${i + 1}</span><span><b>${esc(ch.title)}</b>${ch.desc ? `<br><small style="color:var(--muted)">${esc(ch.desc)}</small>` : ""}</span><span class="ct">${fmt(ch.t)}</span></li>`).join("")}</ul>`,
    actions: () => `
      <h3 class="section-title">Decisions</h3>
      ${(S.decisions || []).length ? S.decisions.map(([txt, t]) => `<div class="card-item"><div class="row"><span>✓</span><span>${esc(txt)}</span>${tsBtn(t)}</div></div>`).join("") : `<p class="empty">No formal decisions recorded.</p>`}
      <h3 class="section-title">Action items</h3>
      ${(S.actions || []).length ? S.actions.map((a) => `<div class="card-item"><div class="row"><span class="check"></span><span>${esc(a.text)}</span>${tsBtn(a.t)}</div>${a.owner ? `<div class="owner">Owner: ${esc(a.owner)}</div>` : ""}</div>`).join("") : `<p class="empty">No action items recorded.</p>`}
      <h3 class="section-title">Open questions</h3>
      ${(S.questions || []).length ? `<ul class="list">${S.questions.map(([txt, t]) => `<li><span>? ${esc(txt)}</span>${tsBtn(t)}</li>`).join("")}</ul>` : `<p class="empty">None.</p>`}`,
    speakers: () => Object.keys(M.speakers).sort((a, b) => (talk[b] || 0) - (talk[a] || 0)).map((id) => `
      <div class="spk-card"><div class="spk-head">${avatar(id)}<div><div class="name">${esc(spk(id).name)}</div>${spk(id).role ? `<div class="role">${esc(spk(id).role)}</div>` : ""}</div>
        <button class="ts" data-spk-solo="${esc(id)}" title="Show only this speaker">filter</button></div>
        <div class="bar"><i style="width:${((talk[id] || 0) / totalTalk) * 100}%;background:${spk(id).color}"></i></div>
        <div class="spk-meta"><span>${fmt(talk[id] || 0, true)} talk time · ${Math.round(((talk[id] || 0) / totalTalk) * 100)}%</span><span>${turnsCount[id] || 0} turns</span></div>
        ${(S.speakerNotes?.[id] || []).length ? `<ul>${S.speakerNotes[id].map((p) => `<li>${esc(p)}</li>`).join("")}</ul>` : ""}
      </div>`).join(""),
  };
  const body = $("#tab-body");
  const showTab = (name) => {
    $$(".tab").forEach((b) => b.classList.toggle("active", b.dataset.tab === name));
    body.innerHTML = tabs[name](); body.scrollTop = 0; curCh = undefined; sync();
  };
  $("#tabs").onclick = (e) => e.target.dataset.tab && showTab(e.target.dataset.tab);
  body.addEventListener("click", (e) => {
    const solo = e.target.closest("[data-spk-solo]");
    if (solo) { const id = solo.dataset.spkSolo; hidden.clear(); Object.keys(M.speakers).forEach((k) => k !== id && hidden.add(k)); applyFilter(); toast("Showing only " + spk(id).name); return; }
    const t = e.target.closest("[data-t]");
    if (t) seek(+t.dataset.t);
  });

  /* ---------- Speaker filter chips ---------- */
  const hidden = new Set();
  $("#chips").innerHTML = Object.keys(M.speakers).map((id) => `<button class="chip" data-id="${esc(id)}">${avatar(id, true)}${esc(spk(id).name)}</button>`).join("") +
    `<button class="chip" data-id="__all" style="padding-left:10px">Show all</button>`;
  function applyFilter() {
    $$(".chip").forEach((c) => c.classList.toggle("off", hidden.has(c.dataset.id)));
    blockEls.forEach((b) => b.classList.toggle("hidden", hidden.has(b.dataset.spk)));
  }
  $("#chips").onclick = (e) => {
    const c = e.target.closest(".chip"); if (!c) return;
    const id = c.dataset.id;
    if (id === "__all") hidden.clear(); else hidden.has(id) ? hidden.delete(id) : hidden.add(id);
    applyFilter();
  };

  /* ---------- Urdu display mode ---------- */
  $("#lang-mode").onclick = (e) => {
    const m = e.target.dataset.mode; if (!m) return;
    $$("#lang-mode button").forEach((b) => b.classList.toggle("on", b.dataset.mode === m));
    tr.className = "transcript mode-" + m;
  };

  /* ---------- Search ---------- */
  const norm = (s) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^\p{L}\p{N}\s']/gu, "");
  let hits = [], hitIdx = -1;
  const transEls = $$(".trans", tr);
  transEls.forEach((el) => (el._orig = el.innerHTML));
  function runSearch(q) {
    $$(".w.match", tr).forEach((el) => el.classList.remove("match", "focus"));
    transEls.forEach((el) => (el.innerHTML = el._orig));
    hits = []; hitIdx = -1;
    q = norm(q.trim());
    if (q.length < 2) { $("#search-nav").hidden = true; return; }
    const qt = q.split(/\s+/);
    // word-sequence match
    const toks = wordEls.map((el) => norm(el.textContent));
    for (let i = 0; i < toks.length; i++) {
      let ok = true;
      for (let j = 0; j < qt.length; j++) {
        const w = toks[i + j] || "";
        const last = j === qt.length - 1;
        if (!(qt.length === 1 ? w.includes(qt[0]) : last ? w.startsWith(qt[j]) : w === qt[j])) { ok = false; break; }
      }
      if (ok) { for (let j = 0; j < qt.length; j++) wordEls[i + j].classList.add("match"); hits.push(wordEls[i]); }
    }
    // translations
    const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
    transEls.forEach((el) => {
      const txt = el.textContent;
      if (re.test(norm(txt))) {
        el.innerHTML = el._orig.replace(new RegExp("(" + q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + ")", "gi"), "<mark>$1</mark>");
        $$("mark", el).forEach((m) => hits.push(m));
      }
    });
    hits.sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
    $("#search-nav").hidden = false;
    $("#hits").textContent = hits.length ? `0 / ${hits.length}` : "No matches";
    if (hits.length) goHit(0);
  }
  function goHit(i) {
    if (!hits.length) return;
    hits[hitIdx]?.classList.remove("focus");
    hitIdx = (i + hits.length) % hits.length;
    const el = hits[hitIdx];
    el.classList.add("focus");
    lastUserScroll = Date.now();
    el.scrollIntoView({ block: "center", behavior: "smooth" });
    $("#hits").textContent = `${hitIdx + 1} / ${hits.length}`;
  }
  let st; $("#q").addEventListener("input", (e) => { clearTimeout(st); st = setTimeout(() => runSearch(e.target.value), 180); });
  $("#q").addEventListener("keydown", (e) => { if (e.key === "Enter") goHit(hitIdx + (e.shiftKey ? -1 : 1)); if (e.key === "Escape") { e.target.value = ""; runSearch(""); e.target.blur(); } });
  $("#next-hit").onclick = () => goHit(hitIdx + 1);
  $("#prev-hit").onclick = () => goHit(hitIdx - 1);

  /* ---------- Keyboard ---------- */
  document.addEventListener("keydown", (e) => {
    if (e.target.matches("input, select, textarea")) return;
    const k = e.key;
    if (k === " ") { e.preventDefault(); audio.paused ? audio.play() : audio.pause(); }
    else if (k === "ArrowLeft") { e.preventDefault(); seek(audio.currentTime - 5, !audio.paused); }
    else if (k === "ArrowRight") { e.preventDefault(); seek(audio.currentTime + 5, !audio.paused); }
    else if (k === "j" || k === "J") seek(audio.currentTime - 10, !audio.paused);
    else if (k === "l" || k === "L") seek(audio.currentTime + 10, !audio.paused);
    else if (k === "/") { e.preventDefault(); $("#q").focus(); }
  });

  /* ---------- Downloads ---------- */
  const download = (name, text) => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["﻿" + text], { type: "text/plain;charset=utf-8" }));
    a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const segText = (s) => (s.w && s.w.length ? s.w.map((w) => w[2]).join(" ") : s.text);
  $("#dl-txt").onclick = () => download((M.fileStem || "transcript") + ".txt",
    `${M.title}\n${[M.date, M.location].filter(Boolean).join(" · ")}\n\n` +
    blocks.map((b) => `[${fmt(b.s, true)}] ${spk(b.spk).name}:\n` + b.segs.map((i) => {
      const s = M.segments[i];
      return s.lang !== "en" ? segText(s) + (s.tr ? `\n  (English: ${s.tr})` : "") : segText(s);
    }).join(" ")).join("\n\n"));
  const srtT = (t) => { const ms = Math.round(t * 1000); const h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, s = Math.floor(ms / 1000) % 60; return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")},${String(ms % 1000).padStart(3, "0")}`; };
  $("#dl-srt").onclick = () => download((M.fileStem || "transcript") + ".srt",
    M.segments.map((s, i) => `${i + 1}\n${srtT(s.s)} --> ${srtT(s.e)}\n${spk(s.spk).name}: ${s.lang !== "en" && s.tr ? s.tr : segText(s)}\n`).join("\n"));

  /* ---------- Init ---------- */
  showTab("summary");
  const m = location.hash.match(/t=(\d+)/);
  if (m) {
    const go = () => { audio.currentTime = +m[1]; followNow(); sync(); };
    audio.readyState >= 1 ? go() : audio.addEventListener("loadedmetadata", go, { once: true });
  }
  sync();
  drawWave(true);
})();
