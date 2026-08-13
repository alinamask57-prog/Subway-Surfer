"use strict";

/*
  METRO RUSH
  Original pseudo-3D endless runner.
  No external libraries or assets required.
*/

const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d", { alpha: false });

const hud = document.getElementById("hud");
const scoreEl = document.getElementById("score");
const distanceEl = document.getElementById("distance");
const coinsEl = document.getElementById("coins");
const speedEl = document.getElementById("speed");
const powerStatus = document.getElementById("powerStatus");

const startScreen = document.getElementById("startScreen");
const pauseScreen = document.getElementById("pauseScreen");
const gameOverScreen = document.getElementById("gameOverScreen");

const playBtn = document.getElementById("playBtn");
const resumeBtn = document.getElementById("resumeBtn");
const pauseRestartBtn = document.getElementById("pauseRestartBtn");
const restartBtn = document.getElementById("restartBtn");
const menuBtn = document.getElementById("menuBtn");
const pauseBtn = document.getElementById("pauseBtn");

const finalScoreEl = document.getElementById("finalScore");
const finalCoinsEl = document.getElementById("finalCoins");
const bestScoreEl = document.getElementById("bestScore");
const startBestEl = document.getElementById("startBest");
const flash = document.getElementById("flash");
const mobileControls = document.getElementById("mobileControls");

let W = 0;
let H = 0;
let DPR = 1;

const TAU = Math.PI * 2;

let state = "menu";
let lastTime = 0;
let elapsed = 0;

const game = {
  score: 0,
  coins: 0,
  distance: 0,
  speed: 15,
  baseSpeed: 15,
  maxSpeed: 40,

  lane: 1,
  targetLane: 1,

  jumpY: 0,
  jumpVelocity: 0,
  sliding: false,
  slideTimer: 0,

  spawnTimer: 0,
  coinTimer: 0,
  powerTimer: 0,

  obstacles: [],
  coinsList: [],
  powers: [],
  particles: [],

  magnetTimer: 0,
  shieldTimer: 0,
  boostTimer: 0,

  shake: 0,
  worldOffset: 0,
  cityOffset: 0,

  dayNight: 0
};

const HIGH_SCORE_KEY = "metroRushHighScore";

function getHighScore() {
  return Number(localStorage.getItem(HIGH_SCORE_KEY) || 0);
}

function saveHighScore(value) {
  const best = Math.max(getHighScore(), Math.floor(value));
  localStorage.setItem(HIGH_SCORE_KEY, String(best));
  return best;
}

startBestEl.textContent = getHighScore();

function resize() {
  W = window.innerWidth;
  H = window.innerHeight;
  DPR = Math.min(window.devicePixelRatio || 1, 2);

  canvas.width = Math.floor(W * DPR);
  canvas.height = Math.floor(H * DPR);

  canvas.style.width = W + "px";
  canvas.style.height = H + "px";

  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
}

window.addEventListener("resize", resize);
resize();

/* -------------------------------------------------------
   Audio
------------------------------------------------------- */

let audioCtx = null;

function initAudio() {
  if (!audioCtx) {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (AudioContext) {
      audioCtx = new AudioContext();
    }
  }

  if (audioCtx && audioCtx.state === "suspended") {
    audioCtx.resume();
  }
}

function sound(type) {
  if (!audioCtx) return;

  const now = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();

  osc.connect(gain);
  gain.connect(audioCtx.destination);

  let f1 = 440;
  let f2 = 440;
  let duration = 0.08;
  let volume = 0.05;
  let wave = "sine";

  if (type === "coin") {
    f1 = 700;
    f2 = 1150;
    duration = 0.09;
    volume = 0.07;
  } else if (type === "jump") {
    f1 = 260;
    f2 = 620;
    duration = 0.16;
    volume = 0.05;
  } else if (type === "power") {
    f1 = 320;
    f2 = 900;
    duration = 0.28;
    volume = 0.07;
  } else if (type === "collision") {
    f1 = 120;
    f2 = 55;
    duration = 0.25;
    volume = 0.1;
    wave = "sawtooth";
  } else if (type === "click") {
    f1 = 500;
    f2 = 650;
    duration = 0.05;
    volume = 0.035;
  } else if (type === "boost") {
    f1 = 300;
    f2 = 1200;
    duration = 0.35;
    volume = 0.06;
  }

  osc.type = wave;
  osc.frequency.setValueAtTime(f1, now);
  osc.frequency.exponentialRampToValueAtTime(Math.max(40, f2), now + duration);

  gain.gain.setValueAtTime(volume, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

  osc.start(now);
  osc.stop(now + duration);
}

/* -------------------------------------------------------
   Game helpers
------------------------------------------------------- */

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function rand(min, max) {
  return Math.random() * (max - min) + min;
}

function randomInt(min, max) {
  return Math.floor(rand(min, max + 1));
}

function laneX(lane, depth = 0) {
  const center = W * 0.5;
  const roadWidth = W * (0.18 + depth * 0.47);
  return center + (lane - 1) * (roadWidth / 3);
}

function roadWidthAt(depth) {
  return W * (0.17 + depth * 0.51);
}

function depthY(depth) {
  const horizon = H * 0.34;
  const bottom = H * 0.94;
  const curve = Math.pow(clamp(depth, 0, 1), 1.55);
  return horizon + (bottom - horizon) * curve;
}

function depthScale(depth) {
  return 0.12 + Math.pow(clamp(depth, 0, 1), 1.25) * 1.12;
}

function playerGroundY() {
  return H * 0.82;
}

function playerX() {
  return laneX(game.lane, 1);
}

function isMobile() {
  return window.matchMedia("(max-width: 700px)").matches;
}

function resetGame() {
  game.score = 0;
  game.coins = 0;
  game.distance = 0;
  game.speed = 15;
  game.baseSpeed = 15;

  game.lane = 1;
  game.targetLane = 1;

  game.jumpY = 0;
  game.jumpVelocity = 0;
  game.sliding = false;
  game.slideTimer = 0;

  game.spawnTimer = 0.8;
  game.coinTimer = 0.45;
  game.powerTimer = 4;

  game.obstacles.length = 0;
  game.coinsList.length = 0;
  game.powers.length = 0;
  game.particles.length = 0;

  game.magnetTimer = 0;
  game.shieldTimer = 0;
  game.boostTimer = 0;

  game.shake = 0;
  game.worldOffset = 0;
  game.cityOffset = 0;
  game.dayNight = 0;
}

function startGame() {
  initAudio();
  sound("click");

  resetGame();
  state = "playing";

  startScreen.classList.add("hidden");
  gameOverScreen.classList.add("hidden");
  pauseScreen.classList.add("hidden");

  hud.classList.remove("hidden");
  document.getElementById("hintBar").classList.remove("hidden");

  if (isMobile()) {
    mobileControls.classList.remove("hidden");
  } else {
    mobileControls.classList.add("hidden");
  }

  updateHUD();
}

function pauseGame() {
  if (state !== "playing") return;

  state = "paused";
  pauseScreen.classList.remove("hidden");
  mobileControls.classList.add("hidden");
  sound("click");
}

function resumeGame() {
  if (state !== "paused") return;

  state = "playing";
  pauseScreen.classList.add("hidden");

  if (isMobile()) {
    mobileControls.classList.remove("hidden");
  }

  sound("click");
  lastTime = performance.now();
}

function gameOver() {
  if (state !== "playing") return;

  state = "gameover";
  sound("collision");

  game.shake = 22;
  flash.style.opacity = "1";

  setTimeout(() => {
    flash.style.opacity = "0";
  }, 130);

  const best = saveHighScore(game.score);

  finalScoreEl.textContent = Math.floor(game.score);
  finalCoinsEl.textContent = game.coins;
  bestScoreEl.textContent = best;

  gameOverScreen.classList.remove("hidden");
  mobileControls.classList.add("hidden");

  hud.classList.add("hidden");
  document.getElementById("hintBar").classList.add("hidden");
}

function mainMenu() {
  state = "menu";
  resetGame();

  gameOverScreen.classList.add("hidden");
  pauseScreen.classList.add("hidden");
  hud.classList.add("hidden");
  mobileControls.classList.add("hidden");
  document.getElementById("hintBar").classList.add("hidden");
  startScreen.classList.remove("hidden");

  startBestEl.textContent = getHighScore();
}

/* -------------------------------------------------------
   Player controls
------------------------------------------------------- */

function moveLeft() {
  if (state !== "playing") return;

  game.targetLane = clamp(game.targetLane - 1, 0, 2);
  sound("click");
}

function moveRight() {
  if (state !== "playing") return;

  game.targetLane = clamp(game.targetLane + 1, 0, 2);
  sound("click");
}

function jump() {
  if (state !== "playing") return;

  if (game.jumpY <= 0.01 && !game.sliding) {
    game.jumpVelocity = 16.8;
    sound("jump");
  }
}

function slide() {
  if (state !== "playing") return;

  if (game.jumpY < 0.2) {
    game.sliding = true;
    game.slideTimer = 0.62;
  }
}

function handleAction(action) {
  if (action === "left") moveLeft();
  if (action === "right") moveRight();
  if (action === "jump") jump();
  if (action === "slide") slide();
}

window.addEventListener("keydown", (event) => {
  if (
    ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", " "].includes(
      event.key
    )
  ) {
    event.preventDefault();
  }

  if (event.repeat && ["p", "P"].includes(event.key)) return;

  switch (event.key) {
    case "ArrowLeft":
    case "a":
    case "A":
      moveLeft();
      break;

    case "ArrowRight":
    case "d":
    case "D":
      moveRight();
      break;

    case "ArrowUp":
    case "w":
    case "W":
    case " ":
      jump();
      break;

    case "ArrowDown":
    case "s":
    case "S":
      slide();
      break;

    case "p":
    case "P":
      if (state === "playing") pauseGame();
      else if (state === "paused") resumeGame();
      break;

    case "Escape":
      if (state === "playing") pauseGame();
      break;
  }
});

