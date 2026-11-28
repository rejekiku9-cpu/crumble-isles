// The game itself: title / play / over state machine, the crumble clock,
// crystal collection, block editing and the render loop.

import { BLOCK, BLOCK_DEFS, HOTBAR } from './blocks.js';
import { World, raycastBlocks } from './world.js';
import { Player } from './player.js';
import { Hud } from './hud.js';
import { AudioKit } from './audio.js';

const CRUMBLE_CYCLE = 12;
const WARNING_TIME = 2.8;
const REACH = 6;

const SEED_WORDS = [
  'drift', 'salt', 'ember', 'hollow', 'tide', 'moss', 'quartz', 'ash',
  'fern', 'lull', 'pike', 'reef', 'gale', 'cinder', 'shoal', 'vellum',
];

export class Game {
  constructor({ canvas, hudCanvas }) {
    this.canvas = canvas;
    this.hud = new Hud(hudCanvas);
    this.audio = new AudioKit();

    this.mode = 'title';
    this.seedText = 'first-light';
    this.inventory = this.freshInventory();
    this.selected = BLOCK.DIRT;
    this.crystals = 0;
    this.totalCrystals = 14;
    this.playTime = 0;
    this.crumbleTimer = CRUMBLE_CYCLE;
    this.warning = false;
    this.nearVoid = false;
    this.bookOpen = false;
    this.shake = 0;
    this.score = 0;
    this.time = 0;
    this.titleAngle = 0;
    this.last = performance.now();

    this.renderer = new THREE.WebGLRenderer({
      canvas, antialias: true, powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    if ('outputColorSpace' in this.renderer) this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    else if ('outputEncoding' in this.renderer) this.renderer.outputEncoding = THREE.sRGBEncoding;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0xa8cbdf, 55, 185);

    this.camera = new THREE.PerspectiveCamera(74, 1, 0.1, 700);
    this.setupSky();
    this.setupLights();

    this.world = new World(this.scene, this.seedText);
    this.totalCrystals = this.world.crystals.length;

    this.player = new Player(this.camera, this.world, {
      onBreak: () => this.tryBreak(),
      onPlace: () => this.tryPlace(),
      onSelect: (index) => { this.selected = HOTBAR[index].id; },
      onToggleBook: () => { this.bookOpen = !this.bookOpen; },
      onMute: () => {
        const muted = this.audio.toggleMute();
        this.hud.notify(muted ? 'sound off' : 'sound on');
      },
    });

    this.bindEvents();
    this.resize();
    this.frame = this.frame.bind(this);
    requestAnimationFrame(this.frame);
  }

  freshInventory() {
    return {
      [BLOCK.DIRT]: 18,
      [BLOCK.STONE]: 10,
      [BLOCK.TIMBER]: 0,
      [BLOCK.CANOPY]: 0,
      [BLOCK.LUMEN]: 0,
    };
  }

  setupSky() {
    const skyGeometry = new THREE.SphereGeometry(360, 32, 16);
    const position = skyGeometry.attributes.position;
    const colours = [];
    const high = new THREE.Color(0x5f9dc9);
    const horizon = new THREE.Color(0xd3e8f1);
    const deep = new THREE.Color(0x0d1720);
    const scratch = new THREE.Color();
    for (let i = 0; i < position.count; i++) {
      const y = position.getY(i) / 360;
      if (y >= 0) scratch.copy(horizon).lerp(high, Math.min(1, y * 1.7));
      else scratch.copy(horizon).lerp(deep, Math.min(1, -y * 2.4));
      colours.push(scratch.r, scratch.g, scratch.b);
    }
    skyGeometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
    const skyMaterial = new THREE.MeshBasicMaterial({
      vertexColors: true, side: THREE.BackSide, depthWrite: false, fog: false,
    });
    this.scene.add(new THREE.Mesh(skyGeometry, skyMaterial));

    this.clouds = new THREE.Group();
    const cloudMaterial = new THREE.MeshBasicMaterial({
      color: 0xf4f9fc, transparent: true, opacity: 0.42, depthWrite: false, fog: false,
    });
    for (let i = 0; i < 9; i++) {
      const width = 6 + Math.random() * 9;
      const depth = 4 + Math.random() * 6;
      const cloud = new THREE.Mesh(new THREE.BoxGeometry(width, 1.2, depth), cloudMaterial);
      cloud.position.set(
        (Math.random() - 0.5) * 110,
        17 + Math.random() * 12,
        (Math.random() - 0.5) * 110
      );
      this.clouds.add(cloud);
    }
    this.scene.add(this.clouds);

    const dustCount = 320;
    const dustPositions = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      const angle = Math.random() * Math.PI * 2;
      const radius = 18 + Math.random() * 68;
      dustPositions[i * 3] = Math.cos(angle) * radius;
      dustPositions[i * 3 + 1] = -26 + Math.random() * 60;
      dustPositions[i * 3 + 2] = Math.sin(angle) * radius;
    }
    const dustGeometry = new THREE.BufferGeometry();
    dustGeometry.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
    this.dust = new THREE.Points(dustGeometry, new THREE.PointsMaterial({
      map: this.makeDotTexture(), size: 0.85, color: 0xc8ecf6,
      transparent: true, opacity: 0.55, depthWrite: false, sizeAttenuation: true,
    }));
    this.scene.add(this.dust);
  }

