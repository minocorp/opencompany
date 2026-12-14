import type { ProjectHealth, ProjectStatus } from '../api/projects.ts';

export const projectStatuses: { value: ProjectStatus; label: string; color: string }[] = [
  { value: 'planned', label: 'Planned', color: '#a1a1aa' },
  { value: 'started', label: 'In progress', color: '#eab308' },
  { value: 'paused', label: 'Paused', color: '#f97316' },
  { value: 'completed', label: 'Completed', color: '#22c55e' },
  { value: 'canceled', label: 'Canceled', color: '#71717a' },
];

export const projectHealths: { value: ProjectHealth; label: string; color: string }[] = [
  { value: 'on_track', label: 'On track', color: '#16a34a' },
  { value: 'at_risk', label: 'At risk', color: '#d97706' },
  { value: 'off_track', label: 'Off track', color: '#dc2626' },
];

export const statusOf = (status: ProjectStatus) =>
  projectStatuses.find(({ value }) => value === status)!;

export const healthOf = (health: ProjectHealth) =>
  projectHealths.find(({ value }) => value === health)!;
