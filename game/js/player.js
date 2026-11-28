// The player: pointer-lock mouse look, WASD movement, block collision and the
// pointer hand that mines and builds through the voxel world.

const THREE = window.THREE;

const RADIUS = 0.3;
const HEIGHT = 1.8;
const EYE = 1.62;
const SENSITIVITY = 0.0022;
const WALK_SPEED = 5.2;
const SPRINT_SPEED = 7.0;
const JUMP_SPEED = 8.8;
const GRAVITY = 26;

export class Player {
  constructor(camera, world, callbacks) {
    this.camera = camera;
    this.world = world;
    this.callbacks = callbacks;
    this.pos = new THREE.Vector3(0.5, 8, 0.5);
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.pitch = -0.08;
    this.onGround = false;
    this.enabled = false;
    this.keys = new Set();
    this.walkTime = 0;
    this._direction = new THREE.Vector3();
    this.bindEvents();
  }

  bindEvents() {
    window.addEventListener('keydown', (event) => {
      if (event.code === 'Space') event.preventDefault();
      this.keys.add(event.code);
      if (!this.enabled) return;
      if (event.code.startsWith('Digit')) {
        const index = Number(event.code.slice(5)) - 1;
        if (index >= 0 && index < 5 && this.callbacks.onSelect) this.callbacks.onSelect(index);
      }
      if (event.code === 'KeyE' && this.callbacks.onToggleBook) this.callbacks.onToggleBook();
      if (event.code === 'KeyM' && this.callbacks.onMute) this.callbacks.onMute();
    });

    window.addEventListener('keyup', (event) => {
      this.keys.delete(event.code);
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
    });

    document.addEventListener('mousemove', (event) => {
      if (!this.enabled || document.pointerLockElement === null) return;
      this.yaw -= event.movementX * SENSITIVITY;
      this.pitch -= event.movementY * SENSITIVITY;
      this.pitch = Math.max(-1.5, Math.min(1.5, this.pitch));
    });

    document.addEventListener('mousedown', (event) => {
      if (!this.enabled || document.pointerLockElement === null) return;
      if (event.button === 0 && this.callbacks.onBreak) this.callbacks.onBreak();
      if (event.button === 2 && this.callbacks.onPlace) this.callbacks.onPlace();
    });

    document.addEventListener('contextmenu', (event) => {
      if (this.enabled) event.preventDefault();
    });
  }

  reset(spawn) {
    this.pos.copy(spawn);
    this.vel.set(0, 0, 0);
    this.yaw = 0;
    this.pitch = -0.08;
    this.onGround = false;
    this.walkTime = 0;
    this.keys.clear();
    this.updateCamera();
  }

  setEnabled(enabled) {
    this.enabled = enabled;
    if (!enabled) this.keys.clear();
  }

  updateCamera() {
    const bob = this.onGround ? Math.sin(this.walkTime * 11) * 0.025 : 0;
    this.camera.position.set(this.pos.x, this.pos.y + EYE + bob, this.pos.z);
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }

  lookDirection() {
    return this.camera.getWorldDirection(this._direction);
  }

  update(dt) {
    if (!this.enabled) {
      this.vel.set(0, 0, 0);
      return;
    }

    const keys = this.keys;
    const forward = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0);
    const strafe = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
    const sprinting = keys.has('ShiftLeft') || keys.has('ShiftRight');
    const speed = sprinting ? SPRINT_SPEED : WALK_SPEED;

    let wishX = 0;
    let wishZ = 0;
    if (forward !== 0 || strafe !== 0) {
      const sin = Math.sin(this.yaw);
      const cos = Math.cos(this.yaw);
      wishX = -sin * forward + cos * strafe;
      wishZ = -cos * forward - sin * strafe;
      const len = Math.hypot(wishX, wishZ);
      wishX /= len;
      wishZ /= len;
    }

    const accel = this.onGround ? 46 : 11;
    const blend = Math.min(1, accel * dt);
    this.vel.x += (wishX * speed - this.vel.x) * blend;
    this.vel.z += (wishZ * speed - this.vel.z) * blend;

    if (keys.has('Space') && this.onGround) {
      this.vel.y = JUMP_SPEED;
      this.onGround = false;
    }
    this.vel.y -= GRAVITY * dt;
    if (this.vel.y < -46) this.vel.y = -46;

    const wasGrounded = this.onGround;
    const rising = this.vel.y > 0;
    const falling = this.vel.y <= 0;
    this.onGround = false;
    const hitY = this.moveAxis('y', this.vel.y * dt);
    if (hitY && falling) this.onGround = true;
    if (rising) this.onGround = false;

    const hitX = this.moveAxis('x', this.vel.x * dt);
    const hitZ = this.moveAxis('z', this.vel.z * dt);

    // Auto-step: walking into a one-block ledge hops it, like a mountain goat.
    if ((hitX || hitZ) && this.onGround && (forward !== 0 || strafe !== 0)) {
      this.vel.y = JUMP_SPEED * 0.82;
      this.onGround = false;
    }

    const planarSpeed = Math.hypot(this.vel.x, this.vel.z);
    if (this.onGround && planarSpeed > 0.6) {
      this.walkTime += dt * (planarSpeed / WALK_SPEED);
    } else if (this.onGround) {
      this.walkTime = 0;
    }

    if (wasGrounded && !this.onGround && this.vel.y < -6) this.walkTime = 0;
    this.updateCamera();
  }

  moveAxis(axis, delta) {
    if (delta === 0) return false;
    const pos = this.pos;
    pos[axis] += delta;

    const minX = Math.floor(pos.x - RADIUS);
    const maxX = Math.floor(pos.x + RADIUS);
    const minY = Math.floor(pos.y + 0.0001);
    const maxY = Math.floor(pos.y + HEIGHT - 0.0001);
    const minZ = Math.floor(pos.z - RADIUS);
    const maxZ = Math.floor(pos.z + RADIUS);

    let hit = false;
    for (let bx = minX; bx <= maxX; bx++) {
      for (let by = minY; by <= maxY; by++) {
        for (let bz = minZ; bz <= maxZ; bz++) {
          if (this.world.getBlock(bx, by, bz) === 0) continue;
          hit = true;
          if (axis === 'x') {
            pos.x = delta > 0 ? Math.min(pos.x, bx - RADIUS) : Math.max(pos.x, bx + 1 + RADIUS);
          } else if (axis === 'z') {
            pos.z = delta > 0 ? Math.min(pos.z, bz - RADIUS) : Math.max(pos.z, bz + 1 + RADIUS);
          } else {
            pos.y = delta > 0 ? Math.min(pos.y, by - HEIGHT) : Math.max(pos.y, by + 1);
          }
        }
      }
    }

    if (hit) {
      if (axis === 'y') this.vel.y = 0;
      else this.vel[axis] = 0;
    }
    return hit;
  }

  intersectsBlock(bx, by, bz) {
    return (
      this.pos.x + RADIUS > bx &&
      this.pos.x - RADIUS < bx + 1 &&
      this.pos.y + HEIGHT > by &&
      this.pos.y < by + 1 &&
      this.pos.z + RADIUS > bz &&
      this.pos.z - RADIUS < bz + 1
    );
  }
}
