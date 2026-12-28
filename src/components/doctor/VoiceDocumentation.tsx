import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Mic, MicOff, Square } from 'lucide-react';
import { toast } from 'sonner';
import { voiceNLPService } from '@/services/voiceNLPService';

interface Props {
  onSave: (note: string) => void;
  initialValue?: string;
}

export function VoiceDocumentation({ onSave, initialValue = '' }: Props) {
  const [isListening, setIsListening] = useState(false);
  const [transcript, setTranscript] = useState(initialValue);
  const [note, setNote] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [recognition, setRecognition] = useState<any>(null);
  const [transcriptHistory, setTranscriptHistory] = useState<string[]>([initialValue]);

  useEffect(() => {
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (SpeechRecognition) {
      const recognitionInstance = new SpeechRecognition();
      recognitionInstance.continuous = true;
      recognitionInstance.interimResults = true;
      recognitionInstance.lang = 'en-US';

      recognitionInstance.onresult = (event: any) => {
        let interimTranscript = '';
        let finalTranscript = '';

        for (let i = event.resultIndex; i < event.results.length; ++i) {
          if (event.results[i].isFinal) {
            finalTranscript += event.results[i][0].transcript;
          } else {
            interimTranscript += event.results[i][0].transcript;
          }
        }

        if (finalTranscript) {
          // Process punctuation and editing commands
          let processedText = finalTranscript.toLowerCase().trim();

          // Handle punctuation commands
          if (processedText === 'period' || processedText === 'full stop') {
            setTranscript((prev) => {
              const newTranscript = prev + '. ';
              setTranscriptHistory((history) => [...history, newTranscript]);
              return newTranscript;
            });
            return;
          } else if (processedText === 'comma') {
            setTranscript((prev) => {
              const newTranscript = prev + ', ';
              setTranscriptHistory((history) => [...history, newTranscript]);
              return newTranscript;
            });
            return;
          } else if (processedText === 'new line' || processedText === 'new paragraph') {
            setTranscript((prev) => {
              const newTranscript = prev + '\n';
              setTranscriptHistory((history) => [...history, newTranscript]);
              return newTranscript;
            });
            return;
          } else if (processedText === 'question mark') {
            setTranscript((prev) => {
              const newTranscript = prev + '? ';
              setTranscriptHistory((history) => [...history, newTranscript]);
              return newTranscript;
            });
            return;
          } else if (
            processedText === 'exclamation point' ||
            processedText === 'exclamation mark'
          ) {
            setTranscript((prev) => {
              const newTranscript = prev + '! ';
              setTranscriptHistory((history) => [...history, newTranscript]);
              return newTranscript;
            });
            return;
          }

          // Handle editing commands
          else if (
            processedText === 'delete' ||
            processedText === 'delete last' ||
            processedText === 'remove last'
          ) {
            setTranscript((prev) => {
              const words = prev.trim().split(/\s+/);
              const newTranscript = words.slice(0, -1).join(' ') + (words.length > 1 ? ' ' : '');
              setTranscriptHistory((history) => [...history, newTranscript]);
              return newTranscript;
            });
            return;
          } else if (
            processedText === 'clear' ||
            processedText === 'clear all' ||
            processedText === 'start over'
          ) {
            setTranscript('');
            setTranscriptHistory(['']);
            return;
          } else if (processedText === 'undo' || processedText === 'undo last') {
            setTranscriptHistory((history) => {
              if (history.length > 1) {
                const newHistory = history.slice(0, -1);
                setTranscript(newHistory[newHistory.length - 1]);
                return newHistory;
              }
              return history;
            });
            return;
          } else if (processedText === 'delete sentence' || processedText === 'remove sentence') {
            setTranscript((prev) => {
              const lastPeriodIndex = prev.lastIndexOf('.');
              const lastQuestionIndex = prev.lastIndexOf('?');
              const lastExclamationIndex = prev.lastIndexOf('!');

              const lastSentenceEnd = Math.max(
                lastPeriodIndex,
                lastQuestionIndex,
                lastExclamationIndex
              );

              if (lastSentenceEnd !== -1) {
                const newTranscript = prev.substring(0, lastSentenceEnd + 1);
                setTranscriptHistory((history) => [...history, newTranscript]);
                return newTranscript;
              }
              return prev;
            });
            return;
          }

          // Add space if needed and append normal text
          setTranscript((prev) => {
            const newTranscript =
              prev +
              (prev && !prev.endsWith(' ') && !prev.endsWith('\n') ? ' ' : '') +
              finalTranscript;
            setTranscriptHistory((history) => [...history, newTranscript]);
            return newTranscript;
          });
        }
      };

      recognitionInstance.onerror = (event: any) => {
        console.error('Speech recognition error:', event.error);
        setIsListening(false);
        if (event.error !== 'no-speech') {
          toast.error(`Voice error: ${event.error}`);
        }
      };

      recognitionInstance.onend = () => {
        setIsListening(false);
      };

      setRecognition(recognitionInstance);
    }
  }, []);

  const toggleListening = () => {
    if (isListening) {
      recognition?.stop();
    } else {
      if (recognition) {
        try {
          recognition.start();
          setIsListening(true);
          toast.info('Listening for clinical notes...');
        } catch (e) {
          console.error('Failed to start recognition', e);
          toast.error('Speech recognition is already active or failed to start.');
        }
      }
    }
  };

  const generateClinicalNote = async () => {
    if (!transcript) return;

    setIsProcessing(true);
    try {
      const clinicalNote = await voiceNLPService.generateClinicalNote(transcript);
      setNote(clinicalNote);
      toast.success('Clinical note structured');
    } catch (error) {
      toast.error('Failed to process transcript');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleApply = () => {
    onSave(note);
    setTranscript('');
    setNote('');
    toast.success('Note added to the clinical notes');
  };

  if (!recognition) {
    return (
      <EmptyState
        size="sm"
        icon={MicOff}
        title="Voice documentation unavailable"
        description="Web Speech API is not supported in this browser."
      />
    );
  }

  return (
    <section aria-labelledby="voice-dictation-heading" className="space-y-4 rounded-xl border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 id="voice-dictation-heading" className="text-sm font-semibold">
          Voice dictation
        </h4>
        <span role="status">
          <Badge variant={isListening ? 'destructive' : 'outline'}>
            {isListening ? 'Recording' : 'Not recording'}
          </Badge>
        </span>
      </div>

      <div className="space-y-1.5">
        <div className="flex min-h-9 items-center justify-between gap-2">
          <p className="text-sm font-medium">Transcript</p>
          {transcript && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setTranscript('');
                setTranscriptHistory(['']);
              }}
            >
              Clear
            </Button>
          )}
        </div>
        <p className="min-h-24 whitespace-pre-wrap break-words rounded-lg bg-muted p-3 text-sm">
          {transcript || (
            <span className="text-muted-foreground">What you dictate appears here.</span>
          )}
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button
          variant={isListening ? 'destructive' : 'default'}
          onClick={toggleListening}
          disabled={isProcessing}
        >
          {isListening ? <Square aria-hidden="true" /> : <Mic aria-hidden="true" />}
          {isListening ? 'Stop Recording' : transcript ? 'Continue Dictating' : 'Start Recording'}
        </Button>
        {transcript && !isListening && (
          <Button variant="outline" onClick={generateClinicalNote} loading={isProcessing}>
            Structure as SOAP Note
          </Button>
        )}
      </div>

      {note && (
        <div className="space-y-3 border-t pt-4">
          <div className="space-y-1.5">
            <Label htmlFor="voice-note-preview">Structured note, check before you save</Label>
            <Textarea
              id="voice-note-preview"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={12}
            />
          </div>
          <Button onClick={handleApply} disabled={isProcessing}>
            Add to clinical notes
          </Button>
        </div>
      )}

      <details className="text-sm">
        <summary className="cursor-pointer font-medium">Voice commands</summary>
        <dl className="mt-2 space-y-1 text-muted-foreground">
          <div>
            <dt className="inline font-medium">Punctuation: </dt>
            <dd className="inline">
              "period", "comma", "new line", "question mark", "exclamation point"
            </dd>
          </div>
          <div>
            <dt className="inline font-medium">Editing: </dt>
            <dd className="inline">"delete", "clear", "undo", "delete sentence"</dd>
          </div>
        </dl>
      </details>
    </section>
  );
}
