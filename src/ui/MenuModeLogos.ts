/** Neon line-art logos for main-menu mode cards (matches Flatlined CRT / cyan accent look). */

export type MenuModeLogoId = 'tutorial' | 'survivor' | 'duel' | 'cosmetics' | 'settings';

const LOGO_SIZE = 72;

export function drawMenuModeLogo(
  g: Phaser.GameObjects.Graphics,
  id: MenuModeLogoId,
  accent: number,
): void {
  g.clear();
  const soft = Phaser.Display.Color.IntegerToColor(accent).lighten(40).color;
  g.lineStyle(2.5, accent, 0.95);
  g.fillStyle(accent, 0.12);

  switch (id) {
    case 'tutorial':
      drawTutorial(g, soft);
      break;
    case 'survivor':
      drawSurvivor(g, soft, accent);
      break;
    case 'duel':
      drawDuel(g, soft, accent);
      break;
    case 'cosmetics':
      drawCosmetics(g, soft, accent);
      break;
    case 'settings':
      drawSettings(g, soft);
      break;
    default:
      drawFallback(g);
      break;
  }
}

function drawTutorial(g: Phaser.GameObjects.Graphics, soft: number): void {
  // Open guide / coach board
  g.strokeRoundedRect(-22, -26, 44, 52, 4);
  g.lineStyle(2, soft, 0.7);
  g.lineBetween(-12, -12, 12, -12);
  g.lineBetween(-12, -2, 8, -2);
  g.lineBetween(-12, 8, 10, 8);
  // Play caret
  g.lineStyle(2.5, soft, 0.95);
  g.beginPath();
  g.moveTo(-4, 18);
  g.lineTo(8, 24);
  g.lineTo(-4, 30);
  g.closePath();
  g.strokePath();
}

function drawSurvivor(g: Phaser.GameObjects.Graphics, soft: number, accent: number): void {
  // Arena ring
  g.lineStyle(2.5, accent, 0.35);
  g.strokeCircle(0, 2, 28);
  g.lineStyle(2, soft, 0.55);
  g.strokeCircle(0, 2, 22);

  // Flatline → spike → flatline (survive the drop)
  g.lineStyle(3, accent, 1);
  g.beginPath();
  g.moveTo(-28, 4);
  g.lineTo(-14, 4);
  g.lineTo(-8, -16);
  g.lineTo(0, 20);
  g.lineTo(8, -6);
  g.lineTo(14, 4);
  g.lineTo(28, 4);
  g.strokePath();

  // Soft afterglow on the spike tip
  g.fillStyle(soft, 0.55);
  g.fillCircle(-8, -16, 2.5);
  g.fillCircle(0, 20, 2);
}

function drawDuel(g: Phaser.GameObjects.Graphics, soft: number, accent: number): void {
  // Facing fighters (simple chevron bodies)
  const fighter = (side: 1 | -1) => {
    const x = side * 18;
    g.lineStyle(2.5, accent, 0.95);
    g.strokeCircle(x, -10, 7);
    g.beginPath();
    g.moveTo(x, -2);
    g.lineTo(x - side * 8, 16);
    g.lineTo(x + side * 8, 16);
    g.closePath();
    g.strokePath();
    // Aim arm toward center
    g.lineBetween(x - side * 2, 4, side * 4, 2);
  };
  fighter(-1);
  fighter(1);

  // Center clash / VS bolt
  g.lineStyle(2, soft, 0.9);
  g.lineBetween(0, -22, 0, 22);
  g.fillStyle(accent, 0.25);
  g.fillCircle(0, 0, 7);
  g.lineStyle(2.5, soft, 1);
  g.strokeCircle(0, 0, 7);
  g.lineBetween(-4, -4, 4, 4);
  g.lineBetween(4, -4, -4, 4);
}

function drawCosmetics(g: Phaser.GameObjects.Graphics, soft: number, accent: number): void {
  // Cosmetic trail (comet) sweeping behind a crosshair
  g.lineStyle(3, accent, 0.35);
  g.beginPath();
  g.moveTo(-30, 10);
  g.lineTo(-12, 2);
  g.lineTo(2, -4);
  g.strokePath();
  g.lineStyle(2, soft, 0.7);
  g.beginPath();
  g.moveTo(-28, 16);
  g.lineTo(-10, 8);
  g.lineTo(0, 2);
  g.strokePath();

  // Sparkle beads on the trail
  g.fillStyle(soft, 0.85);
  g.fillCircle(-26, 12, 2);
  g.fillCircle(-16, 6, 2.5);
  g.fillCircle(-6, 0, 2);

  // Crosshair head (LOOK / aim cosmetics)
  g.lineStyle(2.5, accent, 1);
  g.strokeCircle(10, -8, 12);
  g.lineBetween(10, -24, 10, -18);
  g.lineBetween(10, 2, 10, 8);
  g.lineBetween(-6, -8, 0, -8);
  g.lineBetween(20, -8, 26, -8);
  g.fillStyle(accent, 0.5);
  g.fillCircle(10, -8, 3);
}

function drawSettings(g: Phaser.GameObjects.Graphics, soft: number): void {
  // Gear
  const teeth = 8;
  const outer = 26;
  const inner = 16;
  g.beginPath();
  for (let i = 0; i < teeth; i++) {
    const a0 = (i / teeth) * Math.PI * 2 - Math.PI / teeth;
    const a1 = ((i + 0.35) / teeth) * Math.PI * 2 - Math.PI / teeth;
    const a2 = ((i + 0.65) / teeth) * Math.PI * 2 - Math.PI / teeth;
    const a3 = ((i + 1) / teeth) * Math.PI * 2 - Math.PI / teeth;
    const p = (r: number, a: number) => ({ x: Math.cos(a) * r, y: Math.sin(a) * r });
    const o0 = p(outer, a0);
    const o1 = p(outer, a1);
    const i1 = p(inner, a1);
    const i2 = p(inner, a2);
    const o2 = p(outer, a2);
    const o3 = p(outer, a3);
    if (i === 0) g.moveTo(o0.x, o0.y);
    else g.lineTo(o0.x, o0.y);
    g.lineTo(o1.x, o1.y);
    g.lineTo(i1.x, i1.y);
    g.lineTo(i2.x, i2.y);
    g.lineTo(o2.x, o2.y);
    g.lineTo(o3.x, o3.y);
  }
  g.closePath();
  g.strokePath();
  g.lineStyle(2.5, soft, 0.95);
  g.strokeCircle(0, 0, 7);
}

function drawFallback(g: Phaser.GameObjects.Graphics): void {
  g.strokeCircle(0, 0, 22);
  g.lineBetween(-10, 0, 10, 0);
  g.lineBetween(0, -10, 0, 10);
}

export function menuModeLogoSize(): number {
  return LOGO_SIZE;
}
