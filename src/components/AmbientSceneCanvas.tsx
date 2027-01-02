import React, { useEffect, useRef } from 'react';
import type { AmbientSceneConfig, ParticleShape } from '../types/dashboard';

interface AmbientSceneCanvasProps {
  scene?: AmbientSceneConfig;
  accentColor: string;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rot: number;
  rotSpeed: number;
  phase: number;
  phaseSpeed: number;
  alpha: number;
  color: string;
  emoji?: string;
}

interface ShootingStar {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
}

const DEFAULT_PALETTES: Record<string, string[]> = {
  leaves: ['#ea580c', '#d97706', '#ca8a04', '#dc2626', '#65a30d', '#b45309'],
  petals: ['#fbcfe8', '#f9a8d4', '#f472b6', '#fce7f3', '#fda4af'],
  snow: ['#ffffff', '#e0f2fe', '#dbeafe'],
  rain: ['#93c5fd', '#bae6fd', '#60a5fa'],
  fireflies: ['#fde047', '#a3e635', '#fef08a', '#fbbf24'],
  stars: ['#ffffff', '#e0e7ff', '#bae6fd', '#fef3c7'],
  bubbles: ['#bae6fd', '#c4b5fd', '#a5f3fc', '#ffffff'],
  embers: ['#f97316', '#fb923c', '#facc15', '#ef4444'],
  matrix: ['#22c55e', '#4ade80', '#86efac'],
  'custom-particles': ['#38bdf8', '#a855f7', '#ec4899', '#f59e0b'],
};

const MATRIX_CHARS = '0123456789ABCDEFアイウエオカキクケコサシスセソタチツテトナニヌネノ';

function drawLeaf(ctx: CanvasRenderingContext2D, size: number, color: string): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.bezierCurveTo(size * 0.72, -size * 0.45, size * 0.65, size * 0.45, 0, size);
  ctx.bezierCurveTo(-size * 0.65, size * 0.45, -size * 0.72, -size * 0.45, 0, -size);
  ctx.fill();

  ctx.strokeStyle = 'rgba(0,0,0,0.22)';
  ctx.lineWidth = Math.max(0.8, size * 0.08);
  ctx.beginPath();
  ctx.moveTo(0, -size * 0.85);
  ctx.lineTo(0, size * 1.18);
  ctx.stroke();
}

function drawPetal(ctx: CanvasRenderingContext2D, size: number, color: string): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, -size * 0.85);
  ctx.bezierCurveTo(size * 0.75, -size * 0.75, size * 0.85, size * 0.4, 0, size * 0.9);
  ctx.bezierCurveTo(-size * 0.85, size * 0.4, -size * 0.75, -size * 0.75, 0, -size * 0.85);
  ctx.fill();
}

function drawStar(ctx: CanvasRenderingContext2D, size: number, color: string): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? size : size * 0.42;
    const angle = (Math.PI * i) / 5 - Math.PI / 2;
    const px = Math.cos(angle) * r;
    const py = Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
}

function drawDiamond(ctx: CanvasRenderingContext2D, size: number, color: string): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.lineTo(size * 0.65, 0);
  ctx.lineTo(0, size);
  ctx.lineTo(-size * 0.65, 0);
  ctx.closePath();
  ctx.fill();
}

