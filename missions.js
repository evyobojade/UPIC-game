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
      landmark: "East side of campus: the long glass-fronted building just past the right-hand pond.",
      done: "Research mission complete. McPherson unlocked!"
    },
    cornett: {
      title: "Psych 100", icon: "🧠",
      hook: "Your first Psychology lecture starts in ten minutes. Find the building where UVic studies how people think, behave and live together.",
      fact: "Cornett is home to the Departments of Psychology, Sociology and Anthropology.",
      landmark: "West side of campus, just above the left-hand pond.",
      done: "Made it before the prof. Cornett unlocked!"
    },
    strong: {
      title: "Lecture hall hunt", icon: "📝",
      hook: "Your timetable just says “DSB.” Find the building that was built for nothing but classes.",
      fact: "The David Strong Building opened in 1996 as UVic's Classroom Building: seminar rooms, lecture halls and the 200-seat Mathews and McQueen Auditorium.",
      landmark: "Top-left corner of campus: the red-brick building.",
      done: "Seat found, notes out. David Strong unlocked!"
    },
    maclaurin: {
      title: "Future teacher", icon: "🍎",
      hook: "You're thinking about becoming a teacher, and you keep hearing music drifting across campus. Find the building where both live.",
      fact: "MacLaurin holds the Faculty of Education and the School of Music, including the Phillip T. Young Recital Hall.",
      landmark: "South-west: the long beige building below the left-hand pond.",
      done: "Lesson planned. MacLaurin unlocked!"
    },
    ecss: {
      title: "Lab day", icon: "💻",
      hook: "Your programming lab starts soon and your code still won't compile. Find the building built for engineering and computer science.",
      fact: "ECS stands for Engineering and Computer Science. It's where UVic's coding and engineering labs happen.",
      landmark: "Straight south of the big central lawn, at the bottom of campus.",
      done: "It compiles! ECS unlocked!"
    },
    bob: {
      title: "Stargazer", icon: "🔭",
      hook: "A friend says you can look through a giant telescope on campus, for free, on Wednesday nights. Find the building with an observatory on top.",
      fact: "The Bob Wright Centre's 5th floor has UVic's 0.8 m telescope, one of the largest on a Canadian campus, with free Wednesday open houses.",
      landmark: "South-east corner: look for the glass dome. That's the observatory!",
      done: "Clear skies ahead. Bob Wright unlocked!"
    },
    jcc: {
      title: "Showtime", icon: "🎭",
      hook: "You've got tickets to a show at the Farquhar Auditorium tonight. Find the building it's inside.",
      fact: "The Jamie Cassels Centre (the University Centre until 2020) holds the 1,200-seat Farquhar Auditorium, Mystic Market and the Welcome Centre.",
      landmark: "Due north, at the top of the big lawn: the building with the orange roof.",
      done: "Curtain up! Jamie Cassels Centre unlocked!"
    },
    cle: {
      title: "Where it all began", icon: "🏛️",
      hook: "Your laptop crashed the night before your Spanish essay is due. Find the home of the Humanities and the Computer Help Desk.",
      fact: "Clearihue (1962) is UVic's oldest academic building. It's home to the Faculty of Humanities, the Computer Help Desk and student computer labs.",
      landmark: "North-east of the big lawn: look for the clock tower.",
      done: "Laptop saved, essay submitted. Clearihue unlocked!"
    }
  };

  const foundKey = "u-pic-mission-found-v1";
  const pickKey = "u-pic-mission-pick-v1";
  const introKey = "u-pic-mission-intro-seen-v1";
  const atKey = "u-pic-mission-at-v1";       // building you're standing at (start of the next route)
  const finalKey = "u-pic-final-best-v1";    // best final-challenge score
  const orderKey = "u-pic-mission-order-v1"; // order pages were recovered in (draws your route)
  const read = (key, fallback) => { try { const v = JSON.parse(localStorage.getItem(key)); return v == null ? fallback : v; } catch (e) { return fallback; } };
  const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* session only */ } };

  const byId = id => api.buildings.find(b => b.id === id);
  let found = new Set(read(foundKey, []).filter(byId));
  let picked = read(pickKey, null);
  const misses = {};
  const clueLevel = {};          // 0 = route from where you are, 1 = landmark, 2 = circle the area
  let at = read(atKey, null);
  let final = null;              // { list, idx, firstTry, missed } while the final challenge runs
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
  /* ---------- The map as a page of Pip's guide: paper edge, tape, title, your route and page pins ---------- */
  let order = read(orderKey, []).filter(id => byId(id) && api.isUnlocked(byId(id).level));
  api.buildings.forEach(b => { if (api.isUnlocked(b.level) && !order.includes(b.id)) order.push(b.id); });
  write(orderKey, order);
  campusMap.classList.add("guide-map");
  const guideTitle = el("div", "guide-title");
  guideTitle.innerHTML = `<span>Pip's Campus Guide</span><small>University of Victoria · inside Ring Road</small>`;
  const tapeA = el("span", "guide-tape guide-tape-a"), tapeB = el("span", "guide-tape guide-tape-b");
  [guideTitle, tapeA, tapeB].forEach(n => n.setAttribute("aria-hidden", "true"));
  const SVGNS = "http://www.w3.org/2000/svg";
  const routeSvg = document.createElementNS(SVGNS, "svg");
  routeSvg.setAttribute("class", "guide-route"); routeSvg.setAttribute("viewBox", "0 0 100 100");
  routeSvg.setAttribute("preserveAspectRatio", "none"); routeSvg.setAttribute("aria-hidden", "true");
  const routeShadow = document.createElementNS(SVGNS, "polyline"); routeShadow.setAttribute("class", "guide-route-shadow");
  const trail = document.createElementNS(SVGNS, "polyline"); trail.setAttribute("class", "guide-route-line");
  routeSvg.append(routeShadow, trail);
  const pins = el("div", "guide-pins"); pins.setAttribute("aria-hidden", "true");
  campusMap.append(routeSvg, pins, guideTitle, tapeA, tapeB);
  function drawGuide(animateLast) {
    const pts = order.map(id => pct(byId(id))).map(p => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(" ");
    routeShadow.setAttribute("points", pts); trail.setAttribute("points", pts);
    trail.classList.remove("grow"); if (animateLast && order.length > 1) { void trail.getBoundingClientRect(); trail.classList.add("grow"); }
    pins.replaceChildren();
    order.forEach((id, i) => {
      const b = byId(id);
      const pinEl = el("span", "guide-page-pin", `📄 ${i + 1}`);
      pinEl.style.left = `${b.left + b.width * 0.82}%`; pinEl.style.top = `${b.top + b.height * 0.08}%`;
      pinEl.style.setProperty("--tilt", `${(i % 2 ? 1 : -1) * (4 + (i * 3) % 5)}deg`);
      if (animateLast && i === order.length - 1) pinEl.classList.add("new");
      pins.append(pinEl);
    });
  }

  const glow = el("div", "mission-glow"); glow.hidden = true; glow.setAttribute("aria-hidden", "true");
  const pin = el("div", "mission-pin"); pin.hidden = true; pin.setAttribute("aria-hidden", "true");
  campusMap.append(glow, pin);

  let feedbackText = "";
  let feedbackKind = "";

  // Real building photo (hidden if it can't load, e.g. offline).
  function photoFor(b, cls) {
    const wrap = el("figure", cls);
    if (!b.photo || !b.photo.image) { wrap.hidden = true; return wrap; }
    const img = el("img");
    img.src = b.photo.image; img.alt = `${b.name}`; img.loading = "lazy"; img.referrerPolicy = "no-referrer";
    img.addEventListener("error", () => { wrap.hidden = true; }, { once: true });
    wrap.append(img);
    if (b.photo.credit) wrap.append(el("figcaption", null, b.photo.credit));
    return wrap;
  }
  let justFinished = null; // building whose stamp was just collected, shown above the next mission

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
    if (justFinished && !isFound) {
      const got = total - unsolved().length;
      const done = el("p", "mission-done", `✅ Page ${got} of ${total} recovered at ${justFinished.name}! Next up:`);
      card.append(done);
    }
    const eyebrow = el("p", "eyebrow mission-eyebrow", `Guide page ${missionNo(b)} of ${total}${b === recommended() ? " · Recommended" : ""}`);
    const title = el("h2", "mission-title", `${m.icon} ${m.title}`);
    card.append(eyebrow, title);
    if (isFound) {
      card.classList.add("is-found");
      card.append(photoFor(b, "mission-photo"));
      card.append(el("p", "mission-hook", `📍 You found ${b.name}!`));
      card.append(guideLine(`You made it! My guide page for ${b.name} is somewhere inside. Solve the pictures to get through the door.`));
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
    const from = at && byId(at);
    card.append(el("p", "mission-task", from ? `📍 You're at ${from.name}. Tap where you need to go.` : "🗺️ Tap the building on the map."));
    const fb = el("p", `mission-feedback ${feedbackKind}`, feedbackText);
    fb.hidden = !feedbackText;
    card.append(fb);
    const actions = el("div", "mission-actions");
    const level = clueLevel[b.id] || (from ? 0 : 1);
    const clueBtn = el("button", "button secondary", level === 0 ? "🧭 Which way?" : level === 1 ? "📍 Landmark clue" : "⭕ Show me the area");
    clueBtn.type = "button";
    clueBtn.addEventListener("click", () => {
      if (level === 0) { clueLevel[b.id] = 1; setFeedback(routeLine(from, b), "warm"); }
      else if (level === 1) { clueLevel[b.id] = 2; setFeedback(m.landmark, "warm"); }
      else { showGlow(b); setFeedback(`Look inside the glowing circle. ${m.landmark}`, "warm"); }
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

  const FINAL = [
    { id: "mcpherson", text: "Your group project needs a quiet room and a librarian's help with citations." },
    { id: "jcc", text: "A friend has two tickets to a concert at the Farquhar Auditorium tonight." },
    { id: "cornett", text: "Your Sociology seminar starts in five minutes." },
    { id: "cle", text: "Your laptop won't turn on and your essay is due at midnight." },
    { id: "bob", text: "It's Wednesday night, the sky is clear, and you want to see Saturn." },
    { id: "ecss", text: "Your intro programming lab is about to start." },
    { id: "maclaurin", text: "You're going to a student recital in the Phillip T. Young Recital Hall." },
    { id: "strong", text: "Your timetable says your lecture is in DSB C103." }
  ];
  const shuffle = list => list.map(v => [Math.random(), v]).sort((a, b) => a[0] - b[0]).map(v => v[1]);

  function renderComplete() {
    glow.hidden = true;
    if (final) { renderFinal(); return; }
    const best = read(finalKey, null);
    card.classList.add("is-complete");
    if (best == null) {
      card.append(el("p", "eyebrow mission-eyebrow", "All 8 guide pages recovered"));
      card.append(el("h2", "mission-title", "🧭 One last adventure"));
      card.append(guideLine("You found all eight pages! But do you actually know your way around? Three real situations, names hidden, no clues. Show me what you've got."));
    } else {
      card.append(el("p", "eyebrow mission-eyebrow", "Campus guide complete"));
      card.append(el("h2", "mission-title", "🎓 Honorary Campus Explorer"));
      card.append(el("p", "mission-certificate", `Certified by Pip · Final challenge: ${best}/3 on the first try`));
      card.append(guideLine(best === 3 ? "Perfect! Orientation is saved, and next September you're the one giving directions." : "Orientation is saved! Try the challenge again any time to beat your score."));
    }
    const actions = el("div", "mission-actions");
    const go = el("button", "button gold", best == null ? "🧭 Start the final challenge" : "🔁 Play the challenge again");
    go.type = "button";
    go.addEventListener("click", startFinal);
    const passport = el("button", "button secondary", "📘 Open your Passport");
    passport.type = "button";
    passport.addEventListener("click", () => { const l = [...document.querySelectorAll(".map-hud .wallet-launcher")].find(x => /Passport/.test(x.textContent)); if (l) l.click(); });
    actions.append(go, passport);
    card.append(actions);
  }

  function startFinal() {
    final = { list: shuffle(FINAL).slice(0, 3), idx: 0, firstTry: 0, missed: false, msg: "", kind: "" };
    document.body.classList.add("final-mode");
    pin.hidden = true;
    render();
  }
  function renderFinal() {
    card.classList.add("is-complete");
    const s = final.list[final.idx];
    card.append(el("p", "eyebrow mission-eyebrow", `Final challenge · ${final.idx + 1} of 3`));
    card.append(el("h2", "mission-title", "🧭 Where do you go?"));
    card.append(el("p", "mission-hook", s.text));
    card.append(el("p", "mission-task", "Names are hidden. Tap the right building."));
    if (final.msg) card.append(el("p", `mission-feedback ${final.kind}`, final.msg));
  }
  function finalTap(x, y) {
    const s = final.list[final.idx];
    const target = byId(s.id);
    dropPin(x, y);
    if (inside(target, x, y)) {
      if (!final.missed) final.firstTry += 1;
      final.idx += 1; final.missed = false;
      final.msg = `✅ Yes! ${target.name}. ${MISSIONS[target.id].icon}`; final.kind = "hot";
      if (final.idx >= final.list.length) {
        const best = Math.max(read(finalKey, 0) || 0, final.firstTry);
        write(finalKey, best);
        final = null;
        document.body.classList.remove("final-mode");
        pin.hidden = true;
        render();
        card.classList.remove("flash"); void card.offsetWidth; card.classList.add("flash");
        return;
      }
    } else {
      final.missed = true;
      const other = api.buildings.find(o => inside(o, x, y, 0));
      final.msg = other ? `That's ${other.name}. Not the place for this one. Try again!` : "That's not a building I know. Try again!";
      final.kind = "cold";
    }
    render();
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
  function routeLine(from, b) {
    if (!from) return MISSIONS[b.id].landmark;
    const a = pct(from), t = pct(b);
    const rect = campusMap.getBoundingClientRect();
    const dir = compass((t.x - a.x) / 100 * rect.width, (t.y - a.y) / 100 * rect.height);
    const far = Math.hypot((t.x - a.x) * rect.width, (t.y - a.y) * rect.height) / 100 / Math.hypot(rect.width, rect.height);
    return `From ${from.name}, head ${dir}. ${far < 0.25 ? "It's not far, just a short walk." : "It's across campus, so take your time."}`;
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
    if (misses[b.id] >= 3) { showGlow(b); clueLevel[b.id] = 2; msg += " I've circled the area for you."; }
    setFeedback(msg, dist < 0.09 ? "hot" : dist < 0.22 ? "warm" : "cold");
  }

  function foundIt(b) {
    justFinished = null;
    at = b.id; write(atKey, at);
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
    if (final) {
      e.stopPropagation(); e.preventDefault();
      const r = campusMap.getBoundingClientRect();
      finalTap((e.clientX - r.left) / r.width * 100, (e.clientY - r.top) / r.height * 100);
      return;
    }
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

  /* ---------- Puzzle screen: keep the mission in view (playtest: "it feels like we leave completely") ---------- */
  const strip = el("div", "mission-strip");
  const shell = document.querySelector("#game-page .game-shell");
  const topline = shell && shell.querySelector(".game-topline");
  if (topline) topline.after(strip);
  document.addEventListener("upic:levelstart", e => {
    const b = e.detail.building, m = MISSIONS[b.id];
    strip.replaceChildren();
    if (!m) return;
    const thumb = photoFor(b, "mission-strip-photo");
    const text = el("div", "mission-strip-text");
    text.append(el("strong", null, `${m.icon} ${m.title} · ${b.name}`),
      el("span", null, api.isUnlocked(b.level) ? "Replay: a new word every time." : "You're at the door. Find the one word that links all four pictures to get inside."));
    strip.append(thumb, text);
  });

  /* ---------- Top bar: mission pill ---------- */
  const pill = el("button", "wallet-launcher mission-launcher");
  pill.type = "button";
  pill.title = "Your current mission";
  function renderPill() {
    const done = total - unsolved().length;
    pill.innerHTML = `🎯<span class="wallet-label"> Guide pages</span> <b>${done}/${total}</b>`;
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
    content.append(guideLine("Hi, I'm Pip, UVic's unofficial campus guide. (Yes, campus bunnies are a UVic legend.) Orientation is tomorrow and I dropped all 8 pages of my campus guide around campus! Will you help me get them back?"));
    const steps = el("ol", "mission-steps");
    [["🎯", "Read your mission", "Each one is a real reason to visit a building."],
     ["🗺️", "Find it on the map", "Building names are hidden. Tap where you think it is and I'll tell you if you're warm or cold."],
     ["🧩", "Solve the picture puzzle", "Four pictures, one word. Near misses tell you how many letters are already in the right spot."],
     ["🎓", "Answer Pip's question", "Make a smart guess about the building. The answer is what you discover there."],
     ["📘", "Recover the page", "Each building gives back one guide page and a Passport stamp. Get all 8, then take my final challenge."]].forEach(([icon, head, text]) => {
      const li = el("li");
      li.append(el("span", "mission-step-icon", icon));
      const t = el("span"); t.append(el("strong", null, head), el("span", null, " " + text));
      li.append(t);
      steps.append(li);
    });
    content.append(steps);
    const go = el("button", "button gold mission-start", "I'll help, Pip! Start my first mission");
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
    justFinished = b;
    if (!order.includes(b.id)) { order.push(b.id); write(orderKey, order); }
    setTimeout(() => drawGuide(true), 1400); // after the building blooms back into colour
    if (copy && m) setTimeout(() => {
      copy.textContent = `${m.done} One quick question from Pip, then your guide page and your next mission.`;
      const mb = document.getElementById("win-map-button");
      if (mb) mb.textContent = "Continue →";
    }, 0);
    renderPill();
  });
  document.addEventListener("upic:reset", () => {
    found = new Set(); picked = null; write(foundKey, []); write(pickKey, null);
    at = null; write(atKey, null); final = null; document.body.classList.remove("final-mode");
    order = []; write(orderKey, []); setTimeout(() => drawGuide(false), 0);
    try { localStorage.removeItem(finalKey); } catch (e) { /* ignore */ }
    Object.keys(clueLevel).forEach(k => delete clueLevel[k]);
    try { localStorage.removeItem(introKey); } catch (e) { /* ignore */ }
    Object.keys(misses).forEach(k => delete misses[k]);
    feedbackText = "";
    setTimeout(() => { decorate(); renderPill(); render(); }, 0);
  });

  window.UPicMissions = {
    show() {
      document.body.classList.remove("show-arrival"); decorate(); renderPill(); render();
      card.classList.remove("flash"); void card.offsetWidth; card.classList.add("flash");
      if (window.matchMedia("(max-width: 700px)").matches) card.scrollIntoView({ behavior: "smooth", block: "nearest" });
    },
    fact: id => (MISSIONS[id] ? MISSIONS[id].fact : ""),
    photo: id => { const b = byId(id); return b && b.photo ? b.photo.image : ""; },
    tap, current: () => current() && current().id, isFound: id => found.has(id), finalTarget: () => final && final.list[final.idx].id, startFinal
  };

  decorate(); renderPill(); mountPill(); render(); drawGuide(false);
  if (at && byId(at) && character) { const c = pct(byId(at)); character.style.left = `${c.x}%`; character.style.top = `${byId(at).top}%`; }
  setTimeout(intro, 400);
})();
