import { useQuery } from '@tanstack/react-query';
import { ChevronRightIcon, PlusIcon } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { Button } from '@opencompany/ui/components/button';
import { cn } from '@opencompany/ui/lib/utils';
import { labelsQuery, teamsQuery, type Issue } from '@/entities/issue';
import type { Workspace } from '@/entities/workspace';
import { useListKeyboard } from '../model/keyboard.ts';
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
  useListKeyboard(list);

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
      {groups
        .filter((group) => group.issues.length > 0 || group.onCreate)
        .map((group) => {
          const collapsed = Boolean(group.collapsed) !== toggled.has(group.key);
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
                  />
                ))}
            </section>
          );
        })}
    </div>
  );
}
