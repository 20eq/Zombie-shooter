import { CONFIG } from './config.js';
import { clamp, angleTo } from './utils.js';

export class Player {
  constructor(x, y) {
    this.x = x; this.y = y;
    this.vx = 0; this.vy = 0;
    this.radius = CONFIG.player.radius;
    this.health = CONFIG.player.maxHealth;
    this.maxHealth = CONFIG.player.maxHealth;
    this.angle = 0;
    this.dashTime = 0;
    this.dashCooldown = 0;
    this.dashDirX = 0; this.dashDirY = 0;
    this.hurtFlash = 0;
    this.walkCycle = 0;
    this.alive = true;
  }

  reset(x, y) {
    this.x = x; this.y = y;
    this.vx = 0; this.vy = 0;
    this.health = this.maxHealth;
    this.alive = true;
    this.dashTime = 0; this.dashCooldown = 0;
    this.hurtFlash = 0;
  }

  tryDash(move) {
    if (this.dashCooldown > 0 || this.dashTime > 0) return false;
    let dx = move.x, dy = move.y;
    if (dx === 0 && dy === 0) { dx = Math.cos(this.angle); dy = Math.sin(this.angle); }
    const len = Math.hypot(dx, dy) || 1;
    this.dashDirX = dx / len; this.dashDirY = dy / len;
    this.dashTime = CONFIG.player.dashDuration;
    this.dashCooldown = CONFIG.player.dashCooldown;
    return true;
  }

  update(dt, move, sprinting, aimX, aimY) {
    if (!this.alive) return;
    this.dashCooldown = Math.max(0, this.dashCooldown - dt);
    this.hurtFlash = Math.max(0, this.hurtFlash - dt);

    this.angle = angleTo(this.x, this.y, aimX, aimY);

    let speed = CONFIG.player.speed * (sprinting ? CONFIG.player.sprintMultiplier : 1);
    if (this.dashTime > 0) {
      this.dashTime -= dt;
      this.vx = this.dashDirX * CONFIG.player.dashSpeed;
      this.vy = this.dashDirY * CONFIG.player.dashSpeed;
    } else {
      this.vx = move.x * speed;
      this.vy = move.y * speed;
    }

    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.x = clamp(this.x, this.radius, CONFIG.world.width - this.radius);
    this.y = clamp(this.y, this.radius, CONFIG.world.height - this.radius);

    const moving = Math.hypot(this.vx, this.vy) > 10;
    if (moving) this.walkCycle += dt * 10;
  }

  takeDamage(amount) {
    if (!this.alive) return 0;
    this.health -= amount;
    this.hurtFlash = 0.25;
    if (this.health <= 0) {
      this.health = 0;
      this.alive = false;
    }
    return amount;
  }

  heal(amount) {
    this.health = clamp(this.health + amount, 0, this.maxHealth);
  }

  draw(ctx, camX, camY) {
    const x = this.x - camX, y = this.y - camY;
    ctx.save();
    ctx.translate(x, y);

    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath(); ctx.ellipse(0, 10, 16, 7, 0, 0, Math.PI * 2); ctx.fill();

    // Legs (walk wobble)
    const wob = Math.sin(this.walkCycle) * 4;
    ctx.fillStyle = '#2b2b2b';
    ctx.fillRect(-10 + wob, 6, 8, 10);
    ctx.fillRect(2 - wob, 6, 8, 10);

    // Body
    const bodyColor = this.hurtFlash > 0 ? '#e5383b' : '#3a5a8c';
    ctx.fillStyle = bodyColor;
    ctx.beginPath(); ctx.arc(0, 0, this.radius, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#1a2a44'; ctx.lineWidth = 2; ctx.stroke();

    // Head
    ctx.fillStyle = '#e8b88a';
    ctx.beginPath(); ctx.arc(0, -2, 8, 0, Math.PI * 2); ctx.fill();

    // Gun pointing at aim
    ctx.rotate(this.angle);
    ctx.fillStyle = '#111';
    ctx.fillRect(6, -3, 22, 6);
    ctx.fillStyle = '#444';
    ctx.fillRect(24, -2, 6, 4);
    // Hands
    ctx.fillStyle = '#e8b88a';
    ctx.beginPath(); ctx.arc(14, 5, 4, 0, Math.PI * 2); ctx.fill();

    ctx.restore();

    // Dash cooldown pip
    if (this.dashCooldown > 0) {
      const t = 1 - this.dashCooldown / CONFIG.player.dashCooldown;
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.fillRect(x - 16, y - 30, 32 * t, 3);
    }
  }
}
