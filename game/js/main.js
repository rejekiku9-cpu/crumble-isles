// ---------------------------------------------------------------------------
// main.js — the entry point: builds the renderer, camera and lights, wires
// browser input to the game, and runs the frame loop.
// One job: connect the page to the game and keep time.
// ---------------------------------------------------------------------------

import { Hud } from './hud.js';
import { GameAudio } from './audio.js';
import { Game } from './game.js';

const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setClearAlpha(0);
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x33415f, 55, 170);

const camera = new THREE.PerspectiveCamera(72, 1, 0.08, 700);
camera.rotation.order = 'YXZ';

// Bright, readable dusk: a warm low sun, a cool sky dome and a little fill.
const sun = new THREE.DirectionalLight(0xffe6bf, 1.55);
sun.position.set(42, 68, 26);
scene.add(sun);

const hemi = new THREE.HemisphereLight(0xcfe3ff, 0x5a4636, 1.05);
scene.add(hemi);

const fill = new THREE.AmbientLight(0x415a80, 0.35);
scene.add(fill);

const hud = new Hud();
const audio = new GameAudio();
const game = new Game({ scene, camera, renderer, hud, audio });

function resize() {
  const width = window.innerWidth;
  const height = window.innerHeight;
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

// ------------------------------------------------------------------ input

document.getElementById('start-btn').addEventListener('click', () => {
  audio.ensure();
  game.start(Game.randomSeed());
  canvas.requestPointerLock();
});

document.addEventListener('mousedown', (event) => {
  if (game.state !== 'playing') return;
  if (document.pointerLockElement !== canvas) {
    canvas.requestPointerLock();
    return;
  }
  if (event.button === 0) game.breakBlock();
  else if (event.button === 2) game.placeBlock();
});

document.addEventListener('contextmenu', (event) => event.preventDefault());

document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === canvas;
  if (!locked && game.state === 'playing') game.setPaused(true);
  else if (locked) game.setPaused(false);
});

document.addEventListener('mousemove', (event) => {
  if (document.pointerLockElement === canvas) game.look(event.movementX, event.movementY);
});

window.addEventListener('keydown', (event) => {
  if (event.code === 'Space') event.preventDefault();
  audio.ensure();
  game.onKeyDown(event.code);
  if (event.code === 'Enter' && game.state === 'playing' && document.pointerLockElement !== canvas) {
    canvas.requestPointerLock();
  }
});

window.addEventListener('keyup', (event) => {
  game.onKeyUp(event.code);
});

window.addEventListener('blur', () => {
  game.keys.clear();
});

// ------------------------------------------------------------------ loop

const clock = new THREE.Clock();

function frame() {
  const dt = Math.min(clock.getDelta(), 0.05);
  game.update(dt);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

// `?shot=start|play|end&seed=N` stages a screenshot scene instead of the title.
const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
if (shot) {
  const seedParam = params.get('seed');
  const seed = seedParam === null ? undefined : Number(seedParam) >>> 0;
  game.stageShot(shot, seed);
} else {
  game.showTitle();
}

frame();
