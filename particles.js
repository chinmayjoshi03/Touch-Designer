/* ==========================================
   PARTICLE SYSTEM ENGINE
   ========================================== */

class Particle {
  constructor(x, y, config) {
    this.x = x;
    this.y = y;
    this.originX = x;
    this.originY = y;

    this.vx = (Math.random() - 0.5) * (config.speedX || 4);
    this.vy = (Math.random() - 0.5) * (config.speedY || 4) + (config.gravity || 0);

    this.size = config.size || 3;
    this.sizeDecay = config.sizeDecay || 0.97;
    this.life = config.life || 1.0;
    this.lifeDecay = config.lifeDecay || 0.015;
    this.color = config.color || { h: 270, s: 80, l: 60 };
    this.alpha = config.alpha || 1.0;
    this.rotation = Math.random() * Math.PI * 2;
    this.rotationSpeed = (Math.random() - 0.5) * 0.1;
    this.type = config.type || 'circle';
    this.turbulence = config.turbulence || 0;
    this.glow = config.glow || 0;
    this.trail = config.trail || false;
    this.trailPositions = [];
    this.maxTrailLength = config.maxTrailLength || 8;
  }

  update() {
    if (this.trail) {
      this.trailPositions.push({ x: this.x, y: this.y, alpha: this.alpha * 0.5 });
      if (this.trailPositions.length > this.maxTrailLength) {
        this.trailPositions.shift();
      }
    }

    if (this.turbulence > 0) {
      this.vx += (Math.random() - 0.5) * this.turbulence;
      this.vy += (Math.random() - 0.5) * this.turbulence;
    }

    this.x += this.vx;
    this.y += this.vy;
    this.size *= this.sizeDecay;
    this.life -= this.lifeDecay;
    this.alpha = Math.max(0, this.life);
    this.rotation += this.rotationSpeed;

    return this.life > 0 && this.size > 0.3;
  }

  draw(ctx) {
    if (this.alpha <= 0) return;

    // Draw trail
    if (this.trail && this.trailPositions.length > 1) {
      ctx.beginPath();
      ctx.moveTo(this.trailPositions[0].x, this.trailPositions[0].y);
      for (let i = 1; i < this.trailPositions.length; i++) {
        ctx.lineTo(this.trailPositions[i].x, this.trailPositions[i].y);
      }
      ctx.strokeStyle = `hsla(${this.color.h}, ${this.color.s}%, ${this.color.l}%, ${this.alpha * 0.3})`;
      ctx.lineWidth = this.size * 0.5;
      ctx.stroke();
    }

    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(this.rotation);
    ctx.globalAlpha = this.alpha;

    // Glow effect
    if (this.glow > 0) {
      ctx.shadowColor = `hsla(${this.color.h}, ${this.color.s}%, ${this.color.l}%, ${this.alpha})`;
      ctx.shadowBlur = this.glow;
    }

    ctx.fillStyle = `hsla(${this.color.h}, ${this.color.s}%, ${this.color.l}%, ${this.alpha})`;

    switch (this.type) {
      case 'circle':
        ctx.beginPath();
        ctx.arc(0, 0, this.size, 0, Math.PI * 2);
        ctx.fill();
        break;

      case 'star':
        this.drawStar(ctx, 0, 0, 5, this.size, this.size * 0.5);
        break;

      case 'spark':
        ctx.beginPath();
        ctx.moveTo(-this.size * 2, 0);
        ctx.lineTo(0, -this.size * 0.3);
        ctx.lineTo(this.size * 2, 0);
        ctx.lineTo(0, this.size * 0.3);
        ctx.closePath();
        ctx.fill();
        break;

      case 'square':
        ctx.fillRect(-this.size, -this.size, this.size * 2, this.size * 2);
        break;

      default:
        ctx.beginPath();
        ctx.arc(0, 0, this.size, 0, Math.PI * 2);
        ctx.fill();
    }

    ctx.restore();
  }

  drawStar(ctx, cx, cy, spikes, outerRadius, innerRadius) {
    let rot = Math.PI / 2 * 3;
    const step = Math.PI / spikes;
    ctx.beginPath();
    ctx.moveTo(cx, cy - outerRadius);
    for (let i = 0; i < spikes; i++) {
      ctx.lineTo(cx + Math.cos(rot) * outerRadius, cy + Math.sin(rot) * outerRadius);
      rot += step;
      ctx.lineTo(cx + Math.cos(rot) * innerRadius, cy + Math.sin(rot) * innerRadius);
      rot += step;
    }
    ctx.lineTo(cx, cy - outerRadius);
    ctx.closePath();
    ctx.fill();
  }
}


class ParticleSystem {
  constructor() {
    this.particles = [];
    this.maxParticles = 3000;
  }

  emit(x, y, count, config) {
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= this.maxParticles) {
        this.particles.shift();
      }
      const offsetX = (Math.random() - 0.5) * (config.spread || 10);
      const offsetY = (Math.random() - 0.5) * (config.spread || 10);
      this.particles.push(new Particle(x + offsetX, y + offsetY, config));
    }
  }

  update() {
    this.particles = this.particles.filter(p => p.update());
  }

  draw(ctx) {
    for (const p of this.particles) {
      p.draw(ctx);
    }
  }

  clear() {
    this.particles = [];
  }

  get count() {
    return this.particles.length;
  }
}
