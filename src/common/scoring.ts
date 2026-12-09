export interface ClearEvaluationInput {
  linesCleared: number;
  tSpin: 'none' | 'mini' | 'full';
  level: number;
  combo: number;
  b2b: boolean;
  perfectClear: boolean;
}

export interface ClearEvaluationResult {
  scoreDelta: number;
  garbageOut: number;
  nextB2b: boolean;
  label: string;
}

export function evaluateClear(input: ClearEvaluationInput): ClearEvaluationResult {
  const { linesCleared, tSpin, level, combo, b2b, perfectClear } = input;

  let baseScore = 0;
  let baseGarbage = 0;
  let isDifficult = false;
  let label = '';

  if (tSpin === 'full') {
    isDifficult = linesCleared > 0;
    if (linesCleared === 0) {
      baseScore = 400;
      label = 'T-SPIN';
    } else if (linesCleared === 1) {
      baseScore = 800;
      baseGarbage = 2;
      label = 'T-SPIN SINGLE';
    } else if (linesCleared === 2) {
      baseScore = 1200;
      baseGarbage = 4;
      label = 'T-SPIN DOUBLE';
    } else {
      baseScore = 1600;
      baseGarbage = 6;
      label = 'T-SPIN TRIPLE';
    }
  } else if (tSpin === 'mini') {
    isDifficult = linesCleared > 0;
    if (linesCleared === 0) {
      baseScore = 100;
      label = 'T-SPIN MINI';
    } else if (linesCleared === 1) {
      baseScore = 200;
      baseGarbage = 0;
      label = 'T-SPIN MINI SINGLE';
    } else {
      baseScore = 400;
      baseGarbage = 1;
      label = 'T-SPIN MINI DOUBLE';
    }
  } else {
    if (linesCleared === 1) {
      baseScore = 100;
      baseGarbage = 0;
      label = 'SINGLE';
    } else if (linesCleared === 2) {
      baseScore = 300;
      baseGarbage = 1;
      label = 'DOUBLE';
    } else if (linesCleared === 3) {
      baseScore = 500;
      baseGarbage = 2;
      label = 'TRIPLE';
    } else if (linesCleared >= 4) {
      baseScore = 800;
      baseGarbage = 4;
      isDifficult = true;
      label = 'TETRIS';
    }
  }

  let scoreDelta = baseScore * level;
  let garbageOut = baseGarbage;

  const nextB2b = linesCleared > 0 ? isDifficult : b2b;
  if (linesCleared > 0 && b2b && isDifficult) {
    scoreDelta = Math.round(scoreDelta * 1.5);
    garbageOut += 1;
  }

  if (linesCleared > 0 && combo >= 1) {
    scoreDelta += 50 * combo * level;
    if (combo >= 7) {
      garbageOut += 4;
    } else if (combo >= 5) {
      garbageOut += 3;
    } else if (combo >= 3) {
      garbageOut += 2;
    } else {
      garbageOut += 1;
    }
  }

  if (perfectClear && linesCleared > 0) {
    scoreDelta += 3000 * level;
    garbageOut += 6;
    label = 'PERFECT CLEAR';
  }

  return {
    scoreDelta,
    garbageOut,
    nextB2b,
    label,
  };
}
