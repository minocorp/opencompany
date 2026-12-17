import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { MicIcon, MicOffIcon, VideoIcon, VideoOffIcon } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Button } from '@opencompany/ui/components/button';
import { Input } from '@opencompany/ui/components/input';
import { Spinner } from '@opencompany/ui/components/spinner';
import { cn } from '@opencompany/ui/lib/utils';
import { callLinkQuery, devicePreference, type CallLinkLookup } from '@/entities/call';
import { CallProvider, CallStage, JoinRequests, useCallSession } from '@/features/call';
import { auth, client, errorMessage, isNotFound, orpc, toastError } from '@/shared/api';
import { useDocumentTitle } from '@/shared/lib';
import { AuthScreen, LoadingScreen, objectTitle } from '@/shared/ui';
import { callToJoin } from '../lib/admission.ts';
import { CameraPreview } from './camera-preview.tsx';

export function CallLinkPage({ code }: { code: string }) {
  return (
    <CallProvider>
      <CallLink code={code} />
    </CallProvider>
  );
}

function Screen({ children }: { children: ReactNode }) {
  return (
    <AuthScreen>
      <div className="grid w-full max-w-sm grid-cols-[minmax(0,1fr)] gap-6 p-6">{children}</div>
    </AuthScreen>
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
        {!isNotFound(lookup.error) && (
          <Button variant="outline" size="lg" onClick={() => void lookup.refetch()}>
            Try again
          </Button>
        )}
      </Screen>
    );
  if (!lookup.data) return <LoadingScreen />;

  const link = lookup.data;
  if (session.callId)
    return (
      <main className="h-svh">
        <CallStage
          callId={session.callId}
          title={link.title}
          member={link.access === 'member'}
          onMinimize={undefined}
          onCopyLink={undefined}
        />
        {link.access === 'member' && <JoinRequests callId={session.callId} />}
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
      <h1 className={cn(objectTitle, 'break-words text-balance')}>{title}</h1>
      <p className="text-sm break-words text-muted-foreground">{detail}</p>
    </div>
  );
}

/** How you'll come in: a look at your camera, and whether your microphone and camera start on. */
function DeviceSetup() {
  const [preference, setPreference] = useState(devicePreference.get());
  const toggle = (device: 'microphone' | 'camera') => {
    devicePreference.set({ [device]: !preference[device] });
    setPreference(devicePreference.get());
  };
  return (
    <div className="grid gap-3">
      <div className="relative flex aspect-video items-center justify-center overflow-hidden rounded-xl bg-muted">
        {preference.camera ? (
          <CameraPreview
            key={preference.deviceIds.videoinput}
            deviceId={preference.deviceIds.videoinput}
          />
        ) : (
          <p className="text-sm text-muted-foreground">Your camera is off</p>
        )}
      </div>
      <div className="flex justify-center gap-2">
        <Button
          variant={preference.microphone ? 'secondary' : 'destructive'}
          size="icon-lg"
          className="rounded-full"
          aria-label={preference.microphone ? 'Join muted' : 'Join with microphone on'}
          onClick={() => toggle('microphone')}
        >
          {preference.microphone ? <MicIcon /> : <MicOffIcon />}
        </Button>
        <Button
          variant={preference.camera ? 'secondary' : 'ghost'}
          size="icon-lg"
          className={cn('rounded-full', !preference.camera && 'text-muted-foreground')}
          aria-label={preference.camera ? 'Join with camera off' : 'Join with camera on'}
          onClick={() => toggle('camera')}
        >
          {preference.camera ? <VideoIcon /> : <VideoOffIcon />}
        </Button>
      </div>
    </div>
  );
}

function Lobby({ code, link }: { code: string; link: CallLinkLookup }) {
  const session = useCallSession();
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [requestId, setRequestId] = useState<string | null>(null);

  const knock = useMutation({
    mutationFn: async () => {
      if (link.access === 'anonymous') {
        await auth.guest({ name: name.trim() });
        await queryClient.invalidateQueries({ queryKey: callLinkQuery(code).queryKey });
      }
      return client.callLinks.knock({ code });
    },
    onSuccess: (request) => setRequestId(request.id),
    onError: toastError,
  });

  if (requestId) return <Waiting requestId={requestId} onEnd={() => setRequestId(null)} />;

  if (link.access === 'member')
    return (
      <form
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          void session.enter(code);
        }}
      >
        <DeviceSetup />
        <Button type="submit" size="lg" loading={session.connecting}>
          {link.activeCallId ? 'Join now' : 'Start the call'}
        </Button>
      </form>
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
      <DeviceSetup />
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
        loading={knock.isPending}
        disabled={link.access === 'anonymous' && !name.trim()}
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

function Waiting({ requestId, onEnd }: { requestId: string; onEnd: () => void }) {
  const { join } = useCallSession();
  const tried = useRef<string | null>(null);
  const { data: request } = useQuery({
    ...orpc.callLinks.request.queryOptions({ input: { requestId } }),
    refetchInterval: 2000,
  });

  useEffect(() => {
    const callId = callToJoin(request, tried.current);
    if (request && callId) {
      tried.current = request.id;
      void join(callId).then(onEnd);
    }
    if (request?.status === 'denied') {
      toast.error('Nobody let you in this time');
      onEnd();
    }
  }, [request, join, onEnd]);

  return (
    <div role="status" className="grid justify-items-center gap-3 text-center">
      <Spinner />
      <p className="text-sm">
        {request?.callId ? 'Asking to be let in…' : 'Waiting for someone to start the call…'}
      </p>
      <p className="text-xs text-muted-foreground">You’ll join as soon as a member lets you in.</p>
      <Button variant="ghost" size="sm" onClick={onEnd}>
        Cancel
      </Button>
    </div>
  );
}
