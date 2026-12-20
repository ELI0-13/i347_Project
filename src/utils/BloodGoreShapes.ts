/** Deterministic-ish RNG from world position so pools vary but feel stable per spot. */
function hashSeed(x: number, y: number, salt = 0): number {
  let h = (Math.floor(x * 12.9898 + y * 78.233 + salt * 43.758) * 43758.5453) % 2147483647;
  if (h < 0) h += 2147483646;
  return h + 1;
}

function seededNext(seed: number): [number, number] {
  const next = (seed * 1664525 + 1013904223) % 4294967296;
  return [next / 4294967296, next];
}

function seededRange(seed: number, min: number, max: number): [number, number] {
  const [t, next] = seededNext(seed);
  return [min + t * (max - min), next];
}

export interface BloodBlobOptions {
  x: number;
  y: number;
  /** 1 = death pool, ~0.35 = trail smear */
  scale?: number;
  salt?: number;
}

/** Irregular opaque blood stain — layered lobes + satellite drops. */
export function paintBloodBlob(
  g: Phaser.GameObjects.Graphics,
  options: BloodBlobOptions,
): void {
  const scale = options.scale ?? 1;
  let seed = hashSeed(options.x, options.y, options.salt ?? 0);

  const baseR = (() => {
    const [v, s] = seededRange(seed, 13, 20);
    seed = s;
    return v * scale;
  })();

  const lobeCount = 5 + (seed % 4);
  seed = (seed * 1103515245 + 12345) % 4294967296;

  g.clear();
  g.fillStyle(0x120305, 1);
  const outer: Phaser.Geom.Point[] = [];
  const vertCount = 9 + (seed % 5);
  for (let i = 0; i < vertCount; i++) {
    const angle = (i / vertCount) * Math.PI * 2;
    let jitter = 0;
    [jitter, seed] = seededRange(seed, -0.35, 0.35);
    let radiusMul = 1;
    [radiusMul, seed] = seededRange(seed, 0.5, 1.18);
    const rx = Math.cos(angle + jitter) * baseR * radiusMul * 1.12;
    let squash = 1;
    [squash, seed] = seededRange(seed, 0.62, 0.95);
    const ry = Math.sin(angle + jitter) * baseR * radiusMul * squash;
    outer.push(new Phaser.Geom.Point(rx, ry));
  }
  g.fillPoints(outer, true);

  g.fillStyle(0x26060a, 1);
  const mid: Phaser.Geom.Point[] = [];
  const midVerts = Math.max(3, vertCount - 2);
  for (let i = 0; i < midVerts; i++) {
    const angle = (i / midVerts) * Math.PI * 2 + 0.4;
    let radiusMul = 1;
    [radiusMul, seed] = seededRange(seed, 0.35, 0.82);
    mid.push(
      new Phaser.Geom.Point(
        Math.cos(angle) * baseR * radiusMul * 0.82,
        Math.sin(angle) * baseR * radiusMul * 0.7,
      ),
    );
  }
  g.fillPoints(mid, true);

  for (let l = 0; l < lobeCount; l++) {
    let lx = 0;
    [lx, seed] = seededRange(seed, -baseR * 0.95, baseR * 0.95);
    let ly = 0;
    [ly, seed] = seededRange(seed, -baseR * 0.65, baseR * 0.65);
    let lw = 0;
    [lw, seed] = seededRange(seed, 5, 12);
    let lh = 0;
    [lh, seed] = seededRange(seed, 0.45, 0.9);
    const tone = [0x320810, 0x3e0c14, 0x28060a, 0x1a0406][l % 4];
    g.fillStyle(tone, 1);
    g.fillEllipse(lx, ly, lw * scale, lw * lh * scale);
  }

  let coreR = 0;
  [coreR, seed] = seededRange(seed, 0.35, 0.58);
  g.fillStyle(0x461018, 1);
  g.fillEllipse(0, 0, baseR * coreR * 1.4, baseR * coreR);
}
