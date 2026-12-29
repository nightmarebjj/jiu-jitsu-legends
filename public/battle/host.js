// Uses the parent game's rules when embedded, and the bundled rules for a standalone preview.
(() => {
  let app = null;
  try { if (window.parent !== window) app = window.parent.JJLApp || null; } catch {}
  const R = app ? window.parent.Roll : window.Roll;
  const names = ["Marcus Vale", "Theo Lima", "Andre Costa", "Kenji Mori", "Dante Cruz", "Pavel Orlov", "Rafael Dias", "Noah Reyes"];
  const saveKey = "jjlGodotBattle";
  const save = Object.assign({ level: 1, results: [], taps: [] }, JSON.parse(localStorage.getItem(saveKey) || "{}"));
  let match;
  // An embedded arena belongs to an already-started parent match in Campaign or Online.
  let running = Boolean(app);
  let recorded = false;
  const movementKeys = new Set();
  const movementKeyNames = new Set(["w","a","s","d","arrowup","arrowdown","arrowleft","arrowright"]);
  function keyboardDirection() {
    const x = Number(movementKeys.has("d") || movementKeys.has("arrowright")) - Number(movementKeys.has("a") || movementKeys.has("arrowleft"));
    const y = Number(movementKeys.has("s") || movementKeys.has("arrowdown")) - Number(movementKeys.has("w") || movementKeys.has("arrowup"));
    const length = Math.hypot(x, y) || 1;
    return { x: x / length, y: y / length };
  }
  function publishKeyboardDirection() {
    if (!app) return;
    const direction = keyboardDirection();
    app.setGodotDirection(direction.x, direction.y, "keyboard");
  }
  const godotKeyCodes = {w:"KeyW",a:"KeyA",s:"KeyS",d:"KeyD",
    arrowup:"ArrowUp",arrowdown:"ArrowDown",arrowleft:"ArrowLeft",arrowright:"ArrowRight"};
  function sendGodotKey(key, pressed, echo = false) {
    const code = godotKeyCodes[key];
    if (!code) return;
    try { window.__JJL_GODOT_ONLINE_KEY__?.(pressed, code, key, echo); } catch {}
  }
  function applyMovementKey(key, pressed, echo = false) {
    const normalized = String(key || "").toLowerCase();
    if (!movementKeyNames.has(normalized)) return;
    if (pressed) movementKeys.add(normalized);
    else movementKeys.delete(normalized);
    sendGodotKey(normalized, pressed, echo);
    publishKeyboardDirection();
  }
  window.addEventListener("keydown", (event) => {
    const key = String(event.key || "").toLowerCase();
    if (!movementKeyNames.has(key)) return;
    applyMovementKey(key, true, event.repeat);
    event.preventDefault();
  }, true);
  window.addEventListener("keyup", (event) => {
    const key = String(event.key || "").toLowerCase();
    if (!movementKeyNames.has(key)) return;
    applyMovementKey(key, false, event.repeat);
  }, true);
  window.addEventListener("blur", () => window.JJL.clearMovementKeys());

  function build() {
    if (app) {
      match = app.getMatch();
      recorded = false;
      return;
    }
    const player = R.fighter("me", "You", 390, 250, save.level, false);
    const rival = R.fighter("rival", names[(save.level - 1) % names.length], 510, 250, save.level, true);
    R.balanceBot(rival, save.level, save.results, save.taps);
    match = R.create(player, rival);
    recorded = false;
  }

  function record() {
    recorded = true;
    if (app) {
      app.completeMatch();
      return;
    }
    const performance = R.campaignMatchPerformance(match, "me");
    save.results = [...save.results, { rank: save.level, performance }].slice(-10);
    save.taps = R.recentTapSamples([...save.taps, ...R.tapPaceSamples(match, "me")]);
    if (match.winner === "me") save.level = Math.min(10000, save.level + 1);
    localStorage.setItem(saveKey, JSON.stringify(save));
  }

  function snapshot() {
    const me = app?.getLocalPlayer() ?? match.players[0];
    const rival = match.players.find((player) => player !== me);
    const c = match.contest;
    const mine = c?.attacker === me.id;
    const events = match.events.map((event) => event.text);
    match.events = [];
    return JSON.stringify({
      phase: running ? match.phase : "menu",
      time: match.time,
      remaining: match.remaining,
      position: match.position,
      top: match.top,
      winner: match.winner,
      finish: match.finish?.move ?? null,
      level: rival.rank ?? rival.level,
      style: rival.style,
      events,
      players: [me, rival].map((p) => ({
        id: p.id, name: p.name, x: p.x, y: p.y, angle: p.angle, energy: p.energy, max: p.max,
        points: p.points || 0, guardMove: p.guardMove, anim: p.anim, ground: p.ground,
        position: p.position, top: p.top, lock: p.lock, fx: p.fx, cd: p.cd,
        input: { x: p.input?.x || 0, y: p.input?.y || 0 },
      })),
      contest: c ? {
        attacker: c.attacker, move: c.move, kind: c.kind, mine, left: c.at - match.time, quality: c.setup.quality,
        my_taps: mine ? c.attackTaps : c.defenseTaps, their_taps: mine ? c.defenseTaps : c.attackTaps,
      } : null,
      moves: me.loadout.map((id) => ({ name: R.moves[id].name, cost: R.moves[id].cost, ok: !app?.isSpectating() && R.eligible(match, me, R.moves[id]) })),
    });
  }

  window.JJL = {
    dpr: () => window.devicePixelRatio || 1,
    start() { if (match?.winner && app) { app.completeMatch(); return; } if (app) match = app.getMatch(); else build(); running = true; },
    setMovementKey(key, pressed) {
      applyMovementKey(key, pressed);
    },
    clearMovementKeys() {
      for (const key of movementKeys) sendGodotKey(key, false);
      movementKeys.clear();
      publishKeyboardDirection();
    },
    act(slot, source) { if (app) app.actMove(slot, source); else R.act(match, match.players[0], slot); },
    tap() { if (app) app.tapContest(); else R.tapContest(match, match.players[0]); },
    step(dt, x, y) {
      if (running) {
        if (app) {
          const keyboard = keyboardDirection();
          // The arena HUD owns the only touch stick during embedded 3D matches.
          // Use its per-frame vector; the old parent-page stick is intentionally hidden.
          const touch = { x: Number(x) || 0, y: Number(y) || 0 };
          const keyboardActive = movementKeys.size > 0;
          const stickActive = Math.hypot(touch.x, touch.y) > 0.05;
          const source = keyboardActive ? "keyboard" : stickActive ? "touch" : "";
          const directionX = keyboardActive ? keyboard.x : touch.x;
          const directionY = keyboardActive ? keyboard.y : touch.y;
          if (app.isOnline?.()) {
            app.setGodotDirection?.(directionX, directionY, source);
            match = app.getMatch();
          } else {
            match = app.advanceMatch(dt, directionX, directionY, source);
          }
        }
        else {
          match.players[0].input = { x, y };
          for (let left = Math.min(dt, 0.25); left > 0; left -= 0.05) R.tick(match, Math.min(left, 0.05));
        }
        if (match.winner && !recorded) record();
      }
      return snapshot();
    },
  };
  if (app) document.addEventListener("keydown", (event) => {
    if (event.repeat) return;
    const slot = app.controlSlot(event.key);
    if (slot < 0) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    window.JJL.act(slot, "keyboard");
  }, true);
  build();
})();
