const tolerance = 2000;

let offset = 0;

export function observeServerTime(header: string | null) {
  const server = header ? Date.parse(header) : Number.NaN;
  if (Number.isNaN(server)) return;
  const drift = server - Date.now();
  offset = Math.abs(drift) > tolerance ? drift : 0;
}

export function now() {
  return Date.now() + offset;
}
