import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { errorMessage, orpc, type Inputs } from '@/shared/api';
import type { Project } from '../api/projects.ts';

type ProjectChanges = Omit<Inputs['projects']['update'], 'projectId'>;

export function useUpdateProject() {
  const queryClient = useQueryClient();
  const { mutate } = useMutation(
    orpc.projects.update.mutationOptions({
      onMutate: async ({ projectId, ...changes }) => {
        await queryClient.cancelQueries({ queryKey: orpc.projects.key() });
        const defined = Object.fromEntries(
          Object.entries(changes).filter(([, value]) => value !== undefined),
        ) as Partial<Project>;
        const apply = (project: Project) =>
          project.id === projectId ? { ...project, ...defined } : project;
        queryClient.setQueriesData<Project[]>({ queryKey: orpc.projects.list.key() }, (projects) =>
          projects?.map(apply),
        );
        queryClient.setQueriesData<Project>({ queryKey: orpc.projects.get.key() }, (project) =>
          project ? apply(project) : project,
        );
      },
      onError: (error) => toast.error(errorMessage(error)),
      onSettled: () => queryClient.invalidateQueries({ queryKey: orpc.projects.key() }),
    }),
  );
  return (project: Pick<Project, 'id'>, changes: ProjectChanges) =>
    mutate({ projectId: project.id, ...changes });
}
