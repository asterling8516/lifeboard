import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Droplets,
  Gamepad2,
  Heart,
  Moon,
  Plus,
  Sparkles,
  Star,
  Sun,
  Trash2,
  Utensils,
  Zap,
} from 'lucide-react';
import { useDashboardContextBus } from '../state/contextBus';
import type {
  PetAccessory,
  PetBackdrop,
  PetBodyStyle,
  PetFoodItem,
  PetToyItem,
  PetWidgetConfig,
} from '../types/dashboard';
import type { WidgetComponentProps, WidgetSettingsProps } from './registry';

const BODY_STYLES: Array<{ id: PetBodyStyle; label: string }> = [
  { id: 'blob', label: 'Mochi Blob' },
  { id: 'cat', label: 'Kitty Cat' },
  { id: 'fox', label: 'Fluffy Fox' },
  { id: 'dragon', label: 'Mini Dragon' },
  { id: 'axolotl', label: 'Axolotl' },
  { id: 'owl', label: 'Chubby Owl' },
  { id: 'bunny', label: 'Bunny' },
  { id: 'frog', label: 'Happy Frog' },
  { id: 'mushroom', label: 'Mushroom Sprite' },
  { id: 'ghost', label: 'Cozy Ghost' },
  { id: 'robot', label: 'Retro Robot' },
  { id: 'alien', label: 'Star Alien' },
];

const ACCESSORIES: Array<{ id: PetAccessory; label: string }> = [
  { id: 'none', label: 'None' },
  { id: 'sprout', label: 'Leaf Sprout' },
  { id: 'crown', label: 'Royal Crown' },
  { id: 'wizard-hat', label: 'Wizard Hat' },
  { id: 'bow', label: 'Ribbon Bow' },
  { id: 'headphones', label: 'Headphones' },
  { id: 'halo', label: 'Glowing Halo' },
  { id: 'sunglasses', label: 'Sunglasses' },
  { id: 'scarf', label: 'Cozy Scarf' },
  { id: 'horns', label: 'Mini Horns' },
];

const BACKDROPS: Array<{ id: PetBackdrop; label: string }> = [
  { id: 'meadow', label: 'Sunny Meadow' },
  { id: 'starry-night', label: 'Starry Night' },
  { id: 'cozy-room', label: 'Cozy Room' },
  { id: 'pixel-forest', label: 'Twilight Forest' },
  { id: 'sakura', label: 'Sakura Garden' },
  { id: 'cyber-grid', label: 'Cyber Grid' },
  { id: 'ocean', label: 'Deep Ocean' },
];

function clampStat(v: number): number {
  return Math.max(0, Math.min(100, Math.round(v)));
}

function xpForNextLevel(level: number): number {
  return Math.max(40, level * 50);
}

function getAgeDays(bornAt?: string): number {
  if (!bornAt) return 1;
  const ms = Date.now() - new Date(bornAt).getTime();
  if (!Number.isFinite(ms) || ms < 0) return 1;
  return Math.max(1, Math.floor(ms / (24 * 60 * 60 * 1000)) + 1);
}

function getMoodInfo(cfg: PetWidgetConfig): {
  mood: 'sleeping' | 'hungry' | 'messy' | 'tired' | 'ecstatic' | 'happy' | 'chill';
  label: string;
} {
  if (cfg.isSleeping) return { mood: 'sleeping', label: 'Sleeping' };
  if (cfg.hunger <= 25) return { mood: 'hungry', label: 'Hungry' };
  if (cfg.poopCount > 0 || cfg.cleanliness <= 35) return { mood: 'messy', label: 'Needs Clean' };
  if (cfg.energy <= 22) return { mood: 'tired', label: 'Sleepy' };
  if (cfg.happiness >= 85 && cfg.hunger >= 65) return { mood: 'ecstatic', label: 'Ecstatic' };
  if (cfg.happiness >= 55) return { mood: 'happy', label: 'Happy' };
  return { mood: 'chill', label: 'Wants Play' };
}

interface FxParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  kind: 'heart' | 'sparkle' | 'zzz' | 'bubble' | 'emoji' | 'crumb';
  text?: string;
  color: string;
  size: number;
}