/* Touch/swipe */

let touchStartX = 0;
let touchStartY = 0;
let touchStartTime = 0;

canvas.addEventListener(
  "touchstart",
  (event) => {
    const touch = event.changedTouches[0];
    touchStartX = touch.clientX;
    touchStartY = touch.clientY;
    touchStartTime = performance.now();
  },
  { passive: true }
);

canvas.addEventListener(
  "touchend",
  (event) => {
    if (state !== "playing") return;

    const touch = event.changedTouches[0];
    const dx = touch.clientX - touchStartX;
    const dy = touch.clientY - touchStartY;
    const duration = performance.now() - touchStartTime;

    if (duration > 700) return;

    const absX = Math.abs(dx);
    const absY = Math.abs(dy);

    if (Math.max(absX, absY) < 28) return;

    if (absX > absY) {
      if (dx > 0) moveRight();
      else moveLeft();
    } else {
      if (dy < 0) jump();
      else slide();
    }
  },
  { passive: true }
);

document.querySelectorAll("#mobileControls button").forEach((button) => {
  button.addEventListener("touchstart", (event) => {
    event.preventDefault();
    handleAction(button.dataset.action);
  });
});

/* -------------------------------------------------------
   Spawning
------------------------------------------------------- */

function spawnObstacle() {
  const difficulty = clamp(game.distance / 1200, 0, 1);

  const types = [
    "lowBarrier",
    "highBarrier",
    "trackBlock",
    "train",
    "station"
  ];

  let type = types[randomInt(0, types.length - 1)];

  /*
    Higher difficulty introduces more trains and station barriers.
  */
  if (difficulty > 0.45 && Math.random() < 0.3) {
    type = Math.random() < 0.5 ? "train" : "station";
  }

  const lane = randomInt(0, 2);

  game.obstacles.push({
    type,
    lane,
    z: 0,
    speedFactor: rand(0.92, 1.08),
    passed: false,
    hit: false,
    bob: rand(0, TAU)
  });

  /*
    Occasionally create a second obstacle, but never block all lanes.
  */
  if (Math.random() < 0.23 + difficulty * 0.18) {
    let secondLane = randomInt(0, 2);

    while (secondLane === lane) {
      secondLane = randomInt(0, 2);
    }

    game.obstacles.push({
      type: Math.random() < 0.5 ? "lowBarrier" : "trackBlock",
      lane: secondLane,
      z: -0.015,
      speedFactor: rand(0.94, 1.04),
      passed: false,
      hit: false,
      bob: rand(0, TAU)
    });
  }
}

function spawnCoinPattern() {
  const pattern = randomInt(0, 3);
  const lane = randomInt(0, 2);

  if (pattern === 0) {
    for (let i = 0; i < 7; i++) {
      game.coinsList.push({
        lane,
        z: -i * 0.075,
        y: 0.06,
        spin: rand(0, TAU),
        collected: false
      });
    }
  }

  if (pattern === 1) {
    for (let i = 0; i < 8; i++) {
      game.coinsList.push({
        lane,
        z: -i * 0.07,
        y: 0.06 + Math.sin(i * 0.8) * 0.1,
        spin: rand(0, TAU),
        collected: false
      });
    }
  }

  if (pattern === 2) {
    const startLane = randomInt(0, 2);
    for (let i = 0; i < 8; i++) {
      const currentLane =
        i % 3 === 0
          ? startLane
          : i % 3 === 1
            ? clamp(startLane + 1, 0, 2)
            : clamp(startLane - 1, 0, 2);

      game.coinsList.push({
        lane: currentLane,
        z: -i * 0.065,
        y: 0.07,
        spin: rand(0, TAU),
        collected: false
      });
    }
  }

  if (pattern === 3) {
    for (let i = 0; i < 6; i++) {
      game.coinsList.push({
        lane: lane,
        z: -i * 0.08,
        y: 0.26 + i * 0.015,
        spin: rand(0, TAU),
        collected: false
      });
    }
  }
}

