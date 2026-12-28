import { Checkbox } from '@/components/ui/checkbox';
import { Progress } from '@/components/ui/progress';
import { useCareProtocols } from '@/hooks/useCareProtocols';

interface SmartChecklistProps {
  patientId: string;
  patientCondition?: string;
}

export function SmartChecklist({ patientCondition }: SmartChecklistProps) {
  const { protocols, updateTask, getComplianceRate } = useCareProtocols(patientCondition);

  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      {protocols.map((protocol) => {
        const requiredLeft = protocol.tasks.filter((t) => t.required && !t.completed).length;

        return (
          <section key={protocol.id} aria-labelledby={protocol.id} className="min-w-0">
            <h2 id={protocol.id} className="text-base font-semibold">
              {protocol.name}
            </h2>
            <p className="text-sm text-muted-foreground" aria-live="polite">
              {requiredLeft === 0
                ? 'All required steps done'
                : `${requiredLeft} required ${requiredLeft === 1 ? 'step' : 'steps'} left`}
            </p>
            <Progress
              value={getComplianceRate(protocol.id)}
              className="my-3 h-1.5"
              aria-label={`${protocol.name} progress`}
            />
            <ul className="surface divide-y">
              {protocol.tasks.map((task) => {
                const id = `${protocol.id}-${task.id}`;
                return (
                  <li key={task.id}>
                    <label
                      htmlFor={id}
                      className="flex min-h-12 cursor-pointer items-center gap-3 px-4 py-2.5 text-sm"
                    >
                      <Checkbox
                        id={id}
                        checked={task.completed}
                        onCheckedChange={(checked) =>
                          updateTask(protocol.id, task.id, checked as boolean)
                        }
                      />
                      <span className="min-w-0 flex-1">{task.description}</span>
                      {!task.required && <span className="text-muted-foreground">Optional</span>}
                    </label>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
