import * as React from 'react';
import { Avatar as AvatarPrimitive } from '@base-ui/react/avatar';
import { cn } from 'cn';

const hues = [15, 35, 55, 145, 165, 185, 210, 235, 260, 285, 310, 335];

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
  const to = from + 25 + ((value >>> 8) % 30);
  const angle = 90 + ((value >>> 16) % 4) * 45;
  return `linear-gradient(${angle}deg, oklch(0.82 0.1 ${from}), oklch(0.6 0.15 ${to}))`;
}

const badgeCutout =
  'group-has-data-[slot=avatar-badge]/avatar:[mask:radial-gradient(22%_22%_at_85%_85%,transparent_98%,#000_100%)]';

function Avatar({
  className,
  size = 'default',
  ...props
}: AvatarPrimitive.Root.Props & {
  size?: 'default' | 'sm' | 'lg';
}) {
  return (
    <AvatarPrimitive.Root
      data-slot="avatar"
      data-size={size}
      className={cn(
        'group/avatar @container relative flex size-8 shrink-0 rounded-full select-none data-[size=lg]:size-10 data-[size=sm]:size-6',
        className,
      )}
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

function AvatarFallback({
  className,
  seed,
  ...props
}: AvatarPrimitive.Fallback.Props & { seed?: string }) {
  return (
    <AvatarPrimitive.Fallback
      data-slot="avatar-fallback"
      className={cn(
        'flex size-full items-center justify-center rounded-[inherit] bg-muted text-[length:max(0.5rem,38cqi)] leading-none font-medium text-muted-foreground [&>svg]:size-[55%]',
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

function AvatarGroup({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="avatar-group"
      className={cn(
        'group/avatar-group flex -space-x-2 *:data-[slot=avatar]:ring-2 *:data-[slot=avatar]:ring-background',
        className,
      )}
      {...props}
    />
  );
}

function AvatarGroupCount({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="avatar-group-count"
      className={cn(
        'relative flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium text-muted-foreground tabular-nums ring-2 ring-background group-has-data-[size=lg]/avatar-group:size-10 group-has-data-[size=sm]/avatar-group:size-6 [&>svg]:size-4',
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
