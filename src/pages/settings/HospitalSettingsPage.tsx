import { useState, useEffect, type ReactNode } from 'react';
import { AIAssistanceSetting } from '@/components/admin/AIAssistanceSetting';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { PageHeader } from '@/components/ui/page-header';
import { PhoneInput } from '@/components/ui/phone-input';
import { Skeleton } from '@/components/ui/skeleton';
import { DataError } from '@/components/common/DataStatus';
import { useAuth } from '@/contexts/AuthContext';
import { useActivityLog } from '@/hooks/useActivityLog';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { SettingsProtectedPage } from '@/components/auth/ProtectedPage';

interface HospitalSettings {
  notifications: {
    emailAppointmentReminders: boolean;
    emailLabResults: boolean;
    emailPrescriptionReady: boolean;
    smsAppointmentReminders: boolean;
  };
  workingHours: {
    start: string;
    end: string;
  };
  appointmentDuration: number;
}

const defaultSettings: HospitalSettings = {
  notifications: {
    emailAppointmentReminders: true,
    emailLabResults: true,
    emailPrescriptionReady: true,
    smsAppointmentReminders: false,
  },
  workingHours: {
    start: '08:00',
    end: '18:00',
  },
  appointmentDuration: 30,
};

const sections = [
  { id: 'details', title: 'Hospital details' },
  { id: 'patient-messages', title: 'Messages to patients' },
  { id: 'hours', title: 'Working hours' },
  { id: 'ai', title: 'AI assistance' },
];

const patientMessages: Array<{
  key: keyof HospitalSettings['notifications'];
  label: string;
  help: string;
}> = [
  {
    key: 'emailAppointmentReminders',
    label: 'Email appointment reminders',
    help: 'Sent 24 hours before the appointment',
  },
  {
    key: 'emailLabResults',
    label: 'Email when lab results are ready',
    help: 'Sent when the results are available',
  },
  {
    key: 'emailPrescriptionReady',
    label: 'Email when a prescription is ready',
    help: 'Sent when it is ready for pickup',
  },
  {
    key: 'smsAppointmentReminders',
    label: 'SMS appointment reminders',
    help: 'Sent 2 hours before the appointment',
  },
];

