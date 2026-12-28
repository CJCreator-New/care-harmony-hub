import { useState, useEffect } from 'react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { AdminProtectedPage } from '@/components/auth/ProtectedPage';
import { StaffInviteModal } from '@/components/staff/StaffInviteModal';
import { useStaffInvitations, StaffInvitation } from '@/hooks/useStaffInvitations';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { ConfirmDestructiveAction } from '@/components/common/ConfirmDestructiveAction';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { MoreHorizontal, UserPlus, Users } from 'lucide-react';
import { DataError } from '@/components/common/DataStatus';
import { STACKED_ON_PHONE } from '@/components/audit/auditFormat';
import { EmptyState } from '@/components/ui/empty-state';
import { Label } from '@/components/ui/label';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { EditStaffModal } from '@/components/staff/EditStaffModal';
import { DeactivateStaffDialog } from '@/components/staff/DeactivateStaffDialog';
import { JoinLink } from '@/components/staff/JoinLink';
import type { StaffMember } from '@/components/staff/staffRoles';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { UserRole } from '@/types/auth';
import { format, isPast } from 'date-fns';
import { getRoleLabel } from '@/types/rbac';

const invitationStatus = {
  pending: { label: 'Waiting', variant: 'warning' },
  accepted: { label: 'Accepted', variant: 'success' },
  expired: { label: 'Expired', variant: 'secondary' },
  cancelled: { label: 'Cancelled', variant: 'secondary' },
} as const;

