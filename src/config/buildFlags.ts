// Flags Docker. Si VITE_* n'est pas défini, le jeu lancé hors Docker ne change pas.
export const ADMIN_CONSOLE_BUILT = import.meta.env.VITE_ADMIN_CONSOLE !== 'false';

export const ADMIN_CONSOLE_UNLOCKED = import.meta.env.VITE_ADMIN_CONSOLE === 'true';

export const TEST_MUSIC_BUILT = import.meta.env.VITE_INCLUDE_TEST_MUSIC !== 'false';

export const APP_ENV_LABEL = import.meta.env.VITE_APP_ENV ?? '';
