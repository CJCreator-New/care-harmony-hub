import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { AlertCircle } from 'lucide-react';
import { AuthField, AuthLayout } from '@/components/auth/AuthLayout';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PhoneInput } from '@/components/ui/phone-input';
import { SkeletonForm } from '@/components/ui/skeleton';
import { Stepper } from '@/components/ui/stepper';
import { useToast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';

type SetupStep = 'profile' | 'hospital' | 'role';

const STEPS: { id: SetupStep; label: string; title: string; description: string }[] = [
  {
    id: 'profile',
    label: 'Profile',
    title: 'Your Profile',
    description: 'Colleagues see this name on orders, notes and messages.',
  },
  {
    id: 'hospital',
    label: 'Hospital',
    title: 'Hospital Details',
    description: 'Only the name is required. You can add the rest later in settings.',
  },
  {
    id: 'role',
    label: 'Role',
    title: 'Role Assignment Required',
    description: 'Roles are assigned by hospital administrators.',
  },
];

export default function AccountSetupPage() {
  const navigate = useNavigate();
  const { user, profile, hospital, roles, isLoading, createHospitalAndProfile, logout } = useAuth();
  const { toast } = useToast();

  const [currentStep, setCurrentStep] = useState<SetupStep>('profile');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Profile form state
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');

  // Hospital form state
  const [hospitalName, setHospitalName] = useState('');
  const [hospitalAddress, setHospitalAddress] = useState('');
  const [hospitalCity, setHospitalCity] = useState('');
  const [hospitalState, setHospitalState] = useState('');
  const [hospitalZip, setHospitalZip] = useState('');
  const [hospitalPhone, setHospitalPhone] = useState('');
  const [hospitalEmail, setHospitalEmail] = useState('');
  const [licenseNumber, setLicenseNumber] = useState('');

  // Determine starting step based on what's missing
  useEffect(() => {
    if (isLoading) return;

    if (!profile) {
      setCurrentStep('profile');
    } else if (!hospital) {
      setCurrentStep('hospital');
    } else if (roles.length === 0) {
      setCurrentStep('role');
    } else {
      // Everything is set up, redirect to dashboard
      navigate('/dashboard', { replace: true });
    }
  }, [profile, hospital, roles, isLoading, navigate]);

  // Pre-fill form data from user metadata or existing profile
  useEffect(() => {
    if (user?.user_metadata) {
      const meta = user.user_metadata;
      if (meta.first_name) setFirstName(meta.first_name);
      if (meta.last_name) setLastName(meta.last_name);
    }
    if (profile) {
      setFirstName(profile.first_name || '');
      setLastName(profile.last_name || '');
      setPhone(profile.phone || '');
    }
    if (hospital) {
      setHospitalName(hospital.name || '');
      setHospitalAddress(hospital.address || '');
      setHospitalCity(hospital.city || '');
      setHospitalState(hospital.state || '');
      setHospitalZip(hospital.zip || '');
      setHospitalPhone(hospital.phone || '');
      setHospitalEmail(hospital.email || '');
      setLicenseNumber(hospital.license_number || '');
    }
  }, [user, profile, hospital, roles]);

  const handleProfileSubmit = async () => {
    if (!user) return;
    const missing: Record<string, string> = {};
    if (!firstName.trim()) missing.firstName = 'Enter your first name';
    if (!lastName.trim()) missing.lastName = 'Enter your last name';
    setErrors(missing);
    setSubmitError(null);
    if (Object.keys(missing).length > 0) {
      document.getElementById(Object.keys(missing)[0])?.focus();
      return;
    }

    setIsSubmitting(true);
    try {
      // Check if profile exists
      const { data: existingProfile } = await supabase
        .from('profiles')
        .select('id')
        .eq('user_id', user.id)
        .maybeSingle();

      if (existingProfile) {
        // Update existing profile
        const { error } = await supabase
          .from('profiles')
          .update({
            first_name: firstName.trim(),
            last_name: lastName.trim(),
            phone: phone.trim() || null,
          })
          .eq('user_id', user.id);

        if (error) throw error;
      } else {
        // Create new profile
        const { error } = await supabase.from('profiles').insert({
          user_id: user.id,
          first_name: firstName.trim(),
          last_name: lastName.trim(),
          email: user.email!,
          phone: phone.trim() || null,
        });

        if (error && error.code !== '23505') throw error;
      }

      toast({ title: 'Profile saved' });
      setCurrentStep('hospital');
    } catch (error) {
      console.error('Profile error:', error);
      setSubmitError('Your profile was not saved. Try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleHospitalSubmit = async () => {
    if (!user) return;
    setSubmitError(null);
    if (!hospitalName.trim()) {
      setErrors({ hospitalName: 'Enter the hospital name' });
      document.getElementById('hospitalName')?.focus();
      return;
    }
    setErrors({});

    setIsSubmitting(true);
    try {
      const { error } = await createHospitalAndProfile({
        name: hospitalName.trim(),
        address: hospitalAddress.trim() || null,
        city: hospitalCity.trim() || null,
        state: hospitalState.trim() || null,
        zip: hospitalZip.trim() || null,
        phone: hospitalPhone.trim() || null,
        email: hospitalEmail.trim() || null,
        license_number: licenseNumber.trim() || null,
      });

      if (error) throw error;

      toast({ title: 'Hospital registered' });
      navigate('/hospital/role-setup');
    } catch (error) {
      console.error('Hospital error:', error);
      setSubmitError('The hospital was not registered. Try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    await logout();
    navigate('/hospital/login');
  };

  const handleGoToRoleSetup = () => {
    navigate('/hospital/role-setup');
  };

  if (isLoading) {
    return (
      <AuthLayout title="Loading your account">
        <SkeletonForm fields={3} />
      </AuthLayout>
    );
  }

  const stepIndex = STEPS.findIndex((step) => step.id === currentStep);
  const { title, description } = STEPS[stepIndex];
  const errorAlert = submitError && (
    <Alert variant="destructive">
      <AlertCircle aria-hidden="true" />
      <AlertDescription>{submitError}</AlertDescription>
    </Alert>
  );

  return (
    <AuthLayout
      title={title}
      description={description}
      progress={<Stepper label="Account setup" steps={STEPS} current={stepIndex} />}
      topLink={
        <Button variant="ghost" size="sm" onClick={handleSignOut}>
          Sign out
        </Button>
      }
    >
      {currentStep === 'profile' && (
        <form
          noValidate
          className="space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            void handleProfileSubmit();
          }}
        >
          <div className="grid gap-5 sm:grid-cols-2 sm:gap-4">
            <AuthField id="firstName" label="First Name *" error={errors.firstName}>
              <Input
                autoComplete="given-name"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
              />
            </AuthField>
            <AuthField id="lastName" label="Last Name *" error={errors.lastName}>
              <Input
                autoComplete="family-name"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
              />
            </AuthField>
          </div>
          <AuthField id="phone" label="Phone number (optional)" hint="For example +91 98400 12345">
            <PhoneInput autoComplete="tel" value={phone} onChange={setPhone} />
          </AuthField>
          {errorAlert}
          <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>
            Continue
          </Button>
        </form>
      )}

      {currentStep === 'hospital' && (
        <form
          noValidate
          className="space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            void handleHospitalSubmit();
          }}
        >
          <AuthField id="hospitalName" label="Hospital Name *" error={errors.hospitalName}>
            <Input
              autoComplete="organization"
              value={hospitalName}
              onChange={(e) => setHospitalName(e.target.value)}
            />
          </AuthField>
          <AuthField id="hospitalAddress" label="Address">
            <Input
              autoComplete="street-address"
              value={hospitalAddress}
              onChange={(e) => setHospitalAddress(e.target.value)}
            />
          </AuthField>
          <div className="grid gap-5 sm:grid-cols-2 sm:gap-4">
            <AuthField id="hospitalCity" label="City">
              <Input
                autoComplete="address-level2"
                value={hospitalCity}
                onChange={(e) => setHospitalCity(e.target.value)}
              />
            </AuthField>
            <AuthField id="hospitalState" label="State">
              <Input
                autoComplete="address-level1"
                value={hospitalState}
                onChange={(e) => setHospitalState(e.target.value)}
              />
            </AuthField>
            <AuthField id="hospitalZip" label="PIN code">
              <Input
                autoComplete="postal-code"
                value={hospitalZip}
                onChange={(e) => setHospitalZip(e.target.value)}
              />
            </AuthField>
            <AuthField id="hospitalPhone" label="Phone">
              <PhoneInput autoComplete="tel" value={hospitalPhone} onChange={setHospitalPhone} />
            </AuthField>
          </div>
          <AuthField id="hospitalEmail" label="Email">
            <Input
              type="email"
              inputMode="email"
              autoComplete="email"
              value={hospitalEmail}
              onChange={(e) => setHospitalEmail(e.target.value)}
            />
          </AuthField>
          <AuthField id="licenseNumber" label="Licence number">
            <Input
              autoComplete="off"
              value={licenseNumber}
              onChange={(e) => setLicenseNumber(e.target.value)}
            />
          </AuthField>
          {errorAlert}
          <div className="flex gap-3">
            <Button
              type="button"
              variant="outline"
              size="lg"
              onClick={() => setCurrentStep('profile')}
            >
              Back
            </Button>
            <Button type="submit" size="lg" className="flex-1" loading={isSubmitting}>
              Continue
            </Button>
          </div>
        </form>
      )}

      {currentStep === 'role' && (
        <div className="space-y-5">
          <p className="text-sm">
            Your account is ready, but it has no role yet, so there is nothing to open. If you
            registered this hospital, continue to role setup. Otherwise ask your administrator to
            assign your role.
          </p>
          <Button size="lg" className="w-full" onClick={handleGoToRoleSetup}>
            Continue to role setup
          </Button>
        </div>
      )}
    </AuthLayout>
  );
}
