(() => {
  "use strict";

  const MODE = {
    scoreMultiplier: 2,
    peelWidth: 13,
    tolerance: 0.15,
    idealMin: 0.42,
    idealMax: 0.62,
    maxSpeed: 4.6,
    releaseLimit: 1.2,
    reverseGrace: 0.28,
  };

  const FRUITS = [
    { name: "リンゴ", file: "apple-cut.png", size: 1, sx: 1, sy: 1.04, flesh: "#fff0cc", skin: ["#ee5948", "#c92e38", "#731720"] },
    { name: "オレンジ", file: "orange-cut.png", size: 0.9, sx: 1.04, sy: 0.96, flesh: "#ffe0aa", skin: ["#ffa13a", "#df6f20", "#803814"] },
    { name: "グレープフルーツ", file: "grapefruit-cut.png", size: 1.12, sx: 1.1, sy: 1.02, flesh: "#ffd5a0", skin: ["#ffc078", "#df7446", "#8a3a25"] },
    { name: "モモ", file: "peach-cut.png", size: 0.98, sx: 1.03, sy: 1.05, flesh: "#ffe2be", skin: ["#ff9d8d", "#e86674", "#9c354c"] },
    { name: "メロン", file: "melon-cut.png", size: 1.25, sx: 1.08, sy: 1.02, flesh: "#e8f0aa", skin: ["#a9cf73", "#70a84f", "#3d6b35"] },
    { name: "プラム", file: "plum-cut.png", size: 0.68, sx: 0.98, sy: 1.04, flesh: "#ffd2b2", skin: ["#9a4f9e", "#5e286e", "#281637"] },
    { name: "キウイ", file: "kiwi-cut.png", size: 0.78, sx: 1.05, sy: 1, flesh: "#cfe889", skin: ["#9d7b45", "#72542f", "#3d2e1f"] },
    { name: "洋ナシ", file: "pear-cut.png", size: 1.02, sx: 0.86, sy: 1.2, flesh: "#f8edb7", skin: ["#c8da64", "#94ad45", "#566d2d"] },
    { name: "バナナ", file: "banana-cut.png", size: 0.92, sx: 1.35, sy: 0.72, flesh: "#fff1bd", skin: ["#f6d94c", "#cfa92a", "#7c651b"] },
    { name: "さくらんぼ", file: "cherry-cut.png", size: 0.52, sx: 0.9, sy: 0.9, flesh: "#ffd6c0", skin: ["#e93e42", "#a7192b", "#5e101b"] },
  ];

  const LEVEL_LENGTH = [30, 42, 56, 72, 90, 110, 132, 156, 182, 210];
  const WIN_RATE = 1;
  const $ = (id) => document.getElementById(id);

  const screens = {
    title: $("titleScreen"),
    howTo: $("howToScreen"),
    game: $("gameScreen"),
    result: $("resultScreen"),
  };

  const canvas = $("gameCanvas");
  const ctx = canvas.getContext("2d");

  const ui = {
    titleContinueButton: $("titleContinueButton"),
    levelText: $("levelText"),
    scoreText: $("scoreText"),
    completeText: $("completeText"),
    timeText: $("timeText"),
    thicknessNeedle: $("thicknessNeedle"),
    startHint: $("startHint"),
    toast: $("toast"),
    bestBadge: $("bestBadge"),
    resultLevel: $("resultLevel"),
    resultScore: $("resultScore"),
    resultTime: $("resultTime"),
    bestText: $("bestText"),
  };

  const images = {};
  const outlineCache = new Map();
  const boundaryCache = new Map();
  [...FRUITS.map((fruit) => fruit.file), "knife-solid.png"].forEach((file) => {
    const img = new Image();
    img.src = `assets/${file}`;
    img.onload = () => draw();
    images[file] = img;
  });

  const state = {
    level: 1,
    fruit: FRUITS[0],
    running: false,
    started: false,
    pointerId: null,
    touching: false,
    w: 0,
    h: 0,
    dpr: 1,
    cx: 0,
    cy: 0,
    radius: 100,
    knifeX: 0,
    knifeY: 0,
    rotation: 0,
    spinVelocity: 0,
    totalLength: 0,
    levelLength: 0,
    completion: 0,
    score: 0,
    levelStartedAt: 0,
    totalTime: 0,
    resultTime: 0,
    lastFrameAt: 0,
    lastPoint: null,
    lastAngle: 0,
    releaseTime: 0,
    reverseDebt: 0,
    thickness: 0.5,
    qualitySum: 0,
    qualityCount: 0,
    peelPoints: [],
    flakes: [],
    handMotion: 0,
    clearing: false,
    raf: 0,
    toastTimer: 0,
  };

  function showScreen(name) {
    if (name === "title") updateTitleContinue();
    Object.values(screens).forEach((screen) => screen.classList.add("hidden"));
    screens[name].classList.remove("hidden");
  }

  function targetLength() {
    return LEVEL_LENGTH[state.level - 1] || LEVEL_LENGTH[LEVEL_LENGTH.length - 1];
  }

  function levelMultiplier() {
    return 1 + (state.level - 1) * 0.22;
  }

  function completedLengthBefore(level) {
    return LEVEL_LENGTH.slice(0, Math.max(0, level - 1)).reduce((sum, length) => sum + length, 0);
  }

  function bestKey() {
    return "peelMasterKnifeOnlyBest";
  }

  function getBest() {
    try {
      return JSON.parse(localStorage.getItem(bestKey())) || { score: 0, length: 0, level: 1 };
    } catch {
      return { score: 0, length: 0, level: 1 };
    }
  }

  function setBest(record) {
    localStorage.setItem(bestKey(), JSON.stringify(record));
  }

  function updateTitleContinue() {
    const best = getBest();
    ui.titleContinueButton.classList.toggle("hidden", best.level < 2);
  }

  function saveReachedLevel(level) {
    const old = getBest();
    if (level <= old.level) return;
    setBest({ ...old, level });
    updateTitleContinue();
  }

  function startGame(level = 1) {
    const startLevel = Math.max(1, Math.min(FRUITS.length, level));
    const now = performance.now();
    Object.assign(state, {
      level: startLevel,
      fruit: FRUITS[startLevel - 1],
      running: true,
      started: false,
      pointerId: null,
      touching: false,
      rotation: 0,
      spinVelocity: 0,
      totalLength: completedLengthBefore(startLevel),
      levelLength: 0,
      completion: 0,
      score: 0,
      levelStartedAt: now,
      totalTime: 0,
      resultTime: 0,
      lastFrameAt: now,
      lastPoint: null,
      lastAngle: 0,
      releaseTime: 0,
      reverseDebt: 0,
      thickness: 0.5,
      qualitySum: 0,
      qualityCount: 0,
      peelPoints: [],
      flakes: [],
      handMotion: 0,
      clearing: false,
    });
    ui.startHint.textContent = state.fruit.name;
    ui.startHint.classList.remove("hidden");
    hideToast();
    showScreen("game");
    resizeCanvas();
    updateHud();
    cancelAnimationFrame(state.raf);
    state.raf = requestAnimationFrame(loop);
  }

  function continueFromCurrentLevel() {
    startGame(state.level);
  }

  function continueFromSavedLevel() {
    const best = getBest();
    startGame(Math.max(1, best.level));
  }

  function goHome() {
    state.running = false;
    state.touching = false;
    cancelAnimationFrame(state.raf);
    showScreen("title");
  }

  function finishGame() {
    if (!state.running) return;
    commitLevelTime();
    state.running = false;
    state.touching = false;
    cancelAnimationFrame(state.raf);
    showResult();
  }

  function commitLevelTime() {
    if (!state.levelStartedAt) return;
    state.totalTime += Math.max(0, (performance.now() - state.levelStartedAt) / 1000);
    state.resultTime = state.totalTime;
    state.levelStartedAt = 0;
  }

  function currentLevelTime() {
    return state.levelStartedAt ? Math.max(0, (performance.now() - state.levelStartedAt) / 1000) : 0;
  }

  function formatTime(seconds) {
    return `${seconds.toFixed(1)}秒`;
  }

  function showResult() {
    state.score = liveScore();
    const old = getBest();
    const next = {
      score: Math.max(old.score, state.score),
      length: Math.max(old.length, state.totalLength),
      level: Math.max(old.level, state.level),
    };
    const bestUpdated = next.score > old.score || next.length > old.length || next.level > old.level;
    if (bestUpdated) setBest(next);

    ui.bestBadge.classList.toggle("hidden", !bestUpdated);
    ui.resultLevel.textContent = String(state.level);
    ui.resultScore.textContent = `${state.score.toLocaleString("ja-JP")}点`;
    ui.resultTime.textContent = formatTime(state.resultTime);
    ui.bestText.textContent = `Lv.${next.level} / ${next.score.toLocaleString("ja-JP")}点`;
    $("continueButton").classList.toggle("hidden", state.level <= 1 || state.completion >= 1);
    showScreen("result");
  }

  function loop(now) {
    if (!state.running) return;
    const dt = Math.min((now - state.lastFrameAt) / 1000, 0.04);
    state.lastFrameAt = now;
    state.rotation += state.spinVelocity * dt;
    state.spinVelocity *= state.touching ? 0.84 : 0.945;
    state.handMotion += (state.touching ? 13 : 4) * dt;

    if (state.started && !state.clearing && !state.touching) {
      state.releaseTime += dt;
      if (state.releaseTime > MODE.releaseLimit) {
        finishGame();
        return;
      }
    }

    updateHud();
    draw();
    state.raf = requestAnimationFrame(loop);
  }

  function pointerPoint(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
      time: performance.now(),
    };
  }

  function angleOf(point) {
    const p = boundaryLocal(point);
    return Math.atan2(p.y, p.x);
  }

  function radiusRatio(point) {
    const p = boundaryLocal(point);
    const img = images[state.fruit.file];
    const boundary = img?.complete && img.naturalWidth ? boundaryRadiusAt(img, state.fruit, Math.atan2(p.y, p.x)) : null;
    if (boundary) return Math.hypot(p.x, p.y) / boundary;
    return Math.hypot((point.x - state.cx) / state.fruit.sx, (point.y - state.cy) / state.fruit.sy) / state.radius;
  }

  function boundaryLocal(point) {
    const img = images[state.fruit.file];
    if (img?.complete && img.naturalWidth) {
      const box = fruitImageBox(img);
      return {
        x: (point.x - (box.x + box.w / 2)) / box.w,
        y: (point.y - (box.y + box.h / 2)) / box.h,
      };
    }
    return {
      x: (point.x - state.cx) / (state.radius * state.fruit.sx * 2.18),
      y: (point.y - state.cy) / (state.radius * state.fruit.sy * 2.18),
    };
  }

  function onPointerDown(event) {
    if (!state.running || state.pointerId !== null) return;
    const point = pointerPoint(event);
    if (radiusRatio(point) > 1.42) return;
    event.preventDefault();
    canvas.setPointerCapture?.(event.pointerId);
    state.pointerId = event.pointerId;
    state.touching = true;
    state.started = true;
    state.releaseTime = 0;
    state.lastPoint = point;
    state.lastAngle = angleOf(point);
    ui.startHint.classList.remove("hidden");
  }

  function onPointerMove(event) {
    if (!state.running || state.clearing || !state.touching || event.pointerId !== state.pointerId) return;
    event.preventDefault();
    const point = pointerPoint(event);
    const ratio = radiusRatio(point);
    const angle = angleOf(point);
    let delta = angle - state.lastAngle;
    if (delta > Math.PI) delta -= Math.PI * 2;
    if (delta < -Math.PI) delta += Math.PI * 2;

    const dt = Math.max((point.time - state.lastPoint.time) / 1000, 0.016);
    const strictness = 1 + (state.level - 1) * 0.055;
    const tolerance = MODE.tolerance / strictness;
    const distanceError = Math.abs(ratio - 1);
    const speed = Math.abs(delta) / dt;

    state.thickness = Math.max(0, Math.min(1, 1 - (ratio - (1 - tolerance)) / (tolerance * 2)));
    ui.thicknessNeedle.style.left = `${Math.round((1 - state.thickness) * 100)}%`;

    if (distanceError > tolerance * 1.9 || speed > MODE.maxSpeed / strictness) {
      finishGame();
      return;
    }

    if (delta < -0.006) {
      state.reverseDebt += Math.abs(delta);
      if (state.reverseDebt > MODE.reverseGrace / strictness) {
        finishGame();
        return;
      }
    } else {
      state.reverseDebt = Math.max(0, state.reverseDebt - Math.abs(delta) * 1.7);
    }

    if (delta > 0.001) peel(delta, dt);

    state.lastPoint = point;
    state.lastAngle = angle;
  }

  function onPointerUp(event) {
    if (!state.running || event.pointerId !== state.pointerId) return;
    event.preventDefault();
    canvas.releasePointerCapture?.(event.pointerId);
    state.pointerId = null;
    state.touching = false;
    state.releaseTime = 0;
  }

  function peel(delta, dt) {
    const quality = qualityFromThickness(state.thickness);
    const gain = delta * (targetLength() / (Math.PI * 1.72)) * (0.86 + quality * 0.24);
    state.levelLength += gain;
    state.totalLength += gain;
    state.completion = Math.min(1, state.levelLength / targetLength());
    state.spinVelocity = delta / dt;
    state.rotation += delta * 0.88;
    state.qualitySum += quality;
    state.qualityCount += 1;
    addPeelPoint(gain);
    addFlakes(Math.min(5, Math.ceil(delta * 24)));
    if (state.completion >= WIN_RATE) clearLevel();
  }

  function clearLevel() {
    if (state.clearing) return;
    if (state.level >= 10) {
      finishGame();
      return;
    }
    state.clearing = true;
    state.touching = false;
    state.pointerId = null;
    state.releaseTime = 0;
    state.spinVelocity *= 0.2;
    commitLevelTime();
    showClearToast();
    window.setTimeout(advanceLevel, 950);
  }

  function advanceLevel() {
    if (!state.running) return;
    state.level += 1;
    state.fruit = FRUITS[state.level - 1];
    saveReachedLevel(state.level);
    state.levelLength = 0;
    state.completion = 0;
    state.levelStartedAt = performance.now();
    state.reverseDebt = 0;
    state.started = false;
    state.releaseTime = 0;
    state.pointerId = null;
    state.lastPoint = null;
    state.lastAngle = 0;
    state.peelPoints = [];
    state.flakes = [];
    state.clearing = false;
    state.spinVelocity *= 0.35;
    ui.startHint.textContent = state.fruit.name;
    ui.startHint.classList.remove("hidden");
    resizeCanvas();
    showToast(`Lv.${state.level} ${state.fruit.name}`);
  }

  function qualityFromThickness(value) {
    if (value >= MODE.idealMin && value <= MODE.idealMax) return 1;
    const edge = value < MODE.idealMin ? MODE.idealMin : MODE.idealMax;
    return Math.max(0.1, 1 - Math.abs(value - edge) * 4.3);
  }

  function liveScore() {
    const quality = state.qualityCount ? state.qualitySum / state.qualityCount : 0.72;
    return Math.max(0, Math.round(state.totalLength * MODE.scoreMultiplier * levelMultiplier() + quality * state.totalLength * 12 + state.level * 180));
  }

  function updateHud() {
    ui.levelText.textContent = String(state.level);
    ui.completeText.textContent = `${Math.round(state.completion * 100)}%`;
    ui.scoreText.textContent = liveScore().toLocaleString("ja-JP");
    ui.timeText.textContent = formatTime(currentLevelTime());
  }

  function addPeelPoint(gain) {
    const count = Math.max(1, Math.ceil(gain * 1.9));
    for (let i = 0; i < count; i += 1) {
      const t = state.peelPoints.length * 0.08;
      state.peelPoints.push({ t, width: MODE.peelWidth * (0.84 + state.thickness * 0.3) });
    }
    if (state.peelPoints.length > 540) state.peelPoints.splice(0, state.peelPoints.length - 540);
  }

  function addFlakes(count) {
    for (let i = 0; i < count; i += 1) {
      state.flakes.push({
        x: state.knifeX - 10 + Math.random() * 12,
        y: state.knifeY + 12 + Math.random() * 8,
        vx: -0.7 - Math.random() * 1.6,
        vy: -0.6 + Math.random() * 1.2,
        life: 24 + Math.random() * 28,
        size: 1.4 + Math.random() * 2.6,
      });
    }
    if (state.flakes.length > 100) state.flakes.splice(0, state.flakes.length - 100);
  }

  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    state.dpr = Math.min(window.devicePixelRatio || 1, 2);
    state.w = Math.max(280, Math.floor(rect.width));
    state.h = Math.max(320, Math.floor(rect.height));
    canvas.width = Math.floor(state.w * state.dpr);
    canvas.height = Math.floor(state.h * state.dpr);
    ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
    const fruitSize = state.fruit.size || 1;
    state.cx = state.w * 0.42;
    state.cy = state.h * 0.43;
    state.radius = Math.min(state.w * 0.34, state.h * 0.235) * fruitSize;
    state.knifeX = state.cx + state.radius * 1.18;
    state.knifeY = state.cy - state.radius * 0.03;
    draw();
  }

  function draw() {
    ctx.clearRect(0, 0, state.w, state.h);
    drawRibbon();
    drawFruitImage();
    drawPeeledBands();
    drawKnifeHand();
    drawFlakes();
    drawGuide();
  }

  function drawFruitImage() {
    const img = images[state.fruit.file];
    const w = state.radius * state.fruit.sx * 2.18;
    const h = state.radius * state.fruit.sy * 2.18;
    ctx.save();
    ctx.translate(state.cx, state.cy);
    ctx.rotate(Math.sin(state.rotation) * 0.04);
    ctx.shadowColor = "transparent";
    ctx.shadowBlur = 0;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 0;
    if (img?.complete && img.naturalWidth) {
      drawImageContain(img, -w / 2, -h / 2, w, h);
    } else {
      ctx.fillStyle = state.fruit.skin[1];
      ctx.beginPath();
      ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawPeeledBands() {
    if (state.completion <= 0.01) return;
    const r = state.radius;
    ctx.save();
    ctx.translate(state.cx, state.cy);
    ctx.scale(state.fruit.sx, state.fruit.sy);
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.96, r * 0.96, 0, 0, Math.PI * 2);
    ctx.clip();
    const bands = Math.max(1, Math.ceil(state.completion * 17));
    for (let i = 0; i < bands; i += 1) {
      const t = i / 16;
      const y = -r * 0.75 + t * r * 1.5;
      const phase = state.rotation * 0.58 + i * 0.85;
      const half = r * Math.sqrt(Math.max(0.05, 1 - (y / r) ** 2));
      const width = r * (0.052 + state.completion * 0.024);
      ctx.globalAlpha = 0.55 + Math.max(0, Math.cos(phase)) * 0.34;
      ctx.strokeStyle = "rgba(110, 63, 31, 0.24)";
      ctx.lineWidth = width + 5;
      ctx.beginPath();
      ctx.ellipse(Math.sin(phase) * r * 0.09, y, half * 0.9, width * 0.36, -0.07, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 0.92;
      ctx.strokeStyle = state.fruit.flesh;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.ellipse(Math.sin(phase) * r * 0.09, y, half * 0.88, width * 0.34, -0.07, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawKnifeHand() {
    const scrape = Math.sin(state.handMotion) * (state.touching ? 6 : 2);
    const x = state.knifeX + scrape;
    const y = state.knifeY + Math.cos(state.handMotion * 0.8) * (state.touching ? 3 : 1);
    const toolScale = Math.max(0.74, Math.min(1.08, state.radius / 128));
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-0.62 + Math.sin(state.handMotion) * 0.025);
    ctx.scale(toolScale, toolScale);
    ctx.shadowColor = "transparent";
    ctx.shadowBlur = 0;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 0;
    drawKnifeImage();
    ctx.restore();
  }

  function drawHand() {
    const skin = ctx.createLinearGradient(20, -52, 80, 35);
    skin.addColorStop(0, "#ffd7b0");
    skin.addColorStop(0.55, "#e5a06f");
    skin.addColorStop(1, "#a45f3c");
    ctx.fillStyle = skin;
    ctx.beginPath();
    ctx.ellipse(60, -8, 46, 30, 0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(20, 8, 24, 13, 0.45, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 4; i += 1) {
      ctx.beginPath();
      ctx.ellipse(28 + i * 16, -33 + i * 1.5, 18, 9, -0.18, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = "rgba(122, 67, 40, 0.28)";
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i += 1) {
      ctx.beginPath();
      ctx.arc(34 + i * 16, -34, 5, 0, Math.PI);
      ctx.stroke();
    }
  }

  function drawKnifeImage() {
    const img = images["knife-solid.png"];
    ctx.save();
    ctx.translate(-24, 16);
    ctx.rotate(0.08);
    if (img?.complete && img.naturalWidth) {
      drawImageContain(img, -92, -42, 160, 78);
    } else {
      ctx.fillStyle = "#dce8ee";
      ctx.beginPath();
      ctx.moveTo(-82, 7);
      ctx.lineTo(7, 6);
      ctx.lineTo(40, 24);
      ctx.lineTo(-76, 36);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function drawRibbon() {
    if (!state.peelPoints.length) return;
    const startX = state.cx - state.radius * 1.08;
    const startY = state.cy + state.radius * 0.9;
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = state.fruit.skin[2];
    ctx.lineWidth = MODE.peelWidth + 5;
    drawRibbonPath(startX, startY);
    ctx.stroke();
    ctx.strokeStyle = state.fruit.skin[1];
    ctx.lineWidth = MODE.peelWidth;
    drawRibbonPath(startX, startY);
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,0.35)";
    ctx.lineWidth = Math.max(2, MODE.peelWidth * 0.18);
    drawRibbonPath(startX, startY - MODE.peelWidth * 0.16);
    ctx.stroke();
    ctx.restore();
  }

  function drawRibbonPath(startX, startY) {
    ctx.beginPath();
    state.peelPoints.forEach((point, index) => {
      const t = index / Math.max(1, state.peelPoints.length - 1);
      const spread = 20 + t * 48;
      const x = startX + Math.sin(point.t * 1.9) * spread + t * state.radius * 1.75;
      const y = startY + Math.cos(point.t * 1.65) * 12 + t * Math.min(150, state.h * 0.24);
      if (index === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
  }

  function drawFlakes() {
    ctx.save();
    ctx.fillStyle = state.fruit.skin[0];
    for (const flake of state.flakes) {
      flake.x += flake.vx;
      flake.y += flake.vy;
      flake.vy += 0.036;
      flake.life -= 1;
      ctx.globalAlpha = Math.max(0, flake.life / 52);
      ctx.beginPath();
      ctx.arc(flake.x, flake.y, flake.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    state.flakes = state.flakes.filter((flake) => flake.life > 0);
  }

  function drawGuide() {
    if (state.started) return;
    const img = images[state.fruit.file];
    const points = img?.complete && img.naturalWidth ? fruitOutlinePoints(img, state.fruit) : null;
    ctx.save();
    ctx.globalAlpha = 0.36;
    ctx.strokeStyle = "#fff8dc";
    ctx.lineWidth = 4;
    ctx.setLineDash([12, 10]);
    if (points?.length) {
      drawImageOutlineGuide(img, points);
    } else {
      drawEllipseGuide();
    }
    ctx.setLineDash([]);
    ctx.fillStyle = "#fff8dc";
    ctx.beginPath();
    const arrowX = state.radius * state.fruit.sx * 1.08;
    const arrowY = state.radius * state.fruit.sy * 1.08;
    ctx.moveTo(state.cx + arrowX * 0.2, state.cy - arrowY * 1.02);
    ctx.lineTo(state.cx + arrowX * 0.38, state.cy - arrowY * 0.94);
    ctx.lineTo(state.cx + arrowX * 0.2, state.cy - arrowY * 0.84);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawEllipseGuide() {
    ctx.beginPath();
    ctx.ellipse(state.cx, state.cy, state.radius * state.fruit.sx * 1.04, state.radius * state.fruit.sy * 1.04, 0, -0.45, Math.PI * 1.55);
    ctx.stroke();
  }

  function drawImageOutlineGuide(img, points) {
    const box = fruitImageBox(img);
    ctx.beginPath();
    points.forEach((point, index) => {
      const x = box.x + box.w / 2 + point.x * box.w * 1.03;
      const y = box.y + box.h / 2 + point.y * box.h * 1.03;
      if (index === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
  }

  function fruitOutlinePoints(img, fruit) {
    const key = `${img.src}:${fruit.file}:guide`;
    if (outlineCache.has(key)) return outlineCache.get(key);
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const localCtx = canvas.getContext("2d", { willReadFrequently: true });
    localCtx.drawImage(img, 0, 0);
    const { data, width, height } = localCtx.getImageData(0, 0, canvas.width, canvas.height);
    const cx = width / 2;
    const cy = height / 2;
    const maxR = Math.hypot(width, height) / 2;
    const start = -0.45;
    const end = Math.PI * 1.55;
    const steps = 150;
    const points = [];
    for (let i = 0; i < steps; i += 1) {
      const angle = start + ((end - start) * i) / (steps - 1);
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      for (let r = maxR; r >= 0; r -= 1) {
        const x = Math.round(cx + cos * r);
        const y = Math.round(cy + sin * r);
        if (x < 0 || x >= width || y < 0 || y >= height) continue;
        if (isPeelPixel(data, (y * width + x) * 4, fruit)) {
          points.push({ x: (x - cx) / width, y: (y - cy) / height });
          break;
        }
      }
    }
    const result = points.length > steps * 0.55 ? points : null;
    outlineCache.set(key, result);
    return result;
  }

  function boundaryRadiusAt(img, fruit, angle) {
    const points = fruitBoundaryPoints(img, fruit);
    if (!points?.length) return null;
    let best = null;
    let bestDelta = Infinity;
    for (const point of points) {
      let delta = Math.abs(point.angle - angle);
      if (delta > Math.PI) delta = Math.PI * 2 - delta;
      if (delta < bestDelta) {
        bestDelta = delta;
        best = point;
      }
    }
    return best?.radius || null;
  }

  function fruitBoundaryPoints(img, fruit) {
    const key = `${img.src}:${fruit.file}:boundary`;
    if (boundaryCache.has(key)) return boundaryCache.get(key);
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const localCtx = canvas.getContext("2d", { willReadFrequently: true });
    localCtx.drawImage(img, 0, 0);
    const { data, width, height } = localCtx.getImageData(0, 0, canvas.width, canvas.height);
    const cx = width / 2;
    const cy = height / 2;
    const maxR = Math.hypot(width, height) / 2;
    const steps = 240;
    const points = [];
    for (let i = 0; i < steps; i += 1) {
      const angle = -Math.PI + (Math.PI * 2 * i) / steps;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      for (let r = maxR; r >= 0; r -= 1) {
        const x = Math.round(cx + cos * r);
        const y = Math.round(cy + sin * r);
        if (x < 0 || x >= width || y < 0 || y >= height) continue;
        if (isPeelPixel(data, (y * width + x) * 4, fruit)) {
          points.push({ angle, radius: Math.hypot((x - cx) / width, (y - cy) / height) });
          break;
        }
      }
    }
    const result = points.length > steps * 0.55 ? points : null;
    boundaryCache.set(key, result);
    return result;
  }

  function isPeelPixel(data, index, fruit) {
    const alpha = data[index + 3];
    if (alpha <= 24) return false;
    if (fruit.file.includes("cherry")) {
      const red = data[index];
      const green = data[index + 1];
      const blue = data[index + 2];
      return red >= 135 && red > green * 1.2 && red > blue * 1.2;
    }
    return true;
  }

  function fruitImageBox(img) {
    const w = state.radius * state.fruit.sx * 2.18;
    const h = state.radius * state.fruit.sy * 2.18;
    return containRect(img, state.cx - w / 2, state.cy - h / 2, w, h);
  }

  function drawImageContain(img, x, y, w, h) {
    const box = containRect(img, x, y, w, h);
    ctx.drawImage(img, box.x, box.y, box.w, box.h);
  }

  function containRect(img, x, y, w, h) {
    const scale = Math.min(w / img.naturalWidth, h / img.naturalHeight);
    const dw = img.naturalWidth * scale;
    const dh = img.naturalHeight * scale;
    return { x: x + (w - dw) / 2, y: y + (h - dh) / 2, w: dw, h: dh };
  }

  function showToast(text) {
    ui.toast.textContent = text;
    ui.toast.classList.remove("hidden");
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(hideToast, 1100);
  }

  function showClearToast() {
    ui.toast.innerHTML = "CLEAR!<small>次のフルーツへ</small>";
    ui.toast.classList.add("clear-toast");
    ui.toast.classList.remove("hidden");
    clearTimeout(state.toastTimer);
  }

  function hideToast() {
    ui.toast.classList.remove("clear-toast");
    ui.toast.classList.add("hidden");
  }

  $("startButton").addEventListener("click", () => startGame());
  $("titleContinueButton").addEventListener("click", continueFromSavedLevel);
  $("howToButton").addEventListener("click", () => showScreen("howTo"));
  $("howToBackButton").addEventListener("click", () => showScreen("title"));
  $("homeInGameButton").addEventListener("click", goHome);
  $("continueButton").addEventListener("click", continueFromCurrentLevel);
  $("retryButton").addEventListener("click", () => startGame());
  $("titleButton").addEventListener("click", () => showScreen("title"));

  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerUp);
  window.addEventListener("resize", resizeCanvas);
  window.addEventListener("orientationchange", () => setTimeout(resizeCanvas, 120));

  updateTitleContinue();
  resizeCanvas();
})();
