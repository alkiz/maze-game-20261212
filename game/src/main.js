// Lentera — the firefly mazes. Game state, input, levels and the main loop.
// Walk five hedge mazes at dusk: find each brass key, gather fireflies on
// the detours, and slip out the garden gate before the par time runs away.

import { makeRng } from './rng.js';
import { generateMaze, placeItems, findPath, canStep, dirByName } from './maze.js';
import { SoundBank } from './audio.js';
import { CELL, cellCentre, drawScene, drawMap } from './render.js';

const LEVELS = [
  { name: 'The First Hedge', cols: 13, rows: 9, braid: 0.12, fireflies: 5 },
  { name: 'Firefly Hollow', cols: 15, rows: 11, braid: 0.2, fireflies: 7 },
  { name: 'The Long Detour', cols: 17, rows: 11, braid: 0.28, fireflies: 9 },
  { name: 'Thornwick Rows', cols: 19, rows: 13, braid: 0.36, fireflies: 11 },
  { name: 'The Deep Garden', cols: 21, rows: 15, braid: 0.45, fireflies: 13 },
];

const WALK_SPEED = 4.8; // cells per second
const SIGHT_RADIUS = 2.25; // cells the lantern reveals for the map
const FIREFLY_SCORE = 50;
const KEY_SCORE = 100;
const GATE_SCORE = 200;

const $ = (id) => document.getElementById(id);
const board = $('board');
const boardCtx = board.getContext('2d');
const minimapCtx = $('minimap').getContext('2d');
const bigmapCtx = $('bigmap').getContext('2d');
const sound = new SoundBank();

const params = new URLSearchParams(location.search);
const shotMode = params.get('shot');
const baseSeed = params.has('seed') ? Number(params.get('seed')) >>> 0 : (Date.now() % 900000) + 1000;

const game = {
  screen: 'title', // title | playing | paused | levelDone | victory
  mapOpen: false,
  frozen: false, // screenshot modes hold the clock still
  levelIndex: 0,
  maze: null,
  start: null,
  gate: null,
  key: null,
  fireflies: [],
  explored: new Set(),
  player: { cx: 0, cy: 0, px: 0, py: 0, tx: 0, ty: 0, facing: 1, moving: false },
  cam: { x: 0, y: 0 },
  hasKey: false,
  started: false,
  levelTime: 0,
  levelSteps: 0,
  parSeconds: 0,
  scoreAtLevelStart: 0,
  combo: 0,
  particles: [],
  popups: [],
  clickMark: null,
  pathQueue: [],
  run: { score: 0, time: 0, steps: 0, fireflies: 0, firefliesTotal: 0 },
  bestScore: 0,
};

const heldDirs = []; // most recent last
let objectiveTimer = 0;

/* ---------------- level setup ---------------- */

function setupLevel(index) {
  const spec = LEVELS[index];
  const rng = makeRng(baseSeed + index * 7919);
  game.levelIndex = index;
  game.maze = generateMaze(spec.cols, spec.rows, rng, spec.braid);
  const items = placeItems(game.maze, rng, spec.fireflies);
  game.start = items.start;
  game.gate = items.gate;
  game.key = { ...items.key, taken: false };
  game.fireflies = items.fireflies;
  game.parSeconds = Math.round(items.solutionSteps * 1.5 + spec.fireflies * 3);

  const centre = cellCentre(items.start.x, items.start.y);
  game.player = {
    cx: items.start.x, cy: items.start.y,
    px: centre.x, py: centre.y, tx: items.start.x, ty: items.start.y,
    facing: 1, moving: false,
  };
  game.explored = new Set();
  markExplored(items.start.x, items.start.y);
  game.hasKey = false;
  game.started = false;
  game.levelTime = 0;
  game.levelSteps = 0;
  game.combo = 0;
  game.lastFireflyAt = -99;
  game.particles = [];
  game.popups = [];
  game.clickMark = null;
  game.pathQueue = [];
  game.scoreAtLevelStart = game.run.score;
  snapCamera();
  setObjective('Find the brass key, then slip out through the garden gate.');
  $('side-level-name').textContent = spec.name;
  $('side-par').textContent = 'Par ' + formatTime(game.parSeconds) + ' · ' + spec.fireflies + ' fireflies';
  updateHud();
}

