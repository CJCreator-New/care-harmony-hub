import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Maximize2, Minimize2, PhoneOff, VideoOff, type LucideIcon } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

interface CallWindowProps {
  description: ReactNode;
  /** When the two were connected: starts the clock. */
  connectedAt: number | null;
  /** While true, a slip of the mouse or the keyboard does not close the window. */
  keepOpen: boolean;
  onClose: () => void;
  children: ReactNode;
}

/** The window of a video call. Always dark, so the pictures stand out. */
export function CallWindow({
  description,
  connectedAt,
  keepOpen,
  onClose,
  children,
}: CallWindowProps) {
  const [isFullscreen, setIsFullscreen] = useState(false);
  const holdOpen = (event: Event) => keepOpen && event.preventDefault();
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className={cn(
          'dark flex flex-col gap-0 bg-card p-0 text-foreground sm:pb-0',
          isFullscreen
            ? 'h-full sm:h-[calc(100dvh-2rem)] sm:max-w-[calc(100vw-2rem)]'
            : 'sm:max-w-4xl'
        )}
        onInteractOutside={holdOpen}
        onEscapeKeyDown={holdOpen}
      >
        {/* The space at the right belongs to the dialog's close button. */}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3 pl-4 pr-14">
          <div className="min-w-0">
            <DialogTitle className="text-base">Video consultation</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </div>
          <div className="flex items-center gap-3 text-sm">
            {connectedAt && (
              <span className="tabular-nums">
                <span className="sr-only">Call time </span>
                <CallClock since={connectedAt} />
              </span>
            )}
            <Button
              variant="ghost"
              size="icon"
              className="max-sm:hidden"
              onClick={() => setIsFullscreen(!isFullscreen)}
              aria-label={isFullscreen ? 'Leave full screen' : 'Full screen'}
            >
              {isFullscreen ? <Minimize2 aria-hidden="true" /> : <Maximize2 aria-hidden="true" />}
            </Button>
          </div>
        </div>
        {children}
      </DialogContent>
    </Dialog>
  );
}

/** Shows a stream as soon as there is one, also when it arrives before the element does. */
function Picture({
  stream,
  muted,
  className,
}: {
  stream: MediaStream;
  muted?: boolean;
  className?: string;
}) {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (video.current) video.current.srcObject = stream;
  }, [stream]);
  return <video ref={video} autoPlay playsInline muted={muted} className={className} />;
}

interface CallStageProps {
  remote: MediaStream | null;
  local: MediaStream | null;
  isVideoEnabled: boolean;
  /** Shown until the other person's picture arrives, and again when the line drops. */
  waiting: ReactNode;
  isConnected: boolean;
}

/** The other person fills the stage, the user's own picture sits in its corner. */
export function CallStage({ remote, local, isVideoEnabled, waiting, isConnected }: CallStageProps) {
  return (
    <div className="relative flex min-h-[min(26rem,45dvh)] flex-1 items-center justify-center overflow-hidden rounded-xl bg-background">
      {remote && (
        <Picture stream={remote} className={isConnected ? 'size-full object-cover' : 'hidden'} />
      )}
      {!isConnected && (
        <div role="status" className="p-6 text-center max-sm:pb-32">
          {waiting}
        </div>
      )}
      <div className="absolute bottom-3 right-3 flex aspect-[4/3] w-20 items-center justify-center overflow-hidden rounded-lg border bg-muted sm:w-32 lg:w-44">
        {local && (
          <Picture
            stream={local}
            muted
            className={isVideoEnabled ? 'size-full object-cover' : 'hidden'}
          />
        )}
        {!isVideoEnabled && (
          <span className="flex flex-col items-center gap-1 text-xs text-muted-foreground">
            <VideoOff className="size-5" aria-hidden="true" />
            Camera off
          </span>
        )}
      </div>
    </div>
  );
}

/** "04:12" since the two were connected. */
function CallClock({ since }: { since: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.floor((now - since) / 1000));
  const two = (value: number) => String(value).padStart(2, '0');
  return <>{`${two(Math.floor(seconds / 60))}:${two(seconds % 60)}`}</>;
}

interface CallControlProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon: LucideIcon;
  label: string;
  /** Filled: the control is in the state the user should notice, such as a muted microphone. */
  active?: boolean;
}

/** One labelled call control. The label says what a press does. */
export function CallControl({ icon: Icon, label, active, ...props }: CallControlProps) {
  return (
    <Button
      type="button"
      variant={active ? 'default' : 'outline'}
      className="h-14 min-w-0 flex-col sm:min-w-[4.75rem] gap-1 px-2 text-xs [&_svg]:size-5"
      {...props}
    >
      <Icon aria-hidden="true" />
      {label}
    </Button>
  );
}

/** Row of controls with "End call" set apart, so a slip on "Mute" never hangs up. */
export function CallControlBar({
  children,
  onEndCall,
}: {
  children: ReactNode;
  onEndCall: () => void;
}) {
  return (
    <div className="sticky bottom-0 flex flex-wrap items-center justify-between gap-x-8 gap-y-3 border-t bg-card p-4">
      <div className="grid w-full grid-cols-3 gap-2 sm:flex sm:w-auto sm:flex-wrap">{children}</div>
      <Button
        type="button"
        variant="destructive"
        size="xl"
        onClick={onEndCall}
        className="w-full sm:w-auto"
      >
        <PhoneOff aria-hidden="true" />
        End call
      </Button>
    </div>
  );
}
