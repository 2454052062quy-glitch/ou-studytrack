import { useEffect, useRef } from 'react';
import type { SeasonalThemeId } from '../lib/seasonalTheme';

interface SeasonalFireworksCanvasProps {
  themeId: SeasonalThemeId;
  /** Incrementing this counter fires a fresh multi-shell celebratory firework salvo! */
  salvoKey: number;
  active: boolean;
  /** Called at the exact frame a rocket launches from the bottom sky (pan in [-1, 1]) */
  onRocketLaunch?: (pan: number) => void;
  /** Called at the exact frame a firework shell explodes in the sky (pan in [-1, 1], intensity in [0.6, 1.2]) */
  onShellExplode?: (pan: number, intensity: number) => void;
}

interface Rocket {
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetY: number;
  color: string;
  trail: { x: number; y: number }[];
  burstSize: number;
}

interface Spark {
  x: number;
  y: number;
  trail: { x: number; y: number }[];
  vx: number;
  vy: number;
  alpha: number;
  decay: number;
  size: number;
  color: string;
  twinkle: boolean;
  gravity: number;
  drag: number;
}

interface FlashRing {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
  color: string;
}

interface AmbientGlow {
  x: number;
  y: number;
  vy: number;
  vx: number;
  r: number;
  phase: number;
  color: string;
}

const PALETTES: Record<SeasonalThemeId, string[]> = {
  new_year: ['#fde047', '#38bdf8', '#f59e0b', '#c084fc', '#fb7185', '#ffffff'],
  tet: ['#fde047', '#facc15', '#ef4444', '#fb923c', '#f43f5e', '#fef08a'],
  christmas: ['#7dd3fc', '#38bdf8', '#fde047', '#ef4444', '#4ade80', '#ffffff'],
  mid_autumn: ['#fde047', '#fbbf24', '#f97316', '#ef4444', '#fef08a', '#fcd34d'],
  reunification: ['#facc15', '#ef4444', '#fde047', '#fb923c', '#ffffff'],
  national_day: ['#facc15', '#ef4444', '#fde047', '#38bdf8', '#ffffff'],
  womens_day: ['#f472b6', '#fbcfe8', '#fde047', '#c084fc'],
  teachers_day: ['#fbbf24', '#f472b6', '#fde047', '#38bdf8'],
};

/**
 * Full-screen 60fps DPR-aware HTML5 Canvas fireworks & festive light-show layer.
 * Launches rockets from the bottom sky, bursts into glowing neon spark shells with
 * shockwave rings, shimmering trails, and floating embers — 0 KB external assets!
 */
