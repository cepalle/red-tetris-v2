import { getPieceMatrix } from '@common/srs';
import type { PieceType } from '@common/types';

interface PieceMiniGridProps {
  piece: PieceType | null;
  cellSize?: number;
  dimmed?: boolean;
}

export function PieceMiniGrid({ piece, cellSize = 16, dimmed = false }: PieceMiniGridProps) {
  if (!piece) {
    return (
      <div
        style={{
          width: cellSize * 4,
          height: cellSize * 2,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: '#475569',
          fontSize: 10,
        }}
      >
        —
      </div>
    );
  }

  const matrix = getPieceMatrix(piece, 0);
  // Extract tight bounding rows/cols so every tetromino sits centered cleanly
  let minR = matrix.length;
  let maxR = -1;
  let minC = matrix[0].length;
  let maxC = -1;

  for (let r = 0; r < matrix.length; r++) {
    for (let c = 0; c < matrix[r].length; c++) {
      if (matrix[r][c] !== 0) {
        if (r < minR) minR = r;
        if (r > maxR) maxR = r;
        if (c < minC) minC = c;
        if (c > maxC) maxC = c;
      }
    }
  }

  const rows = maxR - minR + 1;
  const cols = maxC - minC + 1;

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: `repeat(${cols}, ${cellSize}px)`,
        gridTemplateRows: `repeat(${rows}, ${cellSize}px)`,
        opacity: dimmed ? 0.42 : 1,
        transition: 'opacity 0.12s ease',
      }}
    >
      {Array.from({ length: rows * cols }, (_, idx) => {
        const r = Math.floor(idx / cols) + minR;
        const c = (idx % cols) + minC;
        const val = matrix[r]?.[c] ?? 0;
        return (
          <div
            key={idx}
            className={val !== 0 ? `cell cell-${val}` : ''}
            style={{ width: cellSize, height: cellSize }}
          />
        );
      })}
    </div>
  );
}
