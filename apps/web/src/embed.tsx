import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Embed } from './app/entrypoint/embed.tsx';
import './app/styles/index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Embed />
  </StrictMode>,
);
