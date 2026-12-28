import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { CheckInKiosk } from '@/components/receptionist/CheckInKiosk';
import { PageHeader } from '@/components/ui/page-header';
import { useToast } from '@/hooks/use-toast';

export default function KioskPage() {
  const { toast } = useToast();

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-3xl space-y-6">
        <PageHeader title="Self-service check-in" />
        <CheckInKiosk
          onCheckIn={() => {
            toast({
              title: 'Practice check-in finished',
              description: 'Nobody was added to the queue.',
            });
          }}
          onNewRegistration={() => {
            toast({
              title: 'Go to the front desk',
              description: 'Someone there will register you.',
            });
          }}
        />
      </div>
    </DashboardLayout>
  );
}