// Internal component - wrapped with ProtectedPage for admin-only access
function HospitalSettingsPageContent() {
  const { hospital } = useAuth();
  const { logActivity } = useActivityLog();
  const { toast } = useToast();
  // Until the saved settings are read, the form holds defaults. Saving those would replace them.
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [isSaving, setIsSaving] = useState(false);

  const [formData, setFormData] = useState({
    name: '',
    address: '',
    city: '',
    state: '',
    zip: '',
    phone: '',
    email: '',
    license_number: '',
  });

  const [settings, setSettings] = useState<HospitalSettings>(defaultSettings);

  useEffect(() => {
    if (hospital) {
      setFormData({
        name: hospital.name || '',
        address: hospital.address || '',
        city: hospital.city || '',
        state: hospital.state || '',
        zip: hospital.zip || '',
        phone: hospital.phone || '',
        email: hospital.email || '',
        license_number: hospital.license_number || '',
      });

      // Load settings from hospital.settings JSON
      loadSettings();
    }
  }, [hospital]);

  const loadSettings = async () => {
    if (!hospital?.id) return;

    const { data, error } = await supabase
      .from('hospitals')
      .select('settings')
      .eq('id', hospital.id)
      .single();

    if (error) {
      setLoadState((state) => (state === 'ready' ? state : 'failed'));
      return;
    }
    if (data?.settings) {
      setSettings({ ...defaultSettings, ...(data.settings as any) });
    }
    setLoadState('ready');
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleNotificationChange = (key: keyof HospitalSettings['notifications']) => {
    setSettings((prev) => ({
      ...prev,
      notifications: {
        ...prev.notifications,
        [key]: !prev.notifications[key],
      },
    }));
  };

  const handleSave = async () => {
    if (!hospital?.id) return;

    setIsSaving(true);
    try {
      const { error } = await supabase
        .from('hospitals')
        .update({
          name: formData.name,
          address: formData.address,
          city: formData.city,
          state: formData.state,
          zip: formData.zip,
          phone: formData.phone,
          email: formData.email,
          license_number: formData.license_number,
          settings: settings as unknown as Record<string, any>,
        })
        .eq('id', hospital.id);

      if (error) throw error;

      await logActivity({
        actionType: 'settings_update',
        entityType: 'hospital',
        entityId: hospital.id,
        details: { updated_fields: Object.keys(formData) },
      });

      toast({ title: 'Settings saved' });
    } catch (error: any) {
      toast({
        title: 'Could not save the settings',
        description: error.message || 'Nothing was changed. Try again.',
        variant: 'destructive',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const field = (
    name: keyof typeof formData,
    label: string,
    props: React.ComponentProps<typeof Input> = {}
  ) => (
    <div className="space-y-1.5">
      <Label htmlFor={name}>{label}</Label>
      <Input id={name} name={name} value={formData[name]} onChange={handleInputChange} {...props} />
    </div>
  );

  const section = (index: number, children: ReactNode) => (
    <section
      id={sections[index].id}
      aria-labelledby={`${sections[index].id}-title`}
      className="surface scroll-mt-6"
    >
      <h2
        id={`${sections[index].id}-title`}
        className="border-b px-4 py-3 text-base font-semibold sm:px-6"
      >
        {sections[index].title}
      </h2>
      <div className="p-4 sm:p-6">{children}</div>
    </section>
  );

  const setHours = (key: 'start' | 'end', value: string) =>
    setSettings((prev) => ({ ...prev, workingHours: { ...prev.workingHours, [key]: value } }));

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <PageHeader title="Hospital settings" description={hospital?.name} />

        {loadState === 'failed' ? (
          <DataError
            resource="the hospital settings"
            onRetry={() => {
              setLoadState('loading');
              void loadSettings();
            }}
          />
        ) : loadState === 'loading' ? (
          <div
            className="max-w-3xl space-y-6"
            role="status"
            aria-label="Loading the hospital settings"
          >
            <Skeleton className="h-80 w-full" />
            <Skeleton className="h-64 w-full" />
            <Skeleton className="h-32 w-full" />
          </div>
        ) : (
          <div className="grid gap-8 lg:grid-cols-[12rem_minmax(0,48rem)]">
            <nav aria-label="Settings sections" className="hidden lg:block">
              <ul className="sticky top-6 space-y-1 text-sm">
                {sections.map(({ id, title }) => (
                  <li key={id}>
                    <a
                      href={`#${id}`}
                      className="block rounded-md px-3 py-2 text-muted-foreground hover:bg-muted hover:text-foreground"
                    >
                      {title}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>

            <div className="min-w-0 space-y-6">
              {section(
                0,
                <div className="space-y-4">
                  <div className="grid gap-4 md:grid-cols-2">
                    {field('name', 'Hospital name', { autoComplete: 'organization' })}
                    {field('license_number', 'Licence number')}
                  </div>
                  {field('address', 'Street address', { autoComplete: 'street-address' })}
                  <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,12rem),1fr))] gap-4">
                    {field('city', 'City', { autoComplete: 'address-level2' })}
                    {field('state', 'State', { autoComplete: 'address-level1' })}
                    {field('zip', 'PIN code', {
                      autoComplete: 'postal-code',
                      inputMode: 'numeric',
                    })}
                  </div>
                  <div className="grid gap-4 md:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="phone">Phone number</Label>
                      <PhoneInput
                        id="phone"
                        autoComplete="tel"
                        value={formData.phone}
                        onChange={(phone) => setFormData((prev) => ({ ...prev, phone }))}
                      />
                    </div>
                    {field('email', 'Email address', { type: 'email', autoComplete: 'email' })}
                  </div>
                </div>
              )}

              {section(
                1,
                <ul className="-my-3 divide-y">
                  {patientMessages.map(({ key, label, help }) => (
                    <li key={key} className="flex items-center justify-between gap-4 py-3">
                      <div className="min-w-0">
                        <Label htmlFor={key}>{label}</Label>
                        <p id={`${key}-help`} className="text-sm text-muted-foreground">
                          {help}
                        </p>
                      </div>
                      <Switch
                        id={key}
                        aria-describedby={`${key}-help`}
                        checked={settings.notifications[key]}
                        onCheckedChange={() => handleNotificationChange(key)}
                      />
                    </li>
                  ))}
                </ul>
              )}

              {section(
                2,
                <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,12rem),1fr))] gap-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="start_time">Opens at</Label>
                    <Input
                      id="start_time"
                      type="time"
                      value={settings.workingHours.start}
                      onChange={(e) => setHours('start', e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="end_time">Closes at</Label>
                    <Input
                      id="end_time"
                      type="time"
                      value={settings.workingHours.end}
                      onChange={(e) => setHours('end', e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="duration">Appointment length (minutes)</Label>
                    <Input
                      id="duration"
                      type="number"
                      inputMode="numeric"
                      min="15"
                      max="120"
                      step="15"
                      value={settings.appointmentDuration}
                      onChange={(e) =>
                        setSettings((prev) => ({
                          ...prev,
                          appointmentDuration: parseInt(e.target.value) || 30,
                        }))
                      }
                    />
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2">
                <p className="text-sm text-muted-foreground">Saves the sections above</p>
                <Button onClick={handleSave} loading={isSaving}>
                  Save changes
                </Button>
              </div>

              {section(3, <AIAssistanceSetting />)}
            </div>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}

// Export wrapped with protection layer to prevent unauthorized direct access
export default function HospitalSettingsPage() {
  return (
    <SettingsProtectedPage label="Hospital Settings">
      <HospitalSettingsPageContent />
    </SettingsProtectedPage>
  );
}
