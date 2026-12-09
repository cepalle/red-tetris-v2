const GRAVITY_TABLE_MS: readonly number[] = [
  750, // Level 1
  640, // Level 2
  540, // Level 3
  450, // Level 4
  370, // Level 5
  300, // Level 6
  240, // Level 7
  190, // Level 8
  150, // Level 9
  120, // Level 10
  95,  // Level 11
  75,  // Level 12
  60,  // Level 13
  50,  // Level 14
  45,  // Level 15
  38,  // Level 16
  32,  // Level 17
  27,  // Level 18
  23,  // Level 19
  20,  // Level 20+
];

export function getGravityIntervalMs(level: number): number {
  const idx = Math.max(0, Math.min(GRAVITY_TABLE_MS.length - 1, Math.floor(level) - 1));
  return GRAVITY_TABLE_MS[idx];
}

export function getLevelForLines(startLevel: number, totalLines: number): number {
  const safeStart = Math.max(1, Math.floor(startLevel));
  return Math.max(safeStart, safeStart + Math.floor(Math.max(0, totalLines) / 10));
}