function spawnPower() {
  const types = ["magnet", "shield", "boost"];
  const type = types[randomInt(0, types.length - 1)];

  game.powers.push({
    type,
    lane: randomInt(0, 2),
    z: 0,
    y: 0.08,
    rotation: rand(0, TAU),
    collected: false
  });
}

/* -------------------------------------------------------
   Particles
------------------------------------------------------- */

function addParticles(x, y, count, type = "coin") {
  for (let i = 0; i < count; i++) {
    const angle = rand(0, TAU);
    const speed = rand(35, 160);

    game.particles.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: rand(0.3, 0.75),
      maxLife: 0.75,
      size: rand(2, 6),
      type
    });
  }
}

function updateParticles(dt) {
  for (let i = game.particles.length - 1; i >= 0; i--) {
    const p = game.particles[i];

    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 150 * dt;

    if (p.life <= 0) {
      game.particles.splice(i, 1);
    }
  }
}

function drawParticles() {
  for (const p of game.particles) {
    const alpha = clamp(p.life / p.maxLife, 0, 1);

    ctx.globalAlpha = alpha;

    if (p.type === "coin") {
      ctx.fillStyle = "#ffe34b";
    } else if (p.type === "shield") {
      ctx.fillStyle = "#63e9ff";
    } else if (p.type === "boost") {
      ctx.fillStyle = "#ff6d3d";
    } else {
      ctx.fillStyle = "#fff";
    }

    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, TAU);
    ctx.fill();
  }

  ctx.globalAlpha = 1;
}

/* -------------------------------------------------------
   Collision
------------------------------------------------------- */

function playerCollisionBox() {
  const x = playerX();

  const baseY = playerGroundY() - game.jumpY * H * 0.18;

  const height = game.sliding ? 48 : 88;

  return {
    left: x - 22,
    right: x + 22,
    top: baseY - height,
    bottom: baseY
  };
}

function obstacleCollisionBox(obstacle) {
  const depth = clamp(obstacle.z, 0, 1);
  const x = laneX(obstacle.lane, depth);
  const y = depthY(depth);
  const scale = depthScale(depth);

  let width = 60 * scale;
  let height = 70 * scale;
  let top = y - height;
  let bottom = y;

  if (obstacle.type === "train") {
    width = 78 * scale;
    height = 145 * scale;
    top = y - height;
  } else if (obstacle.type === "station") {
    width = 80 * scale;
    height = 100 * scale;
    top = y - height;
  } else if (obstacle.type === "lowBarrier") {
    width = 82 * scale;
    height = 45 * scale;
    top = y - height;
  } else if (obstacle.type === "highBarrier") {
    width = 75 * scale;
    height = 105 * scale;
    top = y - height;
  } else if (obstacle.type === "trackBlock") {
    width = 52 * scale;
    height = 52 * scale;
    top = y - height;
  }

  return {
    left: x - width / 2,
    right: x + width / 2,
    top,
    bottom
  };
}

function boxesOverlap(a, b) {
  return (
    a.left < b.right &&
    a.right > b.left &&
    a.top < b.bottom &&
    a.bottom > b.top
  );
}

function obstacleCanHit(obstacle) {
  if (obstacle.type === "lowBarrier") {
    /*
      Low barriers can be jumped.
      A small jump is not enough.
    */
    return game.jumpY < 0.18;
  }

  if (obstacle.type === "highBarrier") {
    /*
      High barriers require sliding.
    */
    return !game.sliding;
  }

  return true;
}

function checkObstacleCollision(obstacle) {
  if (obstacle.hit || obstacle.z < 0.78 || obstacle.z > 1.08) {
    return false;
  }

  if (obstacle.lane !== game.lane) {
    return false;
  }

  if (!obstacleCanHit(obstacle)) {
    return false;
  }

  const player = playerCollisionBox();
  const obstacleBox = obstacleCollisionBox(obstacle);

  return boxesOverlap(player, obstacleBox);
}

function useShield() {
  if (game.shieldTimer > 0) {
    game.shieldTimer = 0;
    addParticles(playerX(), playerGroundY() - 60, 35, "shield");
    game.shake = 7;
    sound("power");
    return true;
  }

  return false;
}

/* -------------------------------------------------------
   Power-up collection
------------------------------------------------------- */

function collectPower(power) {
  if (power.collected) return;

  power.collected = true;

  if (power.type === "magnet") {
    game.magnetTimer = 8;
  }

  if (power.type === "shield") {
    game.shieldTimer = 10;
  }

  if (power.type === "boost") {
    game.boostTimer = 5;
    sound("boost");
  } else {
    sound("power");
  }

  addParticles(playerX(), playerGroundY() - 55, 30, power.type);
}

/* -------------------------------------------------------
   Coin collection
------------------------------------------------------- */

function collectCoin(coin) {
  if (coin.collected) return;

  coin.collected = true;
  game.coins += 1;
  game.score += 25;

  const x = laneX(coin.lane, 1);
  const y = playerGroundY() - 45 - coin.y * 130;

  addParticles(x, y, 13, "coin");
  sound("coin");
}

/* -------------------------------------------------------
   Update
------------------------------------------------------- */

