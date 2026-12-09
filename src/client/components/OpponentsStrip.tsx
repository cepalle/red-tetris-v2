import { BOARD_WIDTH, BUFFER_ROWS, CellType, type PlayerSnapshot } from '@common/types';
import { getPieceMatrix } from '@common/srs';
import { useSettingsStore } from '@client/store/settingsStore';

interface OpponentsStripProps {
  opponents: PlayerSnapshot[];
}

function buildMiniCells(
  player: PlayerSnapshot,
  view: 'spectrum' | 'color',
): number[][] {
  const rows = player.visibleRows;
  if (view === 'spectrum') {
    const out: number[][] = [];
    for (let vy = 0; vy < rows; vy++) {
      const heightThreshold = rows - vy;
      const line: number[] = [];
      for (let x = 0; x < BOARD_WIDTH; x++) {
        line.push(player.spectrum[x] >= heightThreshold ? 1 : 0);
      }
      out.push(line);
    }
    return out;
  }

  // Color mini-board with active piece overlaid
  const visible = player.grid.slice(BUFFER_ROWS, BUFFER_ROWS + rows).map((r) => [...r]);
  if (player.activePiece && player.status === 'playing') {
    const matrix = getPieceMatrix(player.activePiece.type, player.activePiece.rot);
    for (let my = 0; my < matrix.length; my++) {
      for (let mx = 0; mx < matrix[my].length; mx++) {
        if (matrix[my][mx] === 0) continue;
        const gy = player.activePiece.pos.y + my - BUFFER_ROWS;
        const gx = player.activePiece.pos.x + mx;
        if (gy >= 0 && gy < rows && gx >= 0 && gx < BOARD_WIDTH) {
          visible[gy][gx] = player.activePiece.type as unknown as CellType;
        }
      }
    }
  }
  return visible;
}

export function OpponentsStrip({ opponents }: OpponentsStripProps) {
  const opponentView = useSettingsStore((s) => s.opponentView);
  const setSetting = useSettingsStore((s) => s.setSetting);

  if (opponents.length === 0) {
    return null;
  }

  const miniCellSize = opponents.length > 4 ? 7 : 9;

  return (
    <div className="arcade-panel" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <span className="font-arcade" style={{ fontSize: 10, color: '#f87171' }}>
          OPPONENTS ({opponents.length})
        </span>
        <div style={{ display: 'flex', gap: 6 }}>
          <button
            type="button"
            className={`arcade-btn arcade-btn-sm ${opponentView === 'spectrum' ? 'arcade-btn-primary' : ''}`}
            onClick={() => setSetting('opponentView', 'spectrum')}
          >
            RED SPECTRUM
          </button>
          <button
            type="button"
            className={`arcade-btn arcade-btn-sm ${opponentView === 'color' ? 'arcade-btn-cyan' : ''}`}
            onClick={() => setSetting('opponentView', 'color')}
          >
            COLOR BOARDS
          </button>
        </div>
      </div>

      <div className="opponents-grid">
        {opponents.map((opp) => {
          const cells = buildMiniCells(opp, opponentView);
          const pendingTotal = opp.pendingGarbage.reduce((sum, g) => sum + g.lines, 0);
          const frameClass =
            opp.status === 'won'
              ? 'board-frame-win'
              : opp.status === 'lost'
                ? 'board-frame-lost'
                : '';

          return (
            <div
              key={opp.id}
              className="arcade-subpanel"
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 6,
                opacity: opp.status === 'lost' ? 0.72 : 1,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap', justifyContent: 'center' }}>
                <span style={{ fontWeight: 700, fontSize: 12 }}>{opp.name}</span>
                {opp.isBot && <span className="badge badge-bot">{opp.botDifficulty ?? 'BOT'}</span>}
                {opp.isMaster && <span className="badge badge-master">HOST</span>}
                {opp.status === 'won' && <span className="badge badge-win">WIN</span>}
                {opp.status === 'lost' && <span className="badge badge-lost">KO</span>}
                {opp.status === 'spectator' && <span className="badge badge-spect">VIEW</span>}
              </div>

              <div className={`board-frame ${frameClass}`} style={{ padding: 1 }}>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: `repeat(${BOARD_WIDTH}, ${miniCellSize}px)`,
                    gridTemplateRows: `repeat(${opp.visibleRows}, ${miniCellSize}px)`,
                  }}
                >
                  {cells.flatMap((row, ry) =>
                    row.map((val, cx) => {
                      const cls =
                        val === 0
                          ? 'cell cell-0'
                          : opponentView === 'spectrum'
                            ? 'cell cell-spectrum'
                            : `cell cell-${val}`;
                      return (
                        <div
                          key={`${ry}-${cx}`}
                          className={cls}
                          style={{ width: miniCellSize, height: miniCellSize }}
                        />
                      );
                    }),
                  )}
                </div>
              </div>

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  width: '100%',
                  fontSize: 11,
                  color: '#cbd5e1',
                }}
              >
                <span>SCR {opp.score}</span>
                <span>L {opp.lines}</span>
              </div>
              {pendingTotal > 0 && (
                <span style={{ fontSize: 10, color: '#f87171', fontWeight: 700 }}>
                  ⚠ +{pendingTotal} INCOMING
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
