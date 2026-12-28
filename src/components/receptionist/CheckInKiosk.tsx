import { useEffect, useRef, useState, type ReactNode } from 'react';
import { format } from 'date-fns';
import { ChevronRight, Printer, Search, TriangleAlert } from 'lucide-react';

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Stepper } from '@/components/ui/stepper';
import { useAuth } from '@/contexts/AuthContext';

interface Patient {
  id: string;
  firstName: string;
  lastName: string;
  dateOfBirth: Date;
  phone: string;
  mrn: string;
}

interface CheckInKioskProps {
  onCheckIn: (patientId: string) => void;
  onNewRegistration: () => void;
}

const STEPS = [
  { id: 'search', label: 'Find your name' },
  { id: 'verify', label: 'Check it is you' },
  { id: 'confirm', label: 'Check your visit' },
  { id: 'complete', label: 'Take a seat' },
] as const;

type Step = (typeof STEPS)[number]['id'];

/** Finger-sized on every screen, and tall enough for the words to wrap. */
const BIG = 'h-auto min-h-16 whitespace-normal px-6 py-3 text-lg';

const Facts = ({ facts }: { facts: { label: string; value: ReactNode }[] }) => (
  <dl className="divide-y rounded-xl border text-lg">
    {facts.map(({ label, value }) => (
      <div key={label} className="flex flex-wrap justify-between gap-x-6 px-4 py-3">
        <dt className="text-muted-foreground">{label}</dt>
        <dd className="min-w-0 break-words font-semibold">{value}</dd>
      </div>
    ))}
  </dl>
);

