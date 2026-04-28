/* ==========================================
   VISUAL EFFECTS ENGINE
   ========================================== */

// Color palettes
const COLOR_PALETTES = {
  cosmic: [
    { h: 270, s: 85, l: 60 },
    { h: 240, s: 80, l: 60 },
    { h: 300, s: 75, l: 55 },
    { h: 200, s: 90, l: 65 },
    { h: 320, s: 80, l: 60 }
  ],
  fire: [
    { h: 15, s: 95, l: 55 },
    { h: 35, s: 100, l: 55 },
    { h: 0, s: 90, l: 50 },
    { h: 50, s: 100, l: 60 },
    { h: 10, s: 100, l: 45 }
  ],
  ocean: [
    { h: 190, s: 90, l: 55 },
    { h: 220, s: 80, l: 60 },
    { h: 260, s: 75, l: 60 },
    { h: 180, s: 85, l: 50 },
    { h: 240, s: 70, l: 65 }
  ],
  nature: [
    { h: 140, s: 70, l: 50 },
    { h: 80, s: 80, l: 55 },
    { h: 50, s: 90, l: 55 },
    { h: 160, s: 60, l: 45 },
    { h: 100, s: 75, l: 50 }
  ],
  neon: [
    { h: 330, s: 90, l: 60 },
    { h: 170, s: 85, l: 55 },
    { h: 50, s: 100, l: 55 },
    { h: 280, s: 85, l: 60 },
    { h: 130, s: 90, l: 50 }
  ],
  ice: [
    { h: 190, s: 80, l: 75 },
    { h: 210, s: 70, l: 80 },
    { h: 230, s: 50, l: 85 },
    { h: 200, s: 90, l: 70 },
    { h: 180, s: 60, l: 78 }
  ]
};

// Finger landmark indices (MediaPipe hand)
const FINGER_TIPS = [4, 8, 12, 16, 20];          // Thumb, Index, Middle, Ring, Pinky tips
const FINGER_PIPS = [3, 6, 10, 14, 18];          // Second joints
const FINGER_MCPS = [2, 5, 9, 13, 17];           // Knuckles
const WRIST = 0;
const PALM_CENTER_APPROX = [0, 5, 9, 13, 17];    // Average for palm center

function getRandomColor(palette) {
  const colors = COLOR_PALETTES[palette] || COLOR_PALETTES.cosmic;
  return { ...colors[Math.floor(Math.random() * colors.length)] };
}

function lerpColor(c1, c2, t) {
  return {
    h: c1.h + (c2.h - c1.h) * t,
    s: c1.s + (c2.s - c1.s) * t,
    l: c1.l + (c2.l - c1.l) * t
  };
}

function getPalmCenter(landmarks) {
  let cx = 0, cy = 0;
  for (const idx of PALM_CENTER_APPROX) {
    cx += landmarks[idx].x;
    cy += landmarks[idx].y;
  }
  return { x: cx / PALM_CENTER_APPROX.length, y: cy / PALM_CENTER_APPROX.length };
}

function getFingerSpread(landmarks) {
  let totalDist = 0;
  for (let i = 0; i < FINGER_TIPS.length - 1; i++) {
    const a = landmarks[FINGER_TIPS[i]];
    const b = landmarks[FINGER_TIPS[i + 1]];
    totalDist += Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2);
  }
  return totalDist / (FINGER_TIPS.length - 1);
}

function isFingerExtended(landmarks, fingerTip, fingerPip) {
  const tip = landmarks[fingerTip];
  const pip = landmarks[fingerPip];
  const wrist = landmarks[WRIST];

  const tipDist = Math.sqrt((tip.x - wrist.x) ** 2 + (tip.y - wrist.y) ** 2);
  const pipDist = Math.sqrt((pip.x - wrist.x) ** 2 + (pip.y - wrist.y) ** 2);

  return tipDist > pipDist;
}

function getExtendedFingerCount(landmarks) {
  let count = 0;
  for (let i = 0; i < FINGER_TIPS.length; i++) {
    if (isFingerExtended(landmarks, FINGER_TIPS[i], FINGER_PIPS[i])) {
      count++;
    }
  }
  return count;
}


/* ===== EFFECT RENDERERS ===== */

