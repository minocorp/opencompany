import { useQuery } from '@tanstack/react-query';
import { ChevronsUpDownIcon, FolderIcon } from 'lucide-react';
import { Button } from '@opencompany/ui/components/button';
import { OptionPicker } from '@/shared/ui';
import { categoriesQuery } from '../api/categories.ts';

export function CategoryPicker({
  workspaceId,
  value,
  onChange,
}: {
  workspaceId: string;
  value: string | null;
  onChange: (categoryId: string | null) => void;
}) {
  const { data: categories = [] } = useQuery(categoriesQuery(workspaceId));
  return (
    <OptionPicker<string | null>
      placeholder="Choose a category…"
      align="start"
      trigger={
        <Button type="button" variant="outline" className="justify-between font-normal">
          {categories.find(({ id }) => id === value)?.name ?? 'No category'}
          <ChevronsUpDownIcon className="text-muted-foreground" />
        </Button>
      }
      options={[
        { value: null, label: 'No category' },
        ...categories.map((category) => ({
          value: category.id,
          label: category.name,
          icon: <FolderIcon className="size-4 text-muted-foreground" />,
        })),
      ]}
      selected={(option) => option === value}
      onSelect={onChange}
    />
  );
}
