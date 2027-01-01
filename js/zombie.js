import { CONFIG } from './config.js';
import { rand, clamp, angleTo, angleDiff } from './utils.js';

let nextId = 1;

export class Zombie {
  constructor(x, y, type = 'walker', wave = 1) {
    const base = CONFIG.zombieTypes[type];
    this.id = nextId++;
    this.type = type;
    this.x = x; this.y = y;
    this.radius = base.radius;
    this.maxHp = base.hp + (wave - 1) * CONFIG.zombie.hpGrowthPerWave;
    this.hp = this.maxHp;
    this.speed = base.speed * rand(0.85, 1.15);
    this.damage = base.damage;
    this.score = base.score;
    this.color = base.color;
    this.skin = base.skin;
    this.angle = 0;
    this.walkCycle = rand(0, Math.PI * 2);
    this.attackCooldown = 0;
    this.flash = 0;
    this.dead = false;
    this.deathTime = 0;
    this.wobbleSeed = rand(0, 100);
  }

  update(dt, player) {
    if (this.dead) {
      this.deathTime += dt;
      return;
    }
    this.flash = Math.max(0, this.flash - dt);
    this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    this.walkCycle += dt * (this.type === 'runner' ? 14 : 8);

    const targetAngle = angleTo(this.x, this.y, player.x, player.y);
    const diff = angleDiff(this.angle, targetAngle);
    this.angle += clamp(diff, -dt * 3, dt * 3);

    // Separation from other zombies handled in main loop; here just chase
    const dx = player.x - this.x;
    const dy = player.y - this.y;
    const d = Math.hypot(dx, dy) || 1;
    const stopDist = this.radius + player.radius + 2;
    if (d > stopDist) {
      this.x += (dx / d) * this.speed * dt;
      this.y += (dy / d) * this.speed * dt;
    } else if (this.attackCooldown <= 0) {
      this.attackCooldown = CONFIG.zombie.attackCooldown;
      player.takeDamage(this.damage);
      return this.damage; // signal damage dealt
    }
    return 0;
  }

  takeDamage(amount, isHeadshot) {
    if (this.dead) return 0;
    const dmg = isHeadshot ? amount * CONFIG.zombie.headshotMultiplier : amount;
    this.hp -= dmg;
    this.flash = CONFIG.zombie.hitFlashTime;
    if (this.hp <= 0) {
      this.dead = true;
      this.deathTime = 0;
    }
    return dmg;
  }

  draw(ctx, camX, camY) {
    const x = this.x - camX, y = this.y - camY;
    ctx.save();
    ctx.translate(x, y);

    if (this.dead) {
      const t = clamp(this.deathTime / CONFIG.zombie.deathFadeTime, 0, 1);
      ctx.globalAlpha = 1 - t;
      ctx.rotate(this.angle + t * 0.6);
      ctx.fillStyle = this.color;
      ctx.beginPath(); ctx.arc(0, 0, this.radius, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      return;
    }

    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath(); ctx.ellipse(0, this.radius * 0.6, this.radius, this.radius * 0.45, 0, 0, Math.PI * 2); ctx.fill();

    const wob = Math.sin(this.walkCycle) * (this.radius * 0.25);
    ctx.rotate(this.angle);

    // Arms reaching forward (classic zombie)
    ctx.fillStyle = this.skin;
    ctx.fillRect(this.radius * 0.5, -this.radius * 0.7 + wob * 0.4, this.radius * 0.9, 6);
    ctx.fillRect(this.radius * 0.5, this.radius * 0.3 - wob * 0.4, this.radius * 0.9, 6);

    // Body
    ctx.fillStyle = this.flash > 0 ? '#ffffff' : this.color;
    ctx.beginPath(); ctx.arc(0, 0, this.radius, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.4)'; ctx.lineWidth = 2; ctx.stroke();

    // Head
    ctx.fillStyle = this.flash > 0 ? '#fff' : this.skin;
    ctx.beginPath(); ctx.arc(this.radius * 0.25, 0, this.radius * 0.55, 0, Math.PI * 2); ctx.fill();

    // Eyes (red glow)
    ctx.fillStyle = '#ff2222';
    ctx.beginPath(); ctx.arc(this.radius * 0.45, -this.radius * 0.2, 2.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(this.radius * 0.45, this.radius * 0.2, 2.5, 0, Math.PI * 2); ctx.fill();

    // Mouth
    ctx.fillStyle = '#2a1a1a';
    ctx.fillRect(this.radius * 0.55, -3, 5, 6);

    ctx.restore();

    // HP bar for damaged zombies (brutes always, others when hurt)
    if (this.hp < this.maxHp && (this.type === 'brute' || this.hp < this.maxHp * 0.6)) {
      const w = this.radius * 2;
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(x - w / 2, y - this.radius - 12, w, 5);
      ctx.fillStyle = '#c1121f';
      ctx.fillRect(x - w / 2, y - this.radius - 12, w * clamp(this.hp / this.maxHp, 0, 1), 5);
    }
  }
}
