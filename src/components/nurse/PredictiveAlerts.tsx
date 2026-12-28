import { useState, useEffect } from 'react';
import { OctagonAlert, TriangleAlert } from 'lucide-react';
import { Alert as AlertBox, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';

interface Vitals {
  blood_pressure?: string;
  heart_rate?: string | number;
  temperature?: string | number;
  resp_rate?: string | number;
  oxygen_sat?: string | number;
}

interface Alert {
  id: string;
  type: 'critical' | 'warning' | 'info';
  category: 'Cardiac' | 'Respiratory' | 'Sepsis' | 'General';
  title: string;
  description: string;
  riskScore: number;
}

interface Props {
  vitals: Vitals;
  patientId: string;
}

export function PredictiveAlerts({ vitals, patientId }: Props) {
  const [isProcessing, setIsProcessing] = useState(false);
  const [alerts, setAlerts] = useState<Alert[]>([]);

  useEffect(() => {
    if (Object.keys(vitals).length > 0) {
      runPredictionModel();
    }
  }, [vitals]);

  const runPredictionModel = () => {
    setIsProcessing(true);

    // Simulate real-time predictive modeling (e.g., NEWS2 or qSOFA score)
    setTimeout(() => {
      const newAlerts: Alert[] = [];
      const hr = parseInt(vitals.heart_rate?.toString() || '0');
      const temp = parseFloat(vitals.temperature?.toString() || '0');
      const oxy = parseInt(vitals.oxygen_sat?.toString() || '100');
      const resp = parseInt(vitals.resp_rate?.toString() || '0');

      // Sepsis Screening Logic (simplified qSOFA)
      if (temp > 38.5 || temp < 36 || hr > 100 || resp > 22) {
        let sepsisCount = 0;
        if (resp > 22) sepsisCount++;
        if (hr > 100) sepsisCount++;

        if (sepsisCount >= 2) {
          newAlerts.push({
            id: 'sepsis-1',
            type: 'critical',
            category: 'Sepsis',
            title: 'Sepsis Trigger Detected',
            description:
              'Patient meets multiple qSOFA criteria. Start Sepsis Bundle protocol immediately.',
            riskScore: 84,
          });
        } else if (temp > 38.5) {
          newAlerts.push({
            id: 'fever-1',
            type: 'warning',
            category: 'General',
            title: 'Significant Febrile Event',
            description: 'High fever detected. Monitor for symptoms of infection or drug reaction.',
            riskScore: 45,
          });
        }
      }

      // Respiratory Alert
      if (oxy < 92) {
        newAlerts.push({
          id: 'resp-1',
          type: 'critical',
          category: 'Respiratory',
          title: 'Acute Desaturation',
          description:
            'SpO2 level below 92%. Initiate oxygen therapy and notify respiratory therapist.',
          riskScore: 91,
        });
      }

      // Cardiac Alert
      if (hr > 120 || (hr < 50 && hr !== 0)) {
        newAlerts.push({
          id: 'cardiac-1',
          type: 'warning',
          category: 'Cardiac',
          title: 'Hemodynamic Instability',
          description: `Abnormal heart rate (${hr} bpm). Verify baseline and clinical context.`,
          riskScore: 62,
        });
      }

      setAlerts(newAlerts);
      setIsProcessing(false);
    }, 1500);
  };

  if (!vitals || Object.keys(vitals).length === 0) return null;

  const hasReading = [
    vitals.heart_rate,
    vitals.temperature,
    vitals.resp_rate,
    vitals.oxygen_sat,
  ].some((value) => value !== undefined && value !== '');

  if (alerts.length === 0) {
    return (
      <p className="text-sm text-muted-foreground" aria-live="polite">
        {!hasReading
          ? 'Vitals are screened for early deterioration (NEWS2/qSOFA) as you enter them.'
          : isProcessing
            ? 'Checking vitals for early deterioration.'
            : 'No acute deterioration patterns detected.'}
      </p>
    );
  }

  return (
    <div className="space-y-3">
      {alerts.map((alert) => {
        const isCritical = alert.type === 'critical';
        const Icon = isCritical ? OctagonAlert : TriangleAlert;
        return (
          <AlertBox
            key={alert.id}
            variant={isCritical ? 'destructive' : 'warning'}
            role={isCritical ? 'alert' : 'status'}
          >
            <Icon />
            <AlertDescription className="mb-0.5 flex font-semibold flex-wrap items-center gap-2">
              {alert.title}
              <Badge variant="outline">Risk: {alert.riskScore}%</Badge>
            </AlertDescription>
            <AlertDescription>{alert.description}</AlertDescription>
          </AlertBox>
        );
      })}
    </div>
  );
}
