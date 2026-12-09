import { useEffect, useRef, useState } from 'react';
import { BUFFER_ROWS, type FxEvent } from '@common/types';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
}

interface BoardFxOverlayProps {
  fx?: FxEvent;
  boardWidthPx: number;
  boardHeightPx: number;
  cellSize: number;
}

const FX_COLORS = ['#67e8f9', '#fde047', '#f87171', '#c084fc', '#4ade80', '#ffffff'];

export function BoardFxOverlay({
  fx,
  boardWidthPx,
  boardHeightPx,
  cellSize,
}: BoardFxOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const particlesRef = useRef<Particle[]>([]);
  const lastSeqRef = useRef<number>(0);
  const [callout, setCallout] = useState<{ seq: number; title: string; sub?: string; color: string } | null>(
    null,
  );

  useEffect(() => {
    if (!fx || fx.seq === lastSeqRef.current) {
      return;
    }
    lastSeqRef.current = fx.seq;

    if (fx.clearedRows && fx.clearedRows.length > 0) {
      for (const gridRow of fx.clearedRows) {
        const visibleRow = gridRow - BUFFER_ROWS;
        if (visibleRow < 0) continue;
        const py = (visibleRow + 0.5) * cellSize;
        for (let i = 0; i < 18; i++) {
          const px = Math.random() * boardWidthPx;
          particlesRef.current.push({
            x: px,
            y: py,
            vx: (Math.random() - 0.5) * 180,
            vy: -40 - Math.random() * 140,
            size: 3 + Math.floor(Math.random() * 4),
            color: FX_COLORS[Math.floor(Math.random() * FX_COLORS.length)],
            life: 0,
            maxLife: 0.45 + Math.random() * 0.35,
          });
        }
      }
    } else if (fx.kind === 'hard_drop') {
      for (let i = 0; i < 6; i++) {
        particlesRef.current.push({
          x: boardWidthPx * 0.25 + Math.random() * boardWidthPx * 0.5,
          y: boardHeightPx * 0.75,
          vx: (Math.random() - 0.5) * 70,
          vy: -20 - Math.random() * 40,
          size: 3,
          color: '#cbd5e1',
          life: 0,
          maxLife: 0.28,
        });
      }
    }

    if (fx.label && fx.kind !== 'hard_drop') {
      const subParts: string[] = [];
      if (fx.b2b) subParts.push('BACK-TO-BACK');
      if (fx.combo && fx.combo > 0) subParts.push(`COMBO x${fx.combo}`);
      if (fx.amount && fx.amount > 0 && fx.kind !== 'level_up' && fx.kind !== 'garbage_in') {
        subParts.push(`+${fx.amount} GARBAGE`);
      }

      const color =
        fx.kind === 'perfect_clear'
          ? '#fde047'
          : fx.kind === 'tetris'
            ? '#22d3ee'
            : fx.kind === 'tspin'
              ? '#c084fc'
              : fx.kind === 'garbage_in'
                ? '#f87171'
                : fx.kind === 'level_up'
                  ? '#4ade80'
                  : '#f8fafc';

      setCallout({
        seq: fx.seq,
        title: fx.label,
        sub: subParts.join(' · ') || undefined,
        color,
      });

      const timer = setTimeout(() => {
        setCallout((cur) => (cur?.seq === fx.seq ? null : cur));
      }, 1150);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [fx, boardWidthPx, boardHeightPx, cellSize]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return;
    }

    let rafId = 0;
    let last = performance.now();

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;

      ctx.clearRect(0, 0, boardWidthPx, boardHeightPx);

      const list = particlesRef.current;
      for (let i = list.length - 1; i >= 0; i--) {
        const p = list[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 320 * dt;
        p.life += dt;
        if (p.life >= p.maxLife) {
          list.splice(i, 1);
          continue;
        }
        ctx.globalAlpha = Math.max(0, 1 - p.life / p.maxLife);
        ctx.fillStyle = p.color;
        ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
      }
      ctx.globalAlpha = 1;

      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);
    return () => window.cancelAnimationFrame(rafId);
  }, [boardWidthPx, boardHeightPx]);

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        pointerEvents: 'none',
        overflow: 'hidden',
        zIndex: 10,
      }}
    >
      <canvas
        ref={canvasRef}
        width={boardWidthPx}
        height={boardHeightPx}
        style={{ width: '100%', height: '100%', display: 'block' }}
      />
      {callout && (
        <div key={callout.seq} className="fx-callout">
          <div
            className="font-arcade"
            style={{
              fontSize: 13,
              color: callout.color,
            }}
          >
            {callout.title}
          </div>
          {callout.sub && (
            <div
              className="font-arcade"
              style={{
                fontSize: 9,
                color: '#f8fafc',
                marginTop: 5,
              }}
            >
              {callout.sub}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
