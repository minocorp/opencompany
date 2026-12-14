import { useQuery } from '@tanstack/react-query';
import { buttonVariants } from '@opencompany/ui/components/button';
import { authOptionsQuery, googleSignInHref } from '@/shared/api';
import { GoogleMark } from '@/shared/ui';

export function GoogleOption({ redirect }: { redirect: string | undefined }) {
  const { data: options } = useQuery(authOptionsQuery());
  if (!options?.google) return null;
  return (
    <div className="mb-4 grid gap-4">
      <a
        href={googleSignInHref({ redirect })}
        className={buttonVariants({ variant: 'outline', className: 'w-full' })}
      >
        <GoogleMark className="size-4" />
        Continue with Google
      </a>
      <div className="flex items-center gap-3 text-xs text-muted-foreground">
        <span className="h-px flex-1 bg-border" />
        or
        <span className="h-px flex-1 bg-border" />
      </div>
    </div>
  );
}
