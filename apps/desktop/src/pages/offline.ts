import { page } from './page.ts';

const params = new URLSearchParams(location.search);
const server = params.get('server');
const detail = document.querySelector<HTMLElement>('#detail')!;
if (server)
  detail.textContent = `opencompany couldn’t load ${server}. Check your connection, then try again.`;

document.querySelector('#retry')!.addEventListener('click', () => page.retry());
document.querySelector('#change')!.addEventListener('click', () => page.changeServer());
// Try again by itself when the connection comes back.
window.addEventListener('online', () => page.retry());
