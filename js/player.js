import * as THREE from '../vendor/three/three.module.js';
import { CONFIG } from './config.js';
import { clamp } from './utils.js';
import { moveWithCollision } from './town.js';

// The viewmodel is one shared gun: a few boxes' worth of geometry and a single
// material, so the weapon in your hands costs nothing per frame.
const V_MAT = new THREE.MeshStandardMaterial({ color: 0x1b1b1b, roughness: 0.5, metalness: 0.7 });
const V_BODY = new THREE.BoxGeometry(0.085, 0.085, 0.5);
const V_BARREL = new THREE.CylinderGeometry(0.022, 0.022, 0.34, 6);
const V_GRIP = new THREE.BoxGeometry(0.07, 0.17, 0.09);
const V_FLASH = new THREE.SphereGeometry(0.06, 6, 5);
const V_FLASH_MAT = new THREE.MeshBasicMaterial({ color: 0xffb703, transparent: true, opacity: 0 });

// First-person survivor: a body that slides through the town and a viewmodel
// weapon parented to the camera.
export class Player {
  constructor(scene, camera, town) {
    this.scene = scene;
    this.camera = camera;
    this.town = town;
    this.pos = new THREE.Vector3(0, CONFIG.player.eyeHeight, 0);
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
    this.recoil = 0;
    this.weaponKey = 'pistol';
    this._view();
  }

  _view() {
    this.viewRoot = new THREE.Group();
    this.camera.add(this.viewRoot);
    // Shared module-level geometry/materials: the viewmodel exists once.
    this.gunBody = new THREE.Mesh(V_BODY, V_MAT);
    this.gunBarrel = new THREE.Mesh(V_BARREL, V_MAT);
    this.gunBarrel.rotation.x = Math.PI / 2;
    this.gunBarrel.position.set(0, 0.008, -0.4);
    this.gunGrip = new THREE.Mesh(V_GRIP, V_MAT);
    this.gunGrip.position.set(0, -0.12, 0.14);
    this.muzzleFlash = new THREE.Mesh(V_FLASH, V_FLASH_MAT);
    this.muzzleFlash.position.set(0, 0.02, -0.62);
    this.viewRoot.add(this.gunBody, this.gunBarrel, this.gunGrip, this.muzzleFlash);
    this.viewRoot.position.set(0.22, -0.2, -0.42);
  }

  reset() {
    this.pos.set(0, CONFIG.player.eyeHeight, 0);
    this.vel.set(0, 0, 0);
    this.yaw = 0; this.pitch = 0;
    this.health = this.maxHealth;
    this.alive = true;
    this.hurtFlash = 0; this.dashTime = 0; this.dashCooldown = 0; this.recoil = 0;
  }

  setWeapon(key) {
    this.weaponKey = key;
    if (key === 'shotgun') this.gunBarrel.scale.set(1.8, 1, 1.8);
    else if (key === 'rifle') this.gunBarrel.scale.set(1, 1, 1.4);
    else this.gunBarrel.scale.set(1, 1, 1);
  }

  tryDash(fx, fz) {
    if (this.dashCooldown > 0 || this.dashTime > 0) return false;
    let dx = fx, dz = fz;
    if (dx === 0 && dz === 0) { dx = -Math.sin(this.yaw); dz = -Math.cos(this.yaw); }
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

    this.yaw -= look.dx;
    this.pitch = clamp(this.pitch - look.dy, -1.35, 1.35);

    const fX = -Math.sin(this.yaw), fZ = -Math.cos(this.yaw);
    const rX = Math.cos(this.yaw), rZ = -Math.sin(this.yaw);
    let mx = fX * input.forward + rX * input.strafe;
    let mz = fZ * input.forward + rZ * input.strafe;
    const len = Math.hypot(mx, mz);
    if (len > 1) { mx /= len; mz /= len; }

    if (this.dashTime > 0) {
      this.dashTime -= dt;
      this.vel.set(this.dashDir.x * CONFIG.player.dashSpeed, 0, this.dashDir.z * CONFIG.player.dashSpeed);
    } else {
      const speed = CONFIG.player.speed * (input.sprint ? CONFIG.player.sprint : 1);
      this.vel.set(mx * speed, 0, mz * speed);
    }

    const next = moveWithCollision(this.town, this.pos.x, this.pos.z, this.vel.x * dt, this.vel.z * dt, CONFIG.player.radius);
    this.pos.x = next.x;
    this.pos.z = next.z;

    const moving = Math.hypot(this.vel.x, this.vel.z) > 0.5;
    if (moving) this.bob += dt * (input.sprint ? 13 : 9);
    this.pos.y = CONFIG.player.eyeHeight + Math.sin(this.bob) * (moving ? 0.045 : 0);

    this.camera.position.copy(this.pos);
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');

    const sway = Math.sin(this.bob * 0.5) * 0.012;
    this.viewRoot.position.set(0.22 + sway, -0.2 + Math.abs(Math.sin(this.bob)) * 0.008, -0.42 + this.recoil * 0.35);
    this.viewRoot.rotation.x = -this.recoil * 0.5;
    if (this.muzzleFlash.material.opacity > 0) {
      this.muzzleFlash.material.opacity = Math.max(0, this.muzzleFlash.material.opacity - dt * 12);
    }
  }

  aimDirection(spread = 0, out = new THREE.Vector3()) {
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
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

  heal(amount) { this.health = clamp(this.health + amount, 0, this.maxHealth); }

  addRecoil(v) {
    this.recoil = Math.min(this.recoil + v, 0.35);
    this.pitch = clamp(this.pitch + v * 1.4, -1.35, 1.35);
    this.muzzleFlash.material.opacity = 1;
  }
}
