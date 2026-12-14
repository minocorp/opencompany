import { createFileRoute } from '@tanstack/react-router';
import { NewWorkspacePage } from '@/pages/new-workspace';

export const Route = createFileRoute('/_authed/new')({
  component: NewWorkspacePage,
});
