import React, { useState } from 'react';
import { format } from 'date-fns';
import { Download } from 'lucide-react';
import { AIToolPage } from '@/components/ai/AIToolLayout';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { VoiceInput } from '@/components/ui/VoiceInput';
import { useToast } from '@/hooks/use-toast';

interface ClinicalNote {
  id: string;
  patientId: string;
  patientName: string;
  date: Date;
  type: 'progress' | 'admission' | 'discharge' | 'consultation' | 'procedure';
  content: string;
  voiceTranscript?: string;
  confidence?: number;
  provider?: string;
}

const NOTE_TYPES: { value: ClinicalNote['type']; label: string }[] = [
  { value: 'progress', label: 'Progress' },
  { value: 'admission', label: 'Admission' },
  { value: 'consultation', label: 'Consultation' },
  { value: 'procedure', label: 'Procedure' },
  { value: 'discharge', label: 'Discharge' },
];

/**
 * Voice-to-Text Clinical Documentation Page
 * Voice-to-text workflow for clinical notes.
 */
const VoiceClinicalNotesPage: React.FC = () => {
  const { toast } = useToast();
  const [currentNote, setCurrentNote] = useState<Partial<ClinicalNote>>({
    type: 'progress',
    content: '',
    voiceTranscript: '',
  });
  const [notes, setNotes] = useState<ClinicalNote[]>([]);

  // Handle voice transcript changes
  const handleTranscriptChange = (transcript: string) => {
    setCurrentNote((prev) => ({
      ...prev,
      voiceTranscript: transcript,
      content: transcript, // Auto-populate content with transcript
    }));
  };

  // Handle final transcript
  const handleFinalTranscript = (transcript: string) => {
    setCurrentNote((prev) => ({
      ...prev,
      content: transcript,
    }));

    toast({
      title: 'Transcription complete',
      description: 'Voice input has been transcribed to text',
    });
  };

  // Save clinical note
  const handleSaveNote = () => {
    if (!currentNote.content?.trim()) {
      toast({
        title: 'The note is empty',
        description: 'Dictate or type the note first.',
        variant: 'destructive',
      });
      return;
    }

    const newNote: ClinicalNote = {
      id: `note_${Date.now()}`,
      patientId: 'demo_patient_001',
      patientName: 'John Doe',
      date: new Date(),
      type: currentNote.type || 'progress',
      content: currentNote.content,
      voiceTranscript: currentNote.voiceTranscript,
      confidence: currentNote.confidence,
      provider: currentNote.provider,
    };

    setNotes((prev) => [newNote, ...prev]);

    // Reset current note
    setCurrentNote({
      type: 'progress',
      content: '',
      voiceTranscript: '',
    });

    toast({
      title: 'Note kept on this page',
      description: 'It is not in a patient record. Export it before you leave this page.',
    });
  };

  // Export notes
  const handleExportNotes = () => {
    const exportData = {
      patientId: 'demo_patient_001',
      patientName: 'John Doe',
      exportDate: new Date().toISOString(),
      notes: notes,
    };

    const blob = new Blob([JSON.stringify(exportData, null, 2)], {
      type: 'application/json',
    });

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `clinical_notes_${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    toast({
      title: 'Notes exported',
      description: 'The file is in your downloads.',
    });
  };

  return (
    <AIToolPage
      title="Voice clinical notes"
      description="Dictate a note, then check and correct the text."
      notice={{
        title: 'Notes here are not saved to a patient record',
        variant: 'warning',
        body: (
          <p>
            They stay on this page until you leave it. An exported file names the sample patient
            John Doe, not a real one. To document a visit, write the note in the consultation.
          </p>
        ),
      }}
      about={[
        {
          title: 'How dictation works',
          items: [
            'Browser speech recognition when available',
            'Manual note editing remains available',
          ],
        },
        {
          title: 'Clinical safeguards',
          items: ['Clinician review before saving', 'Clear idle state before recording starts'],
        },
      ]}
    >
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,26rem),1fr))] items-start gap-6">
        <div className="min-w-0 space-y-3">
          <VoiceInput
            onTranscriptChange={handleTranscriptChange}
            onFinalTranscript={handleFinalTranscript}
            placeholder="What you dictate appears here."
            config={{
              medicalMode: true,
              continuous: true,
            }}
          />
          <p className="max-w-measure text-sm text-muted-foreground">
            Recording starts only when a clinician begins a session. Idle or disconnected status
            means no active voice session is running.
          </p>
        </div>

        <section aria-labelledby="note-heading" className="surface min-w-0 space-y-5 p-5">
          <h2 id="note-heading" className="text-base font-semibold">
            Note
          </h2>
          <div className="space-y-1.5">
            <Label htmlFor="note-type">Note type</Label>
            <Select
              value={currentNote.type}
              onValueChange={(value) =>
                setCurrentNote((prev) => ({ ...prev, type: value as ClinicalNote['type'] }))
              }
            >
              <SelectTrigger id="note-type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {NOTE_TYPES.map(({ value, label }) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="note-content">Text of the note</Label>
            <Textarea
              id="note-content"
              className="min-h-[min(16rem,40dvh)]"
              aria-describedby="note-content-hint"
              value={currentNote.content}
              onChange={(e) => setCurrentNote((prev) => ({ ...prev, content: e.target.value }))}
            />
            <p id="note-content-hint" className="text-xs text-muted-foreground">
              A live transcript replaces what you type here. To correct the text, stop recording and
              clear the transcript first.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={handleSaveNote}>Keep note</Button>
            <Button
              variant="outline"
              onClick={() => setCurrentNote({ type: 'progress', content: '', voiceTranscript: '' })}
            >
              Clear
            </Button>
          </div>
        </section>
      </div>

      {notes.length > 0 && (
        <section aria-labelledby="kept-notes-heading" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="kept-notes-heading" className="text-base font-semibold">
              Notes on this page ({notes.length})
            </h2>
            <Button variant="outline" size="sm" onClick={handleExportNotes}>
              <Download aria-hidden="true" />
              Export notes
            </Button>
          </div>
          <ul className="surface divide-y text-sm">
            {notes.map((note) => (
              <li key={note.id} className="space-y-2 px-5 py-4">
                <p className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline" className="capitalize">
                    {note.type}
                  </Badge>
                  <time className="text-muted-foreground">
                    {format(note.date, 'd MMM yyyy, HH:mm')}
                  </time>
                </p>
                <p className="max-w-measure whitespace-pre-wrap break-words">{note.content}</p>
                {note.voiceTranscript && note.voiceTranscript !== note.content && (
                  <details className="text-muted-foreground">
                    <summary className="cursor-pointer">Original voice transcript</summary>
                    <p className="mt-1 whitespace-pre-wrap break-words">{note.voiceTranscript}</p>
                  </details>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </AIToolPage>
  );
};

export default VoiceClinicalNotesPage;