function update(dt) {
  elapsed += dt;

  /*
    Difficulty and speed increase continuously.
  */
  game.baseSpeed = clamp(
    15 + game.distance * 0.018,
    15,
    game.maxSpeed
  );

  game.speed = game.baseSpeed;

  if (game.boostTimer > 0) {
    game.boostTimer -= dt;
    game.speed += 11;
  }

  if (game.magnetTimer > 0) game.magnetTimer -= dt;
  if (game.shieldTimer > 0) game.shieldTimer -= dt;

  game.distance += game.speed * dt * 1.8;
  game.score += game.speed * dt * 2.5;

  game.worldOffset += game.speed * dt * 0.06;
  game.cityOffset += game.speed * dt * 0.018;

  game.dayNight += dt * 0.014;
  if (game.dayNight > TAU) game.dayNight -= TAU;

  /*
    Smooth lane movement.
  */
  const laneDiff = game.targetLane - game.lane;
  game.lane += laneDiff * Math.min(1, dt * 11);

  if (Math.abs(laneDiff) < 0.002) {
    game.lane = game.targetLane;
  }

  /*
    Jump physics.
  */
  if (game.jumpY > 0 || game.jumpVelocity > 0) {
    game.jumpVelocity -= 39 * dt;
    game.jumpY += game.jumpVelocity * dt;

    if (game.jumpY <= 0) {
      game.jumpY = 0;
      game.jumpVelocity = 0;
    }
  }

  /*
    Slide.
  */
  if (game.slideTimer > 0) {
    game.slideTimer -= dt;

    if (game.slideTimer <= 0) {
      game.slideTimer = 0;
      game.sliding = false;
    }
  }

  /*
    Obstacle spawning.
  */
  game.spawnTimer -= dt;

  const difficulty = clamp(game.distance / 1000, 0, 1);

  if (game.spawnTimer <= 0) {
    spawnObstacle();

    const minGap = Math.max(0.48, 0.92 - difficulty * 0.3);
    game.spawnTimer = rand(minGap, minGap + 0.5);
  }

  /*
    Coin spawning.
  */
  game.coinTimer -= dt;

  if (game.coinTimer <= 0) {
    spawnCoinPattern();
    game.coinTimer = rand(1.0, 1.75);
  }

  /*
    Power spawning.
  */
  game.powerTimer -= dt;

  if (game.powerTimer <= 0) {
    if (Math.random() < 0.75) {
      spawnPower();
    }

    game.powerTimer = rand(7, 12);
  }

  /*
    Move obstacles toward player.
  */
  const travel = game.speed * dt * 0.025;

  for (let i = game.obstacles.length - 1; i >= 0; i--) {
    const obstacle = game.obstacles[i];

    obstacle.z += travel * obstacle.speedFactor;

    if (checkObstacleCollision(obstacle)) {
      if (useShield()) {
        obstacle.hit = true;
      } else {
        gameOver();
        return;
      }
    }

    if (!obstacle.passed && obstacle.z > 1.02) {
      obstacle.passed = true;
      game.score += 50;
    }

    if (obstacle.z > 1.18) {
      game.obstacles.splice(i, 1);
    }
  }

  /*
    Move coins.
  */
  for (let i = game.coinsList.length - 1; i >= 0; i--) {
    const coin = game.coinsList[i];

    coin.z += travel * 1.04;
    coin.spin += dt * 8;

    let currentX = laneX(coin.lane, clamp(coin.z, 0, 1));

    /*
      Magnet pulls coins toward player lane.
    */
    if (game.magnetTimer > 0 && coin.z > 0.58 && coin.z < 1.05) {
      coin.lane += (game.lane - coin.lane) * dt * 8;

      currentX = laneX(coin.lane, clamp(coin.z, 0, 1));
    }

    if (!coin.collected && coin.z > 0.78 && coin.z < 1.08) {
      const px = playerX();
      const py = playerGroundY() - 45 - game.jumpY * H * 0.16;
      const cy = depthY(clamp(coin.z, 0, 1)) - coin.y * H * 0.25;

      if (
        Math.abs(px - currentX) < 42 &&
        Math.abs(py - cy) < 70
      ) {
        collectCoin(coin);
      }
    }

    if (coin.z > 1.16 || coin.collected) {
      game.coinsList.splice(i, 1);
    }
  }

  /*
    Move power-ups.
  */
  for (let i = game.powers.length - 1; i >= 0; i--) {
    const power = game.powers[i];

    power.z += travel * 0.98;
    power.rotation += dt * 3;

    if (!power.collected && power.z > 0.76 && power.z < 1.08) {
      const x = laneX(power.lane, clamp(power.z, 0, 1));
      const y = depthY(clamp(power.z, 0, 1)) - power.y * H * 0.22;

      if (
        power.lane === game.lane &&
        Math.abs(playerX() - x) < 48 &&
        Math.abs((playerGroundY() - 45) - y) < 75
      ) {
        collectPower(power);
      }
    }

    if (power.z > 1.16 || power.collected) {
      game.powers.splice(i, 1);
    }
  }

  updateParticles(dt);

  if (game.shake > 0) {
    game.shake -= dt * 38;
    if (game.shake < 0) game.shake = 0;
  }

  updateHUD();
}

function updateHUD() {
  scoreEl.textContent = Math.floor(game.score).toLocaleString();
  coinsEl.textContent = game.coins;
  distanceEl.textContent = Math.floor(game.distance) + " m";

  const displaySpeed = Math.round(game.speed * 5.3);
  speedEl.textContent = displaySpeed;

  const tags = [];

  if (game.magnetTimer > 0) {
    tags.push(
      `<div class="powerTag">🧲 MAGNET ${game.magnetTimer.toFixed(1)}s</div>`
    );
  }

  if (game.shieldTimer > 0) {
    tags.push(
      `<div class="powerTag">🛡 SHIELD ${game.shieldTimer.toFixed(1)}s</div>`
    );
  }

  if (game.boostTimer > 0) {
    tags.push(
      `<div class="powerTag">⚡ BOOST ${game.boostTimer.toFixed(1)}s</div>`
    );
  }

  powerStatus.innerHTML = tags.join("");
}

/* -------------------------------------------------------
   Drawing
------------------------------------------------------- */

function draw() {
  ctx.save();

  if (game.shake > 0) {
    ctx.translate(
      rand(-game.shake, game.shake),
      rand(-game.shake, game.shake)
    );
  }

  drawSky();
  drawCity();
  drawTunnel();
  drawRoad();
  drawRails();
  drawStreetLights();
  drawObjects();
  drawPlayer();
  drawParticles();

  ctx.restore();
}

function drawSky() {
  const night = (Math.sin(game.dayNight) + 1) / 2;

  const sky = ctx.createLinearGradient(0, 0, 0, H);

  if (night < 0.52) {
    sky.addColorStop(0, "#183d62");
    sky.addColorStop(0.45, "#267da0");
    sky.addColorStop(0.72, "#6db5b2");
    sky.addColorStop(1, "#d1a56d");
  } else {
    sky.addColorStop(0, "#030817");
    sky.addColorStop(0.45, "#091c34");
    sky.addColorStop(0.72, "#123951");
    sky.addColorStop(1, "#1d3b43");
  }

  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  /*
    Sun/moon.
  */
  const celestialX = W * (0.18 + ((game.dayNight / TAU) % 1) * 0.64);
  const celestialY = H * 0.16;

  ctx.beginPath();
  ctx.arc(celestialX, celestialY, Math.max(25, W * 0.025), 0, TAU);

  if (night < 0.52) {
    ctx.fillStyle = "rgba(255,235,155,0.9)";
    ctx.shadowColor = "rgba(255,225,110,0.5)";
  } else {
    ctx.fillStyle = "rgba(190,220,255,0.85)";
    ctx.shadowColor = "rgba(100,190,255,0.35)";
  }

  ctx.shadowBlur = 30;
  ctx.fill();
  ctx.shadowBlur = 0;
}