export function SeasonalFireworksCanvas({
  themeId,
  salvoKey,
  active,
  onRocketLaunch,
  onShellExplode,
}: SeasonalFireworksCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const salvoRef = useRef<(() => void) | null>(null);
  const onLaunchRef = useRef(onRocketLaunch);
  const onExplodeRef = useRef(onShellExplode);

  useEffect(() => {
    onLaunchRef.current = onRocketLaunch;
    onExplodeRef.current = onShellExplode;
  }, [onRocketLaunch, onShellExplode]);

  useEffect(() => {
    if (!active) return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const colors = PALETTES[themeId] ?? PALETTES.new_year;
    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const rockets: Rocket[] = [];
    const sparks: Spark[] = [];
    const rings: FlashRing[] = [];
    const timers: number[] = [];

    // Soft floating magical stardust embers active even BEFORE user taps to open
    const ambient: AmbientGlow[] = Array.from({ length: 26 }, (_, i) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vy: -(0.22 + Math.random() * 0.45),
      vx: (Math.random() - 0.5) * 0.25,
      r: 1.4 + (i % 3) * 1.1,
      phase: Math.random() * Math.PI * 2,
      color: colors[i % colors.length],
    }));

    const pickColor = (idx?: number) =>
      colors[
        typeof idx === 'number'
          ? idx % colors.length
          : Math.floor(Math.random() * colors.length)
      ];

    const explodeAt = (
      x: number,
      y: number,
      primaryColor: string,
      count = 58,
      emitSound = true,
    ) => {
      if (emitSound) {
        const pan = width > 0 ? (x / width) * 2 - 1 : 0;
        const intensity = Math.min(1.15, Math.max(0.68, count / 66));
        onExplodeRef.current?.(pan, intensity);
      }

      rings.push({
        x,
        y,
        radius: 6,
        maxRadius: Math.min(width, height) * 0.14 + 36,
        alpha: 0.72,
        color: primaryColor,
      });

      const secondaryColor = pickColor();
      const isStarShell = themeId === 'reunification' || themeId === 'national_day' || themeId === 'tet';

      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.12;
        let speed = 2.6 + Math.random() * 5.8;
        // Give Tết / National Day shells a subtle 5-petal / 5-point star silhouette!
        if (isStarShell && i % 2 === 0) {
          speed = 3.6 + Math.abs(Math.cos(angle * 2.5)) * 3.8;
        }
        sparks.push({
          x,
          y,
          trail: [{ x, y }],
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 0.5,
          alpha: 1,
          decay: 0.011 + Math.random() * 0.011,
          size: 2.2 + Math.random() * 2.4,
          color: i % 3 === 0 ? secondaryColor : primaryColor,
          twinkle: i % 4 === 0,
          gravity: themeId === 'christmas' ? 0.045 : 0.075,
          drag: 0.968,
        });
      }

      // Inner bright core glitter sparks
      for (let k = 0; k < 16; k++) {
        const a = Math.random() * Math.PI * 2;
        const sp = 0.9 + Math.random() * 2.4;
        sparks.push({
          x,
          y,
          trail: [{ x, y }],
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp,
          alpha: 1,
          decay: 0.018 + Math.random() * 0.014,
          size: 1.9,
          color: '#ffffff',
          twinkle: true,
          gravity: 0.04,
          drag: 0.95,
        });
      }
    };

    const launchRocket = (xRatio: number, targetYRatio: number, colorIdx: number, burstSize = 60) => {
      const startX = width * xRatio + (Math.random() - 0.5) * 28;
      const targetY = height * targetYRatio;
      const travelY = Math.max(120, height - targetY);
      const speed = Math.sqrt(2 * 0.16 * travelY) * 1.03;
      const pan = width > 0 ? (startX / width) * 2 - 1 : 0;
      onLaunchRef.current?.(pan);
      rockets.push({
        x: startX,
        y: height + 10,
        vx: (Math.random() - 0.5) * 1.2,
        vy: -Math.min(18, Math.max(10, speed)),
        targetY,
        color: pickColor(colorIdx),
        trail: [],
        burstSize,
      });
    };

    const triggerSalvo = () => {
      // Immediate dramatic opening bursts (sound already covered by thunderous playSeasonalOpening at t=0)
      explodeAt(width * 0.24, height * 0.14, pickColor(0), 64, false);
      explodeAt(width * 0.76, height * 0.15, pickColor(1), 64, false);

      // Choreographed multi-shell rocket show — EVERY SINGLE rocket launch & burst emits synchronized stereo SFX!
      const schedule: [number, number, number, number, number][] = [
        [140, 0.5, 0.11, 0, 74],
        [460, 0.16, 0.18, 2, 62],
        [700, 0.84, 0.17, 3, 62],
        [1140, 0.34, 0.13, 1, 68],
        [1420, 0.66, 0.13, 4, 68],
        [1920, 0.5, 0.12, 0, 82],
        [2520, 0.2, 0.16, 2, 58],
        [2820, 0.8, 0.16, 5, 60],
      ];

      for (const [delayMs, xR, yR, cIdx, count] of schedule) {
        const id = window.setTimeout(() => {
          launchRocket(xR, yR, cIdx, count);
        }, delayMs);
        timers.push(id);
      }
    };

    salvoRef.current = triggerSalvo;

    let rafId = 0;
    let tick = 0;

    const frame = () => {
      tick++;
      // Keep canvas transparent so the frosted modal backdrop shines cleanly underneath
      ctx.clearRect(0, 0, width, height);
      ctx.globalCompositeOperation = 'lighter';

      // 1. Floating stardust / embers
      for (const p of ambient) {
        p.x += p.vx;
        p.y += p.vy;
        if (p.y < -8) {
          p.y = height + 8;
          p.x = Math.random() * width;
        }
        if (p.x < -8) p.x = width + 8;
        if (p.x > width + 8) p.x = -8;
        const glowAlpha = 0.2 + 0.32 * (0.5 + 0.5 * Math.sin(tick * 0.05 + p.phase));
        ctx.fillStyle = p.color;
        ctx.globalAlpha = glowAlpha;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // 2. Ascending rockets with glowing comet tails
      for (let i = rockets.length - 1; i >= 0; i--) {
        const r = rockets[i];
        r.trail.push({ x: r.x, y: r.y });
        if (r.trail.length > 9) r.trail.shift();

        r.x += r.vx;
        r.y += r.vy;
        r.vy += 0.16;

        // Draw comet tail
        for (let t = 0; t < r.trail.length; t++) {
          const pt = r.trail[t];
          ctx.globalAlpha = ((t + 1) / r.trail.length) * 0.85;
          ctx.fillStyle = r.color;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 1.5 + (t / r.trail.length) * 1.8, 0, Math.PI * 2);
          ctx.fill();
        }
        // Bright rocket head
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(r.x, r.y, 2.8, 0, Math.PI * 2);
        ctx.fill();

        if (r.y <= r.targetY || r.vy >= -0.8) {
          explodeAt(r.x, r.y, r.color, r.burstSize);
          rockets.splice(i, 1);
        }
      }

      // 3. Expanding shockwave flash rings + luminous core bloom
      for (let i = rings.length - 1; i >= 0; i--) {
        const ring = rings[i];
        ring.radius += (ring.maxRadius - ring.radius) * 0.16;
        ring.alpha -= 0.032;
        if (ring.alpha <= 0) {
          rings.splice(i, 1);
          continue;
        }
        // Soft radial bloom flash
        const grad = ctx.createRadialGradient(ring.x, ring.y, 0, ring.x, ring.y, ring.radius * 1.15);
        grad.addColorStop(0, ring.color);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalAlpha = ring.alpha * 0.38;
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(ring.x, ring.y, ring.radius * 1.15, 0, Math.PI * 2);
        ctx.fill();

        ctx.globalAlpha = ring.alpha * 0.85;
        ctx.strokeStyle = ring.color;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(ring.x, ring.y, ring.radius, 0, Math.PI * 2);
        ctx.stroke();
      }

      // 4. Glowing firework sparks with curved 5-frame luminous tails & bright heads
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        s.trail.push({ x: s.x, y: s.y });
        if (s.trail.length > 6) s.trail.shift();

        s.vx *= s.drag;
        s.vy = s.vy * s.drag + s.gravity;
        s.x += s.vx;
        s.y += s.vy;
        s.alpha -= s.decay;

        if (s.alpha <= 0.02) {
          sparks.splice(i, 1);
          continue;
        }

        const flicker = s.twinkle && tick % 4 === 0 ? 0.35 : 1;
        const a = Math.max(0, s.alpha * flicker);

        if (s.trail.length >= 2) {
          ctx.globalAlpha = a * 0.85;
          ctx.strokeStyle = s.color;
          ctx.lineWidth = s.size;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.beginPath();
          ctx.moveTo(s.trail[0].x, s.trail[0].y);
          for (let t = 1; t < s.trail.length; t++) {
            ctx.lineTo(s.trail[t].x, s.trail[t].y);
          }
          ctx.lineTo(s.x, s.y);
          ctx.stroke();
        }

        // Bright incandescent spark tip
        ctx.globalAlpha = a;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.size * 0.55, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);

    return () => {
      salvoRef.current = null;
      window.removeEventListener('resize', resize);
      window.cancelAnimationFrame(rafId);
      for (const id of timers) window.clearTimeout(id);
    };
  }, [active, themeId]);

  useEffect(() => {
    if (active && salvoKey > 0) {
      salvoRef.current?.();
    }
  }, [active, salvoKey]);

  if (!active) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 z-[112] pointer-events-none"
    />
  );
}