function markExplored(cx, cy) {
  const r = Math.ceil(SIGHT_RADIUS);
  for (let y = cy - r; y <= cy + r; y++) {
    for (let x = cx - r; x <= cx + r; x++) {
      if (x < 0 || y < 0 || x >= game.maze.cols || y >= game.maze.rows) continue;
      if (Math.hypot(x - cx, y - cy) <= SIGHT_RADIUS) game.explored.add(x + ',' + y);
    }
  }
}

function snapCamera() {
  const target = cameraTarget();
  game.cam.x = target.x;
  game.cam.y = target.y;
}

function cameraTarget() {
  const mazeW = game.maze.cols * CELL;
  const mazeH = game.maze.rows * CELL;
  const clampAxis = (want, view, world) =>
    world <= view ? (world - view) / 2 : Math.min(Math.max(want, 0), world - view);
  return {
    x: clampAxis(game.player.px - board.width / 2, board.width, mazeW),
    y: clampAxis(game.player.py - board.height / 2, board.height, mazeH),
  };
}

/* ---------------- flow ---------------- */

function startRun() {
  game.run = { score: 0, time: 0, steps: 0, fireflies: 0, firefliesTotal: 0 };
  setupLevel(0);
  game.screen = 'playing';
  showOverlay(null);
  sound.wake();
  sound.startAmbient();
}

function restartLevel() {
  if (game.screen !== 'playing' && game.screen !== 'paused') return;
  game.run.score = game.scoreAtLevelStart;
  setupLevel(game.levelIndex);
  game.screen = 'playing';
  game.mapOpen = false;
  showOverlay(null);
}

function completeLevel() {
  const spec = LEVELS[game.levelIndex];
  const gathered = game.fireflies.filter((f) => f.taken).length;
  const timeBonus = Math.max(0, Math.round(game.parSeconds - game.levelTime)) * 4;
  const levelScore = game.run.score - game.scoreAtLevelStart + GATE_SCORE + timeBonus;
  game.run.score += GATE_SCORE + timeBonus;
  game.run.time += game.levelTime;
  game.run.steps += game.levelSteps;
  game.run.fireflies += gathered;
  game.run.firefliesTotal += spec.fireflies;
  game.bestScore = Math.max(game.bestScore, game.run.score);
  burst(game.gate.x, game.gate.y, '#ffd98a', 42);
  burst(game.gate.x, game.gate.y, '#d8f79a', 26);
  sound.gateOpen();
  setTimeout(() => sound.levelDone(), 650);

  const last = game.levelIndex === LEVELS.length - 1;
  $('level-title').textContent = last ? 'The last gate swings open!' : 'Gate open!';
  $('btn-next').textContent = last ? 'Step into the night' : 'Next maze';
  $('level-table').innerHTML = [
    row('Fireflies gathered', gathered + ' / ' + spec.fireflies),
    row('Time', formatTime(game.levelTime) + '  (par ' + formatTime(game.parSeconds) + ')'),
    row('Steps', String(game.levelSteps)),
    row('Time bonus', '+' + timeBonus),
    row('Gate bonus', '+' + GATE_SCORE),
    row('Level score', String(levelScore), true),
    row('Total score', String(game.run.score), true),
  ].join('');
  game.screen = 'levelDone';
  showOverlay('overlay-level');
  updateHud();
}

function nextLevel() {
  if (game.levelIndex >= LEVELS.length - 1) {
    $('victory-table').innerHTML = [
      row('Fireflies gathered', game.run.fireflies + ' / ' + game.run.firefliesTotal),
      row('Total time', formatTime(game.run.time)),
      row('Total steps', String(game.run.steps)),
      row('Final score', String(game.run.score), true),
    ].join('');
    game.screen = 'victory';
    showOverlay('overlay-victory');
    sound.victory();
    return;
  }
  setupLevel(game.levelIndex + 1);
  game.screen = 'playing';
  showOverlay(null);
}

