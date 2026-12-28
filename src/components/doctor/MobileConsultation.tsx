import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { useVoiceTranscription } from '@/hooks/useVoiceTranscription';
import { useOfflineSync } from '@/hooks/useOfflineSync';
import { supabase } from '@/integrations/supabase/client';
import { Mic, Square } from 'lucide-react';
import { toast } from 'sonner';
import { useDraftState } from '@/hooks/useDraftState';

/** Headings the doctor can add to the note with one tap. */
const NOTE_HEADINGS = [
  'Chief Complaint',
  'History',
  'Examination',
  'Diagnosis',
  'Plan',
  'Follow-up',
];

interface MobileConsultationProps {
  patientId: string;
  consultationId?: string;
}

export function MobileConsultation({ patientId, consultationId }: MobileConsultationProps) {
  // In-memory draft: survives an inactivity sign-out until the note is saved or queued.
  const {
    value: notes,
    setValue: setNotes,
    clearDraft,
  } = useDraftState(`mobile-consultation:${consultationId}`, '');
  const [isSaving, setIsSaving] = useState(false);
  const { isSupported, isListening, transcript, startListening, stopListening, resetTranscript } =
    useVoiceTranscription();
  const { isOnline, pendingActionCount, queueAction } = useOfflineSync();

  const handleVoiceToggle = () => {
    if (isListening) {
      stopListening();
      setNotes((prev) => prev + ' ' + transcript);
      resetTranscript();
    } else {
      startListening();
    }
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      if (isOnline) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const { error } = await (supabase.from('consultations') as any)
          .update({
            clinical_notes: notes,
          })
          .eq('id', consultationId);
        if (error) throw error;
        clearDraft();
        toast.success('Consultation notes saved');
      } else {
        queueAction('update', 'consultations', {
          id: consultationId,
          patient_id: patientId,
          clinical_notes: notes,
        });
        clearDraft();
        toast.success('Consultation notes queued for sync');
      }
    } catch (error) {
      console.error('Error saving consultation:', error);
      toast.error('Failed to save consultation notes');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <section aria-labelledby="mobile-notes-heading" className="surface space-y-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="mobile-notes-heading" className="text-base font-semibold">
          Consultation Notes
        </h2>
        <div role="status" className="flex flex-wrap gap-2">
          {pendingActionCount > 0 && (
            <Badge variant="outline">{pendingActionCount} waiting to sync</Badge>
          )}
          <Badge variant={isOnline ? 'outline' : 'warning'}>
            {isOnline ? 'Online' : 'Offline'}
          </Badge>
        </div>
      </div>

      {!isOnline && (
        <p className="text-sm text-muted-foreground">
          Notes you save now are kept on this device and sent when you are online again.
        </p>
      )}

      <div className="space-y-1.5">
        <Label htmlFor="mobile-notes">Notes</Label>
        <Textarea
          id="mobile-notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={10}
        />
      </div>

      {isListening && (
        <p role="status" className="rounded-lg bg-muted p-3 text-sm">
          <span className="font-medium">Listening. </span>
          {transcript || 'Start speaking.'}
        </p>
      )}

      <div role="group" aria-label="Add a heading to the notes" className="flex flex-wrap gap-2">
        {NOTE_HEADINGS.map((heading) => (
          <Button
            key={heading}
            variant="outline"
            size="sm"
            onClick={() => setNotes((prev) => `${prev}\n\n${heading}: `)}
          >
            {heading}
          </Button>
        ))}
      </div>

      <div className="flex flex-wrap gap-2 border-t pt-4">
        <Button
          onClick={handleSave}
          loading={isSaving}
          disabled={!notes.trim()}
          className="flex-1 sm:flex-none"
        >
          Save Notes
        </Button>
        {isSupported && (
          <Button
            variant={isListening ? 'destructive' : 'outline'}
            onClick={handleVoiceToggle}
            className="flex-1 sm:flex-none"
          >
            {isListening ? <Square aria-hidden="true" /> : <Mic aria-hidden="true" />}
            {isListening ? 'Stop' : 'Voice Input'}
          </Button>
        )}
      </div>
    </section>
  );
}
