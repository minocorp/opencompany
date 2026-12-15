import type { ProjectHealth, ProjectStatus } from '../api/projects.ts';

export const projectStatuses: { value: ProjectStatus; label: string; color: string }[] = [
  { value: 'planned', label: 'Planned', color: 'var(--status-todo)' },
  { value: 'started', label: 'In progress', color: 'var(--status-progress)' },
  { value: 'paused', label: 'Paused', color: 'var(--status-paused)' },
  { value: 'completed', label: 'Completed', color: 'var(--status-done)' },
  { value: 'canceled', label: 'Canceled', color: 'var(--status-canceled)' },
];

export const projectHealths: { value: ProjectHealth; label: string; color: string }[] = [
  { value: 'on_track', label: 'On track', color: 'var(--success)' },
  { value: 'at_risk', label: 'At risk', color: 'var(--warning)' },
  { value: 'off_track', label: 'Off track', color: 'var(--destructive)' },
];

export const statusOf = (status: ProjectStatus) =>
  projectStatuses.find(({ value }) => value === status)!;

export const healthOf = (health: ProjectHealth) =>
  projectHealths.find(({ value }) => value === health)!;