function drawCity() {
  const horizon = H * 0.34;
  const buildingBase = horizon + H * 0.06;

  /*
    Distant skyline.
  */
  ctx.save();

  ctx.fillStyle = "rgba(6,16,29,0.72)";

  const buildingWidth = Math.max(45, W * 0.045);
  const offset = (game.cityOffset % buildingWidth);

  for (let x = -buildingWidth * 2; x < W + buildingWidth * 2; x += buildingWidth) {
    const index = Math.floor((x + offset) / buildingWidth);
    const height =
      H *
      (0.045 +
        (((index * 31) % 9) / 9) * 0.09);

    ctx.fillRect(
      x - offset,
      buildingBase - height,
      buildingWidth - 5,
      height
    );

    ctx.fillStyle = "rgba(74,157,190,0.25)";

    for (
      let wy = buildingBase - height + 12;
      wy < buildingBase - 6;
      wy += 17
    ) {
      ctx.fillRect(x - offset + 10, wy, 5, 5);
      ctx.fillRect(x - offset + 25, wy + 5, 5, 5);
    }

    ctx.fillStyle = "rgba(6,16,29,0.72)";
  }

  /*
    Side foreground buildings.
  */
  const leftBuilding = W * 0.16;
  const rightBuilding = W * 0.84;

  drawBuildingCluster(0, horizon + 10, leftBuilding, 0.32);
  drawBuildingCluster(rightBuilding, horizon + 8, W - rightBuilding, 0.3);

  ctx.restore();
}

function drawBuildingCluster(x, y, width, heightFactor) {
  const h = H * heightFactor;

  ctx.fillStyle = "rgba(5,12,22,0.85)";
  ctx.fillRect(x, y - h, width, h);

  ctx.fillStyle = "rgba(48,130,164,0.28)";

  const rows = Math.floor(h / 24);
  const cols = Math.max(2, Math.floor(width / 22));

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if ((r + c) % 3 !== 0) {
        ctx.fillRect(
          x + 7 + c * 22,
          y - h + 10 + r * 24,
          7,
          7
        );
      }
    }
  }
}

function drawTunnel() {
  /*
    Tunnel appears periodically as a dark framing effect.
  */
  const tunnelPhase = Math.sin(game.distance * 0.003);

  if (tunnelPhase < 0.15) return;

  const intensity = clamp((tunnelPhase - 0.15) * 1.5, 0, 0.48);

  if (intensity <= 0) return;

  ctx.save();

  const horizon = H * 0.34;

  ctx.fillStyle = `rgba(1,5,11,${intensity})`;

  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(W, 0);
  ctx.lineTo(W, horizon + H * 0.08);
  ctx.quadraticCurveTo(
    W * 0.5,
    horizon - H * 0.04,
    0,
    horizon + H * 0.08
  );
  ctx.closePath();
  ctx.fill();

  /*
    Tunnel arch.
  */
  ctx.strokeStyle = `rgba(20,33,46,${intensity * 1.5})`;
  ctx.lineWidth = Math.max(15, W * 0.025);

  ctx.beginPath();
  ctx.moveTo(0, horizon + H * 0.3);
  ctx.quadraticCurveTo(
    W * 0.5,
    horizon - H * 0.12,
    W,
    horizon + H * 0.3
  );
  ctx.stroke();

  ctx.restore();
}

function drawRoad() {
  const horizon = H * 0.34;
  const bottom = H * 0.98;

  /*
    Road bed.
  */
  ctx.beginPath();
  ctx.moveTo(W * 0.5 - W * 0.09, horizon);
  ctx.lineTo(W * 0.5 + W * 0.09, horizon);
  ctx.lineTo(W * 0.5 + W * 0.42, bottom);
  ctx.lineTo(W * 0.5 - W * 0.42, bottom);
  ctx.closePath();

  const roadGradient = ctx.createLinearGradient(0, horizon, 0, bottom);
  roadGradient.addColorStop(0, "#263744");
  roadGradient.addColorStop(1, "#101b24");

  ctx.fillStyle = roadGradient;
  ctx.fill();

  /*
    Sleepers / crossbars.
  */
  for (let i = 0; i < 28; i++) {
    const p = (i / 28 + (game.worldOffset % 0.036)) % 1;

    if (p < 0.015) continue;

    const y = depthY(p);
    const width = roadWidthAt(p);

    ctx.strokeStyle = `rgba(112,130,141,${0.18 + p * 0.2})`;
    ctx.lineWidth = Math.max(1, 1 + p * 4);

    ctx.beginPath();
    ctx.moveTo(W * 0.5 - width * 0.46, y);
    ctx.lineTo(W * 0.5 + width * 0.46, y);
    ctx.stroke();
  }

  /*
    Center lane glow.
  */
  const centerGlow = ctx.createLinearGradient(
    W * 0.5,
    horizon,
    W * 0.5,
    bottom
  );

  centerGlow.addColorStop(0, "rgba(55,221,255,0)");
  centerGlow.addColorStop(1, "rgba(55,221,255,0.05)");

  ctx.fillStyle = centerGlow;
  ctx.fillRect(W * 0.25, horizon, W * 0.5, H * 0.65);
}

function drawRails() {
  for (let lane = 0; lane < 3; lane++) {
    const leftOffset = (lane - 1.5) / 3;
    const rightOffset = (lane - 0.5) / 3;

    const nearWidth = roadWidthAt(1);
    const farWidth = roadWidthAt(0);

    const x1 = W * 0.5 + leftOffset * nearWidth;
    const x2 = W * 0.5 + rightOffset * nearWidth;

    const fx1 = W * 0.5 + leftOffset * farWidth;
    const fx2 = W * 0.5 + rightOffset * farWidth;

    ctx.strokeStyle = "#a9b6b8";
    ctx.lineWidth = 3;

    ctx.beginPath();
    ctx.moveTo(fx1, H * 0.34);
    ctx.lineTo(x1, H * 0.98);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(fx2, H * 0.34);
    ctx.lineTo(x2, H * 0.98);
    ctx.stroke();

    ctx.strokeStyle = "rgba(58,225,255,0.18)";
    ctx.lineWidth = 7;

    ctx.beginPath();
    ctx.moveTo(fx1, H * 0.34);
    ctx.lineTo(x1, H * 0.98);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(fx2, H * 0.34);
    ctx.lineTo(x2, H * 0.98);
    ctx.stroke();
  }

  /*
    Animated rail lights.
  */
  for (let i = 0; i < 18; i++) {
    const p = (i / 18 + game.worldOffset * 0.8) % 1;
    const y = depthY(p);
    const width = roadWidthAt(p);

    ctx.fillStyle = "rgba(52,222,255,0.7)";

    for (let lane = 0; lane < 3; lane++) {
      const x = laneX(lane, p);
      const size = 1.5 + p * 3;

      ctx.beginPath();
      ctx.arc(x - width * 0.11, y, size, 0, TAU);
      ctx.fill();
    }
  }
}

