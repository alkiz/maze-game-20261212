// Drawing Lentera: hedge walls, a sandy path, lantern light over fog,
// and the parchment map that fills in as the player explores.
// Everything is canvas shapes — the game ships no image files at all.

import { cellHash } from './rng.js';

export const CELL = 48; // world pixels per maze cell

const COL = {
  unexplored: '#0c2027',
  unexploredAlt: '#0e242c',
  floorA: '#97835f',
  floorB: '#8a7757',
  floorSpeckDark: '#6f5f45',
  floorSpeckLight: '#ab966e',
  hedgeBase: '#1e5233',
  hedgeMid: '#2a6b42',
  hedgeLight: '#3d9459',
  hedgeDark: '#143a24',
  wood: '#7a4a26',
  woodDark: '#5d3719',
  gold: '#e8b93c',
  goldLight: '#ffe9a8',
  parchment: '#e9dab2',
  parchmentDark: '#d9c48f',
  ink: '#5d4a26',
};

/** World-pixel centre of a cell. */
export function cellCentre(x, y) {
  return { x: (x + 0.5) * CELL, y: (y + 0.5) * CELL };
}

function exploredAt(game, x, y) {
  return game.explored.has(x + ',' + y);
}

/** The whole board: floor, hedges, treasures, the walker, then darkness. */
export function drawScene(ctx, game, now) {
  const viewW = ctx.canvas.width;
  const viewH = ctx.canvas.height;
  ctx.fillStyle = '#08161c';
  ctx.fillRect(0, 0, viewW, viewH);

  ctx.save();
  ctx.translate(-game.cam.x, -game.cam.y);
  drawFloor(ctx, game);
  drawGate(ctx, game, now);
  drawStartSign(ctx, game);
  drawHedges(ctx, game);
  drawKey(ctx, game, now);
  drawFireflies(ctx, game, now);
  drawClickMark(ctx, game, now);
  drawPlayer(ctx, game, now);
  drawParticles(ctx, game);
  ctx.restore();

  drawDarkness(ctx, game, now);
  drawPopups(ctx, game, now);
}

