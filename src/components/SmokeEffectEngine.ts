interface SmokePuff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  growRate: number;
  rotation: number;
  vRot: number;
  life: number;
  maxLife: number;
  peakAlpha: number;
  swayFreq: number;
  swayAmp: number;
  swayPhase: number;
  spriteIdx: number;
  layer: 'back' | 'front';
}

function createSmokeSprites(): HTMLCanvasElement[] {
  const specs = [
    {
      inner: 'rgba(242, 244, 248, 0.92)',
      mid: 'rgba(182, 188, 198, 0.56)',
      outer: 'rgba(104, 110, 122, 0.20)',
      lobes: [
        { ox: 0, oy: 0, r: 0.44 },
        { ox: -0.14, oy: 0.06, r: 0.30 },
        { ox: 0.14, oy: -0.05, r: 0.32 },
        { ox: 0.02, oy: -0.14, r: 0.28 },
      ],
    },
    {
      inner: 'rgba(226, 230, 236, 0.88)',
      mid: 'rgba(154, 162, 174, 0.52)',
      outer: 'rgba(82, 88, 100, 0.18)',
      lobes: [
        { ox: 0, oy: 0, r: 0.42 },
        { ox: 0.12, oy: 0.10, r: 0.33 },
        { ox: -0.13, oy: -0.09, r: 0.29 },
        { ox: -0.04, oy: 0.14, r: 0.27 },
      ],
    },
    {
      inner: 'rgba(250, 250, 252, 0.86)',
      mid: 'rgba(196, 200, 208, 0.48)',
      outer: 'rgba(116, 122, 134, 0.16)',
      lobes: [
        { ox: 0, oy: 0, r: 0.43 },
        { ox: -0.15, oy: -0.04, r: 0.31 },
        { ox: 0.11, oy: 0.11, r: 0.31 },
        { ox: 0.08, oy: -0.13, r: 0.26 },
      ],
    },
  ];

  return specs.map((spec) => {
    const size = 160;
    const half = size / 2;
    const off = document.createElement('canvas');
    off.width = size;
    off.height = size;
    const c = off.getContext('2d');
    if (!c) return off;

    for (const lobe of spec.lobes) {
      const cx = half + lobe.ox * size;
      const cy = half + lobe.oy * size;
      const r = lobe.r * size;
      const g = c.createRadialGradient(cx, cy, r * 0.05, cx, cy, r);
      g.addColorStop(0, spec.inner);
      g.addColorStop(0.38, spec.mid);
      g.addColorStop(0.72, spec.outer);
      g.addColorStop(1, 'rgba(70, 74, 84, 0)');
      c.fillStyle = g;
      c.beginPath();
      c.arc(cx, cy, r, 0, Math.PI * 2);
      c.fill();
    }

    return off;
  });
}

export interface RisingSmokeController {
  step: (dt: number, elapsed: number) => void;
  renderBack: (ctx: CanvasRenderingContext2D, elapsed: number) => void;
  renderFront: (ctx: CanvasRenderingContext2D, elapsed: number) => void;
  isComplete: (elapsed: number) => boolean;
}

/**
 * Full-screen rising mist & smoke engine:
 * 1) Dense plumes emerge from the bottom edge before vanish completes (0.0s - 1.4s)
 * 2) Rising swirling clouds blanket the entire screen edge-to-edge (1.3s - 2.75s)
 * 3) Thick atmospheric smoke drifts upwards & dissolves cleanly back to pure black (~3.85s)
 */