function drawStreetLights() {
  for (let side = -1; side <= 1; side += 2) {
    for (let i = 0; i < 9; i++) {
      const p = (i / 9 + game.worldOffset * 0.5) % 1;

      if (p < 0.08) continue;

      const y = depthY(p);
      const scale = depthScale(p);
      const x = W * 0.5 + side * roadWidthAt(p) * 0.58;

      const poleHeight = 85 * scale;

      ctx.strokeStyle = `rgba(120,145,153,${0.4 + p * 0.5})`;
      ctx.lineWidth = Math.max(1, 2.2 * scale);

      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y - poleHeight);
      ctx.stroke();

      ctx.strokeStyle = `rgba(80,231,255,${0.5 + p * 0.4})`;
      ctx.lineWidth = Math.max(1, 2 * scale);

      ctx.beginPath();
      ctx.moveTo(x, y - poleHeight);
      ctx.lineTo(x - side * 18 * scale, y - poleHeight - 5 * scale);
      ctx.stroke();

      ctx.fillStyle = "#8ef7ff";
      ctx.shadowColor = "#44eaff";
      ctx.shadowBlur = 12 * scale;

      ctx.beginPath();
      ctx.arc(
        x - side * 20 * scale,
        y - poleHeight - 5 * scale,
        Math.max(1.5, 4 * scale),
        0,
        TAU
      );
      ctx.fill();

      ctx.shadowBlur = 0;
    }
  }
}

/* -------------------------------------------------------
   Objects
------------------------------------------------------- */

function drawObjects() {
  /*
    Far objects first.
  */
  const all = [];

  for (const obstacle of game.obstacles) {
    all.push({ kind: "obstacle", object: obstacle });
  }

  for (const coin of game.coinsList) {
    all.push({ kind: "coin", object: coin });
  }

  for (const power of game.powers) {
    all.push({ kind: "power", object: power });
  }

  all.sort((a, b) => a.object.z - b.object.z);

  for (const item of all) {
    if (item.kind === "obstacle") {
      drawObstacle(item.object);
    } else if (item.kind === "coin") {
      drawCoin(item.object);
    } else {
      drawPower(item.object);
    }
  }
}

function drawObstacle(obstacle) {
  if (obstacle.hit) return;

  const z = clamp(obstacle.z, 0, 1);
  const x = laneX(obstacle.lane, z);
  const y = depthY(z);
  const s = depthScale(z);

  if (obstacle.type === "train") {
    drawTrain(x, y, s);
  } else if (obstacle.type === "station") {
    drawStationBarrier(x, y, s);
  } else if (obstacle.type === "lowBarrier") {
    drawLowBarrier(x, y, s);
  } else if (obstacle.type === "highBarrier") {
    drawHighBarrier(x, y, s);
  } else if (obstacle.type === "trackBlock") {
    drawTrackBlock(x, y, s);
  }
}

function drawTrain(x, y, s) {
  const w = 75 * s;
  const h = 142 * s;

  /*
    Shadow.
  */
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  ctx.beginPath();
  ctx.ellipse(x, y + 5 * s, w * 0.65, 10 * s, 0, 0, TAU);
  ctx.fill();

  /*
    Body.
  */
  const gradient = ctx.createLinearGradient(x - w, y - h, x + w, y);

  gradient.addColorStop(0, "#162c43");
  gradient.addColorStop(0.5, "#2d5066");
  gradient.addColorStop(1, "#102133");

  ctx.fillStyle = gradient;
  roundedRect(ctx, x - w / 2, y - h, w, h, 9 * s);
  ctx.fill();

  /*
    Front plate.
  */
  ctx.fillStyle = "#0a1725";
  roundedRect(ctx, x - w * 0.42, y - h * 0.88, w * 0.84, h * 0.28, 6 * s);
  ctx.fill();

  /*
    Windows.
  */
  ctx.fillStyle = "#65d8ea";

  for (let i = 0; i < 3; i++) {
    const wx = x - w * 0.31 + i * w * 0.31;

    roundedRect(
      ctx,
      wx,
      y - h * 0.83,
      w * 0.22,
      h * 0.12,
      2 * s
    );
    ctx.fill();
  }

  /*
    Headlights.
  */
  ctx.fillStyle = "#ffe75b";
  ctx.shadowColor = "#ffe75b";
  ctx.shadowBlur = 10 * s;

  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(
      x + side * w * 0.29,
      y - h * 0.11,
      Math.max(2, 5 * s),
      0,
      TAU
    );
    ctx.fill();
  }

  ctx.shadowBlur = 0;

  /*
    Warning stripe.
  */
  ctx.fillStyle = "#ffcf3f";
  ctx.fillRect(x - w / 2, y - h * 0.48, w, h * 0.045);
}

function drawStationBarrier(x, y, s) {
  const w = 78 * s;
  const h = 92 * s;

  ctx.fillStyle = "rgba(0,0,0,0.35)";
  ctx.beginPath();
  ctx.ellipse(x, y + 5 * s, w * 0.62, 8 * s, 0, 0, TAU);
  ctx.fill();

  ctx.fillStyle = "#313d48";
  roundedRect(ctx, x - w / 2, y - h, w, h, 5 * s);
  ctx.fill();

  ctx.fillStyle = "#f04d56";
  ctx.fillRect(x - w / 2, y - h * 0.72, w, h * 0.12);

  ctx.fillStyle = "#ffe34c";
  ctx.fillRect(x - w / 2, y - h * 0.58, w, h * 0.06);

  ctx.fillStyle = "#76edff";
  ctx.font = `${Math.max(6, 14 * s)}px Arial`;
  ctx.textAlign = "center";
  ctx.fillText("STOP", x, y - h * 0.32);
}

function drawLowBarrier(x, y, s) {
  const w = 84 * s;
  const h = 42 * s;

  ctx.fillStyle = "rgba(0,0,0,0.3)";
  ctx.beginPath();
  ctx.ellipse(x, y + 5 * s, w * 0.6, 7 * s, 0, 0, TAU);
  ctx.fill();

  ctx.fillStyle = "#252f39";
  roundedRect(ctx, x - w / 2, y - h, w, h, 5 * s);
  ctx.fill();

  for (let i = 0; i < 6; i++) {
    ctx.save();
    ctx.translate(x - w / 2 + i * w / 5, y - h * 0.85);
    ctx.rotate(-0.65);
    ctx.fillStyle = i % 2 === 0 ? "#ffcf38" : "#f04d4d";
    ctx.fillRect(-3 * s, 0, 10 * s, h * 0.8);
    ctx.restore();
  }

  ctx.fillStyle = "#ffec74";
  ctx.shadowColor = "#ffdb42";
  ctx.shadowBlur = 7 * s;

  ctx.beginPath();
  ctx.arc(x - w * 0.28, y - h * 0.45, 3 * s, 0, TAU);
  ctx.arc(x + w * 0.28, y - h * 0.45, 3 * s, 0, TAU);
  ctx.fill();

  ctx.shadowBlur = 0;
}