/** Sandy path where the lantern has been; deep shadow where it has not. */
function drawFloor(ctx, game) {
  const { maze } = game;
  const x0 = Math.max(0, Math.floor(game.cam.x / CELL) - 1);
  const y0 = Math.max(0, Math.floor(game.cam.y / CELL) - 1);
  const x1 = Math.min(maze.cols - 1, Math.ceil((game.cam.x + ctx.canvas.width) / CELL) + 1);
  const y1 = Math.min(maze.rows - 1, Math.ceil((game.cam.y + ctx.canvas.height) / CELL) + 1);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const px = x * CELL;
      const py = y * CELL;
      if (!exploredAt(game, x, y)) {
        ctx.fillStyle = cellHash(x, y, 7) > 0.5 ? COL.unexplored : COL.unexploredAlt;
        ctx.fillRect(px, py, CELL, CELL);
        continue;
      }
      ctx.fillStyle = (x + y) % 2 === 0 ? COL.floorA : COL.floorB;
      ctx.fillRect(px, py, CELL, CELL);
      // Gravel speckles, fixed per cell so the path never shimmers.
      for (let i = 0; i < 7; i++) {
        const sx = px + 4 + cellHash(x, y, 20 + i) * (CELL - 8);
        const sy = py + 4 + cellHash(x, y, 40 + i) * (CELL - 8);
        ctx.fillStyle = i % 2 ? COL.floorSpeckDark : COL.floorSpeckLight;
        ctx.beginPath();
        ctx.arc(sx, sy, 1.4 + cellHash(x, y, 60 + i) * 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
      // A stepping stone here and there.
      if (cellHash(x, y, 3) > 0.72) {
        ctx.fillStyle = 'rgba(120,104,78,0.55)';
        ctx.beginPath();
        ctx.ellipse(px + CELL / 2, py + CELL / 2, 13, 9, cellHash(x, y, 4) * 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

/** Hedge walls along every standing wall that borders explored ground. */
function drawHedges(ctx, game) {
  const { maze } = game;
  const segments = [];
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const cell = maze.cells[y][x];
      // North and west walls of each cell cover every interior wall once;
      // the far east and south rims are added for the last column and row.
      if (cell.walls.n && (exploredAt(game, x, y) || exploredAt(game, x, y - 1))) {
        segments.push({ x1: x * CELL, y1: y * CELL, x2: (x + 1) * CELL, y2: y * CELL, id: x + ',' + y + 'n' });
      }
      if (cell.walls.w && (exploredAt(game, x, y) || exploredAt(game, x - 1, y))) {
        segments.push({ x1: x * CELL, y1: y * CELL, x2: x * CELL, y2: (y + 1) * CELL, id: x + ',' + y + 'w' });
      }
      if (x === maze.cols - 1 && cell.walls.e && exploredAt(game, x, y)) {
        segments.push({ x1: (x + 1) * CELL, y1: y * CELL, x2: (x + 1) * CELL, y2: (y + 1) * CELL, id: x + ',' + y + 'e' });
      }
      if (y === maze.rows - 1 && cell.walls.s && exploredAt(game, x, y)) {
        segments.push({ x1: x * CELL, y1: (y + 1) * CELL, x2: (x + 1) * CELL, y2: (y + 1) * CELL, id: x + ',' + y + 's' });
      }
    }
  }

  ctx.lineCap = 'round';
  // Shadowed base, then the leafy body, then a lit crest.
  for (const [width, colour, dy] of [[17, COL.hedgeDark, 3], [15, COL.hedgeBase, 0], [9, COL.hedgeMid, -2]]) {
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.beginPath();
    for (const s of segments) {
      ctx.moveTo(s.x1, s.y1 + dy);
      ctx.lineTo(s.x2, s.y2 + dy);
    }
    ctx.stroke();
  }
  // Leaf speckles along each hedge, seeded by the segment so they stay put.
  for (const s of segments) {
    const seed = [...s.id].reduce((a, ch) => a + ch.charCodeAt(0) * 31, 0);
    for (let i = 0; i < 9; i++) {
      const t = cellHash(seed, i, 11);
      const off = (cellHash(seed, i, 12) - 0.5) * 11;
      const lx = s.x1 + (s.x2 - s.x1) * t + (s.y2 - s.y1 === 0 ? 0 : off);
      const ly = s.y1 + (s.y2 - s.y1) * t + (s.x2 - s.x1 === 0 ? 0 : off) - 2;
      ctx.fillStyle = i % 3 === 0 ? COL.hedgeLight : COL.hedgeMid;
      ctx.beginPath();
      ctx.arc(lx, ly, 2 + cellHash(seed, i, 13) * 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/** The garden gate on the exit cell's outer edge: locked, or glowing open. */
function drawGate(ctx, game, now) {
  const { gate } = game;
  if (!exploredAt(game, gate.x, gate.y)) return;
  const cx = (gate.x + 0.5) * CELL;
  const top = gate.y * CELL;
  const open = game.hasKey;
  const pulse = 0.75 + 0.25 * Math.sin(now / 420);

  // A soft beacon so the way out reads at a glance.
  const glow = ctx.createRadialGradient(cx, top + 16, 4, cx, top + 16, 74);
  glow.addColorStop(0, open ? `rgba(255,217,138,${0.5 * pulse})` : `rgba(127,208,138,${0.34 * pulse})`);
  glow.addColorStop(1, 'rgba(127,208,138,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(cx - 80, top - 60, 160, 150);

  // Stone posts and a wooden door across the north edge of the gate cell.
  ctx.fillStyle = '#6d6a5e';
  ctx.fillRect(cx - 26, top - 12, 9, 30);
  ctx.fillRect(cx + 17, top - 12, 9, 30);
  ctx.fillStyle = '#837f6f';
  ctx.fillRect(cx - 26, top - 12, 9, 5);
  ctx.fillRect(cx + 17, top - 12, 9, 5);

  if (open) {
    // Warm light spills through the doorway.
    const spill = ctx.createLinearGradient(0, top - 10, 0, top + 46);
    spill.addColorStop(0, 'rgba(255,233,168,0.95)');
    spill.addColorStop(1, 'rgba(255,184,77,0)');
    ctx.fillStyle = spill;
    ctx.beginPath();
    ctx.moveTo(cx - 16, top - 10);
    ctx.lineTo(cx + 16, top - 10);
    ctx.lineTo(cx + 26, top + 46);
    ctx.lineTo(cx - 26, top + 46);
    ctx.closePath();
    ctx.fill();
    // The door itself, swung inward.
    ctx.fillStyle = COL.wood;
    ctx.save();
    ctx.translate(cx - 17, top - 10);
    ctx.transform(1, 0.35, 0, 1, 0, 0);
    ctx.fillRect(0, 0, 15, 28);
    ctx.restore();
  } else {
    ctx.fillStyle = COL.wood;
    ctx.fillRect(cx - 17, top - 10, 34, 28);
    ctx.strokeStyle = COL.woodDark;
    ctx.lineWidth = 2;
    for (let i = 1; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(cx - 17 + i * 8.5, top - 10);
      ctx.lineTo(cx - 17 + i * 8.5, top + 18);
      ctx.stroke();
    }
    ctx.strokeRect(cx - 17, top - 10, 34, 28);
    // The brass lock.
    ctx.fillStyle = COL.gold;
    ctx.beginPath();
    ctx.arc(cx, top + 5, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#9a7414';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#4a3608';
    ctx.beginPath();
    ctx.arc(cx, top + 3, 2.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(cx - 1.2, top + 4, 2.4, 5);
  }
}

/** A little signpost where the walk began. */
function drawStartSign(ctx, game) {
  const { start } = game;
  if (!exploredAt(game, start.x, start.y)) return;
  const cx = (start.x + 0.5) * CELL - 13;
  const cy = (start.y + 0.5) * CELL + 12;
  ctx.fillStyle = COL.woodDark;
  ctx.fillRect(cx - 1.5, cy - 16, 3, 18);
  ctx.fillStyle = COL.wood;
  ctx.fillRect(cx - 2, cy - 24, 20, 9);
  ctx.strokeStyle = COL.woodDark;
  ctx.lineWidth = 1.4;
  ctx.strokeRect(cx - 2, cy - 24, 20, 9);
  ctx.fillStyle = COL.goldLight;
  ctx.beginPath();
  ctx.moveTo(cx + 12, cy - 21.5);
  ctx.lineTo(cx + 17, cy - 19.5);
  ctx.lineTo(cx + 12, cy - 17.5);
  ctx.closePath();
  ctx.fill();
}

/** The brass key, bobbing over its cell with a halo. */
function drawKey(ctx, game, now) {
  const { key } = game;
  if (key.taken || !exploredAt(game, key.x, key.y)) return;
  const c = cellCentre(key.x, key.y);
  const bob = Math.sin(now / 380) * 3;
  const glow = ctx.createRadialGradient(c.x, c.y + bob, 2, c.x, c.y + bob, 34);
  glow.addColorStop(0, 'rgba(255,217,138,0.55)');
  glow.addColorStop(1, 'rgba(255,217,138,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(c.x - 36, c.y - 36 + bob, 72, 72);

  ctx.save();
  ctx.translate(c.x, c.y + bob);
  ctx.rotate(-0.6);
  ctx.strokeStyle = COL.gold;
  ctx.lineWidth = 4.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(-8, 0, 6.5, 0, Math.PI * 2); // bow
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-2, 0);
  ctx.lineTo(15, 0); // shaft
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(10, 0);
  ctx.lineTo(10, 6); // teeth
  ctx.moveTo(15, 0);
  ctx.lineTo(15, 8);
  ctx.stroke();
  ctx.strokeStyle = COL.goldLight;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(-8, 0, 6.5, Math.PI * 0.9, Math.PI * 1.6);
  ctx.stroke();
  ctx.restore();
}

/** Fireflies: a bright core, a breathing halo, two gauzy wings. */
function drawFireflies(ctx, game, now) {
  for (const fly of game.fireflies) {
    if (fly.taken || !exploredAt(game, fly.x, fly.y)) continue;
    const c = cellCentre(fly.x, fly.y);
    const fx = c.x + Math.sin(now / 640 + fly.phase) * 9;
    const fy = c.y + Math.cos(now / 520 + fly.phase * 1.7) * 7 - 4;
    const pulse = 0.65 + 0.35 * Math.sin(now / 300 + fly.phase * 3);
    const glow = ctx.createRadialGradient(fx, fy, 1, fx, fy, 20);
    glow.addColorStop(0, `rgba(216,247,154,${0.75 * pulse})`);
    glow.addColorStop(1, 'rgba(216,247,154,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(fx - 22, fy - 22, 44, 44);
    ctx.fillStyle = 'rgba(240,250,220,0.75)';
    ctx.beginPath();
    ctx.ellipse(fx - 4, fy - 3, 4.6, 2.2, -0.6, 0, Math.PI * 2);
    ctx.ellipse(fx + 4, fy - 3, 4.6, 2.2, 0.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff7c0';
    ctx.beginPath();
    ctx.arc(fx, fy, 3, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** A ripple where the player clicked a destination. */
function drawClickMark(ctx, game, now) {
  const mark = game.clickMark;
  if (!mark) return;
  const age = (now - mark.at) / 700;
  if (age >= 1) return;
  ctx.strokeStyle = `rgba(255,217,138,${0.85 * (1 - age)})`;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(mark.x, mark.y, 5 + age * 17, 0, Math.PI * 2);
  ctx.stroke();
}

/** The lantern-bearer: teal cloak, amber scarf, light swinging at one side. */
function drawPlayer(ctx, game, now) {
  const p = game.player;
  const bob = p.moving ? Math.abs(Math.sin(now / 95)) * 2.6 : Math.sin(now / 700) * 0.8;
  const x = p.px;
  const y = p.py - bob;
  const face = p.facing; // -1 left, 1 right

  // Ground shadow.
  ctx.fillStyle = 'rgba(20,16,8,0.35)';
  ctx.beginPath();
  ctx.ellipse(p.px, p.py + 15, 13, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Cloak.
  ctx.fillStyle = '#1f7a8c';
  ctx.beginPath();
  ctx.moveTo(x, y - 17);
  ctx.quadraticCurveTo(x + 14, y - 6, x + 12, y + 15);
  ctx.quadraticCurveTo(x, y + 19, x - 12, y + 15);
  ctx.quadraticCurveTo(x - 14, y - 6, x, y - 17);
  ctx.fill();
  ctx.fillStyle = '#17616f';
  ctx.beginPath();
  ctx.moveTo(x, y - 17);
  ctx.quadraticCurveTo(x + 14, y - 6, x + 12, y + 15);
  ctx.quadraticCurveTo(x + 4, y + 17, x + 2, y + 15);
  ctx.quadraticCurveTo(x + 5, y - 4, x, y - 17);
  ctx.fill();

  // Hood and face.
  ctx.fillStyle = '#2a93a8';
  ctx.beginPath();
  ctx.arc(x, y - 13, 10.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f6cf9f';
  ctx.beginPath();
  ctx.arc(x + face * 1.6, y - 11.5, 6.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#33302a';
  ctx.beginPath();
  ctx.arc(x + face * 4.4, y - 12.4, 1.25, 0, Math.PI * 2);
  ctx.arc(x + face * 0.2, y - 12.4, 1.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#b97e4e';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.arc(x + face * 2.3, y - 8.6, 2.4, 0.25, Math.PI - 0.6);
  ctx.stroke();

  // Amber scarf.
  ctx.fillStyle = '#f0a83e';
  ctx.beginPath();
  ctx.ellipse(x, y - 4.5, 8.6, 3.6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(x - face * 9 - 2.4, y - 4, 4.8, 11 + (p.moving ? Math.sin(now / 95) * 2 : 0));

  // The lantern, held out toward the facing side, swinging as she walks.
  const swing = p.moving ? Math.sin(now / 95) * 3.2 : Math.sin(now / 700) * 1.2;
  const lx = x + face * 16;
  const ly = y + 4 + swing * 0.4;
  ctx.strokeStyle = '#5d3719';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(x + face * 7, y + 1);
  ctx.lineTo(lx, ly - 8);
  ctx.stroke();
  const lampGlow = ctx.createRadialGradient(lx, ly, 1, lx, ly, 30);
  lampGlow.addColorStop(0, 'rgba(255,217,138,0.85)');
  lampGlow.addColorStop(1, 'rgba(255,184,77,0)');
  ctx.fillStyle = lampGlow;
  ctx.fillRect(lx - 32, ly - 32, 64, 64);
  ctx.fillStyle = '#3a2a12';
  ctx.fillRect(lx - 5.5, ly - 8, 11, 3);
  ctx.fillRect(lx - 5.5, ly + 6, 11, 3);
  const flame = ctx.createRadialGradient(lx, ly, 0.5, lx, ly, 7);
  flame.addColorStop(0, '#fff3c4');
  flame.addColorStop(0.55, '#ffb84d');
  flame.addColorStop(1, '#c96a12');
  ctx.fillStyle = flame;
  ctx.fillRect(lx - 4.5, ly - 5, 9, 11);
  ctx.strokeStyle = 'rgba(58,42,18,0.9)';
  ctx.lineWidth = 1.4;
  ctx.strokeRect(lx - 4.5, ly - 5, 9, 11);
}

/** Sparkles for pickups and the gate. */
function drawParticles(ctx, game) {
  for (const pt of game.particles) {
    const alpha = Math.max(0, 1 - pt.age / pt.life);
    ctx.fillStyle = pt.colour;
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, pt.size * alpha + 0.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/** Night closes in beyond the lantern's reach; warmth pools around it. */
function drawDarkness(ctx, game, now) {
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  const sx = game.player.px - game.cam.x;
  const sy = game.player.py - game.cam.y;
  const flicker = 1 + Math.sin(now / 130) * 0.012 + Math.sin(now / 47) * 0.008;

  const dark = ctx.createRadialGradient(sx, sy, 70 * flicker, sx, sy, 430 * flicker);
  dark.addColorStop(0, 'rgba(4,14,20,0)');
  dark.addColorStop(0.45, 'rgba(4,14,20,0.28)');
  dark.addColorStop(0.75, 'rgba(4,14,20,0.62)');
  dark.addColorStop(1, 'rgba(3,10,16,0.86)');
  ctx.fillStyle = dark;
  ctx.fillRect(0, 0, w, h);

  const warm = ctx.createRadialGradient(sx, sy, 6, sx, sy, 190 * flicker);
  warm.addColorStop(0, 'rgba(255,196,92,0.20)');
  warm.addColorStop(1, 'rgba(255,184,77,0)');
  ctx.fillStyle = warm;
  ctx.fillRect(0, 0, w, h);
}

/** Floating score notes: "+50", "Brass key!" and friends. */
function drawPopups(ctx, game, now) {
  ctx.textAlign = 'center';
  for (const pop of game.popups) {
    const age = (now - pop.at) / 1300;
    if (age >= 1) continue;
    const x = pop.x - game.cam.x;
    const y = pop.y - game.cam.y - age * 42;
    ctx.globalAlpha = age < 0.7 ? 1 : 1 - (age - 0.7) / 0.3;
    ctx.font = 'bold 19px Georgia, serif';
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(8,24,30,0.85)';
    ctx.strokeText(pop.text, x, y);
    ctx.fillStyle = pop.colour;
    ctx.fillText(pop.text, x, y);
  }
  ctx.globalAlpha = 1;
}

/**
 * The parchment map, used small in the side panel and large on the M key.
 * Only explored ground is inked in; the rest is blank parchment, so the
 * map visibly fills as the lantern travels.
 */
export function drawMap(ctx, game) {
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  const { maze } = game;

  // Parchment with a darker worn edge.
  ctx.fillStyle = COL.parchment;
  ctx.fillRect(0, 0, w, h);
  const edge = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.32, w / 2, h / 2, Math.max(w, h) * 0.72);
  edge.addColorStop(0, 'rgba(160,128,72,0)');
  edge.addColorStop(1, 'rgba(140,108,56,0.45)');
  ctx.fillStyle = edge;
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 60; i++) {
    ctx.fillStyle = 'rgba(150,118,66,0.16)';
    ctx.beginPath();
    ctx.arc(cellHash(i, 5, 1) * w, cellHash(i, 9, 2) * h, 1 + cellHash(i, 3, 3) * 2.4, 0, Math.PI * 2);
    ctx.fill();
  }

  const pad = 16;
  const cell = Math.min((w - pad * 2) / maze.cols, (h - pad * 2) / maze.rows);
  const ox = (w - cell * maze.cols) / 2;
  const oy = (h - cell * maze.rows) / 2;
  const at = (x, y) => ({ x: ox + x * cell, y: oy + y * cell });

  // Explored paths, inked a shade deeper than the parchment.
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      if (!exploredAt(game, x, y)) continue;
      const p = at(x, y);
      ctx.fillStyle = (x + y) % 2 === 0 ? '#f2e3ba' : '#ecd9ab';
      ctx.fillRect(p.x, p.y, cell, cell);
    }
  }

  // Hedge lines around explored ground.
  ctx.strokeStyle = '#3f6b45';
  ctx.lineWidth = Math.max(2, cell * 0.16);
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const cellWalls = maze.cells[y][x].walls;
      const p = at(x, y);
      if (cellWalls.n && (exploredAt(game, x, y) || exploredAt(game, x, y - 1))) {
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x + cell, p.y);
      }
      if (cellWalls.w && (exploredAt(game, x, y) || exploredAt(game, x - 1, y))) {
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x, p.y + cell);
      }
      if (x === maze.cols - 1 && cellWalls.e && exploredAt(game, x, y)) {
        ctx.moveTo(p.x + cell, p.y);
        ctx.lineTo(p.x + cell, p.y + cell);
      }
      if (y === maze.rows - 1 && cellWalls.s && exploredAt(game, x, y)) {
        ctx.moveTo(p.x, p.y + cell);
        ctx.lineTo(p.x + cell, p.y + cell);
      }
    }
  }
  ctx.stroke();

  const marker = (x, y, draw) => {
    const p = at(x + 0.5, y + 0.5);
    draw(p.x, p.y);
  };

  // Fireflies still waiting, where the map knows them.
  for (const fly of game.fireflies) {
    if (fly.taken || !exploredAt(game, fly.x, fly.y)) continue;
    marker(fly.x, fly.y, (mx, my) => {
      ctx.fillStyle = '#8fbf3f';
      ctx.beginPath();
      ctx.arc(mx, my, Math.max(2.2, cell * 0.14), 0, Math.PI * 2);
      ctx.fill();
    });
  }

  // The gate: a green doorway with a gold lock until the key is held.
  if (exploredAt(game, game.gate.x, game.gate.y)) {
    marker(game.gate.x, game.gate.y, (mx, my) => {
      const s = Math.max(7, cell * 0.52);
      ctx.fillStyle = game.hasKey ? '#57a85e' : '#7a4a26';
      ctx.fillRect(mx - s / 2, my - s / 2, s, s);
      ctx.strokeStyle = COL.ink;
      ctx.lineWidth = 1.6;
      ctx.strokeRect(mx - s / 2, my - s / 2, s, s);
      if (!game.hasKey) {
        ctx.fillStyle = COL.gold;
        ctx.beginPath();
        ctx.arc(mx, my, s * 0.2, 0, Math.PI * 2);
        ctx.fill();
      }
    });
  }

  // The brass key as a gold diamond.
  if (!game.key.taken && exploredAt(game, game.key.x, game.key.y)) {
    marker(game.key.x, game.key.y, (mx, my) => {
      const s = Math.max(5, cell * 0.34);
      ctx.fillStyle = COL.gold;
      ctx.strokeStyle = '#9a7414';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(mx, my - s);
      ctx.lineTo(mx + s * 0.72, my);
      ctx.lineTo(mx, my + s);
      ctx.lineTo(mx - s * 0.72, my);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    });
  }

  // You, a lantern dot with a soft ring.
  const px = ox + (game.player.px / CELL) * cell;
  const py = oy + (game.player.py / CELL) * cell;
  ctx.strokeStyle = 'rgba(185,106,30,0.65)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(px, py, Math.max(6, cell * 0.42), 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#f0a83e';
  ctx.beginPath();
  ctx.arc(px, py, Math.max(3.4, cell * 0.24), 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#7a4a16';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Compass rose in a corner, because every honest map has one.
  const cxp = w - 30;
  const cyp = 30;
  ctx.strokeStyle = 'rgba(93,74,38,0.8)';
  ctx.fillStyle = 'rgba(93,74,38,0.9)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(cxp, cyp, 13, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cxp, cyp - 12);
  ctx.lineTo(cxp + 3.4, cyp);
  ctx.lineTo(cxp, cyp + 12);
  ctx.lineTo(cxp - 3.4, cyp);
  ctx.closePath();
  ctx.fill();
  ctx.font = 'bold 11px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('N', cxp, cyp - 17);
}
