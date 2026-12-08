/* Password gate: decrypts data.enc / audio.enc (AES-256-GCM, PBKDF2-SHA256) in the browser.
   If data.js is present (local unencrypted copy), the app starts directly. */
(() => {
  const startApp = () => {
    const s = document.createElement("script");
    s.src = "app.js";
    document.body.appendChild(s);
  };
  if (window.MEETING) { startApp(); return; }

  document.body.classList.add("locked");
  const gate = document.createElement("div");
  gate.className = "gate";
  gate.innerHTML = `
    <form class="gate-card" autocomplete="off">
      <div class="gate-icon">🔒</div>
      <h2>Private meeting transcript</h2>
      <p>Enter the password you were given to open the transcript and recording.</p>
      <input type="password" id="gate-pw" placeholder="Password" autofocus>
      <button type="submit" class="gate-btn">Unlock</button>
      <div class="gate-msg" id="gate-msg"></div>
    </form>`;
  document.body.prepend(gate);
  const msg = gate.querySelector("#gate-msg");
  const pw = gate.querySelector("#gate-pw");

  const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  async function deriveKey(password, meta) {
    const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey({ name: "PBKDF2", salt: b64(meta.salt), iterations: meta.iter, hash: "SHA-256" },
      base, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
  }
  async function fetchBytes(url, onProgress) {
    const r = await fetch(url);
    if (!r.ok) throw new Error("fetch " + url);
    const total = +r.headers.get("content-length") || 0;
    if (!r.body || !total || !onProgress) return new Uint8Array(await r.arrayBuffer());
    const reader = r.body.getReader(), buf = new Uint8Array(total);
    let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf.set(value, got); got += value.length;
      onProgress(got / total);
    }
    return buf.subarray(0, got);
  }
  const decrypt = (key, bytes) => crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes.subarray(0, 12) }, key, bytes.subarray(12));

  async function unlock(password) {
    const meta = await (await fetch("enc.json")).json();
    const key = await deriveKey(password, meta);
    let data;
    try {
      data = await decrypt(key, await fetchBytes("data.enc"));
    } catch (e) {
      if (String(e).includes("fetch")) throw e;
      return false;
    }
    window.MEETING = JSON.parse(new TextDecoder().decode(data));
    window.MEETING.audio = "";
    sessionStorage.setItem("pma-pw", password);
    gate.remove();
    document.body.classList.remove("locked");
    startApp();

    // audio in the background, with progress shown in the player
    const status = document.createElement("div");
    status.className = "audio-status";
    status.textContent = "Loading audio… 0%";
    document.querySelector(".controls")?.appendChild(status);
    const enc = await fetchBytes("audio.enc", (p) => (status.textContent = `Loading audio… ${Math.round(p * 100)}%`));
    status.textContent = "Decrypting audio…";
    const plain = await decrypt(key, enc);
    document.getElementById("audio").src = URL.createObjectURL(new Blob([plain], { type: "audio/mp4" }));
    status.remove();
    return true;
  }

  gate.querySelector("form").addEventListener("submit", async (e) => {
    e.preventDefault();
    msg.textContent = "Unlocking…";
    try {
      const ok = await unlock(pw.value);
      if (!ok) { msg.textContent = "Incorrect password."; pw.select(); }
    } catch (err) {
      msg.textContent = "Could not load the files. Please check your connection and try again.";
    }
  });

  const saved = sessionStorage.getItem("pma-pw");
  if (saved) unlock(saved).catch(() => {});
})();
