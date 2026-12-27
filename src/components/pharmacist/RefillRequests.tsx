import { useState } from 'react';
import { useHospitalRefillRequests, useUpdateRefillRequest } from '@/hooks/useRefillRequests';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { RefreshCw, CheckCircle2, XCircle } from 'lucide-react';
import { EmptyState } from '@/components/ui/empty-state';
import { format, parseISO } from 'date-fns';

export function RefillRequests() {
  const [refillTab, setRefillTab] = useState<'pending' | 'processed'>('pending');
  const { data: pendingRefills = [], isLoading } = useHospitalRefillRequests(
    refillTab === 'pending' ? 'pending' : undefined
  );
  const updateRefillMutation = useUpdateRefillRequest();

  const refillsToShow =
    refillTab === 'pending'
      ? pendingRefills.filter((r) => r.status === 'pending')
      : pendingRefills.filter((r) => r.status !== 'pending');

  const handleRefillAction = async (
    requestId: string,
    action: 'approved' | 'denied' | 'fulfilled'
  ) => {
    await updateRefillMutation.mutateAsync({ id: requestId, status: action });
  };

  const getRefillStatusBadge = (status: string) => {
    switch (status) {
      case 'pending':
        return (
          <Badge variant="secondary" className="bg-warning-subtle text-warning font-normal">
            Pending
          </Badge>
        );
      case 'approved':
        return (
          <Badge className="bg-info-subtle text-info border-info-border font-normal">
            Approved
          </Badge>
        );
      case 'denied':
        return (
          <Badge variant="destructive" className="font-normal">
            Denied
          </Badge>
        );
      case 'fulfilled':
        return (
          <Badge
            variant="default"
            className="bg-success-subtle text-success border-success-border font-normal"
          >
            Fulfilled
          </Badge>
        );
      default:
        return (
          <Badge variant="secondary" className="font-normal">
            {status}
          </Badge>
        );
    }
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex justify-between items-center">
          <div>
            <CardTitle className="flex items-center gap-2">
              <RefreshCw className="h-5 w-5" />
              Refill Requests
            </CardTitle>
            <CardDescription>Manage patient-requested medication refills</CardDescription>
          </div>
          <Tabs value={refillTab} onValueChange={(v) => setRefillTab(v as 'pending' | 'processed')}>
            <TabsList>
              <TabsTrigger value="pending">Pending</TabsTrigger>
              <TabsTrigger value="processed">Processed</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="text-center py-12">Loading refill requests...</div>
        ) : refillsToShow.length === 0 ? (
          <EmptyState
            icon={RefreshCw}
            title={`No ${refillTab} refill requests`}
            description="Refill requests from patients will appear here"
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Patient</TableHead>
                <TableHead>Medications</TableHead>
                <TableHead>Reason</TableHead>
                <TableHead>Requested</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {refillsToShow.map((request, idx) => (
                <TableRow key={`refill-${idx}`}>
                  <TableCell>
                    <div>
                      <p className="font-medium">
                        {(request as any).patient?.first_name} {(request as any).patient?.last_name}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {(request as any).patient?.mrn}
                      </p>
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="space-y-1">
                      {(((request as any).prescription as any)?.prescription_items || [])
                        .slice(0, 2)
                        .map((item: any, idx: number) => (
                          <p key={`item-${idx}`} className="text-xs">
                            • {item.medication_name} ({item.dosage})
                          </p>
                        ))}
                    </div>
                  </TableCell>
                  <TableCell>
                    <p className="text-sm max-w-[200px] truncate">
                      {request.reason || 'No reason provided'}
                    </p>
                  </TableCell>
                  <TableCell className="text-sm">
                    {format(parseISO(request.requested_at), 'MMM d, yyyy')}
                  </TableCell>
                  <TableCell>{getRefillStatusBadge(request.status)}</TableCell>
                  <TableCell className="text-right">
                    {request.status === 'pending' && (
                      <div className="flex gap-2 justify-end">
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-8 border-success-border text-success hover:bg-success-subtle"
                          onClick={() => handleRefillAction(request.id, 'approved')}
                          disabled={updateRefillMutation.isPending}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Approve
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-8 border-destructive-border text-destructive hover:bg-destructive-subtle"
                          onClick={() => handleRefillAction(request.id, 'denied')}
                          disabled={updateRefillMutation.isPending}
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Deny
                        </Button>
                      </div>
                    )}
                    {request.status === 'approved' && (
                      <Button
                        size="sm"
                        className="h-8"
                        onClick={() => handleRefillAction(request.id, 'fulfilled')}
                        disabled={updateRefillMutation.isPending}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Mark Fulfilled
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
