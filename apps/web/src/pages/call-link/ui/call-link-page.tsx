import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { MicIcon, MicOffIcon, VideoIcon, VideoOffIcon } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Button } from '@opencompany/ui/components/button';
import { Input } from '@opencompany/ui/components/input';
import { Spinner } from '@opencompany/ui/components/spinner';
import { callLinkQuery, devicePreference, type CallLinkLookup } from '@/entities/call';
import { CallProvider, CallStage, useCallSession } from '@/features/call';
import { auth, client, errorMessage, orpc } from '@/shared/api';
import { useDocumentTitle } from '@/shared/lib';

export function CallLinkPage({ code }: { code: string }) {
  return (
    <CallProvider>
      <CallLink code={code} />
    </CallProvider>
  );
}

function Screen({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-svh items-center justify-center bg-muted/40 p-6">
      <div className="grid w-full max-w-sm gap-6 rounded-xl border bg-background p-6 shadow-sm">
        {children}
      </div>
    </main>
  );
}

function CallLink({ code }: { code: string }) {
  const session = useCallSession();
  const lookup = useQuery(callLinkQuery(code));
  const [left, setLeft] = useState(false);
  const [previousCallId, setPreviousCallId] = useState(session.callId);
  if (previousCallId !== session.callId) {
    setPreviousCallId(session.callId);
    setLeft(previousCallId !== null && session.callId === null);
  }
  useDocumentTitle(lookup.data?.title, lookup.data?.workspace.name ?? 'opencompany');

  if (lookup.isError)
    return (
      <Screen>
        <Heading title="This link doesn’t work" detail={errorMessage(lookup.error)} />
      </Screen>
    );
  if (!lookup.data)
    return (
      <main className="flex min-h-svh items-center justify-center">
        <Spinner />
      </main>
    );

  const link = lookup.data;
  if (session.callId)
    return (
      <main className="h-svh">
        <CallStage
          callId={session.callId}
          title={link.title}
          canAdmit={link.access === 'member'}
          onMinimize={undefined}
          onCopyLink={undefined}
        />
      </main>
    );

  return (
    <Screen>
      {left ? (
        <Heading title="You left the call" detail={link.title} />
      ) : (
        <Heading title={link.title} detail={link.workspace.name} />
      )}
      <Lobby code={code} link={link} />
    </Screen>
  );
}

function Heading({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="grid gap-1 text-center">
      <h1 className="text-xl font-semibold">{title}</h1>
      <p className="text-sm text-muted-foreground">{detail}</p>
    </div>
  );
}

function DeviceToggles() {
  const [preference, setPreference] = useState(devicePreference.get());
  const toggle = (device: 'microphone' | 'camera') => {
    devicePreference.set({ [device]: !preference[device] });
    setPreference(devicePreference.get());
  };
  return (
    <div className="flex justify-center gap-2">
      <Button
        variant={preference.microphone ? 'secondary' : 'outline'}
        size="icon-lg"
        className="rounded-full"
        aria-label={preference.microphone ? 'Join muted' : 'Join with microphone on'}
        aria-pressed={preference.microphone}
        onClick={() => toggle('microphone')}
      >
        {preference.microphone ? <MicIcon /> : <MicOffIcon />}
      </Button>
      <Button
        variant={preference.camera ? 'secondary' : 'outline'}
        size="icon-lg"
        className="rounded-full"
        aria-label={preference.camera ? 'Join with camera off' : 'Join with camera on'}
        aria-pressed={preference.camera}
        onClick={() => toggle('camera')}
      >
        {preference.camera ? <VideoIcon /> : <VideoOffIcon />}
      </Button>
    </div>
  );
}

function Lobby({ code, link }: { code: string; link: CallLinkLookup }) {
  const session = useCallSession();
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [requestId, setRequestId] = useState<string | null>(null);

  const enter = useMutation(
    orpc.callLinks.enter.mutationOptions({
      onSuccess: (call) => void session.join(call.id),
      onError: (error) => toast.error(errorMessage(error)),
    }),
  );
  const knock = useMutation({
    mutationFn: async () => {
      if (link.access === 'anonymous') {
        await auth.guest({ name: name.trim() });
        await queryClient.invalidateQueries({ queryKey: callLinkQuery(code).queryKey });
      }
      return client.callLinks.knock({ code });
    },
    onSuccess: (request) => setRequestId(request.id),
    onError: (error) => toast.error(errorMessage(error)),
  });

  if (requestId) return <Waiting requestId={requestId} onDenied={() => setRequestId(null)} />;

  if (link.access === 'member')
    return (
      <div className="grid gap-4">
        <DeviceToggles />
        <Button
          size="lg"
          disabled={enter.isPending || session.connecting}
          onClick={() => enter.mutate({ code })}
        >
          {link.activeCallId ? 'Join now' : 'Start the call'}
        </Button>
      </div>
    );

  if (!link.guestsAllowed)
    return (
      <p className="text-center text-sm text-muted-foreground">
        Only members of {link.workspace.name} can join.{' '}
        <Link
          to="/sign-in"
          search={{ redirect: `/call/${code}` }}
          className="text-foreground underline"
        >
          Sign in
        </Link>
      </p>
    );

  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (link.access === 'anonymous' && !name.trim()) return;
        knock.mutate();
      }}
    >
      <DeviceToggles />
      {link.access === 'anonymous' && (
        <Input
          aria-label="Your name"
          placeholder="Your name"
          autoComplete="name"
          maxLength={60}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      )}
      <Button
        type="submit"
        size="lg"
        disabled={knock.isPending || (link.access === 'anonymous' && !name.trim())}
      >
        Ask to join
      </Button>
      {link.access === 'anonymous' && (
        <p className="text-center text-xs text-muted-foreground">
          A member of {link.workspace.name}?{' '}
          <Link
            to="/sign-in"
            search={{ redirect: `/call/${code}` }}
            className="text-foreground underline"
          >
            Sign in
          </Link>
        </p>
      )}
    </form>
  );
}

function Waiting({ requestId, onDenied }: { requestId: string; onDenied: () => void }) {
  const session = useCallSession();
  const { data: request } = useQuery({
    ...orpc.callLinks.request.queryOptions({ input: { requestId } }),
    refetchInterval: 2000,
  });

  useEffect(() => {
    if (request?.status === 'admitted' && request.callId && !session.callId && !session.connecting)
      void session.join(request.callId);
    if (request?.status === 'denied') {
      toast.error('Nobody let you in this time');
      onDenied();
    }
  }, [request, session, onDenied]);

  return (
    <div className="grid justify-items-center gap-3 text-center">
      <Spinner />
      <p className="text-sm">
        {request?.callId ? 'Asking to be let in…' : 'Waiting for someone to start the call…'}
      </p>
      <p className="text-xs text-muted-foreground">You’ll join as soon as a member lets you in.</p>
    </div>
  );
}
