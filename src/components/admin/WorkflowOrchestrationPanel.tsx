import { useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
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
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { toast } from 'sonner';

interface WorkflowRule {
  id: string;
  name: string;
  description: string;
  trigger: string;
  condition: string;
  action: string;
  is_active: boolean;
  hospital_id: string;
  last_triggered?: string;
}

const triggers = [
  { id: 'patient_checkin', name: 'Patient check-in' },
  { id: 'consultation_complete', name: 'Consultation complete' },
  { id: 'prescription_created', name: 'Prescription created' },
  { id: 'lab_result_ready', name: 'Lab result ready' },
  { id: 'appointment_scheduled', name: 'Appointment scheduled' },
];

const actions = [
  { id: 'send_notification', name: 'Send in-app notification' },
  { id: 'trigger_edge_function', name: 'Trigger edge function' },
  { id: 'update_patient_status', name: 'Update patient status' },
  { id: 'assign_task', name: 'Assign task' },
  { id: 'log_audit_event', name: 'Log audit event' },
];

export function WorkflowOrchestrationPanel() {
  const { hospital } = useAuth();
  const hospitalId = hospital?.id;
  const queryClient = useQueryClient();
  const [isCreating, setIsCreating] = useState(false);
  const [nameError, setNameError] = useState(false);
  const [newRule, setNewRule] = useState<Partial<WorkflowRule>>({
    name: '',
    description: '',
    trigger: 'patient_checkin',
    action: 'send_notification',
    is_active: true,
  });

  const { data: rules = [], isLoading } = useQuery({
    queryKey: ['workflow-rules', hospitalId],
    queryFn: async () => {
      // Fetch mock rules since the table might not exist yet
      return [
        {
          id: '1',
          name: 'Auto-Notify Nurse on Check-in',
          description: 'When a patient checks in, notify triage nurse immediately.',
          trigger: 'patient_checkin',
          condition: 'always',
          action: 'send_notification',
          is_active: true,
          hospital_id: hospitalId!,
          last_triggered: undefined,
        },
        {
          id: '2',
          name: 'Critical Lab Escalation',
          description: 'Auto-escalate critical lab results to senior doctors.',
          trigger: 'lab_result_ready',
          condition: 'priority == critical',
          action: 'trigger_edge_function',
          is_active: true,
          hospital_id: hospitalId!,
          last_triggered: undefined,
        },
      ] as WorkflowRule[];
    },
    enabled: !!hospitalId,
  });

  const createRuleMutation = useMutation({
    mutationFn: async (rule: Partial<WorkflowRule>) => {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      return { ...rule, id: Math.random().toString(36).substr(2, 9) };
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['workflow-rules'] });
      toast.info('This is an example. The rule was not saved.');
      setIsCreating(false);
      setNameError(false);
    },
  });

  const toggleRuleMutation = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: boolean }) => {
      await new Promise((resolve) => setTimeout(resolve, 500));
      return { id, status };
    },
    onSuccess: (data) => {
      queryClient.setQueryData(['workflow-rules', hospitalId], (old: WorkflowRule[] = []) =>
        old.map((r) => (r.id === data.id ? { ...r, is_active: data.status } : r))
      );
      toast.info('This is an example. The change was not saved.');
    },
  });

  const nameOf = (list: { id: string; name: string }[], id: string) =>
    list.find((item) => item.id === id)?.name;
  const closeForm = () => {
    setIsCreating(false);
    setNameError(false);
  };

  return (
    <div className="space-y-4">
      {/* The rules below are written in this file. Nothing reads them, so the page must say so. */}
      <Alert variant="warning">
        <AlertTriangle aria-hidden="true" />
        <AlertTitle>Example only. These rules do not run.</AlertTitle>
        <AlertDescription>
          Automation is not connected yet. No one is notified and no critical result is escalated by
          this page, and changes here are not saved.
        </AlertDescription>
      </Alert>

      <section className="surface min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b px-4 py-3">
          <h2 className="text-base font-semibold">Automation rules</h2>
          <Button variant="outline" size="sm" onClick={() => setIsCreating(true)}>
            Create rule
          </Button>
        </div>
        {isLoading ? (
          <div className="space-y-3 p-4" role="status" aria-label="Loading automation rules">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : (
          <ul className="divide-y">
            {rules.map((rule) => (
              <li key={rule.id} className="flex items-start justify-between gap-4 p-4">
                <div className="min-w-0 space-y-1 text-sm">
                  <h3 className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                    {rule.name}
                    <Badge variant="outline">Example</Badge>
                  </h3>
                  <p>{rule.description}</p>
                  <p className="text-muted-foreground">
                    When: {nameOf(triggers, rule.trigger)}. Then: {nameOf(actions, rule.action)}.
                  </p>
                </div>
                <Switch
                  aria-label={`${rule.name}, example rule`}
                  checked={rule.is_active}
                  onCheckedChange={(checked) =>
                    toggleRuleMutation.mutate({ id: rule.id, status: checked })
                  }
                />
              </li>
            ))}
          </ul>
        )}
      </section>

      <Dialog open={isCreating} onOpenChange={(open) => !open && closeForm()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New automation rule</DialogTitle>
            <DialogDescription>
              Example only. The rule is not saved and does not run.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="rule-name">Rule name (required)</Label>
              <Input
                id="rule-name"
                value={newRule.name}
                onChange={(e) => {
                  setNewRule({ ...newRule, name: e.target.value });
                  setNameError(false);
                }}
                aria-invalid={nameError}
                aria-describedby={nameError ? 'rule-name-error' : undefined}
              />
              {nameError && (
                <p id="rule-name-error" className="text-sm text-destructive">
                  Rule name is required.
                </p>
              )}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="rule-trigger">When</Label>
                <Select
                  value={newRule.trigger}
                  onValueChange={(v) => setNewRule({ ...newRule, trigger: v })}
                >
                  <SelectTrigger id="rule-trigger">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {triggers.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="rule-action">Then</Label>
                <Select
                  value={newRule.action}
                  onValueChange={(v) => setNewRule({ ...newRule, action: v })}
                >
                  <SelectTrigger id="rule-action">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {actions.map((a) => (
                      <SelectItem key={a.id} value={a.id}>
                        {a.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={closeForm}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                if (!newRule.name?.trim()) {
                  setNameError(true);
                  return;
                }
                createRuleMutation.mutate(newRule);
              }}
              loading={createRuleMutation.isPending}
            >
              Create rule
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
