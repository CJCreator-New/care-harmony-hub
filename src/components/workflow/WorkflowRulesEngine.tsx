import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { DataStatus } from '@/components/common/DataStatus';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Plus, Workflow } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { useFocusTrap } from '@/hooks/useFocusTrap';
import { WORKFLOW_EVENT_TYPES } from '@/hooks/useWorkflowOrchestrator';

const RULE_TYPES = [
  { value: 'care_team_assignment', label: 'Care team assignment' },
  { value: 'follow_up_scheduling', label: 'Follow-up scheduling' },
  { value: 'task_prioritization', label: 'Task prioritization' },
  { value: 'alert_generation', label: 'Alert generation' },
];

const TRIGGER_EVENTS = [
  { value: WORKFLOW_EVENT_TYPES.PATIENT_CHECKED_IN, label: 'Patient checks in' },
  { value: WORKFLOW_EVENT_TYPES.LAB_ORDER_CREATED, label: 'Lab order is created' },
  { value: WORKFLOW_EVENT_TYPES.PRESCRIPTION_CREATED, label: 'Prescription is created' },
  { value: WORKFLOW_EVENT_TYPES.CONSULTATION_COMPLETED, label: 'Consultation is completed' },
  { value: WORKFLOW_EVENT_TYPES.LAB_CRITICAL_ALERT, label: 'Critical result arrives' },
];

const ACTION_TYPES = [
  { value: 'assign_task', label: 'Assign task' },
  { value: 'send_notification', label: 'Send notification' },
  { value: 'create_appointment', label: 'Create appointment' },
  { value: 'escalate_priority', label: 'Escalate priority' },
];

const labelOf = (options: { value: string; label: string }[], value: string | undefined) =>
  options.find((option) => option.value === value)?.label ?? value?.replace(/_/g, ' ');

interface AutomationRule {
  id: string;
  rule_name: string;
  rule_type: string;
  trigger_conditions: any;
  actions: any;
  is_active: boolean;
  success_rate?: number;
  execution_count: number;
  created_at: string;
}

