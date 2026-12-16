import { useQuery } from '@tanstack/react-query';
import { buttonVariants } from '@opencompany/ui/components/button';
import { authOptionsQuery, googleSignInHref } from '../api/index.ts';
import { GoogleMark } from './google-mark.tsx';

export function GoogleButton({ redirect }: { redirect: string | undefined }) {
  return (
    <a
      href={googleSignInHref({ redirect })}
      className={buttonVariants({ variant: 'outline', className: 'w-full' })}
    >
      <GoogleMark className="size-4" />
      Continue with Google
    </a>
  );
}

export function GoogleOption({ redirect }: { redirect: string | undefined }) {
  const { data: options } = useQuery(authOptionsQuery());
  if (!options?.google) return null;
  return (
    <div className="mb-4 grid gap-4">
      <GoogleButton redirect={redirect} />
      <p className="text-center text-xs text-muted-foreground">or</p>
    </div>
  );
}
