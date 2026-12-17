import { Switch as SwitchPrimitive } from '@base-ui/react/switch';
import { useFieldId } from '@opencompany/ui/components/field';
import { cn } from '@opencompany/ui/lib/utils';

function Switch({ className, id, ...props }: SwitchPrimitive.Root.Props) {
  const fieldId = useFieldId();
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      id={id ?? fieldId}
      className={cn(
        'peer inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full bg-control/45 p-0.5 transition-colors disabled:cursor-not-allowed disabled:opacity-50 data-checked:bg-primary',
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className="pointer-events-none block size-4 rounded-full bg-background shadow-sm transition-transform data-checked:translate-x-4 dark:data-unchecked:bg-foreground dark:data-checked:bg-primary-foreground"
      />
    </SwitchPrimitive.Root>
  );
}

export { Switch };
