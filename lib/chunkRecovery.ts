export function isChunkLoadError(error: unknown): boolean {
  if (!error) return false;
  const name =
    typeof error === 'object' && error !== null && 'name' in error
      ? String((error as { name?: unknown }).name || '')
      : '';
  const message =
    typeof error === 'object' && error !== null && 'message' in error
      ? String((error as { message?: unknown }).message || '')
      : String(error);

  return /ChunkLoadError|Loading chunk|Failed to load chunk|dynamically imported module|Failed to fetch dynamically imported/i.test(
    `${name} ${message}`
  );
}

export function tryRecoverChunkLoad(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const key = 'chunk_reload_at';
    const last = Number(window.sessionStorage.getItem(key) || '0');
    if (!last || Date.now() - last > 15000) {
      window.sessionStorage.setItem(key, String(Date.now()));
      window.location.reload();
      return true;
    }
  } catch {
    // ignore storage errors
  }
  return false;
}
