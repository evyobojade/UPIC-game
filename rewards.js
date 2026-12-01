/* U-pic — Coins and avatar shop (alpha playtest suggestion).
   Earn coins by solving puzzles and answering building trivia; spend them on new avatars
   that walk around the campus map. Builds on script.js (window.UPic) and wallet.js. */
(() => {
  "use strict";
  const api = window.UPic;
  if (!api) return;

  const COINS_PER_LEVEL = 10;
  const COINS_PER_TRIVIA = 5;
  const coinsKey = "u-pic-coins-v1";
  const ownedKey = "u-pic-avatars-owned-v1";
  const equippedKey = "u-pic-avatar-equipped-v1";
  const rewardedKey = "u-pic-coin-rewards-v1";   // which levels / trivia already paid out
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // 8 levels × 10 + 8 trivia × 5 = 120 coins, exactly enough to unlock every avatar.
  const AVATARS = [
    { id: "student", emoji: "🧑‍🎓", name: "First-year student", price: 0, blurb: "Ready for day one on campus." },
    { id: "bunny", emoji: "🐰", name: "Campus bunny", price: 20, blurb: "A nod to the rabbits UVic is famous for." },
    { id: "raccoon", emoji: "🦝", name: "Late-night raccoon", price: 40, blurb: "Knows every shortcut after dark." },
    { id: "unicorn", emoji: "🦄", name: "Legendary graduate", price: 60, blurb: "Has never been lost on Ring Road." }
  ];

  const read = (key, fallback) => { try { const v = JSON.parse(localStorage.getItem(key)); return v == null ? fallback : v; } catch (e) { return fallback; } };
  const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* session only */ } };

  let coins = Number(read(coinsKey, 0)) || 0;
  let owned = read(ownedKey, ["student"]);
  if (!Array.isArray(owned) || !owned.includes("student")) owned = ["student"];
  let equipped = read(equippedKey, "student");
  if (!owned.includes(equipped)) equipped = "student";
  let rewarded = read(rewardedKey, []);
  if (!Array.isArray(rewarded)) rewarded = [];

  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

  /* ---------- Sound ---------- */
  function coinSound() {
    if (!api.effectsOn()) return;
    const ctx = api.audio(); if (!ctx) return;
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    const t = ctx.currentTime + 0.02;
    [[987.77, 0], [1318.5, 0.07]].forEach(([f, d]) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = "square"; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t + d);
      g.gain.exponentialRampToValueAtTime(0.05, t + d + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.18);
      o.connect(g); g.connect(ctx.destination); o.start(t + d); o.stop(t + d + 0.2);
    });
  }

  /* ---------- Avatar on the map ---------- */
  function applyAvatar() {
    const a = AVATARS.find(x => x.id === equipped) || AVATARS[0];
    const c = document.getElementById("map-character");
    if (c) c.textContent = a.emoji;
  }

  /* ---------- Coin pill in the top bar ---------- */
  const pill = el("button", "wallet-launcher coin-launcher");
  pill.type = "button";
  function renderPill() {
    pill.innerHTML = `🪙 <b class="coin-count">${coins}</b><span class="wallet-label"> coins · Avatar shop</span>`;
    pill.setAttribute("aria-label", `${coins} coins. Open the avatar shop`);
    pill.title = "Earn 10 coins per level and 5 per trivia answer. Spend them on avatars.";
    const affordable = AVATARS.some(a => !owned.includes(a.id) && a.price <= coins);
    pill.classList.toggle("can-buy", affordable);
  }
  function mountPill() {
    const hud = document.querySelector(".map-hud");
    if (hud && !pill.isConnected) hud.appendChild(pill); // order: Passport · Trivia · Hints · Coins
  }

  function addCoins(amount, reasonKey, label) {
    if (reasonKey) {
      if (rewarded.includes(reasonKey)) return;
      rewarded.push(reasonKey); write(rewardedKey, rewarded);
    }
    coins += amount; write(coinsKey, coins);
    renderPill();
    coinSound();
    if (!reduceMotion && pill.isConnected && pill.getBoundingClientRect().width) {
      const r = pill.getBoundingClientRect();
      const pop = el("div", "coin-pop", `+${amount} 🪙${label ? " " + label : ""}`);
      pop.style.left = `${r.left + r.width / 2}px`;
      pop.style.top = `${r.bottom + 6}px`;
      document.body.appendChild(pop);
      setTimeout(() => pop.remove(), 1600);
    }
    pill.classList.remove("bump"); void pill.offsetWidth; pill.classList.add("bump");
  }

  /* ---------- Shop ---------- */
  const shop = el("div", "wallet-modal coin-shop");
  shop.setAttribute("role", "dialog");
  shop.setAttribute("aria-modal", "true");
  shop.setAttribute("aria-labelledby", "coin-shop-title");
  shop.innerHTML = `
    <div class="wallet-sheet coin-sheet">
      <button class="modal-close" type="button" aria-label="Close avatar shop">×</button>
      <p class="eyebrow">Avatar shop</p>
      <h2 id="coin-shop-title">Walk campus in style</h2>
      <p class="wallet-sub">You have <b class="coin-shop-balance"></b> 🪙. Earn ${COINS_PER_LEVEL} coins for each puzzle you solve and ${COINS_PER_TRIVIA} for each building trivia question.</p>
      <div class="coin-grid"></div>
      <p class="coin-shop-note" aria-live="polite"></p>
    </div>`;
  document.body.appendChild(shop);
  const grid = shop.querySelector(".coin-grid");
  const note = shop.querySelector(".coin-shop-note");

  function renderShop() {
    shop.querySelector(".coin-shop-balance").textContent = String(coins);
    grid.replaceChildren(...AVATARS.map(a => {
      const card = el("div", "coin-card");
      const has = owned.includes(a.id), on = equipped === a.id;
      card.classList.toggle("owned", has);
      card.classList.toggle("equipped", on);
      card.append(el("span", "coin-card-emoji", a.emoji), el("strong", "coin-card-name", a.name), el("span", "coin-card-blurb", a.blurb));
      const btn = el("button", "coin-card-btn");
      btn.type = "button";
      if (on) { btn.textContent = "✓ Walking now"; btn.disabled = true; }
      else if (has) { btn.textContent = "Use this avatar"; }
      else { btn.textContent = `Buy · ${a.price} 🪙`; btn.disabled = coins < a.price; if (coins < a.price) btn.title = `You need ${a.price - coins} more coins`; }
      btn.addEventListener("click", () => {
        if (!has) {
          if (coins < a.price) return;
          coins -= a.price; owned.push(a.id);
          write(coinsKey, coins); write(ownedKey, owned);
          note.textContent = `You bought the ${a.name}!`;
          coinSound();
        }
        equipped = a.id; write(equippedKey, equipped);
        applyAvatar(); renderPill(); renderShop();
      });
      card.append(btn);
      if (!has && coins < a.price) card.append(el("span", "coin-card-need", `${a.price - coins} more coins needed`));
      return card;
    }));
  }
  function openShop() {
    note.textContent = "";
    renderShop();
    shop.classList.add("open");
    shop.querySelector(".modal-close").focus();
  }
  function closeShop() { shop.classList.remove("open"); }
  pill.addEventListener("click", openShop);
  shop.querySelector(".modal-close").addEventListener("click", closeShop);
  shop.addEventListener("click", e => { if (e.target === shop) closeShop(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape") closeShop(); });

  /* ---------- Earning ---------- */
  document.addEventListener("upic:unlock", e => {
    const b = e.detail.building;
    // wait until the player is back on the map so they see the coins land
    setTimeout(() => addCoins(COINS_PER_LEVEL, "level:" + b.id, "puzzle solved"), 300);
  });
  document.addEventListener("upic:trivia-correct", e => {
    addCoins(COINS_PER_TRIVIA, "trivia:" + e.detail.building.id, "trivia");
  });
  document.addEventListener("upic:maprender", () => { mountPill(); applyAvatar(); });
  document.addEventListener("upic:reset", () => {
    coins = 0; owned = ["student"]; equipped = "student"; rewarded = [];
    write(coinsKey, coins); write(ownedKey, owned); write(equippedKey, equipped); write(rewardedKey, rewarded);
    setTimeout(() => { applyAvatar(); renderPill(); }, 0);
  });

  // Unlocks from before coins existed still pay out once.
  api.buildings.forEach(b => {
    if (api.isUnlocked(b.level) && !rewarded.includes("level:" + b.id)) {
      rewarded.push("level:" + b.id); coins += COINS_PER_LEVEL;
    }
  });
  write(rewardedKey, rewarded); write(coinsKey, coins);

  mountPill();
  renderPill();
  applyAvatar();
  window.UPicCoins = { balance: () => coins, open: openShop };
})();
