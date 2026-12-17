import * as React from 'react';
import { mergeProps } from '@base-ui/react/merge-props';
import { useRender } from '@base-ui/react/use-render';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@opencompany/ui/lib/utils';

/** A list of items. Render each `Item` as `<li>` with `render`, or pass `role="listitem"`. */
function ItemGroup({ className, ...props }: React.ComponentProps<'ul'>) {
  return (
    <ul data-slot="item-group" className={cn('grid grid-cols-1 gap-0.5', className)} {...props} />
  );
}

/** A 36px list row: leading media, a title that truncates, and trailing actions. */
const itemVariants = cva(
  'group/item flex min-h-9 w-full min-w-0 items-center gap-3 rounded-lg px-4 py-1.5 text-sm transition-colors duration-100 [a]:hover:bg-muted',
  {
    variants: {
      variant: {
        default: '',
        muted: 'bg-muted/50',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

function Item({
  className,
  variant = 'default',
  render,
  ...props
}: useRender.ComponentProps<'div'> & VariantProps<typeof itemVariants>) {
  return useRender({
    defaultTagName: 'div',
    props: mergeProps<'div'>(
      {
        className: cn(itemVariants({ variant }), className),
      },
      props,
    ),
    render,
    state: {
      slot: 'item',
      variant,
    },
  });
}

const itemMediaVariants = cva(
  'flex shrink-0 items-center justify-center gap-2 group-has-data-[slot=item-description]/item:self-start [&_svg]:pointer-events-none',
  {
    variants: {
      variant: {
        default: '',
        icon: "text-muted-foreground [&_svg:not([class*='size-'])]:size-4",
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

function ItemMedia({
  className,
  variant = 'default',
  ...props
}: React.ComponentProps<'div'> & VariantProps<typeof itemMediaVariants>) {
  return (
    <div
      data-slot="item-media"
      data-variant={variant}
      className={cn(itemMediaVariants({ variant }), className)}
      {...props}
    />
  );
}

function ItemContent({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="item-content"
      className={cn('flex min-w-0 flex-1 flex-col gap-0.5', className)}
      {...props}
    />
  );
}

/**
 * One line that truncates. To put a badge beside the name, make the title `flex` and wrap the
 * name in `<span className="truncate">`.
 */
function ItemTitle({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="item-title"
      className={cn('min-w-0 truncate leading-snug font-medium', className)}
      {...props}
    />
  );
}

function ItemDescription({ className, ...props }: React.ComponentProps<'p'>) {
  return (
    <p
      data-slot="item-description"
      className={cn(
        'line-clamp-2 text-sm leading-snug text-muted-foreground [&>a]:underline [&>a]:underline-offset-4 [&>a:hover]:text-foreground',
        className,
      )}
      {...props}
    />
  );
}

function ItemActions({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="item-actions"
      className={cn('flex shrink-0 items-center gap-1', className)}
      {...props}
    />
  );
}

export { Item, ItemMedia, ItemContent, ItemActions, ItemGroup, ItemTitle, ItemDescription };
