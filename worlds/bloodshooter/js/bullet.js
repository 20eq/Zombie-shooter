import { CONFIG } from './config.js';
import { dist } from './utils.js';

export class Bullet {
  constructor(x, y, angle, speed, damage, weapon) {
    this.x = x; this.y = y;
    this.prevX = x; this.prevY = y;
    this.vx = Math.cos(angle) * speed;
    this.vy = Math.sin(angle) * speed;
    this.damage = damage;
    this.weapon = weapon;
    this.life = CONFIG.bullet.life;
    this.dead = false;
    this.radius = 3;
  }

  update(dt) {
    this.life -= dt;
    if (this.life <= 0) { this.dead = true; return; }
    this.prevX = this.x;
    this.prevY = this.y;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
  }

  /** Closest point on this frame's travel segment to (px, py). */
  _closestPointOnPath(px, py) {
    const ax = this.prevX, ay = this.prevY;
    const abx = this.x - ax, aby = this.y - ay;
    const lenSq = abx * abx + aby * aby;
    let t = 0;
    if (lenSq > 1e-9) t = ((px - ax) * abx + (py - ay) * aby) / lenSq;
    t = Math.max(0, Math.min(1, t));
    return { x: ax + abx * t, y: ay + aby * t };
  }

  /** Perpendicular distance from (px, py) to the bullet's forward ray. */
  _distanceToForwardRay(px, py) {
    const speed = Math.hypot(this.vx, this.vy);
    if (speed < 1e-9) return dist(this.x, this.y, px, py);
    const ux = this.vx / speed, uy = this.vy / speed;
    const toPx = px - this.x, toPy = py - this.y;
    const along = toPx * ux + toPy * uy;
    if (along <= 0) return dist(this.x, this.y, px, py);
    const perp = Math.abs(toPx * uy - toPy * ux);
    return perp;
  }

  /**
   * Swept collision test against a zombie, so fast bullets cannot tunnel
   * through small runners between frames.
   *
   * A bullet aimed at the head enters the body circle first (the head sits
   * inside it), so headshots are decided by the closest the bullet's path —
   * past segment *or* forward ray — ever gets to the head, not by where the
   * body was clipped.
   * Returns 'headshot' | 'hit' | null.
   */
  checkHit(zombie) {
    const contact = this._closestPointOnPath(zombie.x, zombie.y);
    if (dist(contact.x, contact.y, zombie.x, zombie.y) >= zombie.radius + this.radius) {
      return null;
    }

    const headX = zombie.x + Math.cos(zombie.angle) * zombie.radius * 0.25;
    const headY = zombie.y + Math.sin(zombie.angle) * zombie.radius * 0.25;
    const headContact = this._closestPointOnPath(headX, headY);
    const headDist = Math.min(
      dist(headContact.x, headContact.y, headX, headY),
      this._distanceToForwardRay(headX, headY),
    );
    if (headDist < zombie.radius * 0.45) return 'headshot';

    return 'hit';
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
