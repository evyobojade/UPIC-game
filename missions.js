/* U-pic v2 — "Your Campus Adventure": building missions on the map.
 *
 * The alpha playtest's central finding: players solved puzzles without understanding why the map or
 * trivia mattered. Here every building is a mission that runs the same loop:
 *
 *   EXPLORE (read the mission) → FIND (tap the building on the real campus map) → SOLVE (picture puzzle)
 *   → LEARN (one debrief question about what the mission taught) → COLLECT (Passport stamp + fact)
 *
 * Building names stay hidden on the map until you find them, so the map is where the game happens.
 * Facts below were checked against uvic.ca building pages (Nov 2026).
 * Loaded after script.js, wallet.js, discovery.js and rewards.js; only runs when window.UPIC_MISSIONS is set.
 */
(() => {
  const api = window.UPic;
  if (!api || !window.UPIC_MISSIONS) return;

  const MISSIONS = {
    mcpherson: {
      title: "Research rescue", icon: "📚",
      hook: "Your research paper is due tomorrow. You need sources, a librarian, and someone to look over your writing. Where do you go?",
      fact: "The Learning Commons on McPherson's main floor has writing help, math & stats help and research support. The Ask Us desk is right by the entrance.",
      landmark: "It's on the east side of the Quad, just past Petch Fountain.",
      done: "Research mission complete. McPherson unlocked!"
    },
    cornett: {
      title: "Psych 100", icon: "🧠",
      hook: "Your first Psychology lecture starts in ten minutes. Find the building where UVic studies how people think, behave and live together.",
      fact: "Cornett is home to the Departments of Psychology, Sociology and Anthropology.",
      landmark: "It's north-west of the Quad, about halfway to the top of Ring Road.",
      done: "Made it before the prof. Cornett unlocked!"
    },
    strong: {
      title: "Lecture hall hunt", icon: "📝",
      hook: "Your timetable just says “DSB.” Find the building that was built for nothing but classes.",
      fact: "The David Strong Building opened in 1996 as UVic's Classroom Building: seminar rooms, lecture halls and the 200-seat Mathews and McQueen Auditorium.",
      landmark: "Head north. It's the smaller building just west of the Jamie Cassels Centre.",
      done: "Seat found, notes out. David Strong unlocked!"
    },
    maclaurin: {
      title: "Future teacher", icon: "🍎",
      hook: "You're thinking about becoming a teacher, and you keep hearing music drifting across campus. Find the building where both live.",
      fact: "MacLaurin holds the Faculty of Education and the School of Music, including the Phillip T. Young Recital Hall.",
      landmark: "Go west from the Quad. It's the big building on that side of campus.",
      done: "Lesson planned. MacLaurin unlocked!"
    },
    ecss: {
      title: "Lab day", icon: "💻",
      hook: "Your programming lab starts soon and your code still won't compile. Find the building built for engineering and computer science.",
      fact: "ECS stands for Engineering and Computer Science. It's where UVic's coding and engineering labs happen.",
      landmark: "Head south from the Quad, toward the bottom of Ring Road.",
      done: "It compiles! ECS unlocked!"
    },
    bob: {
      title: "Stargazer", icon: "🔭",
      hook: "A friend says you can look through a giant telescope on campus, for free, on Wednesday nights. Find the building with an observatory on top.",
      fact: "The Bob Wright Centre's 5th floor has UVic's 0.8 m telescope, one of the largest on a Canadian campus, with free Wednesday open houses.",
      landmark: "It's south-east of the Quad, between the library and Ring Road.",
      done: "Clear skies ahead. Bob Wright unlocked!"
    },
    jcc: {
      title: "Showtime", icon: "🎭",
      hook: "You've got tickets to a show at the Farquhar Auditorium tonight. Find the building it's inside.",
      fact: "The Jamie Cassels Centre (the University Centre until 2020) holds the 1,200-seat Farquhar Auditorium, Mystic Market and the Welcome Centre.",
      landmark: "Due north, at the top of campus near Ring Road.",
      done: "Curtain up! Jamie Cassels Centre unlocked!"
    },
    cle: {
      title: "Where it all began", icon: "🏛️",
      hook: "Your laptop crashed the night before your Spanish essay is due. Find the home of the Humanities and the Computer Help Desk.",
      fact: "Clearihue (1962) is UVic's oldest academic building. It's home to the Faculty of Humanities, the Computer Help Desk and student computer labs.",
      landmark: "North-east of the Quad, just above Petch Fountain. It wraps around a courtyard.",
      done: "Laptop saved, essay submitted. Clearihue unlocked!"
    }
  };

  const foundKey = "u-pic-mission-found-v1";
  const pickKey = "u-pic-mission-pick-v1";
  const introKey = "u-pic-mission-intro-seen-v1";
  const read = (key, fallback) => { try { const v = JSON.parse(localStorage.getItem(key)); return v == null ? fallback : v; } catch (e) { return fallback; } };
  const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* session only */ } };

  const byId = id => api.buildings.find(b => b.id === id);
  let found = new Set(read(foundKey, []).filter(byId));
  let picked = read(pickKey, null);
  const misses = {};
  // Anything already solved (e.g. progress from the original version) counts as found.
  api.buildings.forEach(b => { if (api.isUnlocked(b.level)) found.add(b.id); });
  write(foundKey, [...found]);

  const total = api.buildings.length;
  const unsolved = () => api.buildings.filter(b => !api.isUnlocked(b.level));
  const recommended = () => unsolved()[0] || null;
  function current() {
    const p = picked && byId(picked);
    return p && !api.isUnlocked(p.level) ? p : recommended();
  }
  const missionNo = b => api.buildings.indexOf(b) + 1;
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

  document.body.classList.add("mission-mode");
  const campusMap = document.getElementById("campus-map");
  const arrival = document.getElementById("map-arrival");
  const character = document.getElementById("map-character");

  /* ---------- Mission card (replaces the bottom card while a mission is active) ---------- */
  const card = el("section", "mission-card");
  card.setAttribute("aria-live", "polite");
  arrival.before(card);
  const glow = el("div", "mission-glow"); glow.hidden = true; glow.setAttribute("aria-hidden", "true");
  const pin = el("div", "mission-pin"); pin.hidden = true; pin.setAttribute("aria-hidden", "true");
  campusMap.append(glow, pin);

  let feedbackText = "";
  let feedbackKind = "";

  function guideLine(text) {
    const p = el("p", "mission-pip");
    p.append(el("span", "mission-pip-face", "🐰"), el("span", "mission-pip-text", text));
    return p;
  }

  function render() {
    card.replaceChildren();
    const b = current();
    if (!b) { renderComplete(); return; }
    const m = MISSIONS[b.id];
    const isFound = found.has(b.id);
    const eyebrow = el("p", "eyebrow mission-eyebrow", `Mission ${missionNo(b)} of ${total}${b === recommended() ? " · Recommended" : ""}`);
    const title = el("h2", "mission-title", `${m.icon} ${m.title}`);
    card.append(eyebrow, title);
    if (isFound) {
      card.classList.add("is-found");
      card.append(el("p", "mission-hook", `📍 You found ${b.name}!`));
      card.append(el("p", "mission-fact", `💡 ${m.fact}`));
      card.append(guideLine("Remember that fact, I'll ask about it after the puzzle. Now solve the pictures to unlock the building."));
      const actions = el("div", "mission-actions");
      const play = el("button", "button gold", "▶ Solve the picture puzzle");
      play.type = "button";
      play.addEventListener("click", () => api.startLevel(b.level));
      actions.append(play);
      card.append(actions);
      glow.hidden = true;
      return;
    }
    card.classList.remove("is-found");
    card.append(el("p", "mission-hook", m.hook));
    card.append(el("p", "mission-task", "🗺️ Tap the building on the map."));
    const fb = el("p", `mission-feedback ${feedbackKind}`, feedbackText);
    fb.hidden = !feedbackText;
    card.append(fb);
    const actions = el("div", "mission-actions");
    const clueBtn = el("button", "button secondary", (misses[b.id] || 0) >= 2 ? "📍 Show me the area" : "📍 Landmark clue");
    clueBtn.type = "button";
    clueBtn.addEventListener("click", () => {
      if ((misses[b.id] || 0) >= 2) { showGlow(b); setFeedback(`Look inside the glowing circle. ${m.landmark}`, "warm"); }
      else { misses[b.id] = Math.max(2, misses[b.id] || 0); setFeedback(m.landmark, "warm"); }
    });
    actions.append(clueBtn);
    if (unsolved().length > 1) {
      const swap = el("button", "button secondary", "↻ Different mission");
      swap.type = "button";
      swap.addEventListener("click", () => {
        const list = unsolved();
        const next = list[(list.indexOf(b) + 1) % list.length];
        picked = next.id; write(pickKey, picked);
        feedbackText = ""; glow.hidden = true; pin.hidden = true;
        render();
      });
      actions.append(swap);
    }
    card.append(actions);
  }

  function renderComplete() {
    glow.hidden = true; pin.hidden = true;
    card.classList.add("is-complete");
    card.append(el("p", "eyebrow mission-eyebrow", "All 8 missions complete"));
    card.append(el("h2", "mission-title", "🎓 Certified Campus Explorer"));
    card.append(guideLine("You found every building, solved every puzzle and aced every debrief. Next September, you're the one giving directions."));
    const actions = el("div", "mission-actions");
    const passport = el("button", "button gold", "📘 Admire your Passport");
    passport.type = "button";
    passport.addEventListener("click", () => { const l = document.querySelector(".wallet-launcher:not(.coin-launcher):not(.trivia-launcher):not(.mission-launcher)"); if (l) l.click(); });
    actions.append(passport);
    card.append(actions);
  }

  function setFeedback(text, kind) { feedbackText = text; feedbackKind = kind || ""; render(); }

  /* ---------- The map: hide names until found ---------- */
  function decorate() {
    document.querySelectorAll(".map-hotspot[data-id]").forEach(hs => {
      const b = byId(hs.dataset.id);
      const solved = api.isUnlocked(b.level);
      const isFound = found.has(b.id);
      hs.classList.toggle("mission-hidden", !solved && !isFound);
      hs.classList.toggle("mission-found", !solved && isFound);
      const label = hs.querySelector(".map-hotspot-label");
      if (label && !solved) label.textContent = isFound ? `▶ ${b.name}` : "";
      if (!solved && !isFound) { hs.setAttribute("aria-hidden", "true"); hs.tabIndex = -1; }
      else { hs.removeAttribute("aria-hidden"); hs.removeAttribute("tabindex"); }
    });
  }

  const pct = (b) => ({ x: b.left + b.width / 2, y: b.top + b.height / 2 });
  function inside(b, x, y, pad = 1.2) {
    return x >= b.left - pad && x <= b.left + b.width + pad && y >= b.top - pad && y <= b.top + b.height + pad;
  }
  function compass(dx, dy) {
    const names = ["east", "north-east", "north", "north-west", "west", "south-west", "south", "south-east"];
    const angle = (Math.atan2(-dy, dx) * 180 / Math.PI + 360 + 22.5) % 360;
    return names[Math.floor(angle / 45)];
  }
  function showGlow(b) {
    const c = pct(b);
    glow.style.left = `${c.x}%`; glow.style.top = `${c.y}%`;
    glow.hidden = false;
  }
  function dropPin(x, y) {
    pin.style.left = `${x}%`; pin.style.top = `${y}%`;
    pin.hidden = false;
    pin.classList.remove("pop"); void pin.offsetWidth; pin.classList.add("pop");
  }

  const coldLines = ["Even fourth-years get lost sometimes.", "Scenic route! Not quite, though.", "Nice spot for a coffee, wrong building."];
  function tap(x, y) {
    const b = current();
    if (!b || found.has(b.id)) return;
    dropPin(x, y);
    if (inside(b, x, y)) { foundIt(b); return; }
    misses[b.id] = (misses[b.id] || 0) + 1;
    const rect = campusMap.getBoundingClientRect();
    const t = pct(b);
    const dx = (t.x - x) / 100 * rect.width, dy = (t.y - y) / 100 * rect.height;
    const dist = Math.hypot(dx, dy) / Math.hypot(rect.width, rect.height);
    const dir = compass(dx, dy);
    const other = unsolved().find(o => o !== b && !found.has(o.id) && inside(o, x, y, 0));
    let msg;
    if (other) msg = `That's ${other.name}. Good to know, but not this mission's building. Try ${dir} of there.`;
    else if (dist < 0.09) msg = `So close! It's just ${dir} of where you tapped.`;
    else if (dist < 0.22) msg = `Warmer! Head ${dir}.`;
    else msg = `${coldLines[misses[b.id] % coldLines.length]} It's further ${dir}.`;
    if (misses[b.id] === 2) msg += ` Landmark clue: ${MISSIONS[b.id].landmark}`;
    if (misses[b.id] >= 3) { showGlow(b); msg += " I've circled the area for you."; }
    setFeedback(msg, dist < 0.09 ? "hot" : dist < 0.22 ? "warm" : "cold");
  }

  function foundIt(b) {
    found.add(b.id); write(foundKey, [...found]);
    feedbackText = ""; glow.hidden = true;
    const c = pct(b);
    if (character) { character.classList.add("walking"); character.style.left = `${c.x}%`; character.style.top = `${b.top}%`; setTimeout(() => character.classList.remove("walking"), 760); }
    decorate();
    const hs = document.querySelector(`.map-hotspot[data-id="${b.id}"]`);
    if (hs) { hs.classList.remove("mission-just-found"); void hs.offsetWidth; hs.classList.add("mission-just-found"); }
    try { if (api.audio && typeof api.audio.sparkle === "function") api.audio.sparkle(); } catch (e) { /* sound is optional */ }
    render();
    card.classList.remove("flash"); void card.offsetWidth; card.classList.add("flash");
  }

  // Capture taps on the map before the regular hotspot handlers.
  campusMap.addEventListener("click", e => {
    if (e.target.closest(".map-hud, .wallet-launcher, .discovery-panel, .upic-tip, .map-legend, .map-progress, .campus-complete-banner")) return;
    const hs = e.target.closest(".map-hotspot");
    if (hs) {
      const b = byId(hs.dataset.id);
      if (api.isUnlocked(b.level)) { document.body.classList.add("show-arrival"); return; } // normal visit / replay
      if (found.has(b.id)) { e.stopPropagation(); e.preventDefault(); api.startLevel(b.level); return; }
    }
    e.stopPropagation(); e.preventDefault();
    const rect = campusMap.getBoundingClientRect();
    tap((e.clientX - rect.left) / rect.width * 100, (e.clientY - rect.top) / rect.height * 100);
  }, true);

  // While viewing a completed building's info card, offer a way back to the mission.
  const back = el("button", "button secondary mission-back", "🎯 Back to my mission");
  back.type = "button";
  back.addEventListener("click", () => { document.body.classList.remove("show-arrival"); render(); });
  const arrivalActions = arrival.querySelector(".map-arrival-actions");
  if (arrivalActions) arrivalActions.prepend(back);

  /* ---------- Top bar: mission pill ---------- */
  const pill = el("button", "wallet-launcher mission-launcher");
  pill.type = "button";
  pill.title = "Your current mission";
  function renderPill() {
    const done = total - unsolved().length;
    pill.innerHTML = `🎯<span class="wallet-label"> Missions</span> <b>${done}/${total}</b>`;
    pill.setAttribute("aria-label", `${done} of ${total} missions complete. Show current mission.`);
  }
  pill.addEventListener("click", () => {
    api.showPage("map");
    document.body.classList.remove("show-arrival");
    render();
    card.scrollIntoView({ behavior: "smooth", block: "nearest" });
    card.classList.remove("flash"); void card.offsetWidth; card.classList.add("flash");
  });
  function mountPill() { const hud = document.querySelector(".map-hud"); if (hud && !pill.isConnected) hud.prepend(pill); }

  /* ---------- First visit: Pip explains the adventure ---------- */
  function intro() {
    if (read(introKey, false)) return;
    const content = el("div", "mission-intro");
    content.append(guideLine("Hi, I'm Pip, UVic's unofficial campus guide. (Yes, campus bunnies are a UVic legend.) I'll help you find your way around."));
    const steps = el("ol", "mission-steps");
    [["🎯", "Read your mission", "Each one is a real reason to visit a building."],
     ["🗺️", "Find it on the map", "Building names are hidden. Tap where you think it is and I'll tell you if you're warm or cold."],
     ["🧩", "Solve the picture puzzle", "Four pictures, one word. Near misses tell you how many letters are already in the right spot."],
     ["🎓", "Answer one debrief question", "It's about the fact you learned on the mission."],
     ["📘", "Collect the stamp", "Fill your Campus Passport and the whole campus comes back in colour."]].forEach(([icon, head, text]) => {
      const li = el("li");
      li.append(el("span", "mission-step-icon", icon));
      const t = el("span"); t.append(el("strong", null, head), el("span", null, " " + text));
      li.append(t);
      steps.append(li);
    });
    content.append(steps);
    const go = el("button", "button gold mission-start", "Start my first mission");
    go.type = "button";
    go.addEventListener("click", () => {
      write(introKey, true);
      const close = document.getElementById("activity-modal-close"); if (close) close.click();
      render(); card.classList.add("flash");
    });
    content.append(go);
    api.openActivityModal("Welcome to your Campus Adventure", "U-pic · UVic", content);
    setTimeout(() => go.focus(), 50);
  }

  /* ---------- Wiring ---------- */
  document.addEventListener("upic:maprender", () => { decorate(); renderPill(); mountPill(); if (!document.body.classList.contains("show-arrival")) render(); });
  document.addEventListener("upic:unlock", e => {
    const b = e.detail.building;
    found.add(b.id); write(foundKey, [...found]);
    if (picked === b.id) { picked = null; write(pickKey, null); }
    document.body.classList.remove("show-arrival");
    const m = MISSIONS[b.id];
    const copy = document.getElementById("win-copy");
    if (copy && m) setTimeout(() => { copy.textContent = `${m.done} Head back to campus: Pip has one quick debrief question, then the stamp is yours.`; }, 0);
    renderPill();
  });
  document.addEventListener("upic:reset", () => {
    found = new Set(); picked = null; write(foundKey, []); write(pickKey, null);
    try { localStorage.removeItem(introKey); } catch (e) { /* ignore */ }
    Object.keys(misses).forEach(k => delete misses[k]);
    feedbackText = "";
    setTimeout(() => { decorate(); renderPill(); render(); }, 0);
  });

  window.UPicMissions = {
    show() { document.body.classList.remove("show-arrival"); decorate(); renderPill(); render(); card.classList.remove("flash"); void card.offsetWidth; card.classList.add("flash"); },
    fact: id => (MISSIONS[id] ? MISSIONS[id].fact : ""),
    tap, current: () => current() && current().id, isFound: id => found.has(id)
  };

  decorate(); renderPill(); mountPill(); render();
  setTimeout(intro, 400);
})();
