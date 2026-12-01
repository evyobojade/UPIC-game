/* U-pic — Map Pieces collection (code name: wallet), grey-to-colour map reveal, and win celebrations.
   Builds on script.js through window.UPic and the upic:* events it fires. */
(() => {
  "use strict";
  const api = window.UPic;
  if (!api) { console.warn("U-pic wallet: script.js API not found."); return; }

  // v2 "Campus Adventure": missions.js drives the map. Set by index.html before the scripts load.
  const MISSION = Boolean(window.UPIC_MISSIONS);
  const MAP_ASPECT = 1094 / 768;          // displayed map proportions (matches style.css)
  const CARD_ASPECT = 4 / 3;              // wallet card picture proportions
  const walletKey = "u-pic-wallet-v1";
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const total = api.buildings.length;
  // Map Pieces collection (Evidence's idea): set to false to hide the collection button, menu item and screen.
  const SHOW_COLLECTION = true;

  let collected = {};                      // building id -> ISO date collected
  try { collected = JSON.parse(localStorage.getItem(walletKey) || "{}") || {}; } catch (e) { collected = {}; }
  const saveWallet = () => { try { localStorage.setItem(walletKey, JSON.stringify(collected)); } catch (e) { /* session only */ } };

  let pendingReveal = null;                // building waiting for its colour bloom
  let revealProgress = {};                 // id -> 0..1 while blooming

  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  };

  /* ---------- Map geometry ---------- */
  const centre = b => ({ x: b.left + b.width / 2, y: b.top + b.height / 2 });

  function pieceStyle(b) {
    // A crop of the campus art around the building, at the card's aspect ratio.
    const c = centre(b);
    let cw = Math.max(b.width * 1.55, b.height * 1.55 * CARD_ASPECT / MAP_ASPECT);
    let ch = cw * MAP_ASPECT / CARD_ASPECT;
    cw = Math.min(cw, 100); ch = Math.min(ch, 100);
    const x0 = Math.min(Math.max(c.x - cw / 2, 0), 100 - cw);
    const y0 = Math.min(Math.max(c.y - ch / 2, 0), 100 - ch);
    const px = cw >= 100 ? 0 : (x0 / (100 - cw)) * 100;
    const py = ch >= 100 ? 0 : (y0 / (100 - ch)) * 100;
    return `background-size:${(10000 / cw).toFixed(2)}% ${(10000 / ch).toFixed(2)}%;background-position:${px.toFixed(2)}% ${py.toFixed(2)}%`;
  }

  function colourMask(scaleFor = () => 1) {
    const unlocked = api.buildings.filter(b => api.isUnlocked(b.level));
    if (unlocked.length === total && !Object.keys(revealProgress).length) return "none";
    if (!unlocked.length) return "linear-gradient(transparent, transparent)";
    return unlocked.map(b => {
      const s = scaleFor(b);
      if (s <= 0) return null;
      const c = centre(b);
      const rx = (b.width * 0.95 * s).toFixed(2), ry = (b.height * 1.05 * s).toFixed(2);
      return `radial-gradient(${rx}% ${ry}% at ${c.x}% ${c.y}%, #000 0 58%, rgb(0 0 0 / 55%) 78%, transparent 100%)`;
    }).filter(Boolean).join(",") || "linear-gradient(transparent, transparent)";
  }

  function applyMask(layer, mask) {
    if (!layer) return;
    layer.style.webkitMaskImage = mask;
    layer.style.maskImage = mask;
  }

  /* ---------- Grey map with colour layer ---------- */
  const campusMap = document.getElementById("campus-map");
  const baseArt = campusMap && campusMap.querySelector(".campus-map-art");
  let colourArt = null;
  if (baseArt) {
    campusMap.classList.add("is-grey");
    colourArt = baseArt.cloneNode();
    colourArt.classList.add("campus-map-colour");
    colourArt.alt = "";
    colourArt.setAttribute("aria-hidden", "true");
    baseArt.after(colourArt);
  }

  function renderMapColour() {
    const scale = b => (b.id in revealProgress ? revealProgress[b.id] : 1);
    applyMask(colourArt, colourMask(scale));
    applyMask(miniColour, colourMask());
    campusMap && campusMap.classList.toggle("is-complete", api.unlockedCount() === total && !Object.keys(revealProgress).length);
  }

  function mapIsVisible() {
    const game = document.getElementById("game-page");
    const map = document.getElementById("map-page");
    const anyModal = document.querySelector(".win-modal.open, .building-modal.open, .wallet-modal.open");
    return map && map.classList.contains("active") && !(game && game.classList.contains("active")) && !anyModal;
  }

  function runPendingReveal() {
    if (!pendingReveal || !mapIsVisible()) return;
    const b = pendingReveal;
    pendingReveal = null;
    flyCardToWallet(b, () => bloom(b));
  }

  function bloom(b) {
    const finish = () => {
      delete revealProgress[b.id];
      renderMapColour();
      if (api.unlockedCount() === total) {
        // Final checkpoint first, then the campus-complete celebration.
        if (checkpointOwed()) setTimeout(() => openTopTrivia(campusComplete), 450);
        else campusComplete();
      } else afterReveal(b);
    };
    if (reduceMotion) { finish(); return; }
    playSparkle();
    const hotspot = [...document.querySelectorAll(".map-hotspot")][api.buildings.indexOf(b)];
    if (hotspot) {
      hotspot.classList.remove("just-unlocked");
      void hotspot.offsetWidth;
      hotspot.classList.add("just-unlocked");
    }
    const start = performance.now(), duration = 1300;
    const step = now => {
      const t = Math.min(1, (now - start) / duration);
      revealProgress[b.id] = 1 - Math.pow(1 - t, 3);  // ease-out
      renderMapColour();
      if (t < 1) requestAnimationFrame(step); else finish();
    };
    revealProgress[b.id] = 0;
    requestAnimationFrame(step);
  }

  /* ---------- Sound ---------- */
  function tone(ctx, freq, at, dur, type = "triangle", vol = 0.13) {
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, at);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(vol, at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    osc.connect(gain); gain.connect(ctx.destination);
    osc.start(at); osc.stop(at + dur + 0.05);
  }
  function withAudio(fn) {
    if (!api.effectsOn()) return;
    const ctx = api.audio();
    if (!ctx) return;
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    fn(ctx, ctx.currentTime + 0.03);
  }
  const playFanfare = (big = false) => withAudio((ctx, t) => {
    const notes = big ? [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5, 1318.5] : [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => tone(ctx, f, t + i * 0.11, i === notes.length - 1 ? 0.7 : 0.18));
    tone(ctx, 261.63, t, 0.5 + notes.length * 0.11, "sine", 0.07);           // warm bass under the run
    [1568, 2093, 2637].forEach((f, i) => tone(ctx, f, t + notes.length * 0.11 + i * 0.07, 0.25, "sine", 0.05));
  });
  const playSparkle = () => withAudio((ctx, t) => {
    [1318.5, 1567.98, 2093, 2637].forEach((f, i) => tone(ctx, f, t + i * 0.06, 0.35, "sine", 0.05));
  });
  const playCardIn = () => withAudio((ctx, t) => {
    tone(ctx, 988, t, 0.09, "square", 0.04);
    tone(ctx, 1318.5, t + 0.08, 0.22, "triangle", 0.1);
  });
  const playFlip = () => withAudio((ctx, t) => tone(ctx, 740, t, 0.08, "triangle", 0.06));

  /* ---------- Confetti ---------- */
  function confetti(amount = 140) {
    if (reduceMotion) return;
    const canvas = el("canvas", "upic-confetti");
    document.body.appendChild(canvas);
    const ctx = canvas.getContext("2d");
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = window.innerWidth, H = window.innerHeight;
    canvas.width = W * dpr; canvas.height = H * dpr;
    ctx.scale(dpr, dpr);
    const colours = ["#ffc629", "#123d70", "#2584df", "#2a9464", "#ff7a59", "#ffffff"];
    const parts = Array.from({ length: amount }, (_, i) => {
      const fromLeft = i % 2 === 0;
      return {
        x: fromLeft ? -10 : W + 10, y: H * (0.55 + Math.random() * 0.25),
        vx: (fromLeft ? 1 : -1) * (5 + Math.random() * 9), vy: -(10 + Math.random() * 11),
        w: 6 + Math.random() * 7, h: 9 + Math.random() * 9,
        rot: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.35,
        c: colours[i % colours.length], round: Math.random() < 0.25
      };
    });
    const start = performance.now();
    const frame = now => {
      const age = now - start;
      ctx.clearRect(0, 0, W, H);
      ctx.globalAlpha = Math.max(0, 1 - Math.max(0, age - 2200) / 800);
      parts.forEach(p => {
        p.vy += 0.32; p.vx *= 0.985; p.x += p.vx; p.y += p.vy; p.rot += p.vr;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillStyle = p.c;
        if (p.round) { ctx.beginPath(); ctx.arc(0, 0, p.w / 2, 0, Math.PI * 2); ctx.fill(); }
        else ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.rot * 2)) + 2);
        ctx.restore();
      });
      if (age < 3000) requestAnimationFrame(frame); else canvas.remove();
    };
    requestAnimationFrame(frame);
  }

  /* ---------- Wallet card ---------- */
  function formatDate(iso) {
    if (!iso) return SHOW_COLLECTION ? "Collected" : "Unlocked";
    try { return (SHOW_COLLECTION ? "Collected " : "Unlocked ") + new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" }); }
    catch (e) { return SHOW_COLLECTION ? "Collected" : "Unlocked"; }
  }

  function makeCard(b, { big = false } = {}) {
    const owned = api.isUnlocked(b.level);
    const card = el(owned ? "button" : "div", `wallet-card${owned ? " owned" : " missing"}${big ? " big" : ""}`);
    if (owned) {
      card.type = "button";
      card.setAttribute("aria-label", `${b.name}, map piece ${b.level} of ${total}. Open building information.`);
    } else {
      card.setAttribute("aria-label", `Map piece ${b.level} of ${total}, not collected yet.`);
    }
    const art = el("div", "wallet-card-art");
    // Locked Passport cards stay as grey map fragments. Once a puzzle is solved,
    // show the matching real UVic building photo rather than the map fragment.
    art.setAttribute("style", pieceStyle(b));
    if (owned && b.photo && b.photo.image) {
      const image = el("img", "wallet-building-photo");
      image.referrerPolicy = "no-referrer"; // some photo hosts refuse requests from other sites
      image.src = b.photo.image;
      image.alt = `Exterior of ${b.name}`;
      image.loading = big ? "eager" : "lazy";
      image.addEventListener("error", () => {
        // Keep the original campus-map art visible if a third-party photo fails.
        image.remove();
        art.classList.remove("has-building-photo");
      }, { once: true });
      art.classList.add("has-building-photo");
      art.appendChild(image);
    }
    if (!owned) art.appendChild(el("span", "wallet-card-question", "?"));
    const badge = el("span", "wallet-card-badge", owned ? b.icon : "🔒");
    badge.setAttribute("aria-hidden", "true");
    const body = el("div", "wallet-card-body");
    body.appendChild(el("span", "wallet-card-level", SHOW_COLLECTION ? `Stamp ${b.level} / ${total}` : `Level ${b.level} · Unlocked`));
    body.appendChild(el("strong", "wallet-card-name", owned ? b.name : "Not found yet"));
    body.appendChild(el("span", "wallet-card-date", owned ? formatDate(collected[b.id]) : MISSION ? `Mission ${b.level}: find it on the map` : `Solve Level ${b.level} to collect`));
    card.append(art, badge, body);
    if (owned) {
      card.appendChild(el("span", "wallet-card-stamp", "UVic ✓"));
      if (MISSION && window.UPicMissions && !big) body.appendChild(el("p", "wallet-card-fact", window.UPicMissions.fact(b.id)));
      if (window.UPicDiscovery && window.UPicDiscovery.isDiscovered(b.id)) card.appendChild(el("span", "wallet-card-found", "📍 Found on map"));
      card.addEventListener("click", () => {
        playFlip();
        closeWallet();
        api.openBuilding(b);
      });
    }
    return card;
  }

  /* ---------- Wallet launcher + modal ---------- */
  const dock = document.querySelector(".exploration-dock");
  const launcher = el("button", "wallet-launcher");
  launcher.type = "button";
  launcher.id = "wallet-open";
  launcher.innerHTML = `📘<span class="wallet-label"> Passport</span> <span id="wallet-count">0/${total}</span>`;
  launcher.setAttribute("aria-label", "Open your Campus Passport");
  // Top bar HUD: progress counters + wallet, so nothing sits on top of the campus map.
  const topbar = document.querySelector(".topbar");
  const hud = el("div", "map-hud");
  hud.setAttribute("aria-label", "Campus progress");
  // Playtest fix: the old "buildings" pill repeated the Passport count and "hints found" counted
  // discovery challenges that no longer run (stuck at 0/8). Now: Passport · Trivia · Hints · Coins.
  const statHints = el("span", "map-hud-stat hint-stat");
  statHints.title = "Hints you can use in puzzles. Earn more from trivia checkpoints.";

  /* ---------- Trivia about the building you just unlocked (playtest fix) ----------
     Players said trivia felt random and out of place. Now each unlocked building has one question,
     answerable from its Building information, worth +1 hint. The top-bar button pulses when one is waiting. */
  const triviaDoneKey = "u-pic-building-trivia-done-v1";
  const lastUnlockedKey = "u-pic-last-unlocked-v1";
  const readList = key => { try { const v = JSON.parse(localStorage.getItem(key) || "[]"); return Array.isArray(v) ? v : []; } catch (e) { return []; } };
  let triviaDone = readList(triviaDoneKey);
  let lastUnlocked = null;
  try { lastUnlocked = localStorage.getItem(lastUnlockedKey); } catch (e) { lastUnlocked = null; }
  const saveTriviaDone = () => { try { localStorage.setItem(triviaDoneKey, JSON.stringify(triviaDone)); } catch (e) { /* session only */ } };
  const pendingTrivia = () => {
    const waiting = api.buildings.filter(b => api.isUnlocked(b.level) && api.trivia[b.id] && !triviaDone.includes(b.id));
    return waiting.find(b => b.id === lastUnlocked) || waiting[0] || null;
  };
  // Trivia checkpoint every 2 levels (playtest: you could finish all 8 levels without ever doing trivia).
  // After levels 2, 4, 6 and 8 the questions for the buildings you just unlocked open automatically,
  // and the next level waits until they're answered.
  const CHECKPOINT_EVERY = MISSION ? 1 : 2; // mission mode: one debrief question per building
  const unlockedWithTrivia = () => api.buildings.filter(b => api.isUnlocked(b.level) && api.trivia[b.id]);
  const checkpointOwed = () => {
    const unlocked = unlockedWithTrivia();
    const required = Math.floor(unlocked.length / CHECKPOINT_EVERY) * CHECKPOINT_EVERY;
    const answered = unlocked.filter(b => triviaDone.includes(b.id)).length;
    return Math.max(0, required - answered);
  };
  const levelsToCheckpoint = () => CHECKPOINT_EVERY - (api.unlockedCount() % CHECKPOINT_EVERY);
  const shortName = b => b.name.replace(/ (Building|Library|Centre)$/, "").replace("Engineering & Computer Science", "ECS");
  const triviaBtn = el("button", "wallet-launcher trivia-launcher");
  triviaBtn.type = "button";
  function renderTriviaBtn() {
    const owed = checkpointOwed();
    const allDone = api.unlockedCount() >= api.buildings.length && !pendingTrivia();
    triviaBtn.classList.toggle("trivia-ready", owed > 0);
    if (owed) {
      triviaBtn.innerHTML = `🧠<span class="wallet-label"> Trivia checkpoint</span> <span class="trivia-count">${owed} to answer</span>`;
      triviaBtn.setAttribute("aria-label", `Trivia checkpoint: answer ${owed} question${owed === 1 ? "" : "s"} to keep playing`);
    } else if (allDone) {
      triviaBtn.innerHTML = `🧠<span class="wallet-label"> Trivia</span> <span class="trivia-count">all done</span>`;
      triviaBtn.setAttribute("aria-label", "Campus trivia: all questions answered");
    } else {
      const n = levelsToCheckpoint();
      triviaBtn.innerHTML = `🧠<span class="wallet-label"> Trivia in</span> <span class="trivia-count">${n} level${n === 1 ? "" : "s"}</span>`;
      triviaBtn.setAttribute("aria-label", `Next trivia checkpoint in ${n} level${n === 1 ? "" : "s"}`);
    }
  }
  renderTriviaBtn();

  function openTopTrivia(afterDone) {
    const say = (cls, text) => api.activityText("p", cls, text);
    const owed = checkpointOwed();
    const b = owed ? pendingTrivia() : null;
    if (!b) {
      const n = levelsToCheckpoint();
      api.openActivityModal("Campus trivia", api.unlockedCount() >= api.buildings.length ? "All caught up" : "Next checkpoint soon",
        say("activity-intro", api.unlockedCount() >= api.buildings.length
          ? "You've answered the trivia for every building. Nice work!"
          : `Trivia checkpoints happen every ${CHECKPOINT_EVERY} levels. Solve ${n} more level${n === 1 ? "" : "s"} and the questions for those buildings will pop up. Each correct answer earns 💡 +1 hint and 🪙 5 coins.`));
      return;
    }
    const questionNo = CHECKPOINT_EVERY - owed + 1;
    const q = api.trivia[b.id];
    const content = document.createElement("div");
    content.className = "trivia-modal-content";
    content.append(say("activity-intro", MISSION
      ? `🐰 Pip: "You're inside ${b.name}! Before I hand over the guide page, take a guess. Your mission story is a big clue." Correct answers earn 💡 +1 hint and 🪙 5 coins.`
      : `Question ${Math.min(questionNo, CHECKPOINT_EVERY)} of ${CHECKPOINT_EVERY}: you unlocked ${b.name}. Answer to keep playing and earn 💡 +1 hint and 🪙 5 coins. Tip: the answer is in its Building information.`));
    content.append(say("trivia-question", q.question));
    const choices = document.createElement("div");
    choices.className = "trivia-choices";
    const feedback = say("trivia-feedback", "");
    // Show the options in random order (the answer is not always first).
    const order = q.choices.map((c, i) => i).sort(() => Math.random() - 0.5);
    order.forEach(index => {
      const button = api.activityText("button", "trivia-choice", q.choices[index]);
      button.type = "button";
      button.addEventListener("click", () => {
        if (index !== q.answer) {
          feedback.textContent = MISSION
            ? `Not quite: that one belongs to a different building. Think about why you came here, and try again.`
            : "Not quite. Even fourth-years mix these up! Try again, or peek at the building info.";
          button.disabled = true;
          feedback.className = "trivia-feedback try-again";
          return;
        }
        choices.querySelectorAll("button").forEach(option => { option.disabled = true; });
        feedback.className = "trivia-feedback correct";
        triviaDone.push(b.id); saveTriviaDone();
        document.dispatchEvent(new CustomEvent("upic:trivia-correct", { detail: { building: b } }));
        // Trivia can push hints past the usual 3 (up to 5), so it stays worth doing (playtest: hints felt pointless).
        if (api.addHint(5)) {
          playSparkle();
          feedback.textContent = `Correct! +1 bonus hint (you now have ${api.hintCount()}). ${q.fact}`;
        } else {
          feedback.textContent = `Correct! You already have the maximum of 5 hints. ${q.fact}`;
        }
        renderTriviaBtn();
        renderHints();
        const more = checkpointOwed() > 0;
        const go = api.activityText("button", "button gold trivia-continue", more ? "Next question →" : MISSION ? "🎯 On to the next mission" : "✅ Checkpoint done, keep playing");
        go.type = "button";
        go.addEventListener("click", () => {
          if (more) { openTopTrivia(afterDone); return; }
          const close = document.getElementById("activity-modal-close");
          if (close) close.click();
          if (typeof afterDone === "function") afterDone();
        });
        content.append(go);
        go.focus();
      });
      choices.append(button);
    });
    const peek = api.activityText("button", "trivia-peek", "📖 Read the building info first");
    peek.type = "button";
    peek.addEventListener("click", () => {
      const close = document.getElementById("activity-modal-close");
      if (close) close.click();
      api.openBuilding(b);
    });
    content.append(choices, feedback, peek);
    api.openActivityModal(MISSION ? "🎓 Mission debrief" : "🧠 Trivia checkpoint", b.name, content);
  }
  triviaBtn.addEventListener("click", () => { stopTip(); openTopTrivia(); });
  // Gate used by startLevel in script.js: true = a checkpoint is due, so show it instead of the level.
  api.gate = building => {
    if (!checkpointOwed()) return false;
    stopTip();
    const win = document.getElementById("win-modal");
    if (win && win.classList.contains("open")) api.closeModal(win);
    openTopTrivia(() => api.startLevel(building.level));
    return true;
  };
  launcher.title = "Your Campus Passport: one stamp per building you unlock";
  if (SHOW_COLLECTION) hud.append(launcher);
  hud.append(triviaBtn, statHints);
  if (MISSION) triviaBtn.hidden = true;
  if (topbar) topbar.appendChild(hud);
  else if (campusMap) campusMap.appendChild(launcher);
  function renderHints() {
    const n = api.hintCount();
    statHints.innerHTML = `💡 <b>${n}</b><span class="map-hud-label"> hint${n === 1 ? "" : "s"} to use</span>`;
  }
  const hintNode = document.getElementById("hint-count");
  if (hintNode) new MutationObserver(renderHints).observe(hintNode, { childList: true, characterData: true, subtree: true });
  renderHints();

  const menuPanel = document.getElementById("menu-panel");
  if (menuPanel && SHOW_COLLECTION) {
    const item = el("button", null, "Campus Passport");
    item.type = "button";
    item.setAttribute("role", "menuitem");
    item.addEventListener("click", () => { api.closeMenu(); openWallet(); });
    menuPanel.insertBefore(item, menuPanel.children[1] || null);
  }

  const modal = el("div", "wallet-modal");
  modal.id = "wallet-modal";
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-modal", "true");
  modal.setAttribute("aria-labelledby", "wallet-title");
  modal.setAttribute("aria-hidden", "true");
  modal.innerHTML = `
    <div class="wallet-sheet">
      <button class="modal-close wallet-close" type="button" aria-label="Close Campus Passport">×</button>
      <header class="wallet-head">
        <div>
          <p class="eyebrow">Your collection</p>
          <h2 id="wallet-title">Campus Passport</h2>
          <p class="wallet-sub" id="wallet-sub"></p>
        </div>
        <div class="wallet-mini" aria-hidden="true">
          <img class="wallet-mini-grey" alt="" src="${baseArt ? baseArt.getAttribute("src") : ""}">
          <img class="wallet-mini-colour" alt="" src="${baseArt ? baseArt.getAttribute("src") : ""}">
        </div>
      </header>
      <div class="wallet-meter" role="progressbar" aria-label="Map pieces collected" aria-valuemin="0" aria-valuemax="${total}">
        <span class="wallet-meter-fill"></span>
      </div>
      <div class="wallet-grid" id="wallet-grid"></div>
    </div>`;
  document.body.appendChild(modal);
  const miniColour = modal.querySelector(".wallet-mini-colour");

  function renderWallet() {
    const count = api.unlockedCount();
    const countEl = document.getElementById("wallet-count");
    if (countEl) countEl.textContent = `${count}/${total}`;
    const grid = document.getElementById("wallet-grid");
    grid.replaceChildren(...api.buildings.map(b => makeCard(b)));
    document.getElementById("wallet-sub").textContent = count === total
      ? "Every stamp collected. Your whole campus is in colour!"
      : `${count} of ${total} stamps collected. Solve a building to stamp it; find it on the map to earn 📍.`;
    const meter = modal.querySelector(".wallet-meter");
    meter.setAttribute("aria-valuenow", String(count));
    modal.querySelector(".wallet-meter-fill").style.width = `${(count / total) * 100}%`;
    renderMapColour();
  }

  function openWallet() {
    renderWallet();
    modal.classList.add("open");
    modal.setAttribute("aria-hidden", "false");
    playFlip();
    modal.querySelector(".wallet-close").focus();
  }
  function closeWallet() {
    if (!modal.classList.contains("open")) return;
    modal.classList.remove("open");
    modal.setAttribute("aria-hidden", "true");
    setTimeout(runPendingReveal, 50);
  }
  launcher.addEventListener("click", openWallet);
  modal.querySelector(".wallet-close").addEventListener("click", closeWallet);
  modal.addEventListener("click", e => { if (e.target === modal) closeWallet(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape") closeWallet(); });

  /* ---------- Win modal: show the new card ---------- */
  const winModal = document.getElementById("win-modal");
  const winCard = winModal && winModal.querySelector(".modal-card");
  let rewardSlot = null, openWalletBtn = null;
  if (winCard) {
    winCard.classList.add("has-reward");
    const icon = winCard.querySelector(".modal-icon");
    if (icon) icon.hidden = true;
    rewardSlot = el("div", "wallet-reward");
    const title = winCard.querySelector("#win-title");
    winCard.insertBefore(rewardSlot, title);
    const note = el("p", "wallet-reward-note", "");
    note.id = "wallet-reward-note";
    title.after(note);
    openWalletBtn = el("button", "button secondary wallet-win-open", "📘 Open my Campus Passport");
    openWalletBtn.type = "button";
    if (SHOW_COLLECTION) winCard.querySelector(".win-actions").appendChild(openWalletBtn);
    openWalletBtn.addEventListener("click", () => {
      api.closeModal(winModal);
      api.showPage("map");
      openWallet();
    });
    // When the win popup closes, play the map reveal as soon as the map is in view.
    new MutationObserver(() => {
      if (!winModal.classList.contains("open")) setTimeout(runPendingReveal, 80);
    }).observe(winModal, { attributes: true, attributeFilter: ["class"] });
  }

  function flyCardToWallet(b, done) {
    const target = launcher.getBoundingClientRect();
    if (reduceMotion || !SHOW_COLLECTION || !target.width) { bumpLauncher(); done(); return; }
    const flyer = makeCard(b);
    flyer.classList.add("wallet-flyer");
    flyer.removeAttribute("aria-label");
    flyer.setAttribute("aria-hidden", "true");
    document.body.appendChild(flyer);
    const fr = flyer.getBoundingClientRect();
    const sx = window.innerWidth / 2 - fr.width / 2, sy = window.innerHeight / 2 - fr.height / 2;
    const tx = target.left + target.width / 2 - fr.width / 2, ty = target.top + target.height / 2 - fr.height / 2;
    const anim = flyer.animate([
      { transform: `translate(${sx}px, ${sy}px) scale(1) rotate(0deg)`, opacity: 1 },
      { transform: `translate(${(sx + tx) / 2}px, ${Math.min(sy, ty) - 60}px) scale(.7) rotate(-8deg)`, opacity: 1, offset: 0.55 },
      { transform: `translate(${tx}px, ${ty}px) scale(.12) rotate(4deg)`, opacity: 0.3 }
    ], { duration: 850, easing: "cubic-bezier(.45,.05,.3,1)", fill: "forwards" });
    anim.onfinish = () => { flyer.remove(); bumpLauncher(); playCardIn(); done(); };
  }

  function bumpLauncher() {
    launcher.classList.remove("bump");
    void launcher.offsetWidth;
    launcher.classList.add("bump");
    const countEl = document.getElementById("wallet-count");
    if (countEl) countEl.textContent = `${api.unlockedCount()}/${total}`;
  }

  function campusComplete() {
    confetti(220);
    playFanfare(true);
    if (campusMap) {
      campusMap.classList.add("is-complete");
      const banner = el("div", "campus-complete-banner", "🎓 Campus complete! Every building is back in colour.");
      campusMap.appendChild(banner);
      setTimeout(() => banner.remove(), 4200);
    }
  }

  /* ---------- After a building colours in: guide to the next level, first-time map tour ---------- */
  const tourKey = "u-pic-map-tour-seen-v1";
  let tourSeen = false;
  try { tourSeen = localStorage.getItem(tourKey) === "1"; } catch (e) { tourSeen = false; }
  let tip = null;
  function stopTip() { if (tip) { tip.cleanup(); tip = null; } }
  function showTip(target, text, step, steps, onNext) {
    stopTip();
    if (!target) { onNext(); return; }
    const box = el("div", "upic-tip");
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-live", "polite");
    box.innerHTML = `<p class="upic-tip-step">Tip ${step} of ${steps}</p><p class="upic-tip-text"></p><div class="upic-tip-actions"><button type="button" class="upic-tip-skip">Skip tour</button><button type="button" class="upic-tip-next">${step === steps ? "Got it" : "Next"}</button></div>`;
    box.querySelector(".upic-tip-text").textContent = text;
    document.body.appendChild(box);
    target.classList.add("upic-tip-target");
    const place = () => {
      const r = target.getBoundingClientRect(), bw = box.offsetWidth, bh = box.offsetHeight;
      let top = r.bottom + 12, left = r.left + r.width / 2 - bw / 2;
      if (top + bh > window.innerHeight - 8) top = r.top - bh - 12;
      left = Math.max(8, Math.min(left, window.innerWidth - bw - 8));
      box.style.top = `${Math.max(8, top)}px`; box.style.left = `${left}px`;
    };
    place();
    window.addEventListener("resize", place);
    tip = { cleanup: () => { window.removeEventListener("resize", place); target.classList.remove("upic-tip-target"); box.remove(); } };
    box.querySelector(".upic-tip-next").addEventListener("click", () => { stopTip(); onNext(); });
    box.querySelector(".upic-tip-skip").addEventListener("click", () => { stopTip(); endTour(); });
    box.querySelector(".upic-tip-next").focus();
  }
  function endTour() { tourSeen = true; try { localStorage.setItem(tourKey, "1"); } catch (e) { /* ignore */ } }
  const spotFor = b => document.querySelectorAll(".map-hotspot")[api.buildings.indexOf(b)];

  function afterReveal(b) {
    const next = api.nextUnsolved(b.level);
    const guide = MISSION
      ? () => { if (window.UPicMissions) window.UPicMissions.show(); }
      : () => { if (next && mapIsVisible()) api.travelTo(next); };
    if (MISSION) { endTour(); if (checkpointOwed()) { setTimeout(() => openTopTrivia(guide), 450); } else guide(); return; }
    // Every 2 levels: the trivia checkpoint pops up on its own once the building has bloomed.
    if (checkpointOwed() && mapIsVisible()) { setTimeout(() => openTopTrivia(guide), 450); return; }
    if (tourSeen || !mapIsVisible()) { setTimeout(guide, 350); return; }
    // First time back on the map: a three-step tour of what the map is for (playtest fix).
    showTip(spotFor(b), `${b.name} is back in colour! Tap any unlocked building to read its information, which also holds your trivia answers.`, 1, 3, () =>
      showTip(triviaBtn, `Each building you unlock comes with one trivia question. Answer it to earn 💡 +1 hint for harder puzzles.`, 2, 3, () => {
        guide();
        setTimeout(() => showTip(next ? spotFor(next) : launcher, next
          ? `Levels go clockwise around campus. Your guide is walking to Level ${next.level}, ${next.name}. Press Play when you're ready.`
          : "You've unlocked every building!", 3, 3, endTour), 900);
      }));
  }

  /* ---------- Events from script.js ---------- */
  document.addEventListener("upic:unlock", e => {
    const b = e.detail.building;
    lastUnlocked = b.id;
    try { localStorage.setItem(lastUnlockedKey, b.id); } catch (err) { /* ignore */ }
    setTimeout(() => {
      renderTriviaBtn();
      if (MISSION) {
        const nb = document.getElementById("win-next-button"), mb = document.getElementById("win-map-button");
        if (nb) nb.hidden = true;
        if (mb) { mb.textContent = "🗺️ Back to campus for your debrief"; mb.classList.add("gold"); }
        return;
      }
      // First solve: steer players to the map once, so they see what it offers (playtest: players never opened it).
      if (!tourSeen) {
        const nb = document.getElementById("win-next-button"), mb = document.getElementById("win-map-button");
        if (nb) nb.hidden = true;
        if (mb) { mb.textContent = "🗺️ See your campus map"; mb.classList.add("gold"); }
      } else {
        const mb = document.getElementById("win-map-button");
        if (mb) { mb.textContent = "View in map"; mb.classList.remove("gold"); }
      }
      // Checkpoint due: tell the player before they press Next (the gate then shows the questions).
      const nb = document.getElementById("win-next-button");
      if (checkpointOwed() && nb && !nb.hidden) nb.textContent = "🧠 Trivia checkpoint, then next level";
    }, 0);
    if (!collected[b.id]) { collected[b.id] = new Date().toISOString(); saveWallet(); }
    revealProgress[b.id] = 0;                          // keep it grey until the bloom plays
    pendingReveal = b;
    renderMapColour();
    if (rewardSlot) {
      const card = makeCard(b, { big: true });
      card.classList.add("dealing");
      card.disabled = true;
      rewardSlot.replaceChildren(card);
      const remaining = total - api.unlockedCount();
      document.getElementById("wallet-reward-note").textContent = SHOW_COLLECTION
        ? (remaining ? `Look at you! One less building to get lost in. Stamp added to your Campus Passport, ${remaining} to go.` : "Every stamp collected! You officially know campus better than some upper-year students.")
        : (remaining ? `This part of campus is back in colour. ${remaining} building${remaining === 1 ? "" : "s"} to go!` : "Every building unlocked. The whole campus is back in colour!");
    }
    confetti();
    playFanfare(api.unlockedCount() === total);
    renderWalletCount();
  });
  document.addEventListener("upic:maprender", () => {
    renderMapColour();
    renderWalletCount();
    setTimeout(runPendingReveal, 120);
  });
  document.addEventListener("upic:reset", () => {
    triviaDone = []; saveTriviaDone();
    lastUnlocked = null; try { localStorage.removeItem(lastUnlockedKey); } catch (e) { /* ignore */ }
    try { localStorage.removeItem(tourKey); } catch (e) { /* ignore */ }
    setTimeout(renderTriviaBtn, 0);
    collected = {};
    saveWallet();
    revealProgress = {};
    pendingReveal = null;
    setTimeout(() => { renderMapColour(); renderWalletCount(); }, 0);
  });

  function renderWalletCount() {
    const countEl = document.getElementById("wallet-count");
    // While a new piece is still "flying", show the previous count so the bump lands with the card.
    const shown = api.unlockedCount() - (pendingReveal ? 1 : 0);
    if (countEl) countEl.textContent = `${Math.max(0, shown)}/${total}`;
  }

  // Pieces unlocked before the wallet existed still count as collected.
  api.buildings.forEach(b => { if (api.isUnlocked(b.level) && !collected[b.id]) collected[b.id] = null; });
  renderMapColour();
  renderWalletCount();
})();
