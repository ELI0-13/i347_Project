/**
 * Base URL for `public/` assets, derived from the current page URL.
 * Fixes subfolder deploys where `assets/...` would otherwise resolve to the site root.
 */
export function getAssetBase(): string {
  const { origin, pathname } = window.location;
  const dir = pathname.endsWith('/')
    ? pathname
    : `${pathname.replace(/\/[^/]*$/, '')}/`;
  return `${origin}${dir}`;
}

/** Resolve a `public/` path (`assets/...`) for fetch or Phaser loads. */
export function resolvePublicAsset(path: string): string {
  if (!path) return path;
  if (
    path.startsWith('blob:') ||
    path.startsWith('data:') ||
    path.startsWith('http://') ||
    path.startsWith('https://')
  ) {
    return path;
  }
  const normalized = path.replace(/^\//, '');
  return new URL(normalized, getAssetBase()).href;
}

/** Resolve catalog paths for Phaser's loader (full URL — no setPath join). */
export function resolvePhaserAsset(path: string): string {
  return resolvePublicAsset(path);
}
