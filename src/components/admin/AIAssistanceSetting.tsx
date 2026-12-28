import { useState } from 'react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { useAIAssistance } from '@/hooks/useAIAssistance';
import { useToast } from '@/hooks/use-toast';

/** Hospital-wide switch for AI. It saves by itself: turning AI off must not wait for a form. */
export function AIAssistanceSetting() {
  const { enabled, isLoading, setEnabled } = useAIAssistance();
  const { toast } = useToast();
  const [confirming, setConfirming] = useState(false);

  const save = (next: boolean) =>
    setEnabled.mutate(next, {
      onSuccess: () => toast({ title: next ? 'AI assistance is on' : 'AI assistance is off' }),
      onError: (error) =>
        toast({
          title: 'Could not change AI assistance',
          description: error.message || 'Nothing was changed. Try again.',
          variant: 'destructive',
        }),
    });

  return (
    <>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <Label htmlFor="ai_assistance">Let doctors ask for AI suggestions</Label>
          <p id="ai_assistance-help" className="max-w-measure text-sm text-muted-foreground">
            Off by default. When it is on, doctors see an optional panel in a consultation with
            diagnoses and tests to consider. No task in CareHarmony needs it. This switch takes
            effect straight away.
          </p>
        </div>
        <Switch
          id="ai_assistance"
          aria-describedby="ai_assistance-help"
          checked={enabled}
          disabled={isLoading || setEnabled.isPending}
          onCheckedChange={(next) => (next ? setConfirming(true) : save(false))}
        />
      </div>

      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Turn on AI assistance?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3">
                <p>
                  When a doctor asks, details of that visit go to an AI service outside your
                  hospital. The patient&apos;s name and phone number are removed first. Each request
                  is written to the activity log.
                </p>
                <p>
                  Before you turn it on, check that your patient consent notice covers this, and
                  that your technical team has connected the service.
                </p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it off</AlertDialogCancel>
            <AlertDialogAction onClick={() => save(true)}>Turn on</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
