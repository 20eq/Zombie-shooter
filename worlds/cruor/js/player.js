import * as THREE from '../vendor/three/three.module.js';
import { CONFIG } from './config.js';
import { clamp, clampToArena } from './utils.js';

// First-person survivor: a single body position with a held weapon viewmodel.
export class Player {
  constructor(scene, camera) {
    this.scene = scene;
    this.camera = camera;
    this.pos = new THREE.Vector3(0, 0, 0);
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.pitch = 0;
    this.health = CONFIG.player.maxHealth;
    this.maxHealth = CONFIG.player.maxHealth;
    this.alive = true;
    this.hurtFlash = 0;
    this.bob = 0;
    this.dashTime = 0;
    this.dashCooldown = 0;
    this.dashDir = new THREE.Vector3();
    this.weaponKey = 'pistol';
    this.recoil = 0;
    this._buildViewModel();
  }

  _buildViewModel() {
    // A held weapon attached to the camera so it always reads in first person.
    this.viewRoot = new THREE.Group();
    this.camera.add(this.viewRoot);

    this.gunBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.085, 0.085, 0.5),
      new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.45, metalness: 0.75 }),
    );
    this.gunBarrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.022, 0.34, 8),
      new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.4, metalness: 0.85 }),
    );
    this.gunBarrel.rotation.x = Math.PI / 2;
    this.gunBarrel.position.set(0, 0.008, -0.4);
    this.gunGrip = new THREE.Mesh(
      new THREE.BoxGeometry(0.07, 0.17, 0.09),
      new THREE.MeshStandardMaterial({ color: 0x1c1010, roughness: 0.8 }),
    );
    this.gunGrip.position.set(0, -0.12, 0.14);
    this.gunGlow = new THREE.Mesh(
      new THREE.SphereGeometry(0.035, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0xc1121f }),
    );
    this.gunGlow.position.set(0, 0.02, 0.2);
    this.viewRoot.add(this.gunBody, this.gunBarrel, this.gunGrip, this.gunGlow);
    this.viewRoot.position.set(0.22, -0.2, -0.42);
  }

  reset() {
    this.pos.set(0, CONFIG.player.eyeHeight, 0);
    this.vel.set(0, 0, 0);
    this.yaw = 0;
    this.pitch = 0;
    this.health = this.maxHealth;
    this.alive = true;
    this.hurtFlash = 0;
    this.dashTime = 0;
    this.dashCooldown = 0;
    this.recoil = 0;
  }

  setWeapon(key) {
    this.weaponKey = key;
    // Shape the viewmodel a little per weapon so swaps are visible
    if (key === 'shotgun') this.gunBarrel.scale.set(1.8, 1, 1.8);
    else if (key === 'rifle') this.gunBarrel.scale.set(1, 1, 1.4);
    else this.gunBarrel.scale.set(1, 1, 1);
  }

  tryDash(moveX, moveZ) {
    if (this.dashCooldown > 0 || this.dashTime > 0) return false;
    let dx = moveX, dz = moveZ;
    if (dx === 0 && dz === 0) {
      dx = -Math.sin(this.yaw);
      dz = -Math.cos(this.yaw);
    }
    const len = Math.hypot(dx, dz) || 1;
    this.dashDir.set(dx / len, 0, dz / len);
    this.dashTime = CONFIG.player.dashTime;
    this.dashCooldown = CONFIG.player.dashCooldown;
    return true;
  }

  update(dt, input, look) {
    if (!this.alive) return;
    this.hurtFlash = Math.max(0, this.hurtFlash - dt);
    this.dashCooldown = Math.max(0, this.dashCooldown - dt);
    this.recoil = Math.max(0, this.recoil - dt * 6);

    // Look
    this.yaw -= look.dx;
    this.pitch = clamp(this.pitch - look.dy, -1.35, 1.35);

    // Movement relative to facing
    const forwardX = -Math.sin(this.yaw), forwardZ = -Math.cos(this.yaw);
    const rightX = Math.cos(this.yaw), rightZ = -Math.sin(this.yaw);
    let mx = forwardX * input.forward + rightX * input.strafe;
    let mz = forwardZ * input.forward + rightZ * input.strafe;
    const len = Math.hypot(mx, mz);
    if (len > 1) { mx /= len; mz /= len; }

    if (this.dashTime > 0) {
      this.dashTime -= dt;
      this.vel.set(this.dashDir.x * CONFIG.player.dashSpeed, 0, this.dashDir.z * CONFIG.player.dashSpeed);
    } else {
      const speed = CONFIG.player.speed * (input.sprint ? CONFIG.player.sprintMultiplier : 1);
      this.vel.set(mx * speed, 0, mz * speed);
    }

    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;

    const clamped = clampToArena(this.pos.x, this.pos.z, CONFIG.player.bounds);
    this.pos.x = clamped.x;
    this.pos.z = clamped.z;

    // Head bob
    const moving = Math.hypot(this.vel.x, this.vel.z) > 0.5;
    if (moving) this.bob += dt * (input.sprint ? 13 : 9);
    this.pos.y = CONFIG.player.eyeHeight + Math.sin(this.bob) * (moving ? 0.045 : 0);

    // Sync camera
    this.camera.position.copy(this.pos);
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');

    // Viewmodel sway + recoil kick
    const sway = Math.sin(this.bob * 0.5) * 0.012;
    this.viewRoot.position.set(0.22 + sway, -0.2 + Math.abs(Math.sin(this.bob)) * 0.008, -0.42 + this.recoil * 0.35);
    this.viewRoot.rotation.x = -this.recoil * 0.5;
  }

  /** Spread applied to the shot direction for this weapon. */
  aimDirection(spread, out = new THREE.Vector3()) {
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
    // Forward vector from yaw/pitch (matches camera orientation)
    out.set(-sy * cp, sp, -cy * cp);
    if (spread > 0) {
      out.x += (Math.random() - 0.5) * spread * 2;
      out.y += (Math.random() - 0.5) * spread * 2;
      out.z += (Math.random() - 0.5) * spread * 2;
      out.normalize();
    }
    return out;
  }

  muzzlePosition(out = new THREE.Vector3()) {
    const dir = this.aimDirection(0, new THREE.Vector3());
    out.copy(this.pos).addScaledVector(dir, 1.05);
    out.y -= 0.16;
    return out;
  }

  takeDamage(amount) {
    if (!this.alive) return 0;
    this.health -= amount;
    this.hurtFlash = 0.3;
    if (this.health <= 0) { this.health = 0; this.alive = false; }
    return amount;
  }

  heal(amount) {
    this.health = clamp(this.health + amount, 0, this.maxHealth);
  }

  addRecoil(v) {
    this.recoil = Math.min(this.recoil + v, 0.35);
    this.pitch = clamp(this.pitch + v * 1.4, -1.35, 1.35);
  }
}