function drawHighBarrier(x, y, s) {
  const w = 72 * s;
  const h = 106 * s;

  ctx.fillStyle = "#202d39";

  ctx.fillRect(x - w * 0.42, y - h * 0.25, 8 * s, h * 0.75);
  ctx.fillRect(x + w * 0.32, y - h * 0.25, 8 * s, h * 0.75);

  ctx.fillStyle = "#df4650";
  roundedRect(ctx, x - w / 2, y - h, w, 23 * s, 4 * s);
  ctx.fill();

  ctx.fillStyle = "#ffe14c";

  for (let i = 0; i < 4; i++) {
    ctx.save();
    ctx.translate(x - w * 0.42 + i * w * 0.29, y - h * 0.9);
    ctx.rotate(-0.6);
    ctx.fillRect(0, 0, 7 * s, 22 * s);
    ctx.restore();
  }
}

function drawTrackBlock(x, y, s) {
  const w = 52 * s;
  const h = 53 * s;

  ctx.fillStyle = "rgba(0,0,0,0.3)";
  ctx.beginPath();
  ctx.ellipse(x, y + 4 * s, w * 0.6, 7 * s, 0, 0, TAU);
  ctx.fill();

  const gradient = ctx.createLinearGradient(
    x - w / 2,
    y - h,
    x + w / 2,
    y
  );

  gradient.addColorStop(0, "#586d79");
  gradient.addColorStop(1, "#263740");

  ctx.fillStyle = gradient;
  roundedRect(ctx, x - w / 2, y - h, w, h, 5 * s);
  ctx.fill();

  ctx.fillStyle = "#54e6f4";
  ctx.fillRect(x - w * 0.35, y - h * 0.72, w * 0.7, 5 * s);

  ctx.fillStyle = "#151e25";
  ctx.fillRect(x - w * 0.28, y - h * 0.48, w * 0.56, 7 * s);
}

/* -------------------------------------------------------
   Coins
------------------------------------------------------- */

function drawCoin(coin) {
  if (coin.collected) return;

  const z = clamp(coin.z, 0, 1);
  const x = laneX(coin.lane, z);
  const y = depthY(z) - coin.y * H * 0.25;
  const s = depthScale(z);

  const radius = Math.max(3, 11 * s);
  const flatten = Math.abs(Math.cos(coin.spin));

  ctx.save();

  ctx.translate(x, y);
  ctx.scale(Math.max(0.12, flatten), 1);

  ctx.fillStyle = "#ffe04c";
  ctx.shadowColor = "#ffd72f";
  ctx.shadowBlur = 14 * s;

  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, TAU);
  ctx.fill();

  ctx.shadowBlur = 0;

  ctx.strokeStyle = "#fff6a0";
  ctx.lineWidth = Math.max(1, 2 * s);
  ctx.stroke();

  ctx.fillStyle = "#fff3a0";
  ctx.font = `bold ${Math.max(5, 11 * s)}px Arial`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("M", 0, 1);

  ctx.restore();
}

/* -------------------------------------------------------
   Power-ups
------------------------------------------------------- */

function drawPower(power) {
  if (power.collected) return;

  const z = clamp(power.z, 0, 1);
  const x = laneX(power.lane, z);
  const y = depthY(z) - power.y * H * 0.25;
  const s = depthScale(z);

  const radius = Math.max(8, 17 * s);

  let color = "#52e7ff";
  let icon = "M";

  if (power.type === "shield") {
    color = "#66a8ff";
    icon = "S";
  } else if (power.type === "boost") {
    color = "#ff674c";
    icon = "⚡";
  }

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(power.rotation);

  ctx.fillStyle = "rgba(255,255,255,0.12)";
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(2, 3 * s);
  ctx.shadowColor = color;
  ctx.shadowBlur = 18 * s;

  ctx.beginPath();

  for (let i = 0; i < 6; i++) {
    const angle = -Math.PI / 2 + i * Math.PI / 3;
    const px = Math.cos(angle) * radius;
    const py = Math.sin(angle) * radius;

    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }

  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.shadowBlur = 0;

  ctx.rotate(-power.rotation);

  ctx.fillStyle = "#fff";
  ctx.font = `900 ${Math.max(8, 13 * s)}px Arial`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(icon, 0, 1);

  ctx.restore();
}

/* -------------------------------------------------------
   Player
------------------------------------------------------- */

function drawPlayer() {
  const x = playerX();
  const ground = playerGroundY();

  const jumpOffset = game.jumpY * H * 0.18;
  const y = ground - jumpOffset;

  /*
    Shadow becomes smaller during jumps.
  */
  const shadowScale = clamp(1 - game.jumpY * 1.7, 0.3, 1);

  ctx.save();

  ctx.fillStyle = "rgba(0,0,0,0.4)";
  ctx.beginPath();
  ctx.ellipse(
    x,
    ground + 8,
    34 * shadowScale,
    8 * shadowScale,
    0,
    0,
    TAU
  );
  ctx.fill();

  if (game.shieldTimer > 0) {
    ctx.strokeStyle = "rgba(80,215,255,0.8)";
    ctx.lineWidth = 3;
    ctx.shadowColor = "#4de9ff";
    ctx.shadowBlur = 20;

    ctx.beginPath();
    ctx.arc(x, y - 52, 49, 0, TAU);
    ctx.stroke();

    ctx.shadowBlur = 0;
  }

  if (game.sliding) {
    drawSlidingPlayer(x, y);
  } else {
    drawRunningPlayer(x, y);
  }

  ctx.restore();
}