  // A low, warm sun for the dusk mood, plus a cool sky fill so faces turned away
  // from it still read as grass, dirt and stone instead of black silhouettes.
  setupLights() {
    const hemi = new THREE.HemisphereLight(0xc6dcf0, 0x6b5442, 1.15);
    this.scene.add(hemi);

    const fill = new THREE.AmbientLight(0x9db4cc, 0.35);
    this.scene.add(fill);

    const sun = new THREE.DirectionalLight(0xffd7a8, 2.1);
    sun.position.set(28, 46, 18);
    sun.target.position.set(0, 0, 0);
    this.scene.add(sun);
    this.scene.add(sun.target);
    this.sun = sun;
  }

  makeDotTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 32;
    canvas.height = 32;
    const ctx = canvas.getContext('2d');
    const gradient = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
    gradient.addColorStop(0, 'rgba(255, 255, 255, 1)');
    gradient.addColorStop(0.4, 'rgba(230, 250, 255, 0.5)');
    gradient.addColorStop(1, 'rgba(200, 240, 255, 0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 32, 32);
    return new THREE.CanvasTexture(canvas);
  }

  bindEvents() {
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('keydown', (event) => {
      if (event.code === 'Enter' || event.code === 'NumpadEnter') {
        if (this.mode === 'title' || this.mode === 'over' || this.mode === 'won') {
          this.startRun();
        }
      }
      if (event.code === 'Escape') this.bookOpen = false;
    });

    this.canvas.addEventListener('mousedown', () => {
      if (this.mode === 'play' && document.pointerLockElement !== this.canvas) this.requestLock();
    });
    window.addEventListener('contextmenu', (event) => event.preventDefault());

    this.hud.canvas.addEventListener('mousedown', (event) => {
      const x = event.clientX;
      const y = event.clientY;
      if (this.mode === 'title' && this.hud.hitStart(x, y)) {
        this.startRun();
      } else if ((this.mode === 'over' || this.mode === 'won') && this.hud.hitRestart(x, y)) {
        this.startRun();
      } else if (this.mode === 'play' && document.pointerLockElement !== this.canvas) {
        this.requestLock();
      }
    });
  }

