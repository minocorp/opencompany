const key = 'opencompany:reloaded-for-update';
const window_ = 10_000;

export function shouldReload(lastReload: number | null, now: number, online: boolean) {
  return online && (lastReload === null || now - lastReload > window_);
}

/** After a deploy, an open tab asks for code chunks that are gone; load the new version once. */
export function reloadOnStaleChunks() {
  window.addEventListener('vite:preloadError', (event) => {
    const last = sessionStorage.getItem(key);
    if (!shouldReload(last === null ? null : Number(last), Date.now(), navigator.onLine)) return;
    event.preventDefault();
    sessionStorage.setItem(key, String(Date.now()));
    location.reload();
  });
}
