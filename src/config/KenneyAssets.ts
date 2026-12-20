/** Kenney Top-Down Shooter asset paths and texture keys */
export const KENNEY_BASE = 'assets/sprites/kenney_top-down-shooter';

export const KENNEY = {
  atlas: 'kenney_characters',
  atlasImage: `${KENNEY_BASE}/Spritesheet/spritesheet_characters.png`,
  atlasXml: `${KENNEY_BASE}/Spritesheet/spritesheet_characters.xml`,

  playerFrame: 'manBlue_gun.png',

  enemyFrames: {
    guard: 'soldier1_stand.png',
    patrol: 'manBrown_stand.png',
    chase: 'zoimbie1_gun.png',
    shooter: 'hitman1_gun.png',
    runner: 'survivor1_gun.png',
    tank: 'robot1_stand.png',
    mortar_handler: 'robot1_machine.png',
    ceo: 'survivor1_hold.png',
  } as const,

  floor: 'kenney_floor',
  floorAlt: 'kenney_floor_alt',
  wall: 'kenney_wall',
  glass: 'kenney_glass',

  bullet: 'kenney_bullet',
  enemyBullet: 'kenney_enemy_bullet',
  upgrade: 'kenney_upgrade',
  grenade: 'kenney_grenade',
} as const;

export type KenneyEnemyFrameKey = keyof typeof KENNEY.enemyFrames;

export function getEnemyFrame(type: string): string {
  const key = type as KenneyEnemyFrameKey;
  return KENNEY.enemyFrames[key] ?? KENNEY.enemyFrames.guard;
}

/** Display size for character sprites in-world (Kenney frames are ~50×43) */
export const CHARACTER_DISPLAY_SIZE = { width: 40, height: 36 };
