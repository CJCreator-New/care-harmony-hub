import type { ButtonHTMLAttributes, ReactNode, RefObject } from 'react';
import { Maximize2, Minimize2, PhoneOff, VideoOff, type LucideIcon } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

interface CallHeaderProps {
  description: ReactNode;
  /** "04:12" once the call is up. */
  duration?: string;
  status?: ReactNode;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
}

/** Title bar of a call window. The space at the right belongs to the dialog's close button. */
export function CallHeader({
  description,
  duration,
  status,
  isFullscreen,
  onToggleFullscreen,
}: CallHeaderProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3 pl-4 pr-14">
      <div className="min-w-0">
        <DialogTitle className="text-base">Telemedicine Consultation</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
      </div>
      <div className="flex items-center gap-3 text-sm">
        {status}
        {duration && (
          <span className="tabular-nums">
            <span className="sr-only">Call time </span>
            {duration}
          </span>
        )}
        <Button
          variant="ghost"
          size="icon"
          onClick={onToggleFullscreen}
          aria-label={isFullscreen ? 'Leave full screen' : 'Full screen'}
        >
          {isFullscreen ? <Minimize2 aria-hidden="true" /> : <Maximize2 aria-hidden="true" />}
        </Button>
      </div>
    </div>
  );
}

interface CallStageProps {
  remoteVideoRef: RefObject<HTMLVideoElement>;
  localVideoRef: RefObject<HTMLVideoElement>;
  remoteConnected: boolean;
  isVideoEnabled: boolean;
  /** Shown until the other person's picture arrives. */
  waiting: ReactNode;
  /** Shorter on a narrow window, to leave room for an open chat or notes panel. */
  compact?: boolean;
}

/** The other person fills the stage, the user's own picture sits in its corner. */
export function CallStage({
  remoteVideoRef,
  localVideoRef,
  remoteConnected,
  isVideoEnabled,
  waiting,
  compact,
}: CallStageProps) {
  return (
    <div
      className={cn(
        'relative flex min-h-[min(26rem,45dvh)] flex-1 items-center justify-center overflow-hidden rounded-xl bg-background',
        compact && 'max-lg:min-h-48'
      )}
    >
      <video
        ref={remoteVideoRef}
        autoPlay
        playsInline
        className={remoteConnected ? 'size-full object-cover' : 'hidden'}
      />
      {!remoteConnected && (
        <div role="status" className={cn('p-6 text-center', !compact && 'max-sm:pb-32')}>
          {waiting}
        </div>
      )}
      <div className="absolute bottom-3 right-3 flex aspect-[4/3] w-20 items-center justify-center overflow-hidden rounded-lg border bg-muted sm:w-32 lg:w-44">
        <video
          ref={localVideoRef}
          autoPlay
          playsInline
          muted
          className={isVideoEnabled ? 'size-full object-cover' : 'hidden'}
        />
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