function row(label, value, total = false) {
  return '<tr' + (total ? ' class="total"' : '') + '><td>' + label + '</td><td>' + value + '</td></tr>';
}

function showOverlay(id) {
  for (const el of document.querySelectorAll('.overlay')) {
    el.classList.toggle('hidden', el.id !== id);
  }
  if (id !== 'overlay-map') game.mapOpen = false;
}

function setObjective(text) {
  const el = $('objective');
  el.textContent = text;
  el.classList.remove('faded');
  objectiveTimer = 7;
}

/* ---------------- movement ---------------- */

function tryStep(dirName, freshPress) {
  const dir = dirByName(dirName);
  const p = game.player;
  if (!canStep(game.maze, p.cx, p.cy, dir)) {
    if (freshPress) {
      sound.bump();
      popup(p.px, p.py - 26, 'Hedge!', '#cfe0d2');
    }
    return false;
  }
  p.tx = p.cx + dir.dx;
  p.ty = p.cy + dir.dy;
  if (dir.dx !== 0) p.facing = dir.dx;
  p.moving = true;
  game.started = true;
  return true;
}

function arriveAtCell() {
  const p = game.player;
  p.cx = p.tx;
  p.cy = p.ty;
  const centre = cellCentre(p.cx, p.cy);
  p.px = centre.x;
  p.py = centre.y;
  p.moving = false;
  game.levelSteps++;
  // The firefly combo (and its rising chime) cools after six quiet seconds.
  if (game.levelTime - game.lastFireflyAt > 6) game.combo = 0;
  markExplored(p.cx, p.cy);
  sound.step();
  checkPickups();
}

function checkPickups() {
  const p = game.player;
  for (const fly of game.fireflies) {
    if (!fly.taken && fly.x === p.cx && fly.y === p.cy) {
      fly.taken = true;
      game.combo++;
      game.lastFireflyAt = game.levelTime;
      game.run.score += FIREFLY_SCORE;
      sound.firefly(game.combo - 1);
      popup(p.px, p.py - 30, '+' + FIREFLY_SCORE, '#d8f79a');
      burst(p.cx, p.cy, '#d8f79a', 14);
      updateHud();
    }
  }
  if (!game.key.taken && game.key.x === p.cx && game.key.y === p.cy) {
    game.key.taken = true;
    game.hasKey = true;
    game.run.score += KEY_SCORE;
    sound.keyPickup();
    popup(p.px, p.py - 34, 'Brass key! +' + KEY_SCORE, '#ffd98a');
    burst(p.cx, p.cy, '#ffd98a', 22);
    setObjective('Key in hand — now find the garden gate.');
    updateHud();
  }
  if (game.gate.x === p.cx && game.gate.y === p.cy) {
    if (game.hasKey) {
      completeLevel();
    } else {
      sound.lockedRattle();
      popup(p.px, p.py - 34, 'Locked — find the brass key', '#ffe9bd');
      setObjective('The gate is locked. The brass key is somewhere in the hedges.');
    }
  }
}

function updateMovement(dt) {
  const p = game.player;
  if (p.moving) {
    const target = cellCentre(p.tx, p.ty);
    const dx = target.x - p.px;
    const dy = target.y - p.py;
    const dist = Math.hypot(dx, dy);
    const travel = WALK_SPEED * CELL * dt;
    if (travel >= dist) {
      arriveAtCell();
      if (game.screen !== 'playing') return; // the gate just ended the level
    } else {
      p.px += (dx / dist) * travel;
      p.py += (dy / dist) * travel;
      return;
    }
  }
  // Standing on a cell centre: choose the next step.
  if (game.pathQueue.length > 0 && heldDirs.length === 0) {
    const next = game.pathQueue[0];
    const dir = DIRS_BY_DELTA[(next.x - p.cx) + ',' + (next.y - p.cy)];
    if (dir && canStep(game.maze, p.cx, p.cy, dirByName(dir))) {
      game.pathQueue.shift();
      tryStep(dir, false);
      return;
    }
    game.pathQueue = [];
  }
  if (heldDirs.length > 0) {
    tryStep(heldDirs[heldDirs.length - 1], false);
  }
}