export function createRisingSmokeSystem(width: number, height: number): RisingSmokeController {
  const sprites = createSmokeSprites();
  const puffs: SmokePuff[] = [];
  const minDim = Math.max(280, Math.min(width, height));

  let spawnAccumulator = 0;

  const spawnPuff = (layer: 'back' | 'front', initialProgress = 0) => {
    const isFront = layer === 'front';
    const x = width * (-0.06 + Math.random() * 1.12);
    const startY =
      height * (0.94 + Math.random() * 0.18) -
      initialProgress * height * (0.35 + Math.random() * 0.45);
    const baseRadius = minDim * (isFront ? 0.22 + Math.random() * 0.16 : 0.28 + Math.random() * 0.20);
    const speedY = height * (isFront ? 0.34 + Math.random() * 0.24 : 0.26 + Math.random() * 0.18);
    const maxLife = 1.9 + Math.random() * 1.15;

    puffs.push({
      x,
      y: startY,
      vx: (Math.random() - 0.5) * width * 0.08,
      vy: -speedY,
      radius: baseRadius + initialProgress * minDim * 0.18,
      growRate: minDim * (0.14 + Math.random() * 0.10),
      rotation: Math.random() * Math.PI * 2,
      vRot: (Math.random() - 0.5) * 0.65,
      life: initialProgress * maxLife,
      maxLife,
      peakAlpha: isFront ? 0.42 + Math.random() * 0.18 : 0.36 + Math.random() * 0.16,
      swayFreq: 1.4 + Math.random() * 1.6,
      swayAmp: width * (0.04 + Math.random() * 0.06),
      swayPhase: Math.random() * Math.PI * 2,
      spriteIdx: Math.floor(Math.random() * sprites.length),
      layer,
    });
  };

  // Seed initial thick rising plumes right along the bottom edge at t = 0
  for (let i = 0; i < 24; i++) {
    spawnPuff(i % 3 === 0 ? 'back' : 'front', Math.random() * 0.14);
  }

  const EMIT_END_SEC = 2.15;
  const CLEAR_END_SEC = 3.85;

  const step = (dt: number, elapsed: number) => {
    // Emit dense clouds rising from the bottom until the full screen is blanketed
    if (elapsed < EMIT_END_SEC) {
      const rate = elapsed < 1.35 ? 62 : 42;
      spawnAccumulator += dt * rate;
      while (spawnAccumulator >= 1) {
        spawnAccumulator -= 1;
        spawnPuff(Math.random() < 0.4 ? 'back' : 'front', 0);
      }
    }

    for (let i = puffs.length - 1; i >= 0; i--) {
      const p = puffs[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        puffs.splice(i, 1);
        continue;
      }

      const swirl = Math.sin(elapsed * p.swayFreq + p.swayPhase) * p.swayAmp;
      p.x += (p.vx + swirl) * dt;
      p.y += p.vy * dt;
      p.vy *= 1 - 0.16 * dt;
      p.radius += p.growRate * dt;
      p.rotation += p.vRot * dt;
    }
  };

  const computeGlobalFade = (elapsed: number): number => {
    if (elapsed <= 2.45) return 1;
    const t = Math.min(1, (elapsed - 2.45) / (CLEAR_END_SEC - 2.45));
    return Math.max(0, 1 - Math.pow(t, 1.35));
  };

  const drawLayer = (
    ctx: CanvasRenderingContext2D,
    layer: 'back' | 'front',
    elapsed: number
  ) => {
    const globalFade = computeGlobalFade(elapsed);
    if (globalFade <= 0.005) return;

    // Back layer includes a continuous rising volumetric atmospheric mist gradient
    // rising smoothly from bottom -> 100% screen fill -> clearing cleanly
    if (layer === 'back') {
      const riseProgress = Math.min(1, elapsed / 1.45);
      const mistReachY = height * (1 - riseProgress * 1.18);
      const baseDensity =
        elapsed < 1.5
          ? 0.25 + 0.50 * (elapsed / 1.5)
          : elapsed < 2.55
          ? 0.75
          : 0.75 * globalFade;

      if (baseDensity > 0.01) {
        const grad = ctx.createLinearGradient(0, height, 0, Math.min(height - 20, mistReachY));
        grad.addColorStop(0, `rgba(176, 182, 192, ${baseDensity * 0.78})`);
        grad.addColorStop(0.55, `rgba(148, 154, 166, ${baseDensity * 0.58})`);
        grad.addColorStop(1, 'rgba(90, 96, 108, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, width, height);
      }
    }

    for (const p of puffs) {
      if (p.layer !== layer) continue;
      const progress = p.life / p.maxLife;
      const fadeIn = Math.min(1, progress / 0.18);
      const fadeOut = Math.max(0, 1 - Math.pow(Math.max(0, (progress - 0.35) / 0.65), 1.4));
      const alpha = p.peakAlpha * fadeIn * fadeOut * globalFade;
      if (alpha <= 0.006) continue;

      const sprite = sprites[p.spriteIdx];
      const diameter = p.radius * 2;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      ctx.drawImage(sprite, -p.radius, -p.radius, diameter, diameter);
      ctx.restore();
    }
  };

  return {
    step,
    renderBack: (ctx, elapsed) => drawLayer(ctx, 'back', elapsed),
    renderFront: (ctx, elapsed) => drawLayer(ctx, 'front', elapsed),
    isComplete: (elapsed) => elapsed >= CLEAR_END_SEC || (elapsed > 2.6 && puffs.length === 0),
  };
}
