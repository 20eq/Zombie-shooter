// Blood particles + persistent ground decals (splatter).

import { rand, clamp } from './utils.js';
import { CONFIG } from './config.js';

export class Particles {
  constructor() {
    this.items = [];
    this.decals = [];
  }

  burst(x, y, count, color, speedMin = 40, speedMax = 260, lifeMin = 0.25, lifeMax = 0.7, sizeMin = 2, sizeMax = 5) {
    for (let i = 0; i < count; i++) {
      if (this.items.length >= CONFIG.blood.maxParticles) break;
      const a = Math.random() * Math.PI * 2;
      const sp = rand(speedMin, speedMax);
      this.items.push({
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: rand(lifeMin, lifeMax),
        maxLife: 0,
        size: rand(sizeMin, sizeMax),
        color,
      });
      this.items[this.items.length - 1].maxLife = this.items[this.items.length - 1].life;
    }
  }

  bloodBurst(x, y, big = false) {
    const count = big ? 34 : 16;
    this.burst(x, y, count, '#c1121f', 30, big ? 340 : 240, 0.3, 0.8, 2, big ? 6 : 4);
    this.burst(x, y, big ? 12 : 6, '#780000', 20, 160, 0.4, 1.0, 3, 7);
    this.addDecal(x + rand(-14, 14), y + rand(-14, 14), rand(10, big ? 34 : 22));
  }

  muzzle(x, y, angle) {
    for (let i = 0; i < 5; i++) {
      if (this.items.length >= CONFIG.blood.maxParticles) break;
      const a = angle + rand(-0.3, 0.3);
      const sp = rand(120, 320);
      this.items.push({
        x, y,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life: rand(0.04, 0.1), maxLife: 0.1,
        size: rand(2, 4), color: '#fca311',
      });
    }
  }

  addDecal(x, y, radius) {
    this.decals.push({ x, y, radius, life: CONFIG.blood.decalLife, maxLife: CONFIG.blood.decalLife, seed: Math.random() * 100 });
    if (this.decals.length > CONFIG.blood.maxDecals) this.decals.shift();
  }

  update(dt) {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const p = this.items[i];
      p.life -= dt;
      if (p.life <= 0) { this.items.splice(i, 1); continue; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.88;
      p.vy *= 0.88;
    }
    for (let i = this.decals.length - 1; i >= 0; i--) {
      this.decals[i].life -= dt;
      if (this.decals[i].life <= 0) this.decals.splice(i, 1);
    }
  }

  drawDecals(ctx, camX, camY) {
    for (const d of this.decals) {
      const alpha = clamp(d.life / d.maxLife, 0, 1) * 0.55;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#5c0a0a';
      ctx.beginPath();
      // Irregular splat: a few overlapping blobs seeded per decal
      const blobs = 4;
      for (let i = 0; i < blobs; i++) {
        const a = (d.seed + i * 1.7) % (Math.PI * 2);
        const r = d.radius * (0.5 + ((d.seed + i * 13) % 10) / 18);
        const ox = Math.cos(a) * d.radius * 0.4;
        const oy = Math.sin(a) * d.radius * 0.4;
        ctx.moveTo(d.x - camX + ox + r, d.y - camY + oy);
        ctx.arc(d.x - camX + ox, d.y - camY + oy, r, 0, Math.PI * 2);
      }
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  draw(ctx, camX, camY) {
    for (const p of this.items) {
      const t = p.life / p.maxLife;
      ctx.globalAlpha = clamp(t, 0, 1);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - camX - p.size / 2, p.y - camY - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;
  }

  clear() {
    this.items.length = 0;
    this.decals.length = 0;
  }
}
