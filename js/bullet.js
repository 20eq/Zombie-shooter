import { dist } from './utils.js';

export class Bullet {
  constructor(x, y, angle, speed, damage, weapon) {
    this.x = x; this.y = y;
    this.vx = Math.cos(angle) * speed;
    this.vy = Math.sin(angle) * speed;
    this.damage = damage;
    this.weapon = weapon;
    this.life = 1.4; // seconds
    this.dead = false;
    this.radius = 3;
  }

  update(dt) {
    this.life -= dt;
    if (this.life <= 0) { this.dead = true; return; }
    this.x += this.vx * dt;
    this.y += this.vy * dt;
  }

  // Returns 'headshot' | 'hit' | null
  checkHit(zombie) {
    const d = dist(this.x, this.y, zombie.x, zombie.y);
    if (d < zombie.radius + this.radius) {
      // Headshot if bullet lands near zombie center (head offset toward facing dir)
      const headX = zombie.x + Math.cos(zombie.angle) * zombie.radius * 0.25;
      const headY = zombie.y + Math.sin(zombie.angle) * zombie.radius * 0.25;
      const hd = dist(this.x, this.y, headX, headY);
      return hd < zombie.radius * 0.45 ? 'headshot' : 'hit';
    }
    return null;
  }

  draw(ctx, camX, camY) {
    const x = this.x - camX, y = this.y - camY;
    // Tracer line
    ctx.strokeStyle = 'rgba(252,163,17,0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x - this.vx * 0.02, y - this.vy * 0.02);
    ctx.lineTo(x, y);
    ctx.stroke();
    ctx.fillStyle = '#fff3b0';
    ctx.beginPath(); ctx.arc(x, y, 2.5, 0, Math.PI * 2); ctx.fill();
  }
}
