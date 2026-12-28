import { useEffect, useState, type FormEvent } from 'react';
import { AIAssistanceSetting } from '@/components/admin/AIAssistanceSetting';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PageHeader } from '@/components/ui/page-header';
import { PhoneInput } from '@/components/ui/phone-input';
import { useAuth } from '@/contexts/AuthContext';
import { useActivityLog } from '@/hooks/useActivityLog';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { SettingsProtectedPage } from '@/components/auth/ProtectedPage';

const EMPTY = {
  name: '',
  address: '',
  city: '',
  state: '',
  zip: '',
  phone: '',
  email: '',
  license_number: '',
};
type Details = typeof EMPTY;

// Internal component - wrapped with ProtectedPage for admin-only access
function HospitalSettingsPageContent() {
  const { hospital, reloadProfile } = useAuth();
  const { logActivity } = useActivityLog();
  const { toast } = useToast();
  const [formData, setFormData] = useState<Details>(EMPTY);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!hospital) return;
    setFormData({
      name: hospital.name ?? '',
      address: hospital.address ?? '',
      city: hospital.city ?? '',
      state: hospital.state ?? '',
      zip: hospital.zip ?? '',
      phone: hospital.phone ?? '',
      email: hospital.email ?? '',
      license_number: hospital.license_number ?? '',
    });
  }, [hospital]);

  const change = (name: keyof Details, value: string) =>
    setFormData((before) => ({ ...before, [name]: value }));

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!hospital) return;
    setIsSaving(true);
    try {
      const { data: saved, error } = await supabase
        .from('hospitals')
        .update(formData)
        .eq('id', hospital.id)
        .select('id');
      if (error) throw error;
      // A refused update returns no error, only no row.
      if (!saved?.length) throw new Error('Nothing was changed.');

      await logActivity({
        actionType: 'settings_update',
        entityType: 'hospital',
        entityId: hospital.id,
        details: {
          updated_fields: Object.keys(EMPTY).filter(
            (key) => formData[key as keyof Details] !== (hospital[key as keyof Details] ?? '')
          ),
        },
      });
      toast({ title: 'Settings saved' });
      // The receipt and the menu take the name and address from here.
      await reloadProfile();
    } catch (error) {
      toast({
        title: 'Could not save the settings',
        description:
          error instanceof Error ? error.message : 'Nothing was changed. Check the connection.',
        variant: 'destructive',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const field = (
    name: keyof Details,
    label: string,
    props: React.ComponentProps<typeof Input> = {}
  ) => (
    <div className="space-y-1.5">
      <Label htmlFor={name}>{label}</Label>
      <Input
        id={name}
        name={name}
        value={formData[name]}
        onChange={(event) => change(name, event.target.value)}
        {...props}
      />
    </div>
  );

  return (
    <DashboardLayout>
      <div className="max-w-3xl space-y-6">
        <PageHeader title="Hospital settings" description={hospital?.name} />

        <form onSubmit={save} className="surface" aria-labelledby="details-title">
          <h2 id="details-title" className="border-b px-4 py-3 text-base font-semibold sm:px-6">
            Hospital details
          </h2>
          <div className="space-y-4 p-4 sm:p-6">
            <p className="text-sm text-muted-foreground">Printed on every bill and receipt.</p>
            <div className="grid gap-4 md:grid-cols-2">
              {field('name', 'Hospital name', { autoComplete: 'organization', required: true })}
              {field('license_number', 'Licence number')}
            </div>
            {field('address', 'Street address', { autoComplete: 'street-address' })}
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,12rem),1fr))] gap-4">
              {field('city', 'City', { autoComplete: 'address-level2' })}
              {field('state', 'State', { autoComplete: 'address-level1' })}
              {field('zip', 'PIN code', { autoComplete: 'postal-code', inputMode: 'numeric' })}
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="phone">Phone number</Label>
                <PhoneInput
                  id="phone"
                  autoComplete="tel"
                  value={formData.phone}
                  onChange={(phone) => change('phone', phone)}
                />
              </div>
              {field('email', 'Email address', { type: 'email', autoComplete: 'email' })}
            </div>
            <div className="flex justify-end">
              <Button type="submit" loading={isSaving} disabled={!hospital}>
                Save changes
              </Button>
            </div>
          </div>
        </form>

        <section className="surface" aria-labelledby="ai-title">
          <h2 id="ai-title" className="border-b px-4 py-3 text-base font-semibold sm:px-6">
            AI assistance
          </h2>
          <div className="p-4 sm:p-6">
            <AIAssistanceSetting />
          </div>
        </section>
      </div>
    </DashboardLayout>
  );
}

export default function HospitalSettingsPage() {
  return (
    <SettingsProtectedPage label="Hospital Settings">
      <HospitalSettingsPageContent />
    </SettingsProtectedPage>
  );
}