function StaffManagementPageContent() {
  const { profile } = useAuth();
  const { toast } = useToast();
  const {
    fetchInvitations,
    cancelInvitation,
    resendInvitation,
    error: invitationsError,
  } = useStaffInvitations();

  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [deactivateDialogOpen, setDeactivateDialogOpen] = useState(false);
  const [inviteToCancel, setInviteToCancel] = useState<{ id: string; email: string } | null>(null);
  const [selectedStaff, setSelectedStaff] = useState<StaffMember | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState<'staff' | 'invitations'>('staff');
  const [staffMembers, setStaffMembers] = useState<StaffMember[]>([]);
  const [invitations, setInvitations] = useState<StaffInvitation[]>([]);
  const [isLoadingStaff, setIsLoadingStaff] = useState(true);
  const [staffFailed, setStaffFailed] = useState(false);
  const [invitationsLoaded, setInvitationsLoaded] = useState(false);
  const [linkToShare, setLinkToShare] = useState<{
    email: string;
    token: string;
    expiresAt: string;
  } | null>(null);

  useEffect(() => {
    if (profile?.hospital_id) {
      loadStaffMembers();
      loadInvitations();
    }
  }, [profile?.hospital_id]);

  const loadStaffMembers = async () => {
    if (!profile?.hospital_id) return;

    setIsLoadingStaff(true);
    setStaffFailed(false);
    try {
      // Staff are the accounts that hold at least one non-patient role in this
      // hospital. This is derived from user_roles, not profiles.is_staff: the
      // onboarding paths never set that flag, so the list was empty (FUNC-04).
      const { data: rolesData, error: rolesError } = await supabase
        .from('user_roles')
        .select('user_id, role')
        .eq('hospital_id', profile.hospital_id)
        .neq('role', 'patient');

      if (rolesError) throw rolesError;

      const roles = (rolesData || []) as Array<{ user_id: string; role: string }>;
      const userIds = [...new Set(roles.map((r) => r.user_id).filter(Boolean))];
      if (userIds.length === 0) {
        setStaffMembers([]);
        return;
      }

      const { data: profilesData, error: profilesError } = await supabase
        .from('profiles')
        .select('id, user_id, first_name, last_name, email, phone, avatar_url, created_at')
        .eq('hospital_id', profile.hospital_id)
        .in('user_id', userIds);

      if (profilesError) throw profilesError;
      const profiles = profilesData || [];

      // Combine profiles with roles
      const staffWithRoles = profiles.map((p) => ({
        id: p.id,
        user_id: p.user_id,
        first_name: p.first_name,
        last_name: p.last_name,
        email: p.email,
        phone: p.phone,
        avatar_url: p.avatar_url,
        roles: roles.filter((r) => r.user_id === p.user_id).map((r) => r.role as UserRole),
        created_at: p.created_at,
      }));

      setStaffMembers(staffWithRoles);
    } catch (error) {
      console.error('Error loading staff:', error);
      setStaffFailed(true);
    } finally {
      setIsLoadingStaff(false);
    }
  };

  const loadInvitations = async () => {
    const data = await fetchInvitations();
    setInvitations(data);
    setInvitationsLoaded(true);
  };

  // Throws on failure so the confirmation stays open and the reason is not lost.
  const handleCancelInvitation = async (id: string, reason: string) => {
    const result = await cancelInvitation(id, reason);
    if (result.error) {
      toast({
        title: 'Could not cancel the invitation',
        description: result.error,
        variant: 'destructive',
      });
      throw new Error(result.error);
    }
    toast({
      title: 'Invitation cancelled',
      description: 'Its join link no longer works.',
    });
    setInviteToCancel(null);
    loadInvitations();
  };

  const makeNewLink = async ({ id, email }: StaffInvitation) => {
    const result = await resendInvitation(id);
    if (result.error || !result.data) {
      toast({
        title: 'Could not make a new link',
        description: result.error ?? undefined,
        variant: 'destructive',
      });
      return;
    }
    setLinkToShare({ email, token: result.data.token, expiresAt: result.data.expires_at });
    loadInvitations();
  };

  const filteredStaff = staffMembers.filter(
    (member) =>
      (member.first_name || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
      (member.last_name || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
      (member.email || '').toLowerCase().includes(searchQuery.toLowerCase())
  );

  const filteredInvitations = invitations.filter((inv) =>
    inv.email.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const pendingCount = invitations.filter((i) => i.status === 'pending').length;
  const acceptedCount = invitations.filter((i) => i.status === 'accepted').length;
  const invitationsFailed = Boolean(invitationsError) && invitations.length === 0;
  const staffReady = !isLoadingStaff && !staffFailed;
  const invitationsReady = invitationsLoaded && !invitationsFailed;

  const summary = [
    staffReady && `${staffMembers.length} staff`,
    invitationsReady &&
      `${pendingCount} ${pendingCount === 1 ? 'invitation' : 'invitations'} waiting`,
    invitationsReady && `${acceptedCount} accepted`,
  ].filter(Boolean);

  const emptyResult = (nothing: string) =>
    searchQuery ? (
      <EmptyState
        icon={Users}
        title={`No match for "${searchQuery}"`}
        action={
          <Button variant="outline" onClick={() => setSearchQuery('')}>
            Clear search
          </Button>
        }
      />
    ) : (
      <EmptyState icon={Users} title={nothing} />
    );

  const loading = (resource: string) => (
    <div className="space-y-3 p-4" role="status" aria-label={`Loading ${resource}`}>
      {['a', 'b', 'c', 'd'].map((key) => (
        <Skeleton key={key} className="h-10 w-full" />
      ))}
    </div>
  );

  const staffList = isLoadingStaff ? (
    loading('staff')
  ) : filteredStaff.length === 0 ? (
    emptyResult('No staff yet. Invite the first person.')
  ) : (
    <Table scrollLabel="Staff" className={STACKED_ON_PHONE}>
      <TableHeader>
        <TableRow>
          <TableHead>Name</TableHead>
          <TableHead>Email</TableHead>
          <TableHead>Roles</TableHead>
          <TableHead>Joined</TableHead>
          <TableHead>
            <span className="sr-only">Options</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {filteredStaff.map((member) => (
          <TableRow key={member.id} className="relative">
            <TableCell className="break-words font-medium max-md:pr-12">
              {member.first_name} {member.last_name}
            </TableCell>
            <TableCell className="text-muted-foreground [overflow-wrap:anywhere] max-md:pr-12">
              {member.email}
            </TableCell>
            <TableCell>{member.roles.map((role) => getRoleLabel(role)).join(', ')}</TableCell>
            <TableCell className="whitespace-nowrap tabular-nums text-muted-foreground">
              <span className="md:hidden">Joined </span>
              {format(new Date(member.created_at), 'd MMM yyyy')}
            </TableCell>
            <TableCell className="text-right max-md:absolute max-md:right-2 max-md:top-1">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Options for ${member.first_name} ${member.last_name}`}
                  >
                    <MoreHorizontal aria-hidden="true" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem
                    onClick={() => {
                      setSelectedStaff(member);
                      setEditModalOpen(true);
                    }}
                  >
                    Change roles
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => {
                      setSelectedStaff(member);
                      setDeactivateDialogOpen(true);
                    }}
                    className="text-destructive focus:text-destructive"
                  >
                    Remove access
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );

  const invitationList = !invitationsLoaded ? (
    loading('invitations')
  ) : filteredInvitations.length === 0 ? (
    emptyResult('No invitations yet')
  ) : (
    <Table scrollLabel="Invitations" className={STACKED_ON_PHONE}>
      <TableHeader>
        <TableRow>
          <TableHead>Email</TableHead>
          <TableHead>Role</TableHead>
          <TableHead>Status</TableHead>
          <TableHead>Created</TableHead>
          <TableHead>
            <span className="sr-only">Options</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {filteredInvitations.map((invitation) => (
          <TableRow key={invitation.id} className="relative">
            <TableCell className="font-medium [overflow-wrap:anywhere] max-md:pr-12">
              {invitation.email}
            </TableCell>
            <TableCell>{getRoleLabel(invitation.role)}</TableCell>
            <TableCell>
              <span className="flex flex-wrap items-center gap-2">
                <Badge variant={invitationStatus[invitation.status].variant}>
                  {invitationStatus[invitation.status].label}
                </Badge>
                {invitation.status === 'pending' && invitation.expires_at && (
                  <span className="text-xs tabular-nums text-muted-foreground">
                    Link {isPast(new Date(invitation.expires_at)) ? 'expired' : 'expires'}{' '}
                    {format(new Date(invitation.expires_at), 'd MMM yyyy')}
                  </span>
                )}
              </span>
            </TableCell>
            <TableCell className="whitespace-nowrap tabular-nums text-muted-foreground">
              <span className="md:hidden">Created </span>
              {format(new Date(invitation.created_at), 'd MMM yyyy')}
            </TableCell>
            <TableCell className="text-right empty:hidden max-md:absolute max-md:right-2 max-md:top-1 md:empty:table-cell">
              {invitation.status === 'pending' && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Options for the invite to ${invitation.email}`}
                    >
                      <MoreHorizontal aria-hidden="true" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    {!isPast(new Date(invitation.expires_at)) && (
                      <DropdownMenuItem
                        onClick={() =>
                          setLinkToShare({
                            email: invitation.email,
                            token: invitation.token,
                            expiresAt: invitation.expires_at,
                          })
                        }
                      >
                        Show the join link
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem onClick={() => makeNewLink(invitation)}>
                      Make a new join link
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() =>
                        setInviteToCancel({ id: invitation.id, email: invitation.email })
                      }
                      className="text-destructive focus:text-destructive"
                    >
                      Cancel invitation
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );

  const listFailed = activeTab === 'staff' ? staffFailed : invitationsFailed;

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <PageHeader
          title="Staff management"
          description={summary.join(', ')}
          descriptionPending={isLoadingStaff}
          actions={
            <Button onClick={() => setInviteModalOpen(true)}>
              <UserPlus aria-hidden="true" />
              Invite staff
            </Button>
          }
        />

        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap gap-2" role="group" aria-label="List">
            <Button
              variant={activeTab === 'staff' ? 'secondary' : 'ghost'}
              aria-pressed={activeTab === 'staff'}
              onClick={() => setActiveTab('staff')}
            >
              Staff{staffReady && ` (${staffMembers.length})`}
            </Button>
            <Button
              variant={activeTab === 'invitations' ? 'secondary' : 'ghost'}
              aria-pressed={activeTab === 'invitations'}
              onClick={() => setActiveTab('invitations')}
            >
              Invitations{invitationsReady && ` (${pendingCount} waiting)`}
            </Button>
          </div>
          <div className="w-full space-y-1.5 sm:max-w-xs">
            <Label htmlFor="staff-search">
              {activeTab === 'staff' ? 'Search by name or email' : 'Search by email'}
            </Label>
            <Input
              id="staff-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>

        {listFailed ? (
          <DataError
            resource={activeTab === 'staff' ? 'the staff list' : 'the invitations'}
            onRetry={() => void (activeTab === 'staff' ? loadStaffMembers() : loadInvitations())}
          />
        ) : (
          <div className="surface overflow-hidden">
            {activeTab === 'staff' ? staffList : invitationList}
          </div>
        )}
      </div>

      <StaffInviteModal
        open={inviteModalOpen}
        onOpenChange={setInviteModalOpen}
        onSuccess={() => {
          loadInvitations();
          loadStaffMembers();
        }}
      />

      <Dialog open={linkToShare !== null} onOpenChange={(open) => !open && setLinkToShare(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Join link</DialogTitle>
            <DialogDescription className="[overflow-wrap:anywhere]">
              No email is sent. Give this link to {linkToShare?.email} yourself, for example in a
              message.
            </DialogDescription>
          </DialogHeader>
          {linkToShare && <JoinLink token={linkToShare.token} expiresAt={linkToShare.expiresAt} />}
        </DialogContent>
      </Dialog>

      <EditStaffModal
        open={editModalOpen}
        onOpenChange={setEditModalOpen}
        staff={selectedStaff}
        onSuccess={loadStaffMembers}
      />

      <ConfirmDestructiveAction
        open={inviteToCancel !== null}
        onOpenChange={(open) => {
          if (!open) setInviteToCancel(null);
        }}
        title="Cancel this invitation?"
        description={
          <p>
            The join link for {inviteToCancel?.email} stops working. You can invite them again
            later. The reason is saved in the audit log.
          </p>
        }
        confirmLabel="Cancel invitation"
        onConfirm={(reason) => handleCancelInvitation(inviteToCancel?.id ?? '', reason)}
      />

      <DeactivateStaffDialog
        open={deactivateDialogOpen}
        onOpenChange={setDeactivateDialogOpen}
        staff={selectedStaff}
        onSuccess={loadStaffMembers}
      />
    </DashboardLayout>
  );
}

// Export wrapped with protection layer to prevent unauthorized direct access
export default function StaffManagementPage() {
  return (
    <AdminProtectedPage label="Staff Management">
      <StaffManagementPageContent />
    </AdminProtectedPage>
  );
}