function drawRunningPlayer(x, y) {
  const cycle = elapsed * 12;
  const legSwing = Math.sin(cycle) * 14;
  const armSwing = Math.sin(cycle + Math.PI) * 11;

  /*
    Legs.
  */
  ctx.strokeStyle = "#273a4d";
  ctx.lineWidth = 10;
  ctx.lineCap = "round";

  ctx.beginPath();
  ctx.moveTo(x - 7, y - 29);
  ctx.lineTo(x - 13 + legSwing * 0.5, y - 3);
  ctx.lineTo(x - 22 + legSwing, y + 2);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(x + 7, y - 29);
  ctx.lineTo(x + 13 - legSwing * 0.5, y - 3);
  ctx.lineTo(x + 22 - legSwing, y + 2);
  ctx.stroke();

  /*
    Shoes.
  */
  ctx.strokeStyle = "#43e4f4";
  ctx.lineWidth = 7;

  ctx.beginPath();
  ctx.moveTo(x - 22 + legSwing, y + 2);
  ctx.lineTo(x - 7 + legSwing, y + 2);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(x + 22 - legSwing, y + 2);
  ctx.lineTo(x + 37 - legSwing, y + 2);
  ctx.stroke();

  /*
    Torso.
  */
  const torsoGradient = ctx.createLinearGradient(x - 20, y - 78, x + 20, y - 30);
  torsoGradient.addColorStop(0, "#ff5e75");
  torsoGradient.addColorStop(1, "#b52f58");

  ctx.fillStyle = torsoGradient;
  roundedRect(ctx, x - 20, y - 79, 40, 50, 12);
  ctx.fill();

  /*
    Jacket center stripe.
  */
  ctx.fillStyle = "#ffe34d";
  ctx.fillRect(x - 3, y - 77, 6, 45);

  /*
    Arms.
  */
  ctx.strokeStyle = "#d64b63";
  ctx.lineWidth = 9;

  ctx.beginPath();
  ctx.moveTo(x - 17, y - 69);
  ctx.lineTo(x - 27 - armSwing * 0.4, y - 45);
  ctx.lineTo(x - 31 - armSwing * 0.6, y - 30);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(x + 17, y - 69);
  ctx.lineTo(x + 27 + armSwing * 0.4, y - 45);
  ctx.lineTo(x + 31 + armSwing * 0.6, y - 30);
  ctx.stroke();

  /*
    Hands.
  */
  ctx.fillStyle = "#d99368";

  ctx.beginPath();
  ctx.arc(x - 31 - armSwing * 0.6, y - 28, 6, 0, TAU);
  ctx.fill();

  ctx.beginPath();
  ctx.arc(x + 31 + armSwing * 0.6, y - 28, 6, 0, TAU);
  ctx.fill();

  /*
    Head.
  */
  ctx.fillStyle = "#d99368";
  ctx.beginPath();
  ctx.arc(x, y - 94, 19, 0, TAU);
  ctx.fill();

  /*
    Original hair.
  */
  ctx.fillStyle = "#152230";
  ctx.beginPath();
  ctx.arc(x, y - 101, 19, Math.PI, TAU);
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(x - 17, y - 99);
  ctx.lineTo(x - 25, y - 91);
  ctx.lineTo(x - 12, y - 94);
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(x + 17, y - 99);
  ctx.lineTo(x + 25, y - 91);
  ctx.lineTo(x + 12, y - 94);
  ctx.fill();

  /*
    Face visor.
  */
  ctx.fillStyle = "rgba(42,229,255,0.8)";
  roundedRect(ctx, x - 14, y - 99, 28, 7, 3);
  ctx.fill();

  /*
    Small backpack.
  */
  ctx.fillStyle = "#4c68ff";
  roundedRect(ctx, x - 24, y - 68, 8, 28, 4);
  ctx.fill();
}

function drawSlidingPlayer(x, y) {
  /*
    Horizontal body pose.
  */
  ctx.strokeStyle = "#273a4d";
  ctx.lineWidth = 10;
  ctx.lineCap = "round";

  ctx.beginPath();
  ctx.moveTo(x - 4, y - 20);
  ctx.lineTo(x + 25, y - 7);
  ctx.lineTo(x + 42, y - 5);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(x + 4, y - 20);
  ctx.lineTo(x - 15, y - 5);
  ctx.lineTo(x - 34, y - 3);
  ctx.stroke();

  ctx.strokeStyle = "#43e4f4";
  ctx.lineWidth = 7;

  ctx.beginPath();
  ctx.moveTo(x + 38, y - 5);
  ctx.lineTo(x + 51, y - 4);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(x - 34, y - 3);
  ctx.lineTo(x - 47, y - 2);
  ctx.stroke();

  /*
    Torso.
  */
  ctx.fillStyle = "#df3f63";
  roundedRect(ctx, x - 25, y - 55, 57, 28, 12);
  ctx.fill();

  ctx.fillStyle = "#ffe34d";
  ctx.fillRect(x - 1, y - 54, 7, 27);

  /*
    Head.
  */
  ctx.fillStyle = "#d99368";
  ctx.beginPath();
  ctx.arc(x - 27, y - 58, 17, 0, TAU);
  ctx.fill();

  ctx.fillStyle = "#152230";
  ctx.beginPath();
  ctx.arc(x - 27, y - 64, 17, Math.PI, TAU);
  ctx.fill();

  ctx.fillStyle = "rgba(42,229,255,0.8)";
  roundedRect(ctx, x - 39, y - 64, 25, 7, 3);
  ctx.fill();

  /*
    Arm.
  */
  ctx.strokeStyle = "#d64b63";
  ctx.lineWidth = 9;

  ctx.beginPath();
  ctx.moveTo(x - 12, y - 46);
  ctx.lineTo(x - 37, y - 25);
  ctx.stroke();

  /*
    Backpack.
  */
  ctx.fillStyle = "#4c68ff";
  roundedRect(ctx, x + 18, y - 51, 10, 25, 4);
  ctx.fill();
}

/* -------------------------------------------------------
   Utility drawing
------------------------------------------------------- */

function roundedRect(ctx2, x, y, width, height, radius) {
  radius = Math.min(radius, width / 2, height / 2);

  ctx2.beginPath();
  ctx2.moveTo(x + radius, y);
  ctx2.arcTo(x + width, y, x + width, y + height, radius);
  ctx2.arcTo(
    x + width,
    y + height,
    x,
    y + height,
    radius
  );
  ctx2.arcTo(x, y + height, x, y, radius);
  ctx2.arcTo(x, y, x + width, y, radius);
  ctx2.closePath();
}

/* -------------------------------------------------------
   Game loop
------------------------------------------------------- */

function loop(timestamp) {
  if (!lastTime) lastTime = timestamp;

  let dt = (timestamp - lastTime) / 1000;
  lastTime = timestamp;

  dt = Math.min(dt, 0.033);

  if (state === "playing") {
    update(dt);
  }

  draw();

  requestAnimationFrame(loop);
}

/* -------------------------------------------------------
   Buttons
------------------------------------------------------- */

playBtn.addEventListener("click", startGame);

resumeBtn.addEventListener("click", resumeGame);

pauseRestartBtn.addEventListener("click", () => {
  sound("click");
  startGame();
});

restartBtn.addEventListener("click", () => {
  startGame();
});

menuBtn.addEventListener("click", () => {
  sound("click");
  mainMenu();
});

pauseBtn.addEventListener("click", () => {
  if (state === "playing") pauseGame();
  else if (state === "paused") resumeGame();
});

/*
  Prevent buttons from triggering unwanted touch scrolling.
*/
document.querySelectorAll("button").forEach((button) => {
  button.addEventListener(
    "touchend",
    (event) => {
      event.preventDefault();
    },
    { passive: false }
  );
});

/* -------------------------------------------------------
   Initial state
------------------------------------------------------- */

resetGame();
requestAnimationFrame(loop);