/** Self-service check-in for a touch screen: one question on each screen. */
export function CheckInKiosk({ onCheckIn, onNewRegistration }: CheckInKioskProps) {
  const { hospital } = useAuth();
  const [currentStep, setCurrentStep] = useState<Step>('search');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPatient, setSelectedPatient] = useState<Patient | null>(null);

  // Each step replaces the last, so move focus to the new question. Not on first render.
  const questionRef = useRef<HTMLHeadingElement>(null);
  const shownStep = useRef(currentStep);
  useEffect(() => {
    if (shownStep.current === currentStep) return;
    shownStep.current = currentStep;
    questionRef.current?.focus();
  }, [currentStep]);

  // Sample patients. The kiosk is not connected to hospital records.
  const samplePatients: Patient[] = [
    {
      id: '1',
      firstName: 'John',
      lastName: 'Smith',
      dateOfBirth: new Date('1985-03-15'),
      phone: '+91 98765 43210',
      mrn: 'MRN001234',
    },
    {
      id: '2',
      firstName: 'Sarah',
      lastName: 'Johnson',
      dateOfBirth: new Date('1990-07-22'),
      phone: '+91 91234 56789',
      mrn: 'MRN005678',
    },
    {
      id: '3',
      firstName: 'Michael',
      lastName: 'Brown',
      dateOfBirth: new Date('1978-11-08'),
      phone: '+91 99887 76655',
      mrn: 'MRN009012',
    },
  ];

  const filteredPatients = samplePatients.filter(
    (p) =>
      p.firstName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.lastName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.phone.includes(searchQuery) ||
      p.mrn.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const handleSelectPatient = (patient: Patient) => {
    setSelectedPatient(patient);
    setCurrentStep('verify');
  };

  const handleConfirm = () => {
    setCurrentStep('complete');
    if (selectedPatient) {
      onCheckIn(selectedPatient.id);
    }
  };

  const startAgain = () => {
    setCurrentStep('search');
    setSelectedPatient(null);
    setSearchQuery('');
  };

  const question = (text: string, help: string) => (
    <div className="space-y-1">
      <h2
        ref={questionRef}
        tabIndex={-1}
        className="text-2xl font-semibold tracking-tight focus-visible:outline-none sm:text-3xl"
      >
        {text}
      </h2>
      <p className="text-lg text-muted-foreground">{help}</p>
    </div>
  );

  const renderStep = () => {
    switch (currentStep) {
      case 'search':
        return (
          <>
            {question(
              hospital?.name ? `Welcome to ${hospital.name}` : 'Welcome',
              'Find your name to check in for your visit.'
            )}
            <div className="space-y-2">
              <Label htmlFor="kiosk-search" className="text-lg">
                Your name, phone number or patient number (MRN)
              </Label>
              <div className="relative">
                <Search
                  aria-hidden="true"
                  className="absolute left-5 top-1/2 size-6 -translate-y-1/2 text-muted-foreground"
                />
                <Input
                  id="kiosk-search"
                  autoComplete="off"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="h-16 pl-14 text-xl md:text-xl"
                />
              </div>
            </div>
            {searchQuery.length > 0 &&
              (filteredPatients.length > 0 ? (
                <ul className="divide-y rounded-xl border">
                  {filteredPatients.map((patient) => (
                    <li key={patient.id}>
                      <button
                        type="button"
                        onClick={() => handleSelectPatient(patient)}
                        className="flex min-h-20 w-full items-center gap-4 px-5 py-4 text-left transition-colors duration-press hover:bg-accent active:bg-accent"
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block break-words text-xl font-semibold">
                            {patient.firstName} {patient.lastName}
                          </span>
                          <span className="block text-lg text-muted-foreground">
                            Born {format(patient.dateOfBirth, 'd MMM yyyy')}
                          </span>
                        </span>
                        <ChevronRight aria-hidden="true" className="size-6 shrink-0" />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p role="status" className="text-lg">
                  We cannot find that name. Check the spelling, or ask at the front desk.
                </p>
              ))}
            <div className="space-y-3 border-t pt-6">
              <p className="text-lg">Is this your first visit?</p>
              <Button variant="outline" className={`w-full ${BIG}`} onClick={onNewRegistration}>
                Register as a new patient
              </Button>
            </div>
          </>
        );

      case 'verify':
        return (
          selectedPatient && (
            <>
              {question('Is this you?', 'Check your name, date of birth and phone number.')}
              <Facts
                facts={[
                  {
                    label: 'Name',
                    value: `${selectedPatient.firstName} ${selectedPatient.lastName}`,
                  },
                  {
                    label: 'Date of birth',
                    value: format(selectedPatient.dateOfBirth, 'd MMM yyyy'),
                  },
                  { label: 'Phone', value: selectedPatient.phone },
                  {
                    label: 'MRN',
                    value: <span className="identifier">{selectedPatient.mrn}</span>,
                  },
                ]}
              />
              <div className="grid gap-3 sm:grid-cols-2">
                <Button
                  className={`sm:order-last ${BIG}`}
                  onClick={() => setCurrentStep('confirm')}
                >
                  Yes, this is me
                </Button>
                <Button variant="outline" className={BIG} onClick={() => setCurrentStep('search')}>
                  No, go back
                </Button>
              </div>
              <Button variant="ghost" className={`w-full ${BIG}`} onClick={onNewRegistration}>
                Register as a new patient
              </Button>
            </>
          )
        );

      case 'confirm':
        return (
          <>
            {question('Is this your visit?', 'Check the time and the doctor.')}
            <Facts
              facts={[
                {
                  label: 'Name',
                  value: `${selectedPatient?.firstName} ${selectedPatient?.lastName}`,
                },
                { label: 'Time', value: 'Today, 14:30' },
                { label: 'Doctor', value: 'Dr. Sarah Johnson' },
                { label: 'Department', value: 'General Medicine' },
              ]}
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <Button className={`sm:order-last ${BIG}`} onClick={handleConfirm}>
                Yes, check me in
              </Button>
              <Button variant="outline" className={BIG} onClick={() => setCurrentStep('verify')}>
                No, go back
              </Button>
            </div>
          </>
        );

      case 'complete':
        return (
          <>
            {question('Take a seat', 'We will call your number.')}
            <div className="rounded-xl border px-4 py-8 text-center">
              <p className="text-lg text-muted-foreground">Your number (sample)</p>
              <p className="identifier text-6xl font-semibold">A-42</p>
              <p className="mt-2 text-lg">The wait is about 15 minutes</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Button className={`sm:order-last ${BIG}`} onClick={startAgain}>
                Done
              </Button>
              <Button variant="outline" className={BIG} onClick={() => window.print()}>
                <Printer />
                Print this
              </Button>
            </div>
          </>
        );
    }
  };

  return (
    <div className="space-y-6">
      <Alert variant="warning">
        <TriangleAlert />
        <AlertTitle>Practice screen</AlertTitle>
        <AlertDescription>
          The patients here are samples. Nobody is added to the queue. To check in, go to the front
          desk.
        </AlertDescription>
      </Alert>
      <Stepper
        label="Check-in"
        steps={[...STEPS]}
        current={STEPS.findIndex(({ id }) => id === currentStep)}
      />
      <div key={currentStep} className="animate-rise space-y-6">
        {renderStep()}
      </div>
      <p className="text-center text-lg text-muted-foreground">Need help? Go to the front desk.</p>
    </div>
  );
}
