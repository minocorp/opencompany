import { useMutation } from '@tanstack/react-query';
import { orpc, useOptimisticUpdate, type Inputs } from '@/shared/api';
import type { Project } from '../api/projects.ts';

type ProjectChanges = Omit<Inputs['projects']['update'], 'projectId'>;

export function useUpdateProject() {
  const optimistic = useOptimisticUpdate({
    idKey: 'projectId',
    all: orpc.projects.key(),
    list: orpc.projects.list.key(),
    one: orpc.projects.get.key(),
  });
  const { mutate } = useMutation(orpc.projects.update.mutationOptions(optimistic));
  return (project: Pick<Project, 'id'>, changes: ProjectChanges) =>
    mutate({ projectId: project.id, ...changes });
}
