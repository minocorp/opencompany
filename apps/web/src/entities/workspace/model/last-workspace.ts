const key = 'opencompany:last-workspace';

export const lastWorkspace = {
  get: () => localStorage.getItem(key),
  set: (slug: string) => localStorage.setItem(key, slug),
};