const DIRS_BY_DELTA = { '0,-1': 'n', '1,0': 'e', '0,1': 's', '-1,0': 'w' };

/* ---------------- effects ---------------- */

function burst(cellX, cellY, colour, count) {
  const c = cellCentre(cellX, cellY);
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 26 + Math.random() * 95;
    game.particles.push({
      x: c.x, y: c.y - 6,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 46,
      age: 0,
      life: 0.7 + Math.random() * 0.8,
      size: 1.6 + Math.random() * 2.6,
      colour,
    });
  }
}

function popup(x, y, text, colour) {
  game.popups.push({ x, y, text, colour, at: performance.now() });
  if (game.popups.length > 6) game.popups.shift();
}

function updateEffects(dt) {
  for (const pt of game.particles) {
    pt.age += dt;
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.vy += 130 * dt;
    pt.vx *= 1 - 1.6 * dt;
  }
  game.particles = game.particles.filter((pt) => pt.age < pt.life);
  const now = performance.now();
  game.popups = game.popups.filter((pop) => now - pop.at < 1300);
}

/* ---------------- HUD ---------------- */

function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1);
}

function updateHud() {
  $('hud-level').textContent = (game.levelIndex + 1) + ' / ' + LEVELS.length;
  $('hud-time').textContent = formatTime(game.levelTime);
  $('hud-steps').textContent = String(game.levelSteps);
  const gathered = game.fireflies.filter((f) => f.taken).length;
  $('hud-fireflies').textContent = gathered + ' / ' + game.fireflies.length;
  const keyEl = $('hud-key');
  keyEl.textContent = game.hasKey ? 'in hand' : '—';
  keyEl.classList.toggle('got', game.hasKey);
  $('hud-score').textContent = String(game.run.score);
  $('side-best').textContent = game.bestScore > 0 ? 'Best score ' + game.bestScore : 'Best score —';
}

/* ---------------- input ---------------- */

const KEY_DIRS = {
  ArrowUp: 'n', KeyW: 'n',
  ArrowRight: 'e', KeyD: 'e',
  ArrowDown: 's', KeyS: 's',
  ArrowLeft: 'w', KeyA: 'w',
};

document.addEventListener('keydown', (event) => {
  sound.wake();
  const dir = KEY_DIRS[event.code];
  if (dir) {
    event.preventDefault();
    if (!heldDirs.includes(dir)) {
      heldDirs.push(dir);
      game.pathQueue = []; // hands on the keys override a clicked stroll
      if (game.screen === 'playing' && !game.mapOpen && !game.player.moving) {
        tryStep(dir, true);
      }
    }
    return;
  }
  if (event.code === 'Space' || event.code === 'Enter') {
    event.preventDefault();
    if (game.screen === 'title') startRun();
    else if (game.screen === 'levelDone') nextLevel();
    else if (game.screen === 'victory') startRun();
    else if (game.screen === 'paused') togglePause(false);
  } else if (event.code === 'KeyM') {
    toggleMap();
  } else if (event.code === 'KeyP' || event.code === 'Escape') {
    if (game.mapOpen) toggleMap(false);
    else togglePause();
  } else if (event.code === 'KeyR') {
    restartLevel();
  } else if (event.code === 'KeyN') {
    toggleSound();
  }
});

document.addEventListener('keyup', (event) => {
  const dir = KEY_DIRS[event.code];
  if (!dir) return;
  const i = heldDirs.indexOf(dir);
  if (i >= 0) heldDirs.splice(i, 1);
});

