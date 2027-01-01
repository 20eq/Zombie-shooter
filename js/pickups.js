import { CONFIG } from './config.js';
import { dist, rand } from './utils.js';

export class Pickup {
  constructor(x, y, kind) {
    this.x = x; this.y = y;
    this.kind = kind; // 'medkit' | 'ammo' | 'shotgun' | 'rifle'
    this.radius = 14;
    this.life = CONFIG.pickup.life;
    this.dead = false;
    this.bob = rand(0, Math.PI * 2);
  }

  update(dt) {
    this.life -= dt;
    this.bob += dt * 4;
    if (this.life <= 0) this.dead = true;
  }

  checkPickup(player) {
    return dist(this.x, this.y, player.x, player.y) < this.radius + player.radius + 6;
  }

  draw(ctx, camX, camY) {
    const x = this.x - camX;
    const y = this.y - camY + Math.sin(this.bob) * 4;
    const blink = this.life < 4 && Math.floor(this.life * 6) % 2 === 0;
    if (blink) return;

    ctx.save();
    // Glow
    const glowColor = this.kind === 'medkit' ? 'rgba(255,255,255,0.25)' : 'rgba(252,163,17,0.25)';
    ctx.fillStyle = glowColor;
    ctx.beginPath(); ctx.arc(x, y, 22, 0, Math.PI * 2); ctx.fill();

    ctx.fillStyle = '#f8f9fa';
    ctx.strokeStyle = '#333'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x, y, 13, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

    ctx.font = 'bold 16px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (this.kind === 'medkit') {
      ctx.fillStyle = '#c1121f';
      ctx.fillRect(x - 2, y - 8, 4, 16);
      ctx.fillRect(x - 8, y - 2, 16, 4);
    } else if (this.kind === 'ammo') {
      ctx.fillStyle = '#fca311';
      ctx.font = 'bold 13px sans-serif';
      ctx.fillText('AMMO', x, y);
    } else if (this.kind === 'shotgun') {
      ctx.fillStyle = '#780000';
      ctx.font = 'bold 11px sans-serif';
      ctx.fillText('SG', x, y);
    } else if (this.kind === 'rifle') {
      ctx.fillStyle = '#1d3557';
      ctx.font = 'bold 11px sans-serif';
      ctx.fillText('AR', x, y);
    }
    ctx.restore();
  }
}
