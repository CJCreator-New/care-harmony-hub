import { useState } from 'react';
import { CircleAlert, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { TaskList } from '@/components/workflow/TaskList';
import { Alert, AlertDescription } from '@/components/ui/alert';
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
import { SegmentedControl } from '@/components/ui/segmented-control';
import { useAddMyTask, type NewTask } from '@/hooks/useNurseTasks';

/** The nurse's open tasks, and a way to add a reminder to them. */
export function NurseTaskPanel() {
  const [isAdding, setIsAdding] = useState(false);
  return (
    <div className="space-y-3">
      <TaskList />
      <Button variant="outline" onClick={() => setIsAdding(true)}>
        <Plus aria-hidden="true" />
        Add my own task
      </Button>
      <Dialog open={isAdding} onOpenChange={setIsAdding}>
        <DialogContent>
          <AddTaskForm onClose={() => setIsAdding(false)} />
        </DialogContent>
      </Dialog>
    </div>
  );
}

function AddTaskForm({ onClose }: { onClose: () => void }) {
  const addTask = useAddMyTask();
  const [id] = useState(() => crypto.randomUUID());
  const [title, setTitle] = useState('');
  const [due, setDue] = useState('');
  const [priority, setPriority] = useState<NewTask['priority']>('normal');

  return (
    <form
      className="contents"
      onSubmit={(event) => {
        event.preventDefault();
        if (!title.trim()) return;
        addTask.mutate(
          { id, title, priority, due },
          {
            onSuccess: () => {
              toast.success('Task added to your list');
              onClose();
            },
          }
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Add my own task</DialogTitle>
        <DialogDescription>
          Only you see it here. Open tasks are carried into your shift handover.
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-2">
        <Label htmlFor="task-title">What to do *</Label>
        <Input
          id="task-title"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="Repeat blood sugar, bed 4"
          maxLength={200}
          aria-required="true"
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="task-due">When (optional)</Label>
        <Input
          id="task-due"
          type="datetime-local"
          value={due}
          onChange={(event) => setDue(event.target.value)}
        />
      </div>
      <div className="space-y-2">
        <p className="text-sm font-medium">Priority</p>
        <SegmentedControl
          label="Priority"
          value={priority}
          onValueChange={setPriority}
          options={[
            { value: 'normal', label: 'Normal' },
            { value: 'high', label: 'High' },
            { value: 'urgent', label: 'Urgent' },
          ]}
        />
      </div>
      {addTask.isError && (
        <Alert variant="destructive">
          <CircleAlert />
          <AlertDescription>Not saved. Check the connection and try again.</AlertDescription>
        </Alert>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" loading={addTask.isPending} disabled={!title.trim()}>
          Add task
        </Button>
      </DialogFooter>
    </form>
  );
}
