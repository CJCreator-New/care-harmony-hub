import { AlertTriangle, AlertCircle, XCircle, Info } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import type { AllergyAlert, DrugInteraction } from '@/hooks/usePrescriptionSafety';

interface PrescriptionSafetyAlertsProps {
  allergyAlerts: AllergyAlert[];
  drugInteractions: DrugInteraction[];
  className?: string;
}

const severityStyles = {
  mild: { icon: Info, variant: 'default', label: 'Mild' },
  minor: { icon: Info, variant: 'default', label: 'Minor' },
  moderate: { icon: AlertCircle, variant: 'warning', label: 'Moderate' },
  severe: { icon: AlertTriangle, variant: 'destructive', label: 'Severe' },
  major: { icon: AlertTriangle, variant: 'destructive', label: 'Major' },
  critical: { icon: XCircle, variant: 'destructive', label: 'Critical' },
  contraindicated: { icon: XCircle, variant: 'destructive', label: 'Contraindicated' },
} as const;

export function PrescriptionSafetyAlerts({
  allergyAlerts,
  drugInteractions,
  className,
}: PrescriptionSafetyAlertsProps) {
  if (allergyAlerts.length === 0 && drugInteractions.length === 0) {
    return null;
  }

  return (
    <div className={cn('space-y-3', className)}>
      {allergyAlerts.map((alert, index) => (
        <SafetyAlert
          key={`allergy-${index}`}
          title="Allergy Alert"
          severity={alert.severity}
          subject={`${alert.allergen} → ${alert.medication}`}
          message={alert.message}
        />
      ))}
      {drugInteractions.map((interaction, index) => (
        <SafetyAlert
          key={`interaction-${index}`}
          title="Drug Interaction"
          severity={interaction.severity}
          subject={`${interaction.drug1} + ${interaction.drug2}`}
          message={interaction.message}
        />
      ))}
    </div>
  );
}

interface SafetyAlertProps {
  title: string;
  severity: keyof typeof severityStyles;
  subject: string;
  message: string;
}

function SafetyAlert({ title, severity, subject, message }: SafetyAlertProps) {
  const { icon: Icon, variant, label } = severityStyles[severity];
  return (
    <Alert variant={variant}>
      <Icon aria-hidden="true" />
      <AlertTitle className="flex flex-wrap items-center gap-2">
        {title}
        <Badge variant={variant === 'default' ? 'outline' : variant}>{label}</Badge>
      </AlertTitle>
      <AlertDescription>
        <p className="font-medium">{subject}</p>
        <p>{message}</p>
      </AlertDescription>
    </Alert>
  );
}
