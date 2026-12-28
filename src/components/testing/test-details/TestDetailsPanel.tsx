import { useEffect, useState } from 'react';
import { format } from 'date-fns';
import { Plus, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { TestStatusBadge } from '@/components/testing/TestStatusBadge';
import { useAuth } from '@/contexts/AuthContext';
import { useTesting } from '@/contexts/TestingContext';
import type { Note, TestCase, TestPriority, TestStatus } from '@/types/testing';

/** Stored test cases come back from the browser store with their dates as text. */
const time = (value: Date | string) => format(new Date(value), 'd MMM yyyy, HH:mm');

interface TestDetailsPanelProps {
  testCase: TestCase | null;
  isOpen: boolean;
  onClose: () => void;
}

const STATUSES: TestStatus[] = ['Not Started', 'In Progress', 'Passed', 'Failed', 'Blocked', 'N/A'];
const PRIORITIES: TestPriority[] = ['Critical', 'High', 'Medium', 'Low'];

export default function TestDetailsPanel({ testCase, isOpen, onClose }: TestDetailsPanelProps) {
  const { profile } = useAuth();
  const { updateTestCase } = useTesting();
  const [editedTestCase, setEditedTestCase] = useState<TestCase | null>(null);
  const [newNote, setNewNote] = useState('');
  const [isDirty, setIsDirty] = useState(false);

  const getCurrentUser = () => {
    if (profile?.first_name && profile?.last_name) {
      return `${profile.first_name} ${profile.last_name}`;
    }
    return profile?.email || 'Unknown User';
  };

  useEffect(() => {
    if (testCase) {
      setEditedTestCase({ ...testCase });
      setIsDirty(false);
    }
  }, [testCase]);

  if (!editedTestCase) return null;

  const handleSave = () => {
    if (editedTestCase) {
      updateTestCase(editedTestCase);
      setIsDirty(false);
    }
  };

  const handleFieldChange = (field: keyof TestCase, value: any) => {
    setEditedTestCase((prev) => (prev ? { ...prev, [field]: value } : null));
    setIsDirty(true);
  };

  const handleStepsChange = (index: number, value: string) => {
    const newSteps = [...editedTestCase.steps];
    newSteps[index] = value;
    handleFieldChange('steps', newSteps);
  };

  const addStep = () => {
    handleFieldChange('steps', [...editedTestCase.steps, '']);
  };

  const removeStep = (index: number) => {
    const newSteps = editedTestCase.steps.filter((_, i) => i !== index);
    handleFieldChange('steps', newSteps);
  };

  const addNote = () => {
    if (newNote.trim()) {
      const note: Note = {
        id: Date.now().toString(),
        content: newNote.trim(),
        timestamp: new Date(),
        author: getCurrentUser(),
      };
      handleFieldChange('notes', [...editedTestCase.notes, note]);
      setNewNote('');
    }
  };

  const textField = (
    field: 'name' | 'assignee' | 'description' | 'expectedResult' | 'actualResult',
    label: string,
    rows?: number
  ) => {
    const props = {
      id: `test-${field}`,
      value: editedTestCase[field] ?? '',
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
        handleFieldChange(field, e.target.value),
    };
    return (
      <div className="space-y-1.5">
        <Label htmlFor={props.id}>{label}</Label>
        {rows ? <Textarea {...props} rows={rows} /> : <Input {...props} />}
      </div>
    );
  };

  const choice = (field: 'status' | 'priority', label: string, options: string[]) => (
    <div className="space-y-1.5">
      <Label htmlFor={`test-${field}`}>{label}</Label>
      <Select
        value={editedTestCase[field]}
        onValueChange={(value) => handleFieldChange(field, value)}
      >
        <SelectTrigger id={`test-${field}`}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option} value={option}>
              {option}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{testCase?.name ?? editedTestCase.name}</DialogTitle>
          <DialogDescription>Last updated {time(editedTestCase.lastUpdated)}</DialogDescription>
          <div className="flex flex-wrap gap-2">
            <TestStatusBadge status={editedTestCase.status} />
            <Badge variant="outline">{editedTestCase.priority} priority</Badge>
          </div>
        </DialogHeader>

        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2">
            {textField('name', 'Test name')}
            {textField('assignee', 'Assigned to (optional)')}
            {choice('status', 'Status', STATUSES)}
            {choice('priority', 'Priority', PRIORITIES)}
          </div>
          {textField('description', 'Description', 3)}

          <section className="space-y-3">
            <h3 className="text-sm font-semibold">Steps</h3>
            {editedTestCase.steps.map((step, index) => (
              // The position is the only stable key: a key made from the text loses focus on typing.
              <div key={index} className="flex items-center gap-2">
                <span className="min-w-6 text-sm tabular-nums text-muted-foreground">
                  {index + 1}.
                </span>
                <Input
                  value={step}
                  onChange={(e) => handleStepsChange(index, e.target.value)}
                  aria-label={`Step ${index + 1}`}
                />
                <Button
                  onClick={() => removeStep(index)}
                  size="icon"
                  variant="ghost"
                  aria-label={`Remove step ${index + 1}`}
                >
                  <Trash2 aria-hidden="true" />
                </Button>
              </div>
            ))}
            <Button onClick={addStep} size="sm" variant="outline">
              <Plus aria-hidden="true" />
              Add step
            </Button>
          </section>

          <div className="grid gap-4 sm:grid-cols-2">
            {textField('expectedResult', 'Expected result', 4)}
            {textField('actualResult', 'Actual result', 4)}
          </div>

          <section className="space-y-3">
            <h3 className="text-sm font-semibold">Notes</h3>
            {editedTestCase.notes.length > 0 && (
              <ul className="divide-y rounded-lg border text-sm">
                {editedTestCase.notes.map((note) => (
                  <li key={note.id} className="px-3 py-2">
                    <p className="break-words">{note.content}</p>
                    <p className="text-muted-foreground">
                      {note.author}, {time(note.timestamp)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex items-end gap-2">
              <div className="flex-1 space-y-1.5">
                <Label htmlFor="test-note">New note</Label>
                <Input
                  id="test-note"
                  value={newNote}
                  onChange={(e) => setNewNote(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && addNote()}
                />
              </div>
              <Button variant="outline" onClick={addNote} disabled={!newNote.trim()}>
                Add note
              </Button>
            </div>
          </section>

          {editedTestCase.automationEnabled && editedTestCase.automationScript && (
            <section className="space-y-1.5">
              <Label htmlFor="test-script">Automation script</Label>
              <Textarea
                id="test-script"
                value={editedTestCase.automationScript}
                readOnly
                rows={10}
                className="font-mono"
              />
            </section>
          )}

          {editedTestCase.attachments.length > 0 && (
            <section className="space-y-3">
              <h3 className="text-sm font-semibold">Attachments</h3>
              <ul className="divide-y rounded-lg border text-sm">
                {editedTestCase.attachments.map((attachment) => (
                  <li key={attachment.id} className="break-words px-3 py-2">
                    {attachment.name}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={!isDirty}>
            Save changes
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