function drawBackdrop(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  backdrop: PetBackdrop,
  t: number,
  isSleeping: boolean
): void {
  const groundY = h * 0.78;

  if (backdrop === 'starry-night') {
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#090d24');
    sky.addColorStop(0.75, '#1e1b4b');
    sky.addColorStop(1, '#111827');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // Twinkling stars
    for (let i = 0; i < 28; i++) {
      const sx = ((i * 67 + 19) % 100) * (w / 100);
      const sy = ((i * 43 + 7) % 66) * (h / 100);
      const a = 0.35 + 0.65 * Math.abs(Math.sin(t * 1.6 + i));
      ctx.fillStyle = `rgba(255, 255, 235, ${a.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, (i % 3 === 0 ? 1.8 : 1.1), 0, Math.PI * 2);
      ctx.fill();
    }

    // Crescent moon
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(w * 0.82, h * 0.22, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0f1330';
    ctx.beginPath();
    ctx.arc(w * 0.82 + 5, h * 0.22 - 3, 12, 0, Math.PI * 2);
    ctx.fill();

    // Rolling night ground
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.ellipse(w * 0.5, h + 12, w * 0.72, h * 0.32, 0, Math.PI, 0);
    ctx.fill();
  } else if (backdrop === 'cozy-room') {
    const wall = ctx.createLinearGradient(0, 0, 0, groundY);
    wall.addColorStop(0, '#3b2f2f');
    wall.addColorStop(1, '#2a2122');
    ctx.fillStyle = wall;
    ctx.fillRect(0, 0, w, groundY);

    // Warm window
    const winW = Math.min(72, w * 0.28);
    const winH = h * 0.38;
    const winX = w * 0.12;
    const winY = h * 0.14;
    ctx.fillStyle = isSleeping ? '#1e293b' : '#7dd3fc';
    ctx.fillRect(winX, winY, winW, winH);
    ctx.strokeStyle = '#785a46';
    ctx.lineWidth = 4;
    ctx.strokeRect(winX, winY, winW, winH);
    ctx.beginPath();
    ctx.moveTo(winX + winW / 2, winY);
    ctx.lineTo(winX + winW / 2, winY + winH);
    ctx.moveTo(winX, winY + winH / 2);
    ctx.lineTo(winX + winW, winY + winH / 2);
    ctx.stroke();

    // Wood floor + rug
    ctx.fillStyle = '#5c4033';
    ctx.fillRect(0, groundY, w, h - groundY);
    ctx.fillStyle = 'rgba(217, 119, 6, 0.35)';
    ctx.beginPath();
    ctx.ellipse(w * 0.5, groundY + (h - groundY) * 0.45, w * 0.36, (h - groundY) * 0.38, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (backdrop === 'pixel-forest') {
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#06201b');
    sky.addColorStop(0.7, '#0f3d32');
    sky.addColorStop(1, '#052e16');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // Pine silhouettes
    ctx.fillStyle = '#064e3b';
    for (let i = 0; i < 6; i++) {
      const tx = (i * 0.2 + 0.05) * w;
      const th = 42 + (i % 3) * 14;
      ctx.beginPath();
      ctx.moveTo(tx, groundY - th);
      ctx.lineTo(tx - 18, groundY + 4);
      ctx.lineTo(tx + 18, groundY + 4);
      ctx.closePath();
      ctx.fill();
    }

    // Bobbing fireflies
    for (let i = 0; i < 8; i++) {
      const fx = ((i * 53 + 11) % 90 + 5) * (w / 100) + Math.sin(t + i) * 8;
      const fy = ((i * 31 + 18) % 58 + 10) * (h / 100) + Math.cos(t * 1.3 + i) * 5;
      const a = 0.3 + 0.7 * Math.abs(Math.sin(t * 2 + i * 1.7));
      ctx.fillStyle = `rgba(253, 224, 71, ${a.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(fx, fy, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#14532d';
    ctx.fillRect(0, groundY, w, h - groundY);
  } else if (backdrop === 'sakura') {
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#4c1d3d');
    sky.addColorStop(0.65, '#9d174d');
    sky.addColorStop(1, '#fbcfe8');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // Drifting sakura petals
    for (let i = 0; i < 14; i++) {
      const px = ((i * 37 + t * 18) % (w + 20)) - 10;
      const py = ((i * 29 + t * 22) % (h * 0.85));
      ctx.fillStyle = 'rgba(252, 231, 243, 0.75)';
      ctx.beginPath();
      ctx.ellipse(px, py, 3.5, 2, t + i, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#831843';
    ctx.beginPath();
    ctx.ellipse(w * 0.5, h + 14, w * 0.75, h * 0.34, 0, Math.PI, 0);
    ctx.fill();
  } else if (backdrop === 'cyber-grid') {
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#090418');
    sky.addColorStop(0.68, '#2e1065');
    sky.addColorStop(1, '#0f172a');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // Synth sun
    const sunGrad = ctx.createLinearGradient(0, h * 0.16, 0, groundY);
    sunGrad.addColorStop(0, '#fde047');
    sunGrad.addColorStop(1, '#ec4899');
    ctx.fillStyle = sunGrad;
    ctx.beginPath();
    ctx.arc(w * 0.5, groundY - 6, Math.min(34, h * 0.24), Math.PI, 0);
    ctx.fill();

    // Neon floor grid
    ctx.fillStyle = '#0f0724';
    ctx.fillRect(0, groundY, w, h - groundY);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
    ctx.lineWidth = 1;
    for (let y = groundY; y < h; y += 9) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    for (let i = -5; i <= 5; i++) {
      ctx.beginPath();
      ctx.moveTo(w * 0.5 + i * 22, groundY);
      ctx.lineTo(w * 0.5 + i * 56, h);
      ctx.stroke();
    }
  } else if (backdrop === 'ocean') {
    const sea = ctx.createLinearGradient(0, 0, 0, h);
    sea.addColorStop(0, '#0c4a6e');
    sea.addColorStop(0.7, '#0369a1');
    sea.addColorStop(1, '#082f49');
    ctx.fillStyle = sea;
    ctx.fillRect(0, 0, w, h);

    // Rising bubbles
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.5)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 12; i++) {
      const bx = ((i * 47 + 15) % 92 + 4) * (w / 100) + Math.sin(t + i) * 4;
      const by = h - (((i * 33 + t * 24) % h));
      ctx.beginPath();
      ctx.arc(bx, by, 2 + (i % 3) * 1.4, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.fillStyle = '#a16207';
    ctx.beginPath();
    ctx.ellipse(w * 0.5, h + 14, w * 0.72, h * 0.3, 0, Math.PI, 0);
    ctx.fill();
  } else {
    // Sunny Meadow (default)
    const sky = ctx.createLinearGradient(0, 0, 0, groundY);
    sky.addColorStop(0, isSleeping ? '#1e293b' : '#38bdf8');
    sky.addColorStop(1, isSleeping ? '#334155' : '#bae6fd');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // Drifting clouds
    ctx.fillStyle = isSleeping ? 'rgba(148,163,184,0.22)' : 'rgba(255,255,255,0.72)';
    for (let i = 0; i < 3; i++) {
      const cx = ((i * 110 + t * (9 + i * 3)) % (w + 80)) - 40;
      const cy = 22 + i * 16;
      ctx.beginPath();
      ctx.arc(cx, cy, 11, 0, Math.PI * 2);
      ctx.arc(cx + 10, cy - 3, 13, 0, Math.PI * 2);
      ctx.arc(cx + 22, cy, 10, 0, Math.PI * 2);
      ctx.fill();
    }

    // Hills
    ctx.fillStyle = isSleeping ? '#14532d' : '#22c55e';
    ctx.beginPath();
    ctx.ellipse(w * 0.25, groundY + 12, w * 0.45, 28, 0, Math.PI, 0);
    ctx.ellipse(w * 0.78, groundY + 14, w * 0.45, 32, 0, Math.PI, 0);
    ctx.fill();

    ctx.fillStyle = isSleeping ? '#166534' : '#16a34a';
    ctx.fillRect(0, groundY, w, h - groundY);
  }

  // Soft sleep dim overlay
  if (isSleeping) {
    ctx.fillStyle = 'rgba(7, 10, 26, 0.34)';
    ctx.fillRect(0, 0, w, h);
  }
}

function drawAccessory(
  ctx: CanvasRenderingContext2D,
  accessory: PetAccessory,
  r: number,
  t: number
): void {
  if (accessory === 'none') return;

  if (accessory === 'crown') {
    ctx.fillStyle = '#facc15';
    ctx.strokeStyle = '#a16207';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-r * 0.46, -r * 0.85);
    ctx.lineTo(-r * 0.52, -r * 1.32);
    ctx.lineTo(-r * 0.2, -r * 1.08);
    ctx.lineTo(0, -r * 1.42);
    ctx.lineTo(r * 0.2, -r * 1.08);
    ctx.lineTo(r * 0.52, -r * 1.32);
    ctx.lineTo(r * 0.46, -r * 0.85);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f43f5e';
    ctx.beginPath();
    ctx.arc(0, -r * 1.02, 2.6, 0, Math.PI * 2);
    ctx.fill();
  } else if (accessory === 'wizard-hat') {
    ctx.fillStyle = '#4c1d95';
    ctx.beginPath();
    ctx.ellipse(0, -r * 0.88, r * 0.85, r * 0.22, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-r * 0.56, -r * 0.88);
    ctx.quadraticCurveTo(r * 0.1, -r * 1.65, r * 0.35, -r * 1.9);
    ctx.lineTo(r * 0.52, -r * 0.88);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#facc15';
    ctx.fillRect(-r * 0.48, -r * 1.04, r * 0.96, r * 0.14);
  } else if (accessory === 'bow') {
    ctx.fillStyle = '#f43f5e';
    const bx = r * 0.42;
    const by = -r * 0.88;
    ctx.beginPath();
    ctx.ellipse(bx - 7, by, 7, 4.5, -0.35, 0, Math.PI * 2);
    ctx.ellipse(bx + 7, by, 7, 4.5, 0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fda4af';
    ctx.beginPath();
    ctx.arc(bx, by, 3, 0, Math.PI * 2);
    ctx.fill();
  } else if (accessory === 'headphones') {
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, -r * 0.15, r * 1.04, Math.PI * 1.08, -Math.PI * 0.08);
    ctx.stroke();
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.ellipse(-r * 1.02, -r * 0.12, 5.5, 9.5, 0, 0, Math.PI * 2);
    ctx.ellipse(r * 1.02, -r * 0.12, 5.5, 9.5, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (accessory === 'halo') {
    const hover = Math.sin(t * 3.5) * 2.5;
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 3;
    ctx.shadowColor = '#facc15';
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.ellipse(0, -r * 1.32 + hover, r * 0.56, r * 0.16, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.shadowBlur = 0;
  } else if (accessory === 'sunglasses') {
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(-r * 0.62, -r * 0.3, r * 0.52, r * 0.3, 4);
    ctx.roundRect(r * 0.1, -r * 0.3, r * 0.52, r * 0.3, 4);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-r * 0.1, -r * 0.17);
    ctx.lineTo(r * 0.1, -r * 0.17);
    ctx.stroke();
  } else if (accessory === 'scarf') {
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.roundRect(-r * 0.78, r * 0.36, r * 1.56, r * 0.28, 6);
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(r * 0.25, r * 0.54, r * 0.28, r * 0.45, 5);
    ctx.fill();
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(r * 0.25, r * 0.82, r * 0.28, 3);
  } else if (accessory === 'sprout') {
    const sway = Math.sin(t * 3) * 0.18;
    ctx.save();
    ctx.translate(0, -r * 0.92);
    ctx.rotate(sway);
    ctx.strokeStyle = '#15803d';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(0, 2);
    ctx.lineTo(0, -10);
    ctx.stroke();
    ctx.fillStyle = '#4ade80';
    ctx.beginPath();
    ctx.ellipse(-6, -10, 6.5, 3.6, -0.4, 0, Math.PI * 2);
    ctx.ellipse(6, -10, 6.5, 3.6, 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else if (accessory === 'horns') {
    ctx.fillStyle = '#f43f5e';
    ctx.beginPath();
    ctx.moveTo(-r * 0.48, -r * 0.82);
    ctx.quadraticCurveTo(-r * 0.72, -r * 1.32, -r * 0.35, -r * 1.36);
    ctx.quadraticCurveTo(-r * 0.32, -r * 1.05, -r * 0.22, -r * 0.86);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(r * 0.48, -r * 0.82);
    ctx.quadraticCurveTo(r * 0.72, -r * 1.32, r * 0.35, -r * 1.36);
    ctx.quadraticCurveTo(r * 0.32, -r * 1.05, r * 0.22, -r * 0.86);
    ctx.fill();
  }
}

function drawPetCharacter(
  ctx: CanvasRenderingContext2D,
  cfg: PetWidgetConfig,
  t: number,
  mood: string,
  blink: boolean,
  facing: number
): void {
  const r = 24;
  const primary = cfg.primaryColor || '#818cf8';
  const secondary = cfg.secondaryColor || '#e0e7ff';
  const eyeColor = cfg.eyeColor || '#1e1b4b';
  const style = cfg.bodyStyle || 'blob';

  ctx.save();
  ctx.scale(facing, 1);

  // Back elements (tails, wings, ears, gill frills)
  if (style === 'cat' || style === 'fox') {
    const wag = Math.sin(t * 4.5) * 0.28;
    ctx.save();
    ctx.translate(-r * 0.78, r * 0.38);
    ctx.rotate(-0.4 + wag);
    ctx.strokeStyle = primary;
    ctx.lineWidth = style === 'fox' ? 10 : 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(-12, -10, -8, -22);
    ctx.stroke();
    if (style === 'fox') {
      ctx.fillStyle = secondary;
      ctx.beginPath();
      ctx.arc(-8, -22, 5.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  } else if (style === 'dragon') {
    const flap = Math.sin(t * 7) * 0.28;
    ctx.fillStyle = secondary;
    ctx.save();
    ctx.translate(-r * 0.72, -r * 0.15);
    ctx.rotate(-0.3 + flap);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-18, -14);
    ctx.lineTo(-12, 6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.translate(r * 0.72, -r * 0.15);
    ctx.rotate(0.3 - flap);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(18, -14);
    ctx.lineTo(12, 6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  } else if (style === 'axolotl') {
    const flutter = Math.sin(t * 4) * 0.12;
    ctx.strokeStyle = secondary;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    for (const side of [-1, 1]) {
      for (const ang of [-0.45, 0, 0.45]) {
        ctx.save();
        ctx.translate(side * r * 0.85, -r * 0.15);
        ctx.rotate(ang + side * flutter);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(side * 12, 0);
        ctx.stroke();
        ctx.restore();
      }
    }
  } else if (style === 'bunny') {
    const earBob = Math.sin(t * 3.5) * 0.1;
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(side * r * 0.36, -r * 0.85);
      ctx.rotate(side * (0.14 + earBob));
      ctx.fillStyle = primary;
      ctx.beginPath();
      ctx.ellipse(0, -13, 6.5, 16, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = secondary;
      ctx.beginPath();
      ctx.ellipse(0, -12, 3.2, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  } else if (style === 'alien') {
    for (const side of [-1, 1]) {
      const sway = Math.sin(t * 4 + side) * 3;
      ctx.strokeStyle = primary;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(side * r * 0.36, -r * 0.85);
      ctx.lineTo(side * r * 0.56 + sway, -r * 1.42);
      ctx.stroke();
      ctx.fillStyle = secondary;
      ctx.beginPath();
      ctx.arc(side * r * 0.56 + sway, -r * 1.45, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (style === 'robot') {
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.9);
    ctx.lineTo(0, -r * 1.38);
    ctx.stroke();
    ctx.fillStyle = Math.sin(t * 5) > 0 ? '#38bdf8' : secondary;
    ctx.beginPath();
    ctx.arc(0, -r * 1.44, 4.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Ears for cat, fox, dragon, owl
  if (style === 'cat' || style === 'fox' || style === 'dragon' || style === 'owl') {
    const earH = style === 'fox' ? r * 1.48 : r * 1.3;
    for (const side of [-1, 1]) {
      ctx.fillStyle = primary;
      ctx.beginPath();
      ctx.moveTo(side * r * 0.22, -r * 0.82);
      ctx.lineTo(side * r * 0.78, -earH);
      ctx.lineTo(side * r * 0.82, -r * 0.36);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = secondary;
      ctx.beginPath();
      ctx.moveTo(side * r * 0.34, -r * 0.76);
      ctx.lineTo(side * r * 0.68, -earH * 0.88);
      ctx.lineTo(side * r * 0.72, -r * 0.45);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Main body silhouette
  ctx.fillStyle = primary;
  if (style === 'ghost') {
    ctx.beginPath();
    ctx.arc(0, -4, r, Math.PI, 0);
    ctx.lineTo(r, r * 0.78);
    for (let i = 3; i >= -3; i--) {
      const wx = (i / 3) * r;
      const wy = r * 0.78 + (i % 2 === 0 ? 5 : -3) * Math.sin(t * 5 + i);
      ctx.lineTo(wx, wy);
    }
    ctx.closePath();
    ctx.fill();
  } else if (style === 'robot') {
    ctx.beginPath();
    ctx.roundRect(-r * 0.96, -r * 0.92, r * 1.92, r * 1.76, 11);
    ctx.fill();
    // Visor screen
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.roundRect(-r * 0.72, -r * 0.48, r * 1.44, r * 0.68, 7);
    ctx.fill();
  } else if (style === 'mushroom') {
    // Plump stalk body
    ctx.fillStyle = secondary;
    ctx.beginPath();
    ctx.roundRect(-r * 0.66, -r * 0.25, r * 1.32, r * 1.08, 13);
    ctx.fill();
    // Mushroom cap
    ctx.fillStyle = primary;
    ctx.beginPath();
    ctx.ellipse(0, -r * 0.35, r * 1.18, r * 0.76, 0, Math.PI, 0);
    ctx.quadraticCurveTo(0, -r * 0.14, -r * 1.18, -r * 0.35);
    ctx.fill();
    // Cap spots
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath();
    ctx.arc(-r * 0.55, -r * 0.68, 4.5, 0, Math.PI * 2);
    ctx.arc(r * 0.42, -r * 0.74, 5.2, 0, Math.PI * 2);
    ctx.arc(0, -r * 0.9, 3.6, 0, Math.PI * 2);
    ctx.fill();
  } else if (style === 'frog') {
    // Perched frog eyes
    for (const side of [-1, 1]) {
      ctx.fillStyle = primary;
      ctx.beginPath();
      ctx.arc(side * r * 0.48, -r * 0.78, 9.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = primary;
    ctx.beginPath();
    ctx.ellipse(0, 2, r * 1.08, r * 0.88, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Cute plump tamagotchi body
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.02, r * 0.92, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Belly patch & glossy highlight
  if (style !== 'robot' && style !== 'mushroom' && style !== 'ghost') {
    ctx.fillStyle = secondary;
    ctx.globalAlpha = 0.65;
    ctx.beginPath();
    ctx.ellipse(0, r * 0.36, r * 0.58, r * 0.38, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  if (style === 'blob') {
    ctx.fillStyle = 'rgba(255,255,255,0.34)';
    ctx.beginPath();
    ctx.ellipse(-r * 0.35, -r * 0.44, 6.5, 3.8, -0.45, 0, Math.PI * 2);
    ctx.fill();
  }

  // Little feet (except ghost)
  if (style !== 'ghost') {
    const step = Math.sin(t * 7) * 2.2;
    ctx.fillStyle = primary;
    ctx.beginPath();
    ctx.ellipse(-r * 0.42, r * 0.84 + step, 6, 4.2, 0, 0, Math.PI * 2);
    ctx.ellipse(r * 0.42, r * 0.84 - step, 6, 4.2, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Eyes & Face
  const eyeY = style === 'frog' ? -r * 0.78 : style === 'mushroom' ? r * 0.14 : -r * 0.14;
  const eyeX = style === 'frog' ? r * 0.48 : r * 0.36;
  const effectiveEyeColor = style === 'robot' ? '#38bdf8' : eyeColor;

  if (cfg.isSleeping || blink) {
    ctx.strokeStyle = effectiveEyeColor;
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(side * eyeX, eyeY + 1, 4.2, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();
    }
  } else if (mood === 'ecstatic') {
    ctx.strokeStyle = effectiveEyeColor;
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(side * eyeX, eyeY + 2, 4.4, 1.15 * Math.PI, 1.85 * Math.PI);
      ctx.stroke();
    }
  } else {
    for (const side of [-1, 1]) {
      if (style === 'frog') {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(side * eyeX, eyeY, 6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = effectiveEyeColor;
      ctx.beginPath();
      ctx.arc(side * eyeX, eyeY, 3.8, 0, Math.PI * 2);
      ctx.fill();
      // Eye sparkle
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(side * eyeX + 1.3, eyeY - 1.3, 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Blush cheeks
  if (style !== 'robot') {
    ctx.fillStyle = 'rgba(244, 114, 182, 0.42)';
    ctx.beginPath();
    ctx.ellipse(-r * 0.6, eyeY + 7, 4.8, 2.8, 0, 0, Math.PI * 2);
    ctx.ellipse(r * 0.6, eyeY + 7, 4.8, 2.8, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Mouth / beak
  const mouthY = style === 'mushroom' ? r * 0.34 : style === 'frog' ? -r * 0.1 : r * 0.12;
  if (style === 'owl') {
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.moveTo(0, mouthY - 4);
    ctx.lineTo(4.5, mouthY + 2);
    ctx.lineTo(0, mouthY + 6);
    ctx.lineTo(-4.5, mouthY + 2);
    ctx.closePath();
    ctx.fill();
  } else if (style !== 'robot') {
    ctx.strokeStyle = effectiveEyeColor;
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (mood === 'hungry' || mood === 'messy') {
      ctx.arc(0, mouthY + 5, 4, 1.15 * Math.PI, 1.85 * Math.PI);
    } else if (mood === 'sleeping') {
      ctx.arc(0, mouthY + 2, 2.4, 0, Math.PI * 2);
    } else {
      ctx.arc(0, mouthY, 4.5, 0.15 * Math.PI, 0.85 * Math.PI);
    }
    ctx.stroke();
  }

  // Accessory on top
  drawAccessory(ctx, cfg.accessory || 'none', r, t);

  ctx.restore();
}

export const PetWidget: React.FC<WidgetComponentProps<PetWidgetConfig>> = ({
  widget,
  config,
  onUpdateConfig,
  userName,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cfgRef = useRef(config);
  cfgRef.current = config;

  const [tray, setTray] = useState<'none' | 'food' | 'toy'>('none');
  const [speech, setSpeech] = useState<string>('');
  const speechTimerRef = useRef<number | null>(null);

  // Imperative animation runtime state
  const animRef = useRef({
    petX: 0.5, // normalized 0.18..0.82
    targetX: 0.65,
    facing: 1,
    hopVel: 0,
    hopOffset: 0,
    elapsed: 0,
    nextWanderAt: 0.6,
    nextBlinkAt: 2.2,
    blinkUntil: 0,
    fx: [] as FxParticle[],
    width: 300,
    height: 150,
  });

  const { publishSnapshot, removeSnapshot, subscribeActivity } = useDashboardContextBus();
  const lastFeedReactionAtRef = useRef<number>(0);

  const say = (text: string, durationMs = 4200) => {
    setSpeech(text);
    if (speechTimerRef.current) window.clearTimeout(speechTimerRef.current);
    speechTimerRef.current = window.setTimeout(() => setSpeech(''), durationMs);
  };

  const spawnFx = (
    kind: FxParticle['kind'],
    count: number,
    options?: { text?: string; color?: string; size?: number }
  ) => {
    const a = animRef.current;
    const cx = a.petX * a.width;
    const cy = a.height * 0.62;
    for (let i = 0; i < count; i++) {
      a.fx.push({
        x: cx + (Math.random() - 0.5) * 42,
        y: cy - 12 + (Math.random() - 0.5) * 18,
        vx: (Math.random() - 0.5) * 58,
        vy: -(38 + Math.random() * 52),
        life: 0,
        maxLife: 1.0 + Math.random() * 0.6,
        kind,
        text: options?.text,
        color: options?.color ?? '#f472b6',
        size: options?.size ?? 14,
      });
    }
  };

  const bouncePet = (power = 155) => {
    animRef.current.hopVel = -power;
  };

  // React to AI-triggered pet messages/interactions
  const lastAiActionSeenRef = useRef<string | undefined>(config.lastAiActionAt);
  useEffect(() => {
    if (config.lastAiActionAt && config.lastAiActionAt !== lastAiActionSeenRef.current) {
      lastAiActionSeenRef.current = config.lastAiActionAt;
      if (config.lastAiMessage) {
        say(config.lastAiMessage, 5200);
      }
      bouncePet(175);
      spawnFx('sparkle', 8, { color: '#fde047', size: 12 });
    }
  }, [config.lastAiActionAt, config.lastAiMessage]);

  // React to live dashboard events (tasks, dice rolls, feed/widget updates, theme redesigns)
  useEffect(() => {
    return subscribeActivity((ev) => {
      const c = cfgRef.current;

      const addReward = (joyDelta: number, xpDelta: number) => {
        if (joyDelta === 0 && xpDelta === 0) return;
        let level = c.level || 1;
        let xp = (c.xp || 0) + xpDelta;
        while (xp >= xpForNextLevel(level)) {
          xp -= xpForNextLevel(level);
          level += 1;
        }
        onUpdateConfig({
          happiness: clampStat(c.happiness + joyDelta),
          level,
          xp,
          lastTickAt: new Date().toISOString(),
        });
      };

      if (ev.kind === 'task-completed') {
        bouncePet(215);
        spawnFx('heart', 5, { color: '#f472b6', size: 15 });
        spawnFx('sparkle', 8, { color: '#fde047', size: 13 });
        addReward(5, 10);
        const label = ev.title ? `"${ev.title.slice(0, 28)}"` : 'a task';
        say(`Woohoo!! Crushed ${label}!! ✨`, 4500);
      } else if (ev.kind === 'task-added') {
        if (!c.isSleeping) bouncePet(140);
        spawnFx('sparkle', 4, { color: '#38bdf8', size: 11 });
        addReward(1, 2);
        const label = ev.title ? `"${ev.title.slice(0, 26)}"` : 'a new task';
        say(`New quest: ${label}! 📝`, 3600);
      } else if (ev.kind === 'dice-roll') {
        const total = ev.meta?.total ?? 0;
        const formula = ev.meta?.formula || 'dice';
        if (ev.meta?.isNat20) {
          bouncePet(245);
          spawnFx('emoji', 4, { text: '🎲', size: 18 });
          spawnFx('heart', 6, { color: '#facc15', size: 15 });
          spawnFx('sparkle', 10, { color: '#fde047', size: 13 });
          addReward(8, 12);
          say(`CRITICAL NAT 20!! LEGENDARY!! 🎲✨`, 5200);
        } else if (ev.meta?.isNat1) {
          bouncePet(90);
          spawnFx('emoji', 2, { text: '🎲', size: 16 });
          spawnFx('bubble', 4, { color: '#93c5fd', size: 11 });
          say(`Oof... Nat 1 on ${formula}! Next roll! 🎲`, 4200);
        } else {
          bouncePet(170);
          spawnFx('emoji', 3, { text: '🎲', size: 17 });
          spawnFx('sparkle', 4, { color: '#a855f7', size: 11 });
          addReward(2, 3);
          say(`Rolled ${total} on ${formula}! 🎲`, 3800);
        }
      } else if (ev.kind === 'theme-changed') {
        bouncePet(175);
        spawnFx('sparkle', 9, { color: '#c084fc', size: 12 });
        say(`Whoa!! Love the fresh new look! ✨`, 4200);
      } else if (ev.kind === 'widget-update') {
        const now = Date.now();
        if (now - lastFeedReactionAtRef.current < 24000) return;
        if (c.isSleeping && !ev.meta?.hasErrors) return;
        lastFeedReactionAtRef.current = now;

        const wt = ev.widgetType || '';
        const name = ev.title || wt || 'a widget';
        if (ev.meta?.hasErrors) {
          bouncePet(145);
          spawnFx('sparkle', 5, { color: '#fb7185', size: 12 });
          say(`Heads up! Check ${name} ⚠️`, 4500);
        } else if (wt === 'rss') {
          bouncePet(130);
          spawnFx('sparkle', 4, { color: '#f59e0b', size: 11 });
          say(`Fresh articles in ${name}! 📰`, 3800);
        } else if (wt === 'github') {
          bouncePet(130);
          spawnFx('sparkle', 4, { color: '#38bdf8', size: 11 });
          say(`New GitHub activity! 💻`, 3800);
        } else if (wt === 'n8n') {
          bouncePet(130);
          spawnFx('sparkle', 4, { color: '#10b981', size: 11 });
          say(`n8n workflows just ran! ⚡`, 3800);
        } else if (wt === 'obsidian') {
          bouncePet(125);
          spawnFx('sparkle', 4, { color: '#a855f7', size: 11 });
          say(`Obsidian vault updated! 📝`, 3800);
        } else if (wt === 'audiobookshelf') {
          bouncePet(120);
          spawnFx('sparkle', 4, { color: '#f472b6', size: 11 });
          say(`Listening progress synced! 🎧`, 3600);
        } else {
          bouncePet(120);
          spawnFx('sparkle', 3, { color: '#38bdf8', size: 10 });
          say(`${name} just updated! ✨`, 3400);
        }
      }
    });
  }, [subscribeActivity, onUpdateConfig]);

  // Real-time Tamagotchi stat decay & sleep recovery (every 60s + catch-up on mount)
  useEffect(() => {
    const applyElapsedDecay = () => {
      const c = cfgRef.current;
      const nowMs = Date.now();
      const lastMs = c.lastTickAt ? new Date(c.lastTickAt).getTime() : nowMs;
      const elapsedMin = Math.min(360, Math.max(0, (nowMs - lastMs) / 60000));
      if (elapsedMin < 1.5) return;

      const hungerLoss = elapsedMin * (c.isSleeping ? 0.14 : 0.28);
      const happinessLoss = elapsedMin * (c.isSleeping ? 0.06 : 0.22);
      const energyDelta = c.isSleeping ? elapsedMin * 0.9 : -elapsedMin * 0.18;
      const cleanLoss = elapsedMin * 0.12;

      const nextEnergy = clampStat(c.energy + energyDelta);
      const nextClean = clampStat(c.cleanliness - cleanLoss);
      let nextPoop = c.poopCount || 0;
      if (elapsedMin >= 45 && nextPoop < 3 && Math.random() < 0.35) {
        nextPoop += 1;
      }

      onUpdateConfig({
        hunger: clampStat(c.hunger - hungerLoss),
        happiness: clampStat(c.happiness - happinessLoss),
        energy: nextEnergy,
        cleanliness: nextClean,
        poopCount: nextPoop,
        isSleeping: c.isSleeping && nextEnergy >= 99 ? false : c.isSleeping,
        lastTickAt: new Date(nowMs).toISOString(),
      });
    };

    applyElapsedDecay();
    const timer = window.setInterval(applyElapsedDecay, 60000);
    return () => window.clearInterval(timer);
  }, [onUpdateConfig]);

  // Publish live pet snapshot to Lifeboard AI context bus
  useEffect(() => {
    const moodInfo = getMoodInfo(config);
    const foodsList = (config.foods ?? [])
      .map((f) => `${f.emoji} ${f.name}${f.favorite ? ' (favorite)' : ''}`)
      .join(', ');
    const toysList = (config.toys ?? []).map((t) => `${t.emoji} ${t.name}`).join(', ');

    publishSnapshot({
      widgetId: widget.id,
      widgetType: 'pet',
      title: widget.title,
      updatedAt: new Date().toLocaleTimeString(),
      summary: [
        `Virtual Pet "${config.name}" (${config.speciesLabel}, body=${config.bodyStyle}, accessory=${config.accessory}, backdrop=${config.backdrop}, Lv.${config.level})`,
        `Mood: ${moodInfo.label} | Hunger: ${config.hunger}/100 | Happiness: ${config.happiness}/100 | Energy: ${config.energy}/100 | Cleanliness: ${config.cleanliness}/100${config.poopCount > 0 ? ` | Messes to clean: ${config.poopCount}` : ''}`,
        `Personality: ${config.personality}`,
        `Foods menu: ${foodsList || 'None'}`,
        `Toys box: ${toysList || 'None'}`,
      ].join('\n'),
    });
  }, [
    config.name,
    config.speciesLabel,
    config.bodyStyle,
    config.accessory,
    config.backdrop,
    config.level,
    config.hunger,
    config.happiness,
    config.energy,
    config.cleanliness,
    config.isSleeping,
    config.poopCount,
    config.personality,
    config.foods,
    config.toys,
    publishSnapshot,
    widget.id,
    widget.title,
  ]);

  useEffect(() => {
    return () => {
      removeSnapshot(widget.id);
      if (speechTimerRef.current) window.clearTimeout(speechTimerRef.current);
    };
  }, [removeSnapshot, widget.id]);

  // 60fps 2D Canvas animation loop (always runs smoothly even when OS reduces chrome animations)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const motionScale = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0.65 : 1;
    let rafId = 0;
    let lastNow = performance.now();
    let elapsed = 0;

    const syncSize = () => {
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(180, Math.floor(rect.width));
      const h = Math.max(110, Math.floor(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      animRef.current.width = w;
      animRef.current.height = h;
      return { w, h };
    };

    const draw = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000)) * motionScale;
      lastNow = now;
      if (!document.hidden) {
        elapsed += dt;
        animRef.current.elapsed = elapsed;
        const { w, h } = syncSize();
        const c = cfgRef.current;
        const a = animRef.current;
        const moodInfo = getMoodInfo(c);

        // Autonomous wandering & occasional happy hops when awake
        if (!c.isSleeping) {
          if (elapsed >= a.nextWanderAt) {
            a.targetX = 0.16 + Math.random() * 0.68;
            a.nextWanderAt = elapsed + 2.0 + Math.random() * 3.0;
            if (c.happiness >= 65 && a.hopOffset === 0 && Math.random() < 0.35) {
              a.hopVel = -115;
            }
          }
          const dx = a.targetX - a.petX;
          if (Math.abs(dx) > 0.008) {
            const step = Math.sign(dx) * Math.min(Math.abs(dx), dt * 0.2);
            a.petX += step;
            a.facing = dx >= 0 ? 1 : -1;
          }
        }

        // Hop physics
        if (a.hopOffset < 0 || a.hopVel !== 0) {
          a.hopOffset += a.hopVel * dt;
          a.hopVel += 520 * dt;
          if (a.hopOffset >= 0) {
            a.hopOffset = 0;
            a.hopVel = 0;
          }
        }

        // Blinking
        if (elapsed >= a.nextBlinkAt) {
          a.blinkUntil = elapsed + 0.14;
          a.nextBlinkAt = elapsed + 2.6 + Math.random() * 3.4;
        }
        const isBlinking = elapsed < a.blinkUntil;

        // Ambient Zzz while sleeping
        if (c.isSleeping && Math.random() < dt * 1.1) {
          a.fx.push({
            x: a.petX * w + 14,
            y: h * 0.52,
            vx: 10 + Math.random() * 8,
            vy: -22 - Math.random() * 12,
            life: 0,
            maxLife: 1.6,
            kind: 'zzz',
            text: 'z',
            color: '#e0e7ff',
            size: 12,
          });
        }

        // Draw habitat backdrop
        drawBackdrop(ctx, w, h, c.backdrop || 'meadow', elapsed, c.isSleeping);

        const groundY = h * 0.78;
        const petPx = a.petX * w;
        const isWalking = !c.isSleeping && Math.abs(a.targetX - a.petX) > 0.015;
        const walkBob = isWalking ? Math.abs(Math.sin(elapsed * 8)) * -5 : 0;
        const ghostHover = c.bodyStyle === 'ghost' ? Math.sin(elapsed * 3) * 5 - 5 : 0;
        const petPy = groundY - 19 + a.hopOffset + walkBob + ghostHover;

        // Draw any messes on the ground
        for (let m = 0; m < Math.min(3, c.poopCount || 0); m++) {
          const mx = w * (0.14 + m * 0.09);
          const my = groundY + 2;
          ctx.fillStyle = '#78350f';
          ctx.beginPath();
          ctx.ellipse(mx, my, 8, 4.5, 0, 0, Math.PI * 2);
          ctx.ellipse(mx, my - 4, 6, 3.6, 0, 0, Math.PI * 2);
          ctx.ellipse(mx, my - 7.5, 3.4, 2.6, 0, 0, Math.PI * 2);
          ctx.fill();
        }

        // Ground shadow
        const shadowScale = Math.max(0.55, 1 + a.hopOffset / 90);
        ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
        ctx.beginPath();
        ctx.ellipse(petPx, groundY + 3, 22 * shadowScale, 6 * shadowScale, 0, 0, Math.PI * 2);
        ctx.fill();

        // Squash & stretch breathing
        const breath = c.isSleeping
          ? Math.sin(elapsed * 2) * 0.045
          : Math.sin(elapsed * 3.8) * 0.035;
        ctx.save();
        ctx.translate(petPx, petPy);
        ctx.scale(1 + breath, 1 - breath);
        drawPetCharacter(ctx, c, elapsed, moodInfo.mood, isBlinking, a.facing);
        ctx.restore();

        // Draw FX particles
        for (let i = a.fx.length - 1; i >= 0; i--) {
          const p = a.fx[i];
          p.life += dt;
          if (p.life >= p.maxLife) {
            a.fx.splice(i, 1);
            continue;
          }
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          if (p.kind === 'crumb') p.vy += 180 * dt;
          const alpha = 1 - p.life / p.maxLife;
          ctx.globalAlpha = Math.max(0, alpha);

          if (p.kind === 'heart') {
            ctx.fillStyle = p.color;
            ctx.font = `${Math.round(p.size)}px sans-serif`;
            ctx.fillText('♥', p.x, p.y);
          } else if (p.kind === 'emoji' && p.text) {
            ctx.font = `${Math.round(p.size)}px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif`;
            ctx.fillText(p.text, p.x, p.y);
          } else if (p.kind === 'zzz') {
            ctx.fillStyle = p.color;
            ctx.font = `700 ${Math.round(p.size + p.life * 4)}px sans-serif`;
            ctx.fillText('Z', p.x, p.y);
          } else if (p.kind === 'bubble') {
            ctx.strokeStyle = p.color;
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size * 0.45, 0, Math.PI * 2);
            ctx.stroke();
          } else {
            ctx.fillStyle = p.color;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size * 0.28, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.globalAlpha = 1;
      }

      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  const grantXp = (amount: number): { level: number; xp: number; leveledUp: boolean } => {
    let level = config.level || 1;
    let xp = (config.xp || 0) + amount;
    let leveledUp = false;
    while (xp >= xpForNextLevel(level)) {
      xp -= xpForNextLevel(level);
      level += 1;
      leveledUp = true;
    }
    return { level, xp, leveledUp };
  };

  const handlePetBoop = (e: React.MouseEvent<HTMLDivElement>) => {
    // Move pet smoothly toward where the user clicked inside the habitat
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width > 0 && !config.isSleeping) {
      const relX = Math.max(0.16, Math.min(0.84, (e.clientX - rect.left) / rect.width));
      animRef.current.targetX = relX;
      animRef.current.nextWanderAt = animRef.current.elapsed + 3.5;
    }

    if (config.isSleeping) {
      say(`Shhh... ${config.name} is dreaming!`, 2800);
      spawnFx('zzz', 2, { color: '#c7d2fe', size: 12 });
      return;
    }
    const { level, xp, leveledUp } = grantXp(6);
    onUpdateConfig({
      happiness: clampStat(config.happiness + 8),
      level,
      xp,
      lastTickAt: new Date().toISOString(),
    });
    bouncePet(165);
    spawnFx('heart', leveledUp ? 9 : 4, { color: '#f472b6', size: 15 });
    const phrases =
      config.customPhrases && config.customPhrases.length > 0
        ? config.customPhrases
        : ['*happy wiggle*', `Yay${userName ? `, ${userName}` : ''}!`];
    if (leveledUp) {
      say(`Level ${level}! ${config.name} grew stronger!`);
    } else {
      say(phrases[Math.floor(Math.random() * phrases.length)]);
    }
  };

  const handleFeed = (food: PetFoodItem) => {
    const bonus = food.favorite ? 1.3 : 1;
    const { level, xp, leveledUp } = grantXp(food.favorite ? 16 : 10);
    onUpdateConfig({
      isSleeping: false,
      hunger: clampStat(config.hunger + food.hungerRestore * bonus),
      happiness: clampStat(config.happiness + food.happinessBoost * bonus),
      energy: clampStat(config.energy + (food.energyBoost ?? 4)),
      level,
      xp,
      lastTickAt: new Date().toISOString(),
    });
    bouncePet(150);
    spawnFx('emoji', 3, { text: food.emoji, size: 18 });
    spawnFx('crumb', 6, { color: '#fbbf24', size: 10 });
    if (food.favorite) spawnFx('heart', 5, { color: '#fb7185', size: 14 });
    say(
      leveledUp
        ? `Yum ${food.emoji}! Leveled up to Lv.${level}!`
        : food.favorite
          ? `OMG ${food.name}! My favorite!! ${food.emoji}`
          : `*nom nom* Delicious ${food.name}! ${food.emoji}`
    );
    setTray('none');
  };

  const handlePlay = (toy: PetToyItem) => {
    if (config.energy < 10) {
      say(`${config.name} is too sleepy to play — try a nap!`, 3400);
      return;
    }
    const { level, xp, leveledUp } = grantXp(14);
    onUpdateConfig({
      isSleeping: false,
      happiness: clampStat(config.happiness + toy.happinessBoost),
      energy: clampStat(config.energy - toy.energyCost),
      hunger: clampStat(config.hunger - 5),
      level,
      xp,
      lastTickAt: new Date().toISOString(),
    });
    bouncePet(205);
    spawnFx('emoji', 3, { text: toy.emoji, size: 18 });
    spawnFx('sparkle', 7, { color: '#38bdf8', size: 12 });
    say(
      leveledUp
        ? `Woohoo! ${toy.name} leveled ${config.name} to Lv.${level}!`
        : `Playing with ${toy.name}! ${toy.emoji}`
    );
    setTray('none');
  };

  const handleToggleSleep = () => {
    const nextSleep = !config.isSleeping;
    onUpdateConfig({
      isSleeping: nextSleep,
      lastTickAt: new Date().toISOString(),
    });
    if (nextSleep) {
      say(`Goodnight${userName ? `, ${userName}` : ''}... Zzz`);
    } else {
      bouncePet(135);
      say(`Good morning! Ready to hang out!`);
    }
  };

  const handleClean = () => {
    const { level, xp, leveledUp } = grantXp(8);
    onUpdateConfig({
      cleanliness: 100,
      poopCount: 0,
      happiness: clampStat(config.happiness + 6),
      level,
      xp,
      lastTickAt: new Date().toISOString(),
    });
    bouncePet(145);
    spawnFx('bubble', 10, { color: '#7dd3fc', size: 14 });
    say(leveledUp ? `Squeaky clean & Lv.${level}!` : 'All sparkling clean!');
  };

  const moodInfo = useMemo(() => getMoodInfo(config), [config]);
  const ageDays = getAgeDays(config.bornAt);
  const nextXp = xpForNextLevel(config.level || 1);
  const xpPct = Math.min(100, Math.round(((config.xp || 0) / nextXp) * 100));

  const foods = config.foods ?? [];
  const toys = config.toys ?? [];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, height: '100%' }}>
      {/* Header status strip */}
      <div className="field-row" style={{ gap: 6, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
          <strong style={{ fontSize: '0.92rem' }}>{config.name || 'Pip'}</strong>
          <span className="pill" style={{ fontSize: '0.68rem', padding: '1px 7px' }}>
            {config.speciesLabel || 'Companion'}
          </span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <span className="pill" style={{ fontSize: '0.68rem', padding: '1px 7px' }} title={`${config.xp}/${nextXp} XP · Day ${ageDays}`}>
            <Star size={10} style={{ color: '#facc15' }} />
            Lv.{config.level || 1} ({xpPct}%)
          </span>
          <span
            className="pill"
            style={{
              fontSize: '0.68rem',
              padding: '1px 7px',
              borderColor:
                moodInfo.mood === 'hungry' || moodInfo.mood === 'messy'
                  ? 'color-mix(in oklab, var(--warning) 55%, transparent)'
                  : undefined,
            }}
          >
            {moodInfo.label}
          </span>
        </div>
      </div>

      {/* 2D Animated Habitat Canvas */}
      <div
        style={{
          position: 'relative',
          flex: 1,
          minHeight: 118,
          borderRadius: 12,
          overflow: 'hidden',
          border: '1px solid var(--border-subtle)',
          cursor: 'pointer',
        }}
        onClick={handlePetBoop}
        title={`Click to pet ${config.name}! Right-click widget to customize or ask Lifeboard AI to redesign your pet.`}
      >
        <canvas
          ref={canvasRef}
          style={{ display: 'block', width: '100%', height: '100%' }}
        />

        {speech ? (
          <div
            style={{
              position: 'absolute',
              top: 8,
              left: '50%',
              transform: 'translateX(-50%)',
              maxWidth: '90%',
              padding: '4px 10px',
              borderRadius: 999,
              background: 'rgba(15, 23, 42, 0.84)',
              border: '1px solid rgba(255, 255, 255, 0.2)',
              color: '#f8fafc',
              fontSize: '0.73rem',
              fontWeight: 550,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              pointerEvents: 'none',
              boxShadow: '0 6px 16px rgba(0,0,0,0.35)',
            }}
          >
            {speech}
          </div>
        ) : null}
      </div>

      {/* Compact Stat Bars */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 6 }}>
        {(
          [
            { label: 'Food', val: config.hunger, color: '#f59e0b' },
            { label: 'Joy', val: config.happiness, color: '#ec4899' },
            { label: 'Energy', val: config.energy, color: '#38bdf8' },
            { label: 'Clean', val: config.cleanliness, color: '#10b981' },
          ] as const
        ).map((s) => (
          <div key={s.label} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.66rem', color: 'var(--text-secondary)' }}>
              <span>{s.label}</span>
              <span style={{ fontVariantNumeric: 'tabular-nums' }}>{Math.round(s.val)}%</span>
            </div>
            <div
              style={{
                height: 5,
                borderRadius: 999,
                background: 'rgba(var(--surface-2-rgb), 0.7)',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  width: `${clampStat(s.val)}%`,
                  height: '100%',
                  background: s.val <= 25 ? 'var(--danger)' : s.color,
                  borderRadius: 999,
                  transition: 'width 260ms ease',
                }}
              />
            </div>
          </div>
        ))}
      </div>

      {/* Quick Food / Toy Tray */}
      {tray === 'food' ? (
        <div
          className="item-card"
          style={{
            padding: '6px 8px',
            display: 'flex',
            flexWrap: 'wrap',
            gap: 5,
            alignItems: 'center',
          }}
        >
          {foods.length === 0 ? (
            <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
              No foods yet — ask AI to invent snacks or right-click for settings!
            </span>
          ) : (
            foods.map((food) => (
              <button
                key={food.id}
                type="button"
                className="btn btn-sm"
                style={{ padding: '3px 8px', fontSize: '0.74rem' }}
                onClick={() => handleFeed(food)}
                title={`+${food.hungerRestore} Food, +${food.happinessBoost} Joy${food.favorite ? ' (Favorite!)' : ''}`}
              >
                <span>{food.emoji}</span>
                <span>{food.name}</span>
                {food.favorite ? <Heart size={10} style={{ color: '#fb7185' }} /> : null}
              </button>
            ))
          )}
        </div>
      ) : null}

      {tray === 'toy' ? (
        <div
          className="item-card"
          style={{
            padding: '6px 8px',
            display: 'flex',
            flexWrap: 'wrap',
            gap: 5,
            alignItems: 'center',
          }}
        >
          {toys.length === 0 ? (
            <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
              No toys yet — ask AI to add some toys or right-click for settings!
            </span>
          ) : (
            toys.map((toy) => (
              <button
                key={toy.id}
                type="button"
                className="btn btn-sm"
                style={{ padding: '3px 8px', fontSize: '0.74rem' }}
                onClick={() => handlePlay(toy)}
                title={`+${toy.happinessBoost} Joy, -${toy.energyCost} Energy`}
              >
                <span>{toy.emoji}</span>
                <span>{toy.name}</span>
              </button>
            ))
          )}
        </div>
      ) : null}

      {/* Care Action Buttons */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 5 }}>
        <button
          type="button"
          className={`btn btn-sm${tray === 'food' ? ' btn-primary' : ''}`}
          onClick={() => setTray((t) => (t === 'food' ? 'none' : 'food'))}
        >
          <Utensils size={12} />
          <span>Feed</span>
        </button>

        <button
          type="button"
          className={`btn btn-sm${tray === 'toy' ? ' btn-primary' : ''}`}
          onClick={() => setTray((t) => (t === 'toy' ? 'none' : 'toy'))}
        >
          <Gamepad2 size={12} />
          <span>Play</span>
        </button>

        <button
          type="button"
          className={`btn btn-sm${config.isSleeping ? ' btn-primary' : ''}`}
          onClick={handleToggleSleep}
        >
          {config.isSleeping ? <Sun size={12} /> : <Moon size={12} />}
          <span>{config.isSleeping ? 'Wake' : 'Sleep'}</span>
        </button>

        <button
          type="button"
          className={`btn btn-sm${config.poopCount > 0 ? ' btn-primary' : ''}`}
          onClick={handleClean}
        >
          <Droplets size={12} />
          <span>Clean{config.poopCount > 0 ? ` (${config.poopCount})` : ''}</span>
        </button>
      </div>
    </div>
  );
};

export const PetWidgetSettings: React.FC<WidgetSettingsProps<PetWidgetConfig>> = ({
  config,
  onUpdateConfig,
}) => {
  const [newFoodName, setNewFoodName] = useState('');
  const [newFoodEmoji, setNewFoodEmoji] = useState('🍕');
  const [newToyName, setNewToyName] = useState('');
  const [newToyEmoji, setNewToyEmoji] = useState('🎾');

  const foods = config.foods ?? [];
  const toys = config.toys ?? [];

  const addFood = () => {
    if (!newFoodName.trim()) return;
    onUpdateConfig({
      foods: [
        ...foods,
        {
          id: `food-${Date.now()}`,
          name: newFoodName.trim(),
          emoji: newFoodEmoji.trim() || '🍓',
          hungerRestore: 25,
          happinessBoost: 14,
          energyBoost: 5,
        },
      ],
    });
    setNewFoodName('');
  };

  const addToy = () => {
    if (!newToyName.trim()) return;
    onUpdateConfig({
      toys: [
        ...toys,
        {
          id: `toy-${Date.now()}`,
          name: newToyName.trim(),
          emoji: newToyEmoji.trim() || '⭐',
          happinessBoost: 24,
          energyCost: 12,
        },
      ],
    });
    setNewToyName('');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="status-inline ok" style={{ fontSize: '0.78rem' }}>
        <Sparkles size={14} />
        <span>
          Tip: Chat with <strong>Lifeboard AI</strong> to design your pet together — ask it to pick a
          species, colors, accessory, habitat, personality, custom snacks, and toys!
        </span>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <label className="field-label">
          Pet Name
          <input
            className="input"
            value={config.name}
            onChange={(e) => onUpdateConfig({ name: e.target.value })}
          />
        </label>

        <label className="field-label">
          Species Title
          <input
            className="input"
            placeholder="e.g. Starlight Fox"
            value={config.speciesLabel}
            onChange={(e) => onUpdateConfig({ speciesLabel: e.target.value })}
          />
        </label>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
        <label className="field-label">
          2D Body Style
          <select
            className="select"
            value={config.bodyStyle}
            onChange={(e) => onUpdateConfig({ bodyStyle: e.target.value as PetBodyStyle })}
          >
            {BODY_STYLES.map((b) => (
              <option key={b.id} value={b.id}>
                {b.label}
              </option>
            ))}
          </select>
        </label>

        <label className="field-label">
          Accessory
          <select
            className="select"
            value={config.accessory}
            onChange={(e) => onUpdateConfig({ accessory: e.target.value as PetAccessory })}
          >
            {ACCESSORIES.map((a) => (
              <option key={a.id} value={a.id}>
                {a.label}
              </option>
            ))}
          </select>
        </label>

        <label className="field-label">
          Habitat Backdrop
          <select
            className="select"
            value={config.backdrop}
            onChange={(e) => onUpdateConfig({ backdrop: e.target.value as PetBackdrop })}
          >
            {BACKDROPS.map((b) => (
              <option key={b.id} value={b.id}>
                {b.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
        {(
          [
            { key: 'primaryColor', label: 'Primary Color' },
            { key: 'secondaryColor', label: 'Accent / Belly' },
            { key: 'eyeColor', label: 'Eye Color' },
          ] as const
        ).map((c) => (
          <label
            key={c.key}
            className="field-row item-card"
            style={{ padding: '6px 10px', cursor: 'pointer' }}
          >
            <span style={{ fontSize: '0.78rem' }}>{c.label}</span>
            <input
              type="color"
              value={config[c.key] || '#818cf8'}
              onChange={(e) => onUpdateConfig({ [c.key]: e.target.value })}
              style={{ width: 28, height: 26, border: 'none', background: 'transparent', cursor: 'pointer' }}
            />
          </label>
        ))}
      </div>

      <label className="field-label">
        Personality
        <input
          className="input"
          value={config.personality}
          onChange={(e) => onUpdateConfig({ personality: e.target.value })}
        />
      </label>

      {/* Foods menu editor */}
      <div className="item-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ fontWeight: 600, fontSize: '0.84rem' }}>Custom Foods &amp; Treats ({foods.length})</div>
        <div style={{ display: 'flex', gap: 6 }}>
          <input
            className="input"
            style={{ width: 54, textAlign: 'center' }}
            value={newFoodEmoji}
            onChange={(e) => setNewFoodEmoji(e.target.value)}
            aria-label="Food emoji"
          />
          <input
            className="input"
            style={{ flex: 1 }}
            placeholder="Food name (e.g. Nebula Ramen)"
            value={newFoodName}
            onChange={(e) => setNewFoodName(e.target.value)}
          />
          <button type="button" className="btn btn-primary btn-sm" onClick={addFood}>
            <Plus size={13} /> Add
          </button>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          {foods.map((f) => (
            <div key={f.id} className="field-row" style={{ fontSize: '0.8rem', padding: '2px 4px' }}>
              <span>
                {f.emoji} <strong>{f.name}</strong>{' '}
                <span style={{ color: 'var(--text-muted)', fontSize: '0.73rem' }}>
                  (+{f.hungerRestore} food, +{f.happinessBoost} joy)
                </span>
              </span>
              <div style={{ display: 'flex', gap: 4 }}>
                <button
                  type="button"
                  className={`btn btn-icon btn-ghost`}
                  style={{ width: 24, height: 24, color: f.favorite ? '#fb7185' : 'var(--text-muted)' }}
                  title="Toggle favorite food"
                  onClick={() =>
                    onUpdateConfig({
                      foods: foods.map((item) =>
                        item.id === f.id ? { ...item, favorite: !item.favorite } : item
                      ),
                    })
                  }
                >
                  <Heart size={12} />
                </button>
                <button
                  type="button"
                  className="btn btn-icon btn-ghost"
                  style={{ width: 24, height: 24, color: 'var(--danger)' }}
                  onClick={() => onUpdateConfig({ foods: foods.filter((i) => i.id !== f.id) })}
                >
                  <Trash2 size={12} />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Toys editor */}
      <div className="item-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ fontWeight: 600, fontSize: '0.84rem' }}>Custom Toys ({toys.length})</div>
        <div style={{ display: 'flex', gap: 6 }}>
          <input
            className="input"
            style={{ width: 54, textAlign: 'center' }}
            value={newToyEmoji}
            onChange={(e) => setNewToyEmoji(e.target.value)}
            aria-label="Toy emoji"
          />
          <input
            className="input"
            style={{ flex: 1 }}
            placeholder="Toy name (e.g. Laser Pointer)"
            value={newToyName}
            onChange={(e) => setNewToyName(e.target.value)}
          />
          <button type="button" className="btn btn-primary btn-sm" onClick={addToy}>
            <Plus size={13} /> Add
          </button>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          {toys.map((t) => (
            <div key={t.id} className="field-row" style={{ fontSize: '0.8rem', padding: '2px 4px' }}>
              <span>
                {t.emoji} <strong>{t.name}</strong>{' '}
                <span style={{ color: 'var(--text-muted)', fontSize: '0.73rem' }}>
                  (+{t.happinessBoost} joy, -{t.energyCost} energy)
                </span>
              </span>
              <button
                type="button"
                className="btn btn-icon btn-ghost"
                style={{ width: 24, height: 24, color: 'var(--danger)' }}
                onClick={() => onUpdateConfig({ toys: toys.filter((i) => i.id !== t.id) })}
              >
                <Trash2 size={12} />
              </button>
            </div>
          ))}
        </div>
      </div>

      <label className="field-label">
        Custom Speech Bubble Phrases (one per line)
        <textarea
          className="textarea"
          style={{ minHeight: 70 }}
          value={(config.customPhrases ?? []).join('\n')}
          onChange={(e) =>
            onUpdateConfig({
              customPhrases: e.target.value
                .split('\n')
                .map((l) => l.trim())
                .filter(Boolean),
            })
          }
        />
      </label>

      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button
          type="button"
          className="btn btn-sm"
          onClick={() =>
            onUpdateConfig({
              hunger: 100,
              happiness: 100,
              energy: 100,
              cleanliness: 100,
              poopCount: 0,
              isSleeping: false,
            })
          }
        >
          <Zap size={12} /> Refill All Stats
        </button>
      </div>
    </div>
  );
};
