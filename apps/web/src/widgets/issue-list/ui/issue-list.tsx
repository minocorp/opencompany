import { useQuery } from '@tanstack/react-query';
import { ChevronRightIcon, PlusIcon } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { Button } from '@opencompany/ui/components/button';
import { cn } from '@opencompany/ui/lib/utils';
import { labelsQuery, teamsQuery, type Issue } from '@/entities/issue';
import type { Workspace } from '@/entities/workspace';
import { useListKeyboard } from '../model/keyboard.ts';
import { BulkActions } from './bulk-actions.tsx';
import { IssueRow } from './issue-row.tsx';

type IssueGroup = {
  key: string;
  title: string;
  icon: ReactNode;
  issues: Issue[];
  collapsed?: boolean;
  onCreate?: () => void;
};

export function IssueList({ groups, workspace }: { groups: IssueGroup[]; workspace: Workspace }) {
  const list = useRef<HTMLDivElement>(null);
  const { data: teams = [] } = useQuery(teamsQuery(workspace.id));
  const { data: labels = [] } = useQuery(labelsQuery(workspace.id));
  const [toggled, setToggled] = useState<ReadonlySet<string>>(new Set());
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const anchor = useRef<string | null>(null);

  const shown = groups.filter((group) => group.issues.length > 0);
  const isCollapsed = (group: IssueGroup) => Boolean(group.collapsed) !== toggled.has(group.key);
  const visible = shown.flatMap((group) => (isCollapsed(group) ? [] : group.issues));
  const selected = visible.filter((issue) => chosen.has(issue.id));
  const selecting = selected.length > 0;

  const select = (issueId: string, range: boolean) => {
    const from = anchor.current ? visible.findIndex(({ id }) => id === anchor.current) : -1;
    const to = visible.findIndex(({ id }) => id === issueId);
    setChosen((previous) => {
      const next = new Set(previous);
      if (range && from >= 0 && to >= 0) {
        const on = !previous.has(issueId);
        for (const issue of visible.slice(Math.min(from, to), Math.max(from, to) + 1)) {
          if (on) next.add(issue.id);
          else next.delete(issue.id);
        }
      } else if (!next.delete(issueId)) next.add(issueId);
      return next;
    });
    anchor.current = issueId;
  };
  const clear = () => setChosen(new Set());
  useListKeyboard(list, { select, clear, selecting });

  const teamsById = new Map(teams.map((team) => [team.id, team]));
  const labelsById = new Map(labels.map((label) => [label.id, label]));
  const toggle = (key: string) =>
    setToggled((previous) => {
      const next = new Set(previous);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  return (
    <div ref={list}>
      {shown.map((group) => {
        const collapsed = isCollapsed(group);
        return (
          <section key={group.key} aria-label={group.title}>
            <header className="sticky top-0 z-20 flex h-9 items-center gap-1 border-b bg-muted/60 pr-2 pl-2 text-sm backdrop-blur">
              <button
                type="button"
                aria-expanded={!collapsed}
                className="flex h-7 min-w-0 flex-1 items-center gap-2 rounded-md px-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
                onClick={() => toggle(group.key)}
              >
                <ChevronRightIcon
                  className={cn(
                    'size-3.5 shrink-0 text-muted-foreground transition-transform',
                    !collapsed && 'rotate-90',
                  )}
                />
                {group.icon}
                <h2 className="font-medium">{group.title}</h2>
                <span className="text-muted-foreground">{group.issues.length}</span>
              </button>
              {group.onCreate && (
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label={`New issue in ${group.title}`}
                  onClick={group.onCreate}
                >
                  <PlusIcon />
                </Button>
              )}
            </header>
            {!collapsed &&
              group.issues.map((issue) => (
                <IssueRow
                  key={issue.id}
                  issue={issue}
                  team={teamsById.get(issue.teamId)}
                  labels={labelsById}
                  workspace={workspace}
                  selected={chosen.has(issue.id)}
                  selecting={selecting}
                  onSelect={(range) => select(issue.id, range)}
                />
              ))}
          </section>
        );
      })}
      {selecting && (
        <BulkActions issues={selected} teams={teamsById} workspace={workspace} onClear={clear} />
      )}
    </div>
  );
}