  resize() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.hud.resize();
  }

  randomSeed() {
    const pick = () => SEED_WORDS[Math.floor(Math.random() * SEED_WORDS.length)];
    return `${pick()}-${pick()}-${Math.floor(100 + Math.random() * 900)}`;
  }

  requestLock() {
    if (document.pointerLockElement === this.canvas) return;
    try {
      const result = this.canvas.requestPointerLock();
      if (result && typeof result.catch === 'function') result.catch(() => {});
    } catch (error) {
      // Pointer lock can be refused right after Escape; the HUD asks for a click.
    }
  }

  startRun() {
    this.seedText = this.randomSeed();
    this.world.dispose();
    this.world = new World(this.scene, this.seedText);
    this.player.world = this.world;
    this.player.reset(this.world.spawnPoint());
    this.player.setEnabled(true);

    this.inventory = this.freshInventory();
    this.selected = BLOCK.DIRT;
    this.crystals = 0;
    this.totalCrystals = this.world.crystals.length;
    this.playTime = 0;
    this.crumbleTimer = CRUMBLE_CYCLE;
    this.warning = false;
    this.nearVoid = false;
    this.bookOpen = false;
    this.shake = 0;
    this.score = 0;
    this.mode = 'play';

    this.audio.start();
    this.audio.resume();
    this.requestLock();
  }

  frame(now) {
    const dt = Math.min(0.05, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    this.time += dt;
    this.update(dt);
    this.render();
    requestAnimationFrame(this.frame);
  }

  update(dt) {
    this.world.update(dt, this.time);
    this.updateSky(dt);

    if (this.mode === 'play') {
      this.playTime += dt;
      this.player.update(dt);
      this.tickCrumble(dt);
      this.checkCrystals();
      this.updateVoidRisk();
    } else if (this.mode === 'title') {
      this.titleAngle += dt * 0.09;
      const radius = 35;
      this.camera.position.set(
        Math.cos(this.titleAngle) * radius,
        17 + Math.sin(this.time * 0.28) * 1.6,
        Math.sin(this.titleAngle) * radius
      );
      this.camera.lookAt(0, 0, 0);
    }

    this.hud.draw(this.hudState());
  }

  updateSky(dt) {
    for (const cloud of this.clouds.children) {
      cloud.position.x += dt * 0.45;
      if (cloud.position.x > 62) cloud.position.x = -62;
    }
    this.dust.rotation.y += dt * 0.012;
  }

  tickCrumble(dt) {
    this.crumbleTimer -= dt;
    if (!this.warning && this.crumbleTimer <= WARNING_TIME) {
      this.warning = true;
      this.world.showWarning();
    }
    if (this.crumbleTimer <= 0) this.doCrumble();
  }

  doCrumble() {
    const removed = this.world.crumble();
    this.crumbleTimer = CRUMBLE_CYCLE;
    this.warning = false;
    this.shake = 0.35;
    this.audio.crumble();
    if (removed > 0) this.hud.notify(`${removed} blocks lost to the void`);
  }

  checkCrystals() {
    const chest = this.chestPoint || (this.chestPoint = new THREE.Vector3());
    chest.set(this.player.pos.x, this.player.pos.y + 1.0, this.player.pos.z);
    for (let i = 0; i < this.world.crystals.length; i++) {
      const crystal = this.world.crystals[i];
      if (!crystal.alive) continue;
      const dx = crystal.pos.x - chest.x;
      const dy = crystal.pos.y - chest.y;
      const dz = crystal.pos.z - chest.z;
      if (dx * dx + dy * dy + dz * dz < 3.4) {
        this.world.collectCrystal(i);
        this.crystals++;
        this.audio.chime();
        this.shake = 0.08;
        this.hud.notify(`lumen crystal ${this.crystals} / ${this.totalCrystals}`);
      }
    }
    if (this.crystals >= this.totalCrystals && this.mode === 'play') this.endRun(true);
  }

  updateVoidRisk() {
    const p = this.player.pos;
    if (p.y < -14) {
      this.endRun(false);
      return;
    }
    const fx = Math.floor(p.x);
    const fy = Math.floor(p.y - 0.4);
    const fz = Math.floor(p.z);
    let openSides = 0;
    if (this.world.getBlock(fx + 1, fy, fz) === 0) openSides++;
    if (this.world.getBlock(fx - 1, fy, fz) === 0) openSides++;
    if (this.world.getBlock(fx, fy, fz + 1) === 0) openSides++;
    if (this.world.getBlock(fx, fy, fz - 1) === 0) openSides++;
    const unsupported = this.world.getBlock(fx, fy - 1, fz) === 0;
    this.nearVoid = this.player.onGround && (openSides >= 2 || unsupported);
  }

  endRun(won) {
    this.score = this.crystals * 250 + Math.floor(this.playTime) * 2;
    this.mode = won ? 'won' : 'over';
    this.player.setEnabled(false);
    this.nearVoid = false;
    if (!won) this.audio.fall();
    else this.audio.chime();
    if (document.pointerLockElement) document.exitPointerLock();
  }

  tryBreak() {
    if (this.mode !== 'play') return;
    const hit = raycastBlocks(this.world, this.camera.position, this.player.lookDirection(), REACH);
    if (!hit) return;
    this.world.setBlock(hit.x, hit.y, hit.z, BLOCK.AIR);
    this.inventory[hit.id] = (this.inventory[hit.id] || 0) + 1;
    this.audio.breakBlock();
  }

  tryPlace() {
    if (this.mode !== 'play') return;
    const held = this.inventory[this.selected] || 0;
    if (held <= 0) {
      const def = BLOCK_DEFS[this.selected];
      this.hud.notify(`no ${def.name.toLowerCase()} left — mine more`);
      return;
    }
    const hit = raycastBlocks(this.world, this.camera.position, this.player.lookDirection(), REACH);
    if (!hit) return;
    const x = hit.x + hit.nx;
    const y = hit.y + hit.ny;
    const z = hit.z + hit.nz;
    if (this.world.getBlock(x, y, z) !== BLOCK.AIR) return;
    if (this.player.intersectsBlock(x, y, z)) return;
    this.world.setBlock(x, y, z, this.selected);
    this.inventory[this.selected] = held - 1;
    this.audio.place();
  }

  hudState() {
    return {
      mode: this.mode,
      crystals: this.crystals,
      total: this.totalCrystals,
      timer: Math.max(0, this.crumbleTimer),
      cycle: CRUMBLE_CYCLE,
      warning: this.warning,
      selected: this.selected,
      inventory: this.inventory,
      nearVoid: this.nearVoid,
      score: this.score,
      islandBlocks: this.world.countBlocks(),
      playTime: this.playTime,
      seed: this.seedText,
      bookOpen: this.bookOpen,
      locked: document.pointerLockElement === this.canvas,
      time: this.time,
    };
  }

  render() {
    if (this.mode === 'play' && this.shake > 0) {
      this.shake = Math.max(0, this.shake - 0.02);
      this.camera.position.x += (Math.random() - 0.5) * this.shake;
      this.camera.position.y += (Math.random() - 0.5) * this.shake;
    }
    this.renderer.render(this.scene, this.camera);
  }
}