board.addEventListener('click', (event) => {
  sound.wake();
  if (game.screen !== 'playing' || game.mapOpen) return;
  const rect = board.getBoundingClientRect();
  const worldX = event.clientX - rect.left + game.cam.x;
  const worldY = event.clientY - rect.top + game.cam.y;
  const cellX = Math.floor(worldX / CELL);
  const cellY = Math.floor(worldY / CELL);
  if (cellX < 0 || cellY < 0 || cellX >= game.maze.cols || cellY >= game.maze.rows) return;
  if (!game.explored.has(cellX + ',' + cellY)) {
    popup(worldX, worldY - 14, 'Too dark to plan that far', '#a8c3b8');
    return;
  }
  const path = findPath(game.maze, game.player.cx, game.player.cy, cellX, cellY);
  if (path && path.length > 0) {
    game.pathQueue = path;
    game.clickMark = { ...cellCentre(cellX, cellY), at: performance.now() };
    game.started = true;
    sound.click();
  }
});

function togglePause(force) {
  if (game.screen === 'playing' && force !== false) {
    game.screen = 'paused';
    showOverlay('overlay-pause');
  } else if (game.screen === 'paused' && force !== true) {
    game.screen = 'playing';
    showOverlay(null);
  }
}

function toggleMap(force) {
  if (game.screen !== 'playing' && game.screen !== 'paused') return;
  game.mapOpen = force !== undefined ? force : !game.mapOpen;
  if (game.mapOpen) {
    $('map-title').textContent = 'Your map — ' + LEVELS[game.levelIndex].name;
    showOverlay('overlay-map');
    game.mapOpen = true; // showOverlay clears it for other overlays
    drawMap(bigmapCtx, game);
  } else {
    showOverlay(game.screen === 'paused' ? 'overlay-pause' : null);
  }
}

function toggleSound() {
  sound.wake();
  sound.setEnabled(!sound.enabled);
  $('btn-sound').textContent = sound.enabled ? 'Sound on' : 'Sound off';
  if (sound.enabled && game.screen === 'playing') sound.startAmbient();
}

$('btn-start').addEventListener('click', () => { sound.wake(); sound.click(); startRun(); });
$('btn-resume').addEventListener('click', () => togglePause(false));
$('btn-next').addEventListener('click', () => { sound.click(); nextLevel(); });
$('btn-again').addEventListener('click', () => { sound.click(); startRun(); });
$('btn-map').addEventListener('click', () => { sound.wake(); toggleMap(); });
$('btn-pause').addEventListener('click', () => { sound.wake(); togglePause(); });
$('btn-restart').addEventListener('click', () => { sound.wake(); restartLevel(); });
$('btn-sound').addEventListener('click', toggleSound);
$('overlay-map').addEventListener('click', () => toggleMap(false));

/* ---------------- screenshot scenes ----------------
   ?shot=start|play|map|end&seed=N stages a deterministic moment of the
   game so the maker's screenshots are real renders of real play. */

function stageWalk(path, fraction) {
  const steps = Math.floor(path.length * fraction);
  for (let i = 0; i < steps; i++) {
    const cell = path[i];
    game.player.cx = cell.x;
    game.player.cy = cell.y;
    game.player.tx = cell.x;
    game.player.ty = cell.y;
    markExplored(cell.x, cell.y);
    game.levelSteps++;
    for (const fly of game.fireflies) {
      if (!fly.taken && fly.x === cell.x && fly.y === cell.y) {
        fly.taken = true;
        game.run.score += FIREFLY_SCORE;
      }
    }
  }
  const centre = cellCentre(game.player.cx, game.player.cy);
  game.player.px = centre.x;
  game.player.py = centre.y;
  game.started = true;
  snapCamera();
}

