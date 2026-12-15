import { page } from './page.ts';

const list = document.querySelector<HTMLElement>('#sources')!;
const share = document.querySelector<HTMLButtonElement>('#share')!;
const audio = document.querySelector<HTMLInputElement>('#audio')!;
document.querySelector<HTMLElement>('#audio-option')!.hidden =
  new URLSearchParams(location.search).get('audio') !== 'available';

let chosen: string | null = null;
const buttons: HTMLButtonElement[] = [];

function select(id: string) {
  chosen = id;
  share.disabled = false;
  for (const button of buttons) {
    const on = button.dataset.id === id;
    button.setAttribute('aria-checked', String(on));
    button.tabIndex = on ? 0 : -1;
  }
}

void page.sources().then((sources) => {
  // Screens first, then windows, as people usually share a whole screen.
  for (const source of [...sources].sort((a, b) => Number(b.screen) - Number(a.screen))) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'source';
    button.setAttribute('role', 'radio');
    button.setAttribute('aria-checked', 'false');
    button.dataset.id = source.id;
    const image = document.createElement('img');
    image.src = source.thumbnail;
    image.alt = '';
    const name = document.createElement('span');
    name.textContent =
      source.screen && sources.filter((s) => s.screen).length === 1 ? 'Entire screen' : source.name;
    button.append(image, name);
    button.addEventListener('click', () => select(source.id));
    button.addEventListener('dblclick', () => {
      select(source.id);
      share.click();
    });
    buttons.push(button);
    list.append(button);
  }
  const first = buttons[0];
  if (first) {
    select(first.dataset.id!);
    first.focus();
  }
});

list.addEventListener('keydown', (event) => {
  const index = buttons.findIndex((button) => button.dataset.id === chosen);
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
  if (step === undefined || index < 0) return;
  event.preventDefault();
  const next = buttons[(index + step + buttons.length) % buttons.length]!;
  select(next.dataset.id!);
  next.focus();
});

share.addEventListener('click', () => {
  if (chosen) page.choose({ id: chosen, audio: audio.checked });
});
document.querySelector('#cancel')!.addEventListener('click', () => page.choose(null));
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') page.choose(null);
});
