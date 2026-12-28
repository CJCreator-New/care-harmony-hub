import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';
import { AuthField, AuthLayout, RegistrationStepper } from '@/components/auth/AuthLayout';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { AlertCircle } from 'lucide-react';

interface Department {
  id: string;
  name: string;
  enabled: boolean;
}

const defaultDepartments: Department[] = [
  { id: 'outpatient', name: 'Outpatient', enabled: true },
  { id: 'consultations', name: 'Consultations', enabled: true },
  { id: 'pharmacy', name: 'Pharmacy', enabled: true },
  { id: 'laboratory', name: 'Laboratory', enabled: true },
  { id: 'billing', name: 'Billing', enabled: true },
];

const days = [
  { id: 'monday', label: 'Mon' },
  { id: 'tuesday', label: 'Tue' },
  { id: 'wednesday', label: 'Wed' },
  { id: 'thursday', label: 'Thu' },
  { id: 'friday', label: 'Fri' },
  { id: 'saturday', label: 'Sat' },
  { id: 'sunday', label: 'Sun' },
];

export default function ProfileSetupPage() {
  const navigate = useNavigate();
  const { hospital } = useAuth();
  const { toast } = useToast();

  const [isLoading, setIsLoading] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [departments, setDepartments] = useState<Department[]>(defaultDepartments);
  const [workingHours, setWorkingHours] = useState({
    openTime: '08:00',
    closeTime: '18:00',
    workingDays: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'],
  });
  const [additionalInfo, setAdditionalInfo] = useState({
    specializations: '',
    description: '',
  });

  const toggleDepartment = (id: string) => {
    setDepartments((prev) =>
      prev.map((dept) => (dept.id === id ? { ...dept, enabled: !dept.enabled } : dept))
    );
  };

  const toggleWorkingDay = (day: string) => {
    setWorkingHours((prev) => ({
      ...prev,
      workingDays: prev.workingDays.includes(day)
        ? prev.workingDays.filter((d) => d !== day)
        : [...prev.workingDays, day],
    }));
  };

  const handleSubmit = async () => {
    setSubmitError(null);
    if (!hospital?.id) {
      setSubmitError('We could not find your hospital. Sign out, sign in and try again.');
      return;
    }

    setIsLoading(true);
    try {
      const settings = {
        departments: departments.filter((d) => d.enabled).map((d) => d.id),
        workingHours: {
          open: workingHours.openTime,
          close: workingHours.closeTime,
          days: workingHours.workingDays,
        },
        specializations: additionalInfo.specializations
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        description: additionalInfo.description,
        setupCompleted: true,
      };

      const { error } = await supabase.from('hospitals').update({ settings }).eq('id', hospital.id);

      if (error) throw error;

      toast({
        title: 'Hospital profile saved',
      });

      navigate('/dashboard');
    } catch (error) {
      console.error('Error saving settings:', error);
      setSubmitError('Your hospital profile was not saved. Try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSkip = () => {
    navigate('/dashboard');
  };

  return (
    <AuthLayout
      title="Departments and opening hours"
      description="Tell us what your hospital runs and when it is open. You can skip this step."
      progress={<RegistrationStepper current={3} />}
    >
      <form
        className="space-y-8"
        onSubmit={(e) => {
          e.preventDefault();
          void handleSubmit();
        }}
      >
        <fieldset>
          <legend className="text-base font-semibold">Departments</legend>
          <div className="mt-3 divide-y border-y">
            {departments.map((dept) => (
              <CheckOption
                key={dept.id}
                id={`dept-${dept.id}`}
                checked={dept.enabled}
                onToggle={() => toggleDepartment(dept.id)}
              >
                {dept.name}
              </CheckOption>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className="text-base font-semibold">Opening hours</legend>
          <div className="mt-3 grid grid-cols-2 gap-4">
            <AuthField id="openTime" label="Opens">
              <Input
                type="time"
                value={workingHours.openTime}
                onChange={(e) => setWorkingHours((prev) => ({ ...prev, openTime: e.target.value }))}
              />
            </AuthField>
            <AuthField id="closeTime" label="Closes">
              <Input
                type="time"
                value={workingHours.closeTime}
                onChange={(e) =>
                  setWorkingHours((prev) => ({ ...prev, closeTime: e.target.value }))
                }
              />
            </AuthField>
          </div>
          <p id="open-days" className="mt-5 text-sm font-medium">
            Open on
          </p>
          <div
            role="group"
            aria-labelledby="open-days"
            className="mt-1 grid grid-cols-3 gap-x-4 sm:grid-cols-4"
          >
            {days.map((day) => (
              <CheckOption
                key={day.id}
                id={`day-${day.id}`}
                checked={workingHours.workingDays.includes(day.id)}
                onToggle={() => toggleWorkingDay(day.id)}
              >
                {day.label}
              </CheckOption>
            ))}
          </div>
        </fieldset>

        <fieldset className="space-y-5">
          <legend className="text-base font-semibold">About the hospital (optional)</legend>
          <AuthField
            id="specializations"
            label="Specialities"
            hint="Separate them with commas, for example Cardiology, Paediatrics"
          >
            <Input
              value={additionalInfo.specializations}
              onChange={(e) =>
                setAdditionalInfo((prev) => ({ ...prev, specializations: e.target.value }))
              }
            />
          </AuthField>
          <AuthField id="description" label="Description">
            <Textarea
              rows={3}
              value={additionalInfo.description}
              onChange={(e) =>
                setAdditionalInfo((prev) => ({ ...prev, description: e.target.value }))
              }
            />
          </AuthField>
        </fieldset>

        {submitError && (
          <Alert variant="destructive">
            <AlertCircle aria-hidden="true" />
            <AlertDescription>{submitError}</AlertDescription>
          </Alert>
        )}

        <div className="flex gap-3">
          <Button type="button" variant="outline" size="lg" onClick={handleSkip}>
            Skip for now
          </Button>
          <Button type="submit" size="lg" className="flex-1" loading={isLoading}>
            Save and open dashboard
          </Button>
        </div>
      </form>
    </AuthLayout>
  );
}

function CheckOption({
  id,
  checked,
  onToggle,
  children,
}: {
  id: string;
  checked: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-3">
      <Checkbox id={id} checked={checked} onCheckedChange={onToggle} />
      <Label htmlFor={id} className="flex-1 py-2.5 font-normal">
        {children}
      </Label>
    </div>
  );
}
