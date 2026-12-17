import { Progress as ProgressPrimitive } from '@base-ui/react/progress';
import { cn } from '@opencompany/ui/lib/utils';

/**
 * A thin bar. `value` is done out of `max`; `started` adds a second segment after it for
 * work under way.
 */
function Progress({
  value,
  started = 0,
  max = 100,
  className,
  ...props
}: Omit<ProgressPrimitive.Root.Props, 'value' | 'children'> & {
  value: number;
  started?: number;
  max?: number;
}) {
  const share = (count: number) => (max > 0 ? Math.min(Math.max(count / max, 0), 1) * 100 : 0);
  return (
    <ProgressPrimitive.Root
      data-slot="progress"
      value={value}
      max={max}
      className={cn('w-full', className)}
      {...props}
    >
      <ProgressPrimitive.Track className="flex h-1.5 w-full overflow-hidden rounded-full bg-muted">
        <ProgressPrimitive.Indicator className="bg-primary transition-[width] duration-300" />
        {started > 0 && (
          <span
            data-slot="progress-started"
            className="bg-status-progress transition-[width] duration-300"
            style={{ width: `${share(started)}%` }}
          />
        )}
      </ProgressPrimitive.Track>
    </ProgressPrimitive.Root>
  );
}

export { Progress };
