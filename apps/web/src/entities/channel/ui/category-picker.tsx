import { useQuery } from '@tanstack/react-query';
import { ChevronsUpDownIcon, FolderIcon } from 'lucide-react';
import { Button } from '@opencompany/ui/components/button';
import { useFieldId } from '@opencompany/ui/components/field';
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
  const id = useFieldId();
  const { data: categories = [] } = useQuery(categoriesQuery(workspaceId));
  return (
    <OptionPicker<string | null>
      placeholder="Choose a category…"
      align="start"
      trigger={
        <Button id={id} type="button" variant="field">
          {categories.find(({ id }) => id === value)?.name ?? 'No category'}
          <ChevronsUpDownIcon className="text-muted-foreground" />
        </Button>
      }
      options={[
        { value: null, label: 'No category' },
        ...categories.map((category) => ({
          value: category.id,
          label: category.name,
          icon: <FolderIcon className="text-muted-foreground" />,
        })),
      ]}
      selected={(option) => option === value}
      onSelect={onChange}
    />
  );
}
