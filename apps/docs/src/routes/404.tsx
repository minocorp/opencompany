import { createFileRoute } from '@tanstack/react-router';
import { NotFound } from '../components/not-found.tsx';

/** Becomes 404.html, which Cloudflare Pages answers unknown addresses with. */
export const Route = createFileRoute('/404')({ component: NotFound });
