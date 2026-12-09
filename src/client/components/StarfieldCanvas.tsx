import { useEffect, useRef } from 'react';

interface Star {
  x: number;
  y: number;
  size: number;
  speed: number;
  alpha: number;
  twinklePhase: number;
  tint: string;
}

interface ShootingStar {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
}

const STAR_TINTS = ['#f8fafc', '#bae6fd', '#fde68a', '#fca5a5', '#c4b5fd'];

export function StarfieldCanvas() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return;
    }

    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const makeStars = (count: number): Star[] =>
      Array.from({ length: count }, (_, idx) => {
        const layer = idx % 3;
        return {
          x: Math.random() * width,
          y: Math.random() * height,
          size: layer === 0 ? 1 : layer === 1 ? 2 : 3,
          speed: layer === 0 ? 8 : layer === 1 ? 18 : 34,
          alpha: 0.35 + Math.random() * 0.6,
          twinklePhase: Math.random() * Math.PI * 2,
          tint: STAR_TINTS[idx % STAR_TINTS.length],
        };
      });

    let stars = makeStars(130);
    let shooter: ShootingStar | null = null;
    let nextShooterIn = 3.5 + Math.random() * 5;
    let rafId = 0;
    let last = performance.now();

    const onResize = () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
      stars = makeStars(130);
    };

    window.addEventListener('resize', onResize);

    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;

      // Deep space cosmic gradient
      const grad = ctx.createLinearGradient(0, 0, 0, height);
      grad.addColorStop(0, '#050811');
      grad.addColorStop(0.55, '#091122');
      grad.addColorStop(1, '#100c1e');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      // Subtle retro pixel nebula glow
      const nebula = ctx.createRadialGradient(
        width * 0.78,
        height * 0.22,
        10,
        width * 0.78,
        height * 0.22,
        Math.max(width, height) * 0.45,
      );
      nebula.addColorStop(0, 'rgba(220, 38, 38, 0.08)');
      nebula.addColorStop(0.5, 'rgba(56, 189, 248, 0.04)');
      nebula.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = nebula;
      ctx.fillRect(0, 0, width, height);

      // Crisp square pixel stars
      for (const s of stars) {
        s.y += s.speed * dt;
        s.twinklePhase += dt * 2.2;
        if (s.y > height + 4) {
          s.y = -4;
          s.x = Math.random() * width;
        }
        const twinkle = 0.65 + 0.35 * Math.sin(s.twinklePhase);
        ctx.globalAlpha = Math.max(0.15, Math.min(1, s.alpha * twinkle));
        ctx.fillStyle = s.tint;
        ctx.fillRect(Math.round(s.x), Math.round(s.y), s.size, s.size);
      }

      // Shooting star
      nextShooterIn -= dt;
      if (!shooter && nextShooterIn <= 0) {
        shooter = {
          x: Math.random() * width * 0.7,
          y: Math.random() * height * 0.35,
          vx: 420,
          vy: 190,
          life: 0,
          maxLife: 0.65,
        };
        nextShooterIn = 5 + Math.random() * 8;
      }

      if (shooter) {
        shooter.x += shooter.vx * dt;
        shooter.y += shooter.vy * dt;
        shooter.life += dt;
        const progress = shooter.life / shooter.maxLife;
        ctx.globalAlpha = Math.max(0, 1 - progress);
        ctx.strokeStyle = '#bae6fd';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(shooter.x, shooter.y);
        ctx.lineTo(shooter.x - 36, shooter.y - 16);
        ctx.stroke();
        if (shooter.life >= shooter.maxLife) {
          shooter = null;
        }
      }

      ctx.globalAlpha = 1;
      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  return <canvas ref={canvasRef} className="starfield-canvas" aria-hidden="true" />;
}
