export type BoardView = 'list' | 'board';

const keyFor = (teamId: string) => `opencompany:team-view:${teamId}`;

export function storedView(teamId: string): BoardView {
  return localStorage.getItem(keyFor(teamId)) === 'board' ? 'board' : 'list';
}

export function storeView(teamId: string, view: BoardView) {
  localStorage.setItem(keyFor(teamId), view);
}