export const AmbientSceneCanvas: React.FC<AmbientSceneCanvasProps> = ({
  scene,
  accentColor,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sceneKey = JSON.stringify(scene ?? { type: 'none' });

  useEffect(() => {
    const type = scene?.type ?? 'none';
    if (type === 'none') return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const palette =
      scene?.colors && scene.colors.length > 0
        ? scene.colors
        : DEFAULT_PALETTES[type] ?? [accentColor, '#38bdf8'];
    const baseOpacity = Math.max(0.15, Math.min(1, scene?.opacity ?? 0.72));
    const speedMult = Math.max(0.2, Math.min(3, scene?.speed ?? 1));
    const swayMult = Math.max(0, Math.min(2, scene?.sway ?? 1));

    // Special renderer: Matrix rain
    if (type === 'matrix') {
      const fontSize = Math.max(11, Math.min(24, Math.round(scene?.size ?? 15)));
      let colCount = Math.ceil(width / fontSize);
      let drops = Array.from({ length: colCount }, () => Math.random() * -40);
      let lastTick = performance.now();
      let rafId = 0;

      const drawMatrixFrame = (now: number) => {
        if (!document.hidden) {
          const dt = Math.min(0.05, (now - lastTick) / 1000);
          lastTick = now;

          const neededCols = Math.ceil(width / fontSize);
          if (neededCols !== colCount) {
            colCount = neededCols;
            drops = Array.from({ length: colCount }, () => Math.random() * -40);
          }

          ctx.fillStyle = 'rgba(0, 0, 0, 0.09)';
          ctx.fillRect(0, 0, width, height);
          ctx.font = `600 ${fontSize}px ui-monospace, Consolas, monospace`;

          const primary = palette[0] || '#22c55e';
          const lead = palette[1] || '#bbf7d0';

          for (let i = 0; i < drops.length; i++) {
            const x = i * fontSize;
            const y = drops[i] * fontSize;
            const ch = MATRIX_CHARS[Math.floor(Math.random() * MATRIX_CHARS.length)];
            ctx.globalAlpha = baseOpacity;
            ctx.fillStyle = Math.random() > 0.88 ? lead : primary;
            ctx.fillText(ch, x, y);

            drops[i] += dt * 11 * speedMult;
            if (y > height && Math.random() > 0.975) {
              drops[i] = -Math.random() * 14;
            }
          }
          ctx.globalAlpha = 1;
        }
        if (!reducedMotion) {
          rafId = window.requestAnimationFrame(drawMatrixFrame);
        }
      };

      rafId = window.requestAnimationFrame(drawMatrixFrame);
      return () => {
        window.cancelAnimationFrame(rafId);
        window.removeEventListener('resize', resize);
      };
    }

    // Standard & Custom Particle Systems
    const defaultCounts: Record<string, number> = {
      leaves: 36,
      petals: 44,
      snow: 75,
      rain: 95,
      fireflies: 40,
      stars: 110,
      bubbles: 34,
      embers: 52,
      'custom-particles': 42,
    };
    const defaultSizes: Record<string, number> = {
      leaves: 13,
      petals: 9,
      snow: 4.5,
      rain: 18,
      fireflies: 5,
      stars: 2.4,
      bubbles: 15,
      embers: 4,
      'custom-particles': 14,
    };

    const count = Math.max(10, Math.min(160, Math.round(scene?.count ?? defaultCounts[type] ?? 42)));
    const baseSize = Math.max(3, Math.min(36, scene?.size ?? defaultSizes[type] ?? 12));
    const emojis = (scene?.emojis ?? []).filter((e) => typeof e === 'string' && e.trim().length > 0);
    const shape: ParticleShape =
      scene?.shape ??
      (type === 'leaves'
        ? 'leaf'
        : type === 'petals'
          ? 'petal'
          : type === 'rain'
            ? 'line'
            : type === 'stars'
              ? 'circle'
              : emojis.length > 0
                ? 'emoji'
                : 'circle');

    const direction =
      scene?.direction ??
      (type === 'bubbles' || type === 'embers'
        ? 'up'
        : type === 'fireflies' || type === 'stars'
          ? 'float'
          : 'down');

    const spawnParticle = (initial: boolean): Particle => {
      const size = baseSize * (0.55 + Math.random() * 0.85);
      const color = palette[Math.floor(Math.random() * palette.length)];
      const emoji = emojis.length > 0 ? emojis[Math.floor(Math.random() * emojis.length)] : undefined;

      let x = Math.random() * width;
      let y = Math.random() * height;
      let vx = (Math.random() - 0.5) * 18;
      let vy = 24 + Math.random() * 34;

      if (type === 'rain') {
        vx = -75 * speedMult;
        vy = (420 + Math.random() * 240) * speedMult;
        if (!initial) {
          y = -size * 2;
          x = Math.random() * (width + 200);
        }
      } else if (type === 'stars') {
        vx = (Math.random() - 0.5) * 2.5 * speedMult;
        vy = (Math.random() - 0.5) * 2.5 * speedMult;
      } else if (direction === 'up') {
        vx = (Math.random() - 0.5) * 22 * speedMult;
        vy = -(22 + Math.random() * 44) * speedMult;
        if (!initial) y = height + size * 2;
      } else if (direction === 'left') {
        vx = -(32 + Math.random() * 48) * speedMult;
        vy = (Math.random() - 0.5) * 24 * speedMult;
        if (!initial) x = width + size * 2;
      } else if (direction === 'right') {
        vx = (32 + Math.random() * 48) * speedMult;
        vy = (Math.random() - 0.5) * 24 * speedMult;
        if (!initial) x = -size * 2;
      } else if (direction === 'float') {
        vx = (Math.random() - 0.5) * 26 * speedMult;
        vy = (Math.random() - 0.5) * 22 * speedMult;
      } else {
        // down (leaves, petals, snow, custom)
        const baseFall = type === 'leaves' ? 32 : type === 'petals' ? 36 : 28;
        vx = (type === 'leaves' || type === 'petals' ? 14 : 0) + (Math.random() - 0.5) * 24;
        vx *= speedMult;
        vy = (baseFall + Math.random() * 38) * speedMult;
        if (!initial) y = -size * 2;
      }

      return {
        x,
        y,
        vx,
        vy,
        size,
        rot: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() - 0.5) * (type === 'leaves' || type === 'petals' ? 1.8 : 1.1) * speedMult,
        phase: Math.random() * Math.PI * 2,
        phaseSpeed: (0.8 + Math.random() * 1.6) * speedMult,
        alpha: 0.4 + Math.random() * 0.6,
        color,
        emoji,
      };
    };

    const particles: Particle[] = Array.from({ length: count }, () => spawnParticle(true));
    let shootingStar: ShootingStar | null = null;
    let lastTime = performance.now();
    let rafId = 0;

    const renderFrame = (now: number) => {
      if (!document.hidden) {
        const dt = Math.min(0.05, (now - lastTime) / 1000);
        lastTime = now;

        ctx.clearRect(0, 0, width, height);

        // Occasional shooting star in stars scene
        if (type === 'stars') {
          if (!shootingStar && Math.random() < dt * 0.14) {
            shootingStar = {
              x: Math.random() * width * 0.8 + width * 0.1,
              y: Math.random() * height * 0.35,
              vx: (320 + Math.random() * 200) * (Math.random() > 0.5 ? 1 : -1),
              vy: 140 + Math.random() * 110,
              life: 0,
              maxLife: 0.65,
            };
          }
          if (shootingStar) {
            shootingStar.x += shootingStar.vx * dt;
            shootingStar.y += shootingStar.vy * dt;
            shootingStar.life += dt;
            const progress = 1 - shootingStar.life / shootingStar.maxLife;
            if (progress <= 0) {
              shootingStar = null;
            } else {
              const tailX = shootingStar.x - shootingStar.vx * 0.14;
              const tailY = shootingStar.y - shootingStar.vy * 0.14;
              const grad = ctx.createLinearGradient(shootingStar.x, shootingStar.y, tailX, tailY);
              grad.addColorStop(0, `rgba(255,255,255,${(progress * baseOpacity).toFixed(3)})`);
              grad.addColorStop(1, 'rgba(255,255,255,0)');
              ctx.strokeStyle = grad;
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.moveTo(shootingStar.x, shootingStar.y);
              ctx.lineTo(tailX, tailY);
              ctx.stroke();
            }
          }
        }

        for (let i = 0; i < particles.length; i++) {
          const p = particles[i];
          p.phase += p.phaseSpeed * dt;
          p.rot += p.rotSpeed * dt;

          const swayOffset =
            type === 'rain' || type === 'stars'
              ? 0
              : Math.sin(p.phase) * 26 * swayMult;

          p.x += (p.vx + swayOffset) * dt;
          p.y += p.vy * dt;

          // Wrap around viewport
          const pad = p.size * 2.5 + 24;
          if (p.y > height + pad) {
            if (direction === 'down') {
              p.y = -pad;
              p.x = Math.random() * width;
            } else {
              p.y = -pad;
            }
          } else if (p.y < -pad) {
            if (direction === 'up') {
              p.y = height + pad;
              p.x = Math.random() * width;
            } else {
              p.y = height + pad;
            }
          }
          if (p.x > width + pad) p.x = -pad;
          if (p.x < -pad) p.x = width + pad;

          const pulse =
            type === 'fireflies' || type === 'stars' || type === 'embers'
              ? 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(p.phase * 1.4))
              : 1;
          ctx.globalAlpha = Math.max(0.05, Math.min(1, p.alpha * baseOpacity * pulse));

          if (type === 'rain' || shape === 'line') {
            ctx.strokeStyle = p.color;
            ctx.lineWidth = Math.max(1, p.size * 0.08);
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(p.x + p.vx * 0.035, p.y + p.vy * 0.035);
            ctx.stroke();
          } else if (type === 'bubbles') {
            ctx.strokeStyle = p.color;
            ctx.lineWidth = 1.25;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
            ctx.stroke();

            const grad = ctx.createRadialGradient(
              p.x - p.size * 0.3,
              p.y - p.size * 0.3,
              p.size * 0.1,
              p.x,
              p.y,
              p.size
            );
            grad.addColorStop(0, 'rgba(255,255,255,0.45)');
            grad.addColorStop(0.5, 'rgba(255,255,255,0.06)');
            grad.addColorStop(1, 'rgba(255,255,255,0.16)');
            ctx.fillStyle = grad;
            ctx.fill();
          } else if (type === 'fireflies' || type === 'embers' || shape === 'spark') {
            const glowR = p.size * (type === 'fireflies' ? 3.4 : 2.4);
            const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, glowR);
            grad.addColorStop(0, p.color);
            grad.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.arc(p.x, p.y, glowR, 0, Math.PI * 2);
            ctx.fill();
          } else if (shape === 'emoji' && p.emoji) {
            ctx.save();
            ctx.translate(p.x, p.y);
            ctx.rotate(p.rot * 0.35);
            ctx.font = `${Math.round(p.size * 1.4)}px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(p.emoji, 0, 0);
            ctx.restore();
          } else {
            ctx.save();
            ctx.translate(p.x, p.y);
            ctx.rotate(p.rot);
            // Subtle 3D flutter scaling for leaves & petals
            if (shape === 'leaf' || shape === 'petal') {
              const flutter = 0.52 + 0.48 * Math.abs(Math.cos(p.phase * 0.9));
              ctx.scale(flutter, 1);
            }
            if (shape === 'leaf') {
              drawLeaf(ctx, p.size, p.color);
            } else if (shape === 'petal') {
              drawPetal(ctx, p.size, p.color);
            } else if (shape === 'star') {
              drawStar(ctx, p.size, p.color);
            } else if (shape === 'diamond') {
              drawDiamond(ctx, p.size, p.color);
            } else {
              ctx.fillStyle = p.color;
              ctx.beginPath();
              ctx.arc(0, 0, p.size, 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.restore();
          }
        }
        ctx.globalAlpha = 1;
      }

      if (!reducedMotion) {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    rafId = window.requestAnimationFrame(renderFrame);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [sceneKey, accentColor]);

  if (!scene || scene.type === 'none') {
    return null;
  }

  return (
    <canvas
      ref={canvasRef}
      className="ambient-scene-canvas"
      aria-hidden="true"
    />
  );
};
