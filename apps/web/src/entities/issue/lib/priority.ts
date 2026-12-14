export const priorities = [
  { value: 0, label: 'No priority' },
  { value: 1, label: 'Urgent' },
  { value: 2, label: 'High' },
  { value: 3, label: 'Medium' },
  { value: 4, label: 'Low' },
] as const;

export const priorityLabel = (value: number) =>
  priorities.find((priority) => priority.value === value)?.label ?? 'No priority';
