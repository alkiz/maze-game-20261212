// Maze generation and route-finding for Lentera.
// A maze is a grid of cells; each cell knows which of its four walls stand.
// Generation carves a spanning tree (recursive backtracker), then "braids"
// a few extra walls away so later mazes offer loops, shortcuts and traps.

import { randInt, shuffle } from './rng.js';

export const DIRS = [
  { name: 'n', dx: 0, dy: -1, opposite: 's' },
  { name: 'e', dx: 1, dy: 0, opposite: 'w' },
  { name: 's', dx: 0, dy: 1, opposite: 'n' },
  { name: 'w', dx: -1, dy: 0, opposite: 'e' },
];

export function dirByName(name) {
  return DIRS.find((d) => d.name === name);
}

/** A fresh grid with every wall standing. */
function blankGrid(cols, rows) {
  const cells = [];
  for (let y = 0; y < rows; y++) {
    const row = [];
    for (let x = 0; x < cols; x++) {
      row.push({ x, y, walls: { n: true, e: true, s: true, w: true } });
    }
    cells.push(row);
  }
  return cells;
}

function inside(maze, x, y) {
  return x >= 0 && y >= 0 && x < maze.cols && y < maze.rows;
}

/** Knock down the wall between two neighbouring cells, both sides at once. */
function carve(maze, cell, dir) {
  const nx = cell.x + dir.dx;
  const ny = cell.y + dir.dy;
  if (!inside(maze, nx, ny)) return false;
  cell.walls[dir.name] = false;
  maze.cells[ny][nx].walls[dir.opposite] = false;
  return true;
}

/**
 * Generate a maze of cols x rows cells.
 * braid (0..1) is the share of dead ends that get a second opening,
 * turning a perfect maze into one with loops.
 */
export function generateMaze(cols, rows, rng, braid) {
  const maze = { cols, rows, cells: blankGrid(cols, rows) };

  // Recursive backtracker, iterative so big mazes cannot overflow the stack.
  const visited = new Set(['0,0']);
  const stack = [maze.cells[0][0]];
  while (stack.length > 0) {
    const cell = stack[stack.length - 1];
    const options = DIRS.filter((dir) => {
      const nx = cell.x + dir.dx;
      const ny = cell.y + dir.dy;
      return inside(maze, nx, ny) && !visited.has(nx + ',' + ny);
    });
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const dir = options[randInt(rng, options.length)];
    carve(maze, cell, dir);
    const next = maze.cells[cell.y + dir.dy][cell.x + dir.dx];
    visited.add(next.x + ',' + next.y);
    stack.push(next);
  }

  // Braiding: open a second wall at some dead ends so routes can loop.
  if (braid > 0) {
    for (const row of maze.cells) {
      for (const cell of row) {
        const open = DIRS.filter((dir) => !cell.walls[dir.name]);
        if (open.length !== 1 || rng() > braid) continue;
        const closed = DIRS.filter((dir) => {
          const nx = cell.x + dir.dx;
          const ny = cell.y + dir.dy;
          return cell.walls[dir.name] && inside(maze, nx, ny);
        });
        if (closed.length > 0) carve(maze, cell, closed[randInt(rng, closed.length)]);
      }
    }
  }
  return maze;
}

/** The cells reachable from (x, y) in one step, with the direction taken. */
export function openNeighbours(maze, x, y) {
  const cell = maze.cells[y][x];
  const out = [];
  for (const dir of DIRS) {
    if (cell.walls[dir.name]) continue;
    const nx = x + dir.dx;
    const ny = y + dir.dy;
    if (inside(maze, nx, ny)) out.push({ x: nx, y: ny, dir });
  }
  return out;
}

/** True when the player may step from (x, y) in direction dir. */
export function canStep(maze, x, y, dir) {
  if (maze.cells[y][x].walls[dir.name]) return false;
  return inside(maze, x + dir.dx, y + dir.dy);
}

/** Breadth-first distances (and parents) from a start cell. */
export function bfsFrom(maze, sx, sy) {
  const dist = Array.from({ length: maze.rows }, () => new Array(maze.cols).fill(-1));
  const parent = new Map();
  const queue = [{ x: sx, y: sy }];
  dist[sy][sx] = 0;
  for (let head = 0; head < queue.length; head++) {
    const { x, y } = queue[head];
    for (const next of openNeighbours(maze, x, y)) {
      if (dist[next.y][next.x] !== -1) continue;
      dist[next.y][next.x] = dist[y][x] + 1;
      parent.set(next.x + ',' + next.y, { x, y });
      queue.push(next);
    }
  }
  return { dist, parent };
}

/** The shortest cell-by-cell route from (sx, sy) to (tx, ty), start excluded. */
export function findPath(maze, sx, sy, tx, ty) {
  if (sx === tx && sy === ty) return [];
  const { dist, parent } = bfsFrom(maze, sx, sy);
  if (dist[ty][tx] < 0) return null;
  const path = [];
  let cur = { x: tx, y: ty };
  while (!(cur.x === sx && cur.y === sy)) {
    path.push(cur);
    cur = parent.get(cur.x + ',' + cur.y);
  }
  return path.reverse();
}

/** How many open sides a cell has; 1 means a dead end. */
export function degree(maze, x, y) {
  return openNeighbours(maze, x, y).length;
}

/**
 * Lay out one level: start bottom-left, gate top-right, the brass key on the
 * cell that makes the longest honest detour, fireflies scattered over dead
 * ends and far corners so gathering them all means exploring.
 */
export function placeItems(maze, rng, fireflyCount) {
  const start = { x: 0, y: maze.rows - 1 };
  const gate = { x: maze.cols - 1, y: 0 };
  const fromStart = bfsFrom(maze, start.x, start.y).dist;
  const fromGate = bfsFrom(maze, gate.x, gate.y).dist;

  // The key: maximise (walk to key + walk key to gate), with a shuffle first
  // so ties break differently every seed.
  const all = [];
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) all.push({ x, y });
  }
  shuffle(rng, all);
  let key = null;
  let bestDetour = -1;
  for (const cell of all) {
    if ((cell.x === start.x && cell.y === start.y) || (cell.x === gate.x && cell.y === gate.y)) continue;
    const detour = fromStart[cell.y][cell.x] + fromGate[cell.y][cell.x];
    if (detour > bestDetour) {
      bestDetour = detour;
      key = cell;
    }
  }

  // Fireflies prefer dead ends away from the start; fall back to any far cell.
  const taken = new Set([start.x + ',' + start.y, gate.x + ',' + gate.y, key.x + ',' + key.y]);
  const deadEnds = shuffle(rng, all.filter((c) => degree(maze, c.x, c.y) === 1 && !taken.has(c.x + ',' + c.y)));
  const farCells = shuffle(rng, all.filter((c) => fromStart[c.y][c.x] >= 6 && !taken.has(c.x + ',' + c.y)));
  const fireflies = [];
  for (const pool of [deadEnds, farCells, all]) {
    for (const cell of pool) {
      if (fireflies.length >= fireflyCount) break;
      const id = cell.x + ',' + cell.y;
      if (taken.has(id)) continue;
      taken.add(id);
      fireflies.push({ x: cell.x, y: cell.y, taken: false, phase: rng() * Math.PI * 2 });
    }
    if (fireflies.length >= fireflyCount) break;
  }

  const solutionSteps = fromStart[key.y][key.x] + fromGate[key.y][key.x];
  return { start, gate, key, fireflies, solutionSteps };
}
