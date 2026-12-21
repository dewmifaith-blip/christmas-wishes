(() => {
  const $ = (id) => document.getElementById(id);
  const API = "/api/wishes";
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ---------- Sky: sparks drifting upward, like wishes rising ----------
  const sky = $("sky");
  const ctx = sky.getContext("2d");
  const COLORS = ["255,199,107", "255,154,176", "166,230,204", "143,124,255"];
  let W = 0;
  let H = 0;
  let sparks = [];

  const makeSpark = (y) => ({
    x: Math.random() * W,
    y: y === undefined ? H + Math.random() * 40 : y,
    r: 0.6 + Math.random() * 2,
    vy: 0.12 + Math.random() * 0.4,
    sway: Math.random() * Math.PI * 2,
    color: COLORS[Math.floor(Math.random() * COLORS.length)],
    a: 0.3 + Math.random() * 0.6,
  });

  function sizeSky() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;
    sky.width = W * dpr;
    sky.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const count = Math.min(90, Math.round((W * H) / 12000));
    sparks = Array.from({ length: count }, () => makeSpark(Math.random() * H));
  }

  function paintSky() {
    ctx.clearRect(0, 0, W, H);
    ctx.globalCompositeOperation = "lighter";
    for (const s of sparks) {
      s.sway += 0.01;
      s.x += Math.sin(s.sway) * 0.25;
      s.y -= s.vy;
      if (s.y < -8) Object.assign(s, makeSpark());
      ctx.fillStyle = `rgba(${s.color},${s.a})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = "source-over";
    if (!still) requestAnimationFrame(paintSky);
  }

  sizeSky();
  paintSky();
  window.addEventListener("resize", () => {
    sizeSky();
    if (still) paintSky();
  });

  // ---------- Music: a music-box loop of Jingle Bells (public-domain tune) ----------
  const musicBtn = $("music");
  const musicLabel = $("music-label");
  const BEAT = 0.42; // seconds per beat
  // [MIDI note, length in beats]
  const SONG = [
    [64, 1], [64, 1], [64, 2], [64, 1], [64, 1], [64, 2], [64, 1], [67, 1], [72, 1.5], [74, 0.5], [76, 4],
    [65, 1], [65, 1], [65, 1.5], [65, 0.5], [65, 1], [64, 1], [64, 1], [64, 0.5], [64, 0.5], [64, 1],
    [62, 1], [62, 1], [64, 1], [62, 2], [67, 2],
  ];
  const freq = (m) => 440 * Math.pow(2, (m - 69) / 12);

  function startMusic() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    const actx = new AC();
    if (actx.state === "suspended") actx.resume();
    const out = actx.createGain();
    out.gain.value = 0.2;
    out.connect(actx.destination);
    let timer = 0;
    let stopped = false;

    const note = (t, midi, beats) => {
      const dur = Math.max(beats * BEAT, 0.3) * 2.2;
      const g = actx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.7, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      g.connect(out);
      // A sine with two soft overtones sounds like a music box.
      for (const [mult, level] of [[1, 1], [2, 0.22], [3.01, 0.08]]) {
        const o = actx.createOscillator();
        o.type = "sine";
        o.frequency.value = freq(midi) * mult;
        const og = actx.createGain();
        og.gain.value = level;
        o.connect(og);
        og.connect(g);
        o.start(t);
        o.stop(t + dur + 0.05);
      }
    };

    const playLoop = (start) => {
      if (stopped) return;
      let t = start;
      for (const [midi, beats] of SONG) {
        note(t, midi, beats);
        t += beats * BEAT;
      }
      // Schedule the next pass shortly before this one ends.
      timer = setTimeout(() => playLoop(t), Math.max(0, (t - actx.currentTime - 0.6) * 1000));
    };

    playLoop(actx.currentTime + 0.15);
    return {
      stop() {
        stopped = true;
        clearTimeout(timer);
        actx.close();
      },
    };
  }

  let music = null;
  musicBtn.addEventListener("click", () => {
    if (music) {
      music.stop();
      music = null;
      musicBtn.setAttribute("aria-pressed", "false");
      musicLabel.textContent = "Play the music";
      return;
    }
    try {
      music = startMusic();
    } catch (_) {
      music = null;
    }
    if (!music) {
      musicLabel.textContent = "Music isn't available in this browser";
      musicBtn.disabled = true;
      return;
    }
    musicBtn.setAttribute("aria-pressed", "true");
    musicLabel.textContent = "Stop the music";
  });

  // ---------- Wishes ----------
  const form = $("wish-form");
  const nameEl = $("name");
  const textEl = $("text");
  const websiteEl = $("website");
  const postBtn = $("post");
  const formStatus = $("form-status");
  const wallStatus = $("wall-status");
  const wall = $("wall");
  const findEl = $("find");

  let wishes = [];
  let loaded = false;

  const setStatus = (el, msg, isErr) => {
    el.textContent = msg;
    el.classList.toggle("err", !!isErr);
  };

  // A stable number per name, so one person's wishes share a tag color and sway.
  const hash = (s) => {
    let h = 0;
    for (const c of s) h = (h * 31 + c.codePointAt(0)) >>> 0;
    return h;
  };

  const when = (ms) =>
    typeof ms === "number"
      ? new Date(ms).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })
      : "";

  function render() {
    wall.replaceChildren();
    if (!wishes.length) {
      if (loaded) {
        const p = document.createElement("p");
        p.className = "empty";
        p.textContent = "No wishes yet. Write the first one above, and sign it so people know who sent it.";
        wall.append(p);
      }
      return;
    }
    const q = findEl.value.trim().toLowerCase();
    const shown = wishes.filter((w) => !q || w.name.toLowerCase().includes(q));
    if (!shown.length) {
      const p = document.createElement("p");
      p.className = "empty";
      p.textContent = "No wishes from that name yet.";
      wall.append(p);
      return;
    }
    for (const w of shown) {
      const h = hash(w.name);
      const card = document.createElement("article");
      card.className = "wish";
      card.style.setProperty("--paper", `var(--p${h % 4})`);
      card.style.setProperty("--tilt", `${((h % 5) - 2) * 0.7}deg`);
      card.style.setProperty("--d", `${-((h >> 3) % 7) * 0.9}s`);

      const name = document.createElement("p");
      name.className = "wish-name";
      name.textContent = w.name;

      const text = document.createElement("p");
      text.className = "wish-text";
      text.textContent = w.text;

      const at = document.createElement("time");
      at.className = "wish-at";
      at.textContent = when(w.at);

      card.append(name, text, at);
      wall.append(card);
    }
  }

  async function load() {
    try {
      const res = await fetch(API, { headers: { accept: "application/json" }, cache: "no-store" });
      if (!res.ok) throw new Error(`status ${res.status}`);
      const data = await res.json();
      wishes = Array.isArray(data.wishes) ? data.wishes : [];
      loaded = true;
      setStatus(wallStatus, "");
      render();
    } catch (_) {
      setStatus(
        wallStatus,
        loaded
          ? "Couldn't refresh the wall. Showing the last wishes."
          : "Can't reach the wall right now. Try again in a moment.",
        true
      );
    }
  }

  // Remember the name on this device, for convenience.
  try {
    nameEl.value = localStorage.getItem("wish-name") || "";
  } catch (_) {}
  nameEl.addEventListener("input", () => {
    try {
      localStorage.setItem("wish-name", nameEl.value.trim());
    } catch (_) {}
  });

  findEl.addEventListener("input", render);

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = nameEl.value.trim();
    const text = textEl.value.trim();
    if (!name) {
      setStatus(formStatus, "Add your name so people know who sent it.", true);
      nameEl.focus();
      return;
    }
    if (!text) {
      setStatus(formStatus, "Write a wish first.", true);
      textEl.focus();
      return;
    }
    postBtn.disabled = true;
    setStatus(formStatus, "Hanging your wish…");
    try {
      const res = await fetch(API, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name, text, website: websiteEl.value }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Couldn't save. Try again.");
      textEl.value = "";
      setStatus(formStatus, "Your wish is on the wall.");
      await load();
    } catch (err) {
      setStatus(formStatus, err.message || "Couldn't save. Try again.", true);
    } finally {
      postBtn.disabled = false;
    }
  });

  setStatus(wallStatus, "Loading wishes…");
  load();
  setInterval(() => {
    if (!document.hidden) load();
  }, 30000);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) load();
  });
})();
