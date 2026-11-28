// ---------------------------------------------------------------------------
// player.js — the first-person body: mouse look angles, walking, jumping and
// axis-by-axis collision against the voxel grid.
// One job: move a capsule-ish box through the world without passing through it.
// ---------------------------------------------------------------------------

const RADIUS = 0.3;
const HEIGHT = 1.75;
const EYE = 1.62;
const GRAVITY = 26;
const JUMP = 8.4;
const SPEED = 4.9;
const MAX_FALL = 42;

export class Player {
  constructor(world) {
    this.world = world;
    this.pos = new THREE.Vector3(0.5, 2, 0.5);
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.pitch = 0;
    this.onGround = false;
    this.radius = RADIUS;
    this.height = HEIGHT;
    this.eyeHeight = EYE;
  }

  spawnAt(x, z) {
    const top = this.world.topSolidY(x, z);
    const y = top === null ? 2 : top + 1;
    this.pos.set(x + 0.5, y + 0.02, z + 0.5);
    this.vel.set(0, 0, 0);
    this.yaw = 0;
    this.pitch = -0.12;
    this.onGround = false;
  }

  look(dx, dy, sensitivity = 0.0022) {
    this.yaw -= dx * sensitivity;
    this.pitch -= dy * sensitivity;
    const limit = Math.PI / 2 - 0.02;
    if (this.pitch > limit) this.pitch = limit;
    if (this.pitch < -limit) this.pitch = -limit;
  }

  collides(x, y, z) {
    const r = this.radius;
    const x0 = Math.floor(x - r);
    const x1 = Math.floor(x + r);
    const y0 = Math.floor(y + 0.001);
    const y1 = Math.floor(y + this.height);
    const z0 = Math.floor(z - r);
    const z1 = Math.floor(z + r);
    for (let bx = x0; bx <= x1; bx++) {
      for (let by = y0; by <= y1; by++) {
        for (let bz = z0; bz <= z1; bz++) {
          if (this.world.isSolid(bx, by, bz)) return true;
        }
      }
    }
    return false;
  }

  moveAxis(axis, delta) {
    if (delta === 0) return;
    const steps = Math.max(1, Math.ceil(Math.abs(delta) / 0.12));
    const step = delta / steps;
    for (let i = 0; i < steps; i++) {
      this.pos[axis] += step;
      if (this.collides(this.pos.x, this.pos.y, this.pos.z)) {
        this.pos[axis] -= step;
        if (axis === 'y') this.vel.y = 0;
        else this.vel[axis] = 0;
        return;
      }
    }
  }

  update(dt, input) {
    // Wish direction in world space from yaw. Forward at yaw 0 is -Z.
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    let dx = -sin * input.forward + cos * input.strafe;
    let dz = -cos * input.forward - sin * input.strafe;
    const len = Math.hypot(dx, dz);
    if (len > 0) {
      dx /= len;
      dz /= len;
    }

    const accel = this.onGround ? 14 : 5;
    const blend = 1 - Math.exp(-accel * dt);
    this.vel.x += (dx * SPEED - this.vel.x) * blend;
    this.vel.z += (dz * SPEED - this.vel.z) * blend;

    if (input.jump && this.onGround) {
      this.vel.y = JUMP;
      this.onGround = false;
    }

    this.vel.y -= GRAVITY * dt;
    if (this.vel.y < -MAX_FALL) this.vel.y = -MAX_FALL;

    this.moveAxis('x', this.vel.x * dt);
    this.moveAxis('z', this.vel.z * dt);
    this.moveAxis('y', this.vel.y * dt);

    this.onGround = this.collides(this.pos.x, this.pos.y - 0.06, this.pos.z);
  }

  eyePosition(out) {
    return out.set(this.pos.x, this.pos.y + this.eyeHeight, this.pos.z);
  }

  // Does a would-be block cell intersect the player? Used to refuse building
  // inside yourself.
  overlapsCell(x, y, z) {
    const r = this.radius;
    return (this.pos.x + r > x && this.pos.x - r < x + 1 &&
            this.pos.y + this.height > y && this.pos.y < y + 1 &&
            this.pos.z + r > z && this.pos.z - r < z + 1);
  }
}
