import { COLORS } from '../config/GameConfig';

/** Shared panel chrome — keep menus / overlays visually consistent. */
export const UI_CHROME = {
  font: 'Courier New',
  panelFill: 0x0a0a12,
  panelFillAlt: 0x12121c,
  panelFillSoft: 0x14141f,
  rowFill: 0x14141f,
  stroke: COLORS.neonCyan,
  strokeStrong: 0.55,
  strokeSoft: 0.35,
  strokeMuted: 0.22,
  dimScrim: 0.86,
  hintColor: '#555566',
  mutedColor: '#667788',
  titlePink: '#ff006e',
  accentCyan: '#00f5d4',
} as const;

/** Shared vertical lane for temporary center banners (toast / wave / streak). */
export const GAMEPLAY_BANNER_Y = 112;