/** A staged route that detours past the two nearest fireflies, as a player would. */
function routeViaFireflies(from, to) {
  const byDistance = [...game.fireflies]
    .map((fly) => ({ fly, path: findPath(game.maze, from.x, from.y, fly.x, fly.y) }))
    .sort((a, b) => a.path.length - b.path.length);
  const first = byDistance[0].fly;
  const second = [...game.fireflies]
    .filter((fly) => fly !== first)
    .map((fly) => ({ fly, path: findPath(game.maze, first.x, first.y, fly.x, fly.y) }))
    .sort((a, b) => a.path.length - b.path.length)[0].fly;
  return [
    ...findPath(game.maze, from.x, from.y, first.x, first.y),
    ...findPath(game.maze, first.x, first.y, second.x, second.y),
    ...findPath(game.maze, second.x, second.y, to.x, to.y),
  ];
}

function stageShot(mode) {
  game.frozen = true;
  if (mode === 'start') {
    setupLevel(0);
    // A few steps of explored path behind the title, so the maze glows through.
    const path = findPath(game.maze, game.start.x, game.start.y, game.key.x, game.key.y);
    stageWalk(path, 0.34);
    game.player.cx = game.start.x;
    game.player.cy = game.start.y;
    const centre = cellCentre(game.start.x, game.start.y);
    game.player.px = centre.x;
    game.player.py = centre.y;
    game.levelSteps = 0;
    game.run.score = 0;
    for (const fly of game.fireflies) fly.taken = false;
    snapCamera();
    game.screen = 'title';
    showOverlay('overlay-title');
  } else if (mode === 'play') {
    setupLevel(1);
    game.screen = 'playing';
    showOverlay(null);
    const path = routeViaFireflies(game.start, game.key);
    stageWalk(path, 0.62);
    game.levelTime = game.levelSteps * 1.35 + 11.4;
    setObjective('Find the brass key, then slip out through the garden gate.');
  } else if (mode === 'map') {
    setupLevel(2);
    game.screen = 'playing';
    showOverlay(null);
    const toKey = routeViaFireflies(game.start, game.key);
    stageWalk(toKey, 1);
    game.key.taken = true;
    game.hasKey = true;
    game.run.score += KEY_SCORE;
    const toGate = findPath(game.maze, game.key.x, game.key.y, game.gate.x, game.gate.y);
    stageWalk(toGate, 0.45);
    game.levelTime = game.levelSteps * 1.3 + 14.2;
    toggleMap(true);
  } else if (mode === 'end') {
    setupLevel(4);
    const path = findPath(game.maze, game.start.x, game.start.y, game.key.x, game.key.y);
    stageWalk(path, 0.5);
    game.run = { score: 2840, time: 581.2, steps: 612, fireflies: 38, firefliesTotal: 45 };
    game.bestScore = 2840;
    $('victory-table').innerHTML = [
      row('Fireflies gathered', '38 / 45'),
      row('Total time', formatTime(581.2)),
      row('Total steps', '612'),
      row('Final score', '2840', true),
    ].join('');
    game.screen = 'victory';
    showOverlay('overlay-victory');
  }
  updateHud();
}

/* ---------------- main loop ---------------- */

let lastFrame = performance.now();

function frame(now) {
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;

  if (!game.frozen && game.screen === 'playing' && !game.mapOpen) {
    if (game.started) game.levelTime += dt;
    updateMovement(dt);
    updateEffects(dt);
    if (objectiveTimer > 0) {
      objectiveTimer -= dt;
      if (objectiveTimer <= 0) $('objective').classList.add('faded');
    }
    // The camera trails the lantern, never quite catching up.
    const target = cameraTarget();
    const ease = 1 - Math.exp(-dt * 5.5);
    game.cam.x += (target.x - game.cam.x) * ease;
    game.cam.y += (target.y - game.cam.y) * ease;
    updateHud();
  }

  drawScene(boardCtx, game, now);
  drawMap(minimapCtx, game);
  if (game.mapOpen) drawMap(bigmapCtx, game);
  requestAnimationFrame(frame);
}

if (shotMode) {
  stageShot(shotMode);
} else {
  setupLevel(0);
  game.screen = 'title';
  showOverlay('overlay-title');
}
drawScene(boardCtx, game, performance.now());
drawMap(minimapCtx, game);
requestAnimationFrame(frame);

// A handle for the maker's own playtesting in the console.
window.__lentera = game;