export function WorkflowRulesEngine() {
  const { profile } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  const focusTrapRef = useFocusTrap(isCreateDialogOpen);
  const [newRule, setNewRule] = useState({
    rule_name: '',
    rule_type: 'care_team_assignment',
    trigger_event: WORKFLOW_EVENT_TYPES.PATIENT_CHECKED_IN,
    trigger_condition: '',
    action_type: 'assign_task',
    action_target: '',
  });

  const {
    data: rules = [],
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['automation-rules', profile?.hospital_id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('workflow_automation_rules')
        .select('*')
        .eq('hospital_id', profile?.hospital_id)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data as AutomationRule[];
    },
    enabled: !!profile?.hospital_id,
  });

  const failed = (title: string) => (error: Error) =>
    toast({ title, description: error.message, variant: 'destructive' });

  const createRule = useMutation({
    mutationFn: async (ruleData: typeof newRule) => {
      const { error } = await supabase.from('workflow_automation_rules').insert({
        hospital_id: profile?.hospital_id,
        rule_name: ruleData.rule_name,
        rule_type: ruleData.rule_type,
        trigger_conditions: {
          event: ruleData.trigger_event,
          condition: ruleData.trigger_condition,
        },
        actions: {
          type: ruleData.action_type,
          target: ruleData.action_target,
        },
        is_active: true,
        execution_count: 0,
        created_by: profile?.id,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['automation-rules'] });
      toast({ title: 'Rule created' });
      setIsCreateDialogOpen(false);
      setNewRule({
        rule_name: '',
        rule_type: 'care_team_assignment',
        trigger_event: WORKFLOW_EVENT_TYPES.PATIENT_CHECKED_IN,
        trigger_condition: '',
        action_type: 'assign_task',
        action_target: '',
      });
    },
    onError: failed('Rule not created'),
  });

  const toggleRule = useMutation({
    mutationFn: async ({ id, isActive }: { id: string; isActive: boolean }) => {
      const { error } = await supabase
        .from('workflow_automation_rules')
        .update({ is_active: !isActive })
        .eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['automation-rules'] });
      toast({ title: 'Rule updated' });
    },
    onError: failed('Rule not updated'),
  });

  const deleteRule = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('workflow_automation_rules').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['automation-rules'] });
      toast({ title: 'Rule deleted' });
    },
    onError: failed('Rule not deleted'),
  });

  const selectField = (
    id: string,
    label: string,
    key: 'rule_type' | 'trigger_event' | 'action_type',
    options: { value: string; label: string }[]
  ) => (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Select
        value={newRule[key]}
        onValueChange={(v) => setNewRule({ ...newRule, [key]: v } as typeof newRule)}
      >
        <SelectTrigger id={id}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );

  return (
    <section aria-labelledby="rules-title" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 id="rules-title" className="text-base font-semibold">
            Automation rules
          </h2>
          {!isLoading && !isError && rules.length > 0 && (
            <p className="mt-1 text-sm text-muted-foreground">
              {rules.filter((rule) => rule.is_active).length} of {rules.length} active.
            </p>
          )}
        </div>
        <Dialog open={isCreateDialogOpen} onOpenChange={setIsCreateDialogOpen}>
          <DialogTrigger asChild>
            <Button>
              <Plus aria-hidden="true" />
              Create rule
            </Button>
          </DialogTrigger>
          <DialogContent ref={focusTrapRef as any}>
            <DialogHeader>
              <DialogTitle>Create automation rule</DialogTitle>
              <DialogDescription>
                Name the event, an optional condition and the action that should follow.
              </DialogDescription>
            </DialogHeader>
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                createRule.mutate(newRule);
              }}
            >
              <div className="space-y-2">
                <Label htmlFor="rule-name">Rule name</Label>
                <Input
                  id="rule-name"
                  value={newRule.rule_name}
                  onChange={(e) => setNewRule({ ...newRule, rule_name: e.target.value })}
                  placeholder="Assign triage to nurse"
                  autoFocus
                />
              </div>
              {selectField('rule-type', 'Rule type', 'rule_type', RULE_TYPES)}
              {selectField('rule-event', 'When', 'trigger_event', TRIGGER_EVENTS)}
              <div className="space-y-2">
                <Label htmlFor="rule-condition">Only if (optional)</Label>
                <Input
                  id="rule-condition"
                  value={newRule.trigger_condition}
                  onChange={(e) => setNewRule({ ...newRule, trigger_condition: e.target.value })}
                  placeholder="priority = 'urgent'"
                />
              </div>
              {selectField('rule-action', 'Then', 'action_type', ACTION_TYPES)}
              <div className="space-y-2">
                <Label htmlFor="rule-target">For</Label>
                <Input
                  id="rule-target"
                  value={newRule.action_target}
                  onChange={(e) => setNewRule({ ...newRule, action_target: e.target.value })}
                  placeholder="nurse"
                />
              </div>
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsCreateDialogOpen(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" loading={createRule.isPending}>
                  Create rule
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      <DataStatus
        isLoading={isLoading}
        isError={isError}
        resource="automation rules"
        onRetry={() => void refetch()}
        loadingClassName="h-40"
      >
        {rules.length === 0 ? (
          <EmptyState
            icon={Workflow}
            title="No automation rules"
            description="A rule names an event and the action that should follow it."
          />
        ) : (
          <ul className="surface divide-y">
            {rules.map((rule) => (
              <li
                key={rule.id}
                className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 p-4"
              >
                <div className="min-w-0 flex-1 basis-64 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="min-w-0 break-words text-sm font-semibold">{rule.rule_name}</h3>
                    {!rule.is_active && <Badge variant="secondary">Paused</Badge>}
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {labelOf(RULE_TYPES, rule.rule_type)}
                    {rule.trigger_conditions?.event &&
                      `. When: ${labelOf(TRIGGER_EVENTS, rule.trigger_conditions.event)}`}
                    {rule.actions?.type && `. Then: ${labelOf(ACTION_TYPES, rule.actions.type)}`}
                  </p>
                  <p className="text-sm tabular-nums text-muted-foreground">
                    {rule.execution_count === 1 ? 'Ran once' : `Ran ${rule.execution_count} times`}
                    {typeof rule.success_rate === 'number' &&
                      `, ${(rule.success_rate * 100).toFixed(1)}% succeeded`}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    aria-label={`${rule.is_active ? 'Pause' : 'Resume'} ${rule.rule_name}`}
                    loading={toggleRule.isPending && toggleRule.variables?.id === rule.id}
                    onClick={() => toggleRule.mutate({ id: rule.id, isActive: rule.is_active })}
                  >
                    {rule.is_active ? 'Pause' : 'Resume'}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Delete ${rule.rule_name}`}
                    loading={deleteRule.isPending && deleteRule.variables === rule.id}
                    onClick={() => deleteRule.mutate(rule.id)}
                  >
                    Delete
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </DataStatus>
    </section>
  );
}
