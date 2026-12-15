import { page } from './page.ts';

const form = document.querySelector<HTMLFormElement>('#form')!;
const address = document.querySelector<HTMLInputElement>('#address')!;
const error = document.querySelector<HTMLElement>('#error')!;
const submit = document.querySelector<HTMLButtonElement>('#submit')!;

void page.currentServer().then((current) => {
  if (current && !address.value) address.value = current;
});

form.addEventListener('submit', (event) => {
  event.preventDefault();
  submit.disabled = true;
  submit.textContent = 'Connecting…';
  error.textContent = '';
  void page.connect(address.value).then((result) => {
    if (!result.error) return;
    error.textContent = result.error;
    submit.disabled = false;
    submit.textContent = 'Continue';
    address.focus();
  });
});