const EffectRenderers = {

  /* --- Stardust Particles --- */
  particles(ps, landmarks, w, h, settings) {
    const palette = settings.palette;
    const intensity = settings.intensity;
    const particleSize = settings.particleSize;

    // Emit from each fingertip
    for (const tipIdx of FINGER_TIPS) {
      const tip = landmarks[tipIdx];
      const x = tip.x * w;
      const y = tip.y * h;

      ps.emit(x, y, Math.ceil(intensity * 1.5), {
        size: particleSize * (1.5 + Math.random()),
        sizeDecay: 0.96,
        speedX: 3 + intensity * 0.5,
        speedY: 3 + intensity * 0.5,
        life: 1.0,
        lifeDecay: 0.012 + (1 - settings.trailLength / 10) * 0.01,
        color: getRandomColor(palette),
        type: Math.random() > 0.7 ? 'star' : 'circle',
        glow: 15 + intensity * 3,
        spread: 8,
        turbulence: 0.3,
        trail: true,
        maxTrailLength: Math.ceil(settings.trailLength * 1.2)
      });
    }

    // Palm glow
    const palm = getPalmCenter(landmarks);
    ps.emit(palm.x * w, palm.y * h, Math.ceil(intensity * 0.5), {
      size: particleSize * 2,
      sizeDecay: 0.94,
      speedX: 1.5,
      speedY: 1.5,
      life: 0.8,
      lifeDecay: 0.02,
      color: getRandomColor(palette),
      type: 'circle',
      glow: 25,
      spread: 30,
      turbulence: 0.5
    });
  },

  /* --- Fire Effect --- */
  fire(ps, landmarks, w, h, settings) {
    const intensity = settings.intensity;
    const particleSize = settings.particleSize;

    for (const tipIdx of FINGER_TIPS) {
      const tip = landmarks[tipIdx];
      const x = tip.x * w;
      const y = tip.y * h;

      // Rising fire particles
      ps.emit(x, y, Math.ceil(intensity * 2), {
        size: particleSize * (2 + Math.random() * 2),
        sizeDecay: 0.93,
        speedX: 2,
        speedY: -4 - Math.random() * 3,
        gravity: -0.5,
        life: 1.0,
        lifeDecay: 0.02 + (1 - settings.trailLength / 10) * 0.015,
        color: { h: 15 + Math.random() * 40, s: 100, l: 50 + Math.random() * 15 },
        type: 'circle',
        glow: 20 + intensity * 4,
        spread: 6 + intensity,
        turbulence: 0.8
      });

      // Embers
      if (Math.random() > 0.6) {
        ps.emit(x, y, 1, {
          size: particleSize * 0.5,
          sizeDecay: 0.99,
          speedX: 3,
          speedY: -6 - Math.random() * 4,
          life: 1.2,
          lifeDecay: 0.008,
          color: { h: 40 + Math.random() * 20, s: 100, l: 70 },
          type: 'spark',
          glow: 10,
          spread: 15,
          turbulence: 1.2,
          trail: true,
          maxTrailLength: 6
        });
      }
    }

    // Base fire at wrist
    const wrist = landmarks[WRIST];
    ps.emit(wrist.x * w, wrist.y * h, Math.ceil(intensity), {
      size: particleSize * 3,
      sizeDecay: 0.92,
      speedX: 3,
      speedY: -2,
      life: 0.7,
      lifeDecay: 0.03,
      color: { h: 0 + Math.random() * 15, s: 100, l: 40 + Math.random() * 15 },
      type: 'circle',
      glow: 30,
      spread: 20,
      turbulence: 0.6
    });
  },

  /* --- Aurora Ribbons --- */
  aurora(ps, landmarks, w, h, settings) {
    const palette = settings.palette;
    const intensity = settings.intensity;
    const particleSize = settings.particleSize;
    const time = Date.now() * 0.001;

    // Flowing ribbons from fingertips
    for (let i = 0; i < FINGER_TIPS.length; i++) {
      const tip = landmarks[FINGER_TIPS[i]];
      const pip = landmarks[FINGER_PIPS[i]];
      const x = tip.x * w;
      const y = tip.y * h;

      // Direction from pip to tip
      const dx = (tip.x - pip.x) * w;
      const dy = (tip.y - pip.y) * h;
      const angle = Math.atan2(dy, dx);

      const waveOffset = Math.sin(time * 2 + i * 1.3) * 20;

      ps.emit(x + Math.cos(angle + Math.PI / 2) * waveOffset, y + Math.sin(angle + Math.PI / 2) * waveOffset, Math.ceil(intensity * 1.5), {
        size: particleSize * (2 + Math.sin(time + i) * 1),
        sizeDecay: 0.97,
        speedX: dx * 0.5 + (Math.random() - 0.5) * 2,
        speedY: dy * 0.5 + (Math.random() - 0.5) * 2,
        life: 1.2,
        lifeDecay: 0.008 + (1 - settings.trailLength / 10) * 0.008,
        color: getRandomColor(palette),
        type: 'circle',
        glow: 20 + intensity * 2,
        spread: 5,
        turbulence: 0.2,
        trail: true,
        maxTrailLength: Math.ceil(settings.trailLength * 2)
      });
    }

    // Wave connections between fingers
    for (let i = 0; i < FINGER_TIPS.length - 1; i++) {
      const a = landmarks[FINGER_TIPS[i]];
      const b = landmarks[FINGER_TIPS[i + 1]];
      const steps = 3;
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const mx = (a.x + (b.x - a.x) * t) * w;
        const my = (a.y + (b.y - a.y) * t) * h + Math.sin(time * 3 + t * 6) * 15;

        ps.emit(mx, my, 1, {
          size: particleSize * 1.5,
          sizeDecay: 0.95,
          speedX: 0.5,
          speedY: 0.5,
          life: 0.6,
          lifeDecay: 0.025,
          color: getRandomColor(palette),
          type: 'circle',
          glow: 18,
          spread: 3
        });
      }
    }
  },

  /* --- Lightning --- */
  lightning(ps, landmarks, w, h, settings) {
    const intensity = settings.intensity;
    const particleSize = settings.particleSize;
    const extendedFingers = getExtendedFingerCount(landmarks);

    // Lightning bolts between extended fingertips
    for (let i = 0; i < FINGER_TIPS.length; i++) {
      for (let j = i + 1; j < FINGER_TIPS.length; j++) {
        if (!isFingerExtended(landmarks, FINGER_TIPS[i], FINGER_PIPS[i])) continue;
        if (!isFingerExtended(landmarks, FINGER_TIPS[j], FINGER_PIPS[j])) continue;

        const a = landmarks[FINGER_TIPS[i]];
        const b = landmarks[FINGER_TIPS[j]];

        const segments = 8 + Math.floor(intensity);
        for (let s = 0; s <= segments; s++) {
          const t = s / segments;
          const mx = (a.x + (b.x - a.x) * t) * w + (Math.random() - 0.5) * 20;
          const my = (a.y + (b.y - a.y) * t) * h + (Math.random() - 0.5) * 20;

          ps.emit(mx, my, 1, {
            size: particleSize * (0.8 + Math.random()),
            sizeDecay: 0.90,
            speedX: (Math.random() - 0.5) * 3,
            speedY: (Math.random() - 0.5) * 3,
            life: 0.4 + Math.random() * 0.3,
            lifeDecay: 0.05,
            color: { h: 200 + Math.random() * 40, s: 90, l: 70 + Math.random() * 20 },
            type: 'spark',
            glow: 25 + intensity * 5,
            spread: 2
          });
        }
      }
    }

    // Fingertip sparks
    for (const tipIdx of FINGER_TIPS) {
      if (!isFingerExtended(landmarks, tipIdx, FINGER_PIPS[FINGER_TIPS.indexOf(tipIdx)])) continue;
      const tip = landmarks[tipIdx];
      ps.emit(tip.x * w, tip.y * h, Math.ceil(intensity), {
        size: particleSize * 1.5,
        sizeDecay: 0.93,
        speedX: 5,
        speedY: 5,
        life: 0.5,
        lifeDecay: 0.04,
        color: { h: 210 + Math.random() * 30, s: 95, l: 75 },
        type: 'circle',
        glow: 30,
        spread: 8,
        turbulence: 1.5
      });
    }

    // Core energy at palm
    if (extendedFingers >= 3) {
      const palm = getPalmCenter(landmarks);
      ps.emit(palm.x * w, palm.y * h, Math.ceil(intensity * 0.5), {
        size: particleSize * 4,
        sizeDecay: 0.92,
        speedX: 1,
        speedY: 1,
        life: 0.3,
        lifeDecay: 0.05,
        color: { h: 220, s: 100, l: 90 },
        type: 'circle',
        glow: 50,
        spread: 20
      });
    }
  },

  /* --- Constellation / Cosmos --- */
  constellation(ps, landmarks, w, h, settings) {
    const palette = settings.palette;
    const intensity = settings.intensity;
    const particleSize = settings.particleSize;
    const time = Date.now() * 0.001;

    // Orbiting particles around fingertips
    for (let i = 0; i < FINGER_TIPS.length; i++) {
      const tip = landmarks[FINGER_TIPS[i]];
      const cx = tip.x * w;
      const cy = tip.y * h;

      // Orbits
      const orbitCount = Math.ceil(intensity * 0.5);
      for (let o = 0; o < orbitCount; o++) {
        const angle = time * (2 + o * 0.5) + i * (Math.PI * 2 / 5) + o * Math.PI * 0.3;
        const radius = 15 + o * 12;
        const ox = cx + Math.cos(angle) * radius;
        const oy = cy + Math.sin(angle) * radius;

        ps.emit(ox, oy, 1, {
          size: particleSize * (0.8 + Math.random() * 0.8),
          sizeDecay: 0.98,
          speedX: 0.3,
          speedY: 0.3,
          life: 0.7,
          lifeDecay: 0.015,
          color: getRandomColor(palette),
          type: Math.random() > 0.5 ? 'star' : 'circle',
          glow: 12,
          spread: 2,
          trail: true,
          maxTrailLength: Math.ceil(settings.trailLength)
        });
      }

      // Core glow
      ps.emit(cx, cy, 1, {
        size: particleSize * 2.5,
        sizeDecay: 0.95,
        speedX: 0.1,
        speedY: 0.1,
        life: 0.5,
        lifeDecay: 0.03,
        color: getRandomColor(palette),
        type: 'circle',
        glow: 35,
        spread: 1
      });
    }

    // Stardust background
    if (Math.random() > 0.5) {
      ps.emit(Math.random() * w, Math.random() * h, 1, {
        size: particleSize * 0.3,
        sizeDecay: 0.995,
        speedX: 0.1,
        speedY: 0.1,
        life: 0.4,
        lifeDecay: 0.005,
        color: { h: 0, s: 0, l: 80 + Math.random() * 20 },
        type: 'star',
        glow: 5,
        spread: 1
      });
    }
  },

  /* --- Neon Glow --- */
  neon(ps, landmarks, w, h, settings) {
    const palette = settings.palette;
    const intensity = settings.intensity;
    const particleSize = settings.particleSize;

    // Thick neon lines along finger bones
    for (let i = 0; i < FINGER_TIPS.length; i++) {
      const tip = landmarks[FINGER_TIPS[i]];
      const pip = landmarks[FINGER_PIPS[i]];
      const mcp = landmarks[FINGER_MCPS[i]];

      const color = getRandomColor(palette);

      // Tip to PIP
      const segments = 4;
      for (let s = 0; s <= segments; s++) {
        const t = s / segments;
        const x = (tip.x + (pip.x - tip.x) * t) * w;
        const y = (tip.y + (pip.y - tip.y) * t) * h;

        ps.emit(x, y, Math.ceil(intensity * 0.5), {
          size: particleSize * (1.5 + (1 - t) * 2),
          sizeDecay: 0.96,
          speedX: 0.5,
          speedY: 0.5,
          life: 0.6,
          lifeDecay: 0.025,
          color: color,
          type: 'circle',
          glow: 30 + intensity * 5,
          spread: 3
        });
      }

      // PIP to MCP
      for (let s = 0; s <= segments; s++) {
        const t = s / segments;
        const x = (pip.x + (mcp.x - pip.x) * t) * w;
        const y = (pip.y + (mcp.y - pip.y) * t) * h;

        ps.emit(x, y, 1, {
          size: particleSize * 1,
          sizeDecay: 0.97,
          speedX: 0.3,
          speedY: 0.3,
          life: 0.4,
          lifeDecay: 0.03,
          color: color,
          type: 'circle',
          glow: 20,
          spread: 2
        });
      }

      // Bright tip
      ps.emit(tip.x * w, tip.y * h, Math.ceil(intensity), {
        size: particleSize * 3,
        sizeDecay: 0.92,
        speedX: 2,
        speedY: 2,
        life: 0.5,
        lifeDecay: 0.04,
        color: { ...color, l: Math.min(90, color.l + 20) },
        type: 'circle',
        glow: 40 + intensity * 5,
        spread: 5,
        turbulence: 0.3
      });
    }
  }
};


/* ===== BACKGROUND RENDERER ===== */
class BackgroundRenderer {
  constructor(ctx, w, h) {
    this.ctx = ctx;
    this.w = w;
    this.h = h;
    this.time = 0;
  }

  resize(w, h) {
    this.w = w;
    this.h = h;
  }

  render(mode, alpha) {
    this.time += 0.01;
    const ctx = this.ctx;

    // Subtle dark fade
    ctx.fillStyle = `rgba(10, 10, 15, ${alpha})`;
    ctx.fillRect(0, 0, this.w, this.h);
  }
}
