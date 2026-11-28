// ---------------------------------------------------------------------------
// game.js — the rules of Crumble Isles: state machine, the twelve-second
// crumble clock, mining and building, scoring and the win / fall endings.
// One job: decide what happens. World, player, HUD and audio each do their part.
// ---------------------------------------------------------------------------

import * as B from './blocks.js';
import { World } from './world.js';
import { Player } from './player.js';

const CRUMBLE_INTERVAL = 12;
const REACH = 6;

export class Game {
  constructor({ scene, camera, renderer, hud, audio }) {
    this.scene = scene;
    this.camera = camera;
    this.renderer = renderer;
    this.hud = hud;
    this.audio = audio;

    this.state = 'title';
    this.frozen = false;
    this.paused = false;
    this.seed = 0;
    this.world = null;
    this.player = null;
    this.keys = new Set();

    this.selected = B.PALETTE[0];
    this.crystals = 0;
    this.mined = 0;
    this.placed = 0;
    this.elapsed = 0;
    this.crumbleTimer = CRUMBLE_INTERVAL;
    this.crumbles = 0;
    this.orbit = 0;

    this.trim = new THREE.Vector3();
    this.lookDir = new THREE.Vector3();

    this.highlight = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(1.006, 1.006, 1.006)),
      new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6 })
    );
    this.highlight.visible = false;
    scene.add(this.highlight);
  }

  static randomSeed() {
    return (Math.random() * 0xffffffff) >>> 0;
  }

  // ---------------------------------------------------------------- world life

  teardownWorld() {
    if (this.world) {
      this.scene.remove(this.world.group);
      for (const record of this.world.chunks.values()) {
        if (record.solid) record.solid.geometry.dispose();
        if (record.glow) record.glow.geometry.dispose();
      }
      this.world = null;
    }
    this.highlight.visible = false;
  }

  buildWorld(seed) {
    this.teardownWorld();
    this.seed = seed >>> 0;
    this.world = new World(this.seed);
    this.scene.add(this.world.group);

    // A soft cyan lamp over each islet so the crystals read from far away.
    for (const isl of this.world.islands) {
      if (isl.kind !== 'islet') continue;
      const light = new THREE.PointLight(0x7ef0ff, 1.35, 16, 2);
      light.position.set(isl.cx, 4.5, isl.cz);
      this.world.group.add(light);
    }
  }

  // ---------------------------------------------------------------- title

  showTitle(seed) {
    this.state = 'title';
    this.paused = false;
    this.frozen = false;
    this.buildWorld(seed === undefined ? Game.randomSeed() : seed);
    this.player = null;
    this.crumbleTimer = CRUMBLE_INTERVAL;
    this.hud.showTitle(this.seed);
    this.orbit = 0;
    this.camera.position.set(34, 20, 34);
    this.camera.lookAt(0, 0, 0);
  }

  // ---------------------------------------------------------------- play

  start(seed) {
    this.buildWorld(seed === undefined ? Game.randomSeed() : seed);
    this.player = new Player(this.world);
    this.player.spawnAt(0, 0);

    this.state = 'playing';
    this.frozen = false;
    this.paused = false;
    this.crystals = 0;
    this.mined = 0;
    this.placed = 0;
    this.elapsed = 0;
    this.crumbles = 0;
    this.crumbleTimer = CRUMBLE_INTERVAL;
    this.selected = B.PALETTE[0];

    this.hud.showPlay();
    this.hud.setCrystals(0, this.world.crystalTotal);
    this.hud.setSelected(this.selected);
    this.hud.setCountdown(1);
    this.hud.setCountdownSeconds(CRUMBLE_INTERVAL);
    this.applyCamera();
  }

  applyCamera() {
    const p = this.player;
    this.camera.position.set(p.pos.x, p.pos.y + p.eyeHeight, p.pos.z);
    this.camera.rotation.set(p.pitch, p.yaw, 0, 'YXZ');
  }

  // ---------------------------------------------------------------- input

  onKeyDown(code) {
    this.audio.ensure();
    this.keys.add(code);

    if (code === 'Enter' && (this.state === 'over' || this.state === 'won')) {
      this.start(Game.randomSeed());
      return;
    }
    if (this.state !== 'playing') return;

    const digit = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5'].indexOf(code);
    if (digit !== -1) {
      this.selected = B.PALETTE[digit];
      this.hud.setSelected(this.selected);
    }
  }

  onKeyUp(code) {
    this.keys.delete(code);
  }

  look(dx, dy) {
    if (this.state !== 'playing' || this.paused) return;
    this.player.look(dx, dy);
  }

  setPaused(on) {
    if (this.state !== 'playing') {
      this.paused = false;
      this.hud.showPause(false);
      return;
    }
    this.paused = on;
    this.hud.showPause(on);
    this.keys.clear();
  }

  input() {
    const k = this.keys;
    return {
      forward: (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0),
      strafe: (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0),
      jump: k.has('Space'),
    };
  }

  // ---------------------------------------------------------------- actions

  target() {
    this.camera.getWorldDirection(this.lookDir);
    return this.world.raycast(this.camera.position, this.lookDir, REACH);
  }

  breakBlock() {
    if (this.state !== 'playing' || this.paused) return;
    const hit = this.target();
    if (!hit) return;
    const id = this.world.get(hit.x, hit.y, hit.z);
    if (!id) return;

    if (id === B.CRYSTAL) {
      this.crystals++;
      this.audio.crystal();
      this.hud.setCrystals(this.crystals, this.world.crystalTotal);
    } else {
      this.audio.mine();
    }
    this.world.setBlock(hit.x, hit.y, hit.z, 0);
    this.world.flush();
    this.mined++;
    this.hud.setVoidWarning(this.overVoid());

    if (this.crystals >= this.world.crystalTotal) this.finish(true);
  }

  placeBlock() {
    if (this.state !== 'playing' || this.paused) return;
    const hit = this.target();
    if (!hit || !hit.prev) return;
    const { x, y, z } = hit.prev;
    if (this.world.get(x, y, z) !== 0) return;
    if (y < -13) return;
    if (this.player.overlapsCell(x, y, z)) return;
    if (!B.isPlaceable(this.selected)) return;

    this.world.setBlock(x, y, z, this.selected);
    this.world.flush();
    this.placed++;
    this.audio.place();
  }

  // ---------------------------------------------------------------- crumble

  doCrumble() {
    const removed = this.world.crumble();
    this.world.flush();
    this.crumbles++;
    if (removed.length > 0) {
      this.audio.crumble();
      this.hud.flashCrumble();
    }
    this.crumbleTimer = CRUMBLE_INTERVAL;
  }

  overVoid() {
    if (!this.player) return false;
    const p = this.player.pos;
    const x = Math.floor(p.x);
    const z = Math.floor(p.z);
    const drop = this.world.dropBelow(x, p.y, z);
    return drop === null || drop > 5;
  }

  finish(won) {
    if (this.state !== 'playing') return;
    this.state = won ? 'won' : 'over';
    this.keys.clear();
    this.highlight.visible = false;

    const islandSize = this.world.islandSize();
    const percent = this.world.originalTotal
      ? Math.round((islandSize / this.world.originalTotal) * 100)
      : 0;
    const score = this.crystals * 100 + this.mined * 3 + this.placed + Math.floor(this.elapsed) * 2;

    this.score = score;
    this.hud.setVoidWarning(false);
    this.hud.showEnd({
      won,
      score,
      crystals: this.crystals,
      total: this.world.crystalTotal,
      seconds: this.elapsed,
      mined: this.mined,
      placed: this.placed,
      islandSize,
      percent,
    });
    if (won) this.audio.win();
    else this.audio.lose();
    if (document.pointerLockElement) document.exitPointerLock();
  }

  // ---------------------------------------------------------------- frame

  update(dt) {
    this.hud.update(dt);

    if (this.state === 'title') {
      this.orbit += dt * 0.09;
      const r = 40;
      this.camera.position.set(Math.cos(this.orbit) * r, 19 + Math.sin(this.orbit * 0.7) * 3, Math.sin(this.orbit) * r);
      this.camera.lookAt(0, -1, 0);
      if (this.world) this.world.updateDebris(dt);
      return;
    }

    if (this.state !== 'playing' || this.frozen) return;

    if (this.paused) {
      this.applyCamera();
      return;
    }

    this.elapsed += dt;
    this.player.update(dt, this.input());
    this.applyCamera();

    const hit = this.target();
    if (hit) {
      this.highlight.visible = true;
      this.highlight.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
    } else {
      this.highlight.visible = false;
    }

    this.crumbleTimer -= dt;
    if (this.crumbleTimer <= 0) this.doCrumble();
    this.hud.setCountdown(this.crumbleTimer / CRUMBLE_INTERVAL);
    this.hud.setCountdownSeconds(this.crumbleTimer);
    this.hud.setVoidWarning(this.overVoid());

    this.world.updateDebris(dt);
    this.world.flush();

    if (this.player.pos.y < -8) this.finish(false);
  }

  // ---------------------------------------------------------------- screenshots

  // `?shot=start|play|end&seed=N` stages a scene for a screenshot and sets
  // window.__shotReady once the frame after it is on screen.
  stageShot(kind, seed) {
    if (kind === 'start') {
      this.showTitle(seed);
      requestAnimationFrame(() => {
        requestAnimationFrame(() => { window.__shotReady = true; });
      });
      return;
    }

    this.start(seed === undefined ? 7 : seed);
    if (kind === 'end') {
      this.crystals = 9;
      this.elapsed = 104;
      this.mined = 57;
      this.placed = 38;
      this.finish(false);
    } else {
      this.frozen = true;
      this.player.pos.set(7.5, 1.02, 8.5);
      this.player.yaw = 2.55;
      this.player.pitch = -0.16;
      this.applyCamera();
      this.world.crumbles = 0;
      this.world.crumble();
      this.world.flush();
      this.hud.setCrystals(5, this.world.crystalTotal);
      this.hud.setCountdown(0.45);
      this.hud.setCountdownSeconds(5.4);
    }
    requestAnimationFrame(() => {
      requestAnimationFrame(() => { window.__shotReady = true; });
    });
  }
}
