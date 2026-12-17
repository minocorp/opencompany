import * as React from 'react';
import { Avatar as AvatarPrimitive } from '@base-ui/react/avatar';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@opencompany/ui/lib/utils';

const hues = [25, 60, 95, 150, 185, 220, 250, 280, 310, 345];

function hash(seed: string) {
  let value = 2166136261;
  for (let index = 0; index < seed.length; index++) {
    value ^= seed.charCodeAt(index);
    value = Math.imul(value, 16777619);
  }
  return value >>> 0;
}

function avatarGradient(seed: string) {
  const value = hash(seed);
  const from = hues[value % hues.length]!;
  const to = from + 10 + ((value >>> 8) % 20);
  const angle = 90 + ((value >>> 16) % 4) * 45;
  return `linear-gradient(${angle}deg, oklch(0.8 0.07 ${from}), oklch(0.66 0.1 ${to}))`;
}

const badgeCutout =
  'group-has-data-[slot=avatar-badge]/avatar:[mask:radial-gradient(22%_22%_at_85%_85%,transparent_98%,#000_100%)]';

/**
 * People are circles; bots and workspaces are `square`. `xs` is the 16px leading glyph of a row.
 */
const avatarVariants = cva('group/avatar relative flex shrink-0 select-none', {
  variants: {
    size: {
      xs: 'size-4',
      sm: 'size-6',
      default: 'size-8',
      lg: 'size-10',
      xl: 'size-12',
      '2xl': 'size-16',
    },
    shape: {
      circle: 'rounded-full',
      square: 'rounded-[28%]',
    },
  },
  defaultVariants: {
    size: 'default',
    shape: 'circle',
  },
});

function Avatar({
  className,
  size = 'default',
  shape = 'circle',
  ...props
}: AvatarPrimitive.Root.Props & VariantProps<typeof avatarVariants>) {
  return (
    <AvatarPrimitive.Root
      data-slot="avatar"
      data-size={size}
      data-shape={shape}
      className={cn(avatarVariants({ size, shape }), className)}
      {...props}
    />
  );
}

function AvatarImage({ className, ...props }: AvatarPrimitive.Image.Props) {
  return (
    <AvatarPrimitive.Image
      data-slot="avatar-image"
      className={cn(
        'aspect-square size-full rounded-[inherit] object-cover',
        badgeCutout,
        className,
      )}
      {...props}
    />
  );
}

/** A gradient seeded by the id, or a muted square holding an icon. Never letters. */
function AvatarFallback({
  className,
  seed,
  ...props
}: AvatarPrimitive.Fallback.Props & { seed?: string }) {
  return (
    <AvatarPrimitive.Fallback
      data-slot="avatar-fallback"
      className={cn(
        'flex size-full items-center justify-center rounded-[inherit] bg-muted text-muted-foreground [&>svg]:size-[55%]',
        badgeCutout,
        className,
      )}
      {...(seed && { style: { backgroundImage: avatarGradient(seed) } })}
      {...props}
    />
  );
}

function AvatarBadge({ className, ...props }: React.ComponentProps<'span'>) {
  return (
    <span
      data-slot="avatar-badge"
      className={cn(
        'absolute right-0 bottom-0 z-10 inline-flex size-[30%] min-h-1.5 min-w-1.5 items-center justify-center rounded-full bg-primary text-primary-foreground select-none [&>svg]:size-[70%]',
        className,
      )}
      {...props}
    />
  );
}

/** Overlapping avatars, each cut out of the background behind it. */
function AvatarGroup({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="avatar-group"
      className={cn(
        'group/avatar-group flex -space-x-1.5 *:data-[slot=avatar]:ring-2 *:data-[slot=avatar]:ring-background',
        className,
      )}
      {...props}
    />
  );
}

/** The "+3" after the avatars a group has no room for. */
function AvatarGroupCount({ className, ...props }: React.ComponentProps<'span'>) {
  return (
    <span
      data-slot="avatar-group-count"
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center rounded-full bg-muted px-1.5 text-2xs font-medium text-muted-foreground tabular-nums ring-2 ring-background',
        className,
      )}
      {...props}
    />
  );
}

export {
  Avatar,
  AvatarImage,
  AvatarFallback,
  AvatarGroup,
  AvatarGroupCount,
  AvatarBadge,
  avatarGradient,
};
