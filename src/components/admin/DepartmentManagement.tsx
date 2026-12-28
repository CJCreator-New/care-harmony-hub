import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { DataError } from '@/components/common/DataStatus';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { useAudit } from '@/hooks/useAudit';
import { ConfirmDestructiveAction } from '@/components/common/ConfirmDestructiveAction';
import { Building2, Pencil, Plus, Trash2 } from 'lucide-react';

interface Department {
  id: string;
  name: string;
  code: string | null;
  description: string | null;
  is_active: boolean;
  head_of_department: string | null;
}

export function DepartmentManagement() {
  const { hospital } = useAuth();
  const { toast } = useToast();
  const { logActivity } = useAudit();
  const queryClient = useQueryClient();
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [editingDept, setEditingDept] = useState<Department | null>(null);
  const [formData, setFormData] = useState({
    name: '',
    code: '',
    description: '',
  });

  const {
    data: departments,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['departments', hospital?.id],
    queryFn: async () => {
      if (!hospital?.id) return [];
      const { data, error } = await supabase
        .from('departments')
        .select('*')
        .eq('hospital_id', hospital.id)
        .order('name', { ascending: true });

      if (error) throw error;
      return (data || []) as Department[];
    },
    enabled: !!hospital?.id,
  });

  const addMutation = useMutation({
    mutationFn: async (data: typeof formData) => {
      if (!hospital?.id) throw new Error('No hospital');
      const { error } = await supabase.from('departments').insert({
        hospital_id: hospital.id,
        name: data.name,
        code: data.code || null,
        description: data.description || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['departments'] });
      setIsAddOpen(false);
      resetForm();
      toast({ title: 'Department created' });
    },
    onError: (error: Error) => {
      toast({
        title: 'Could not create the department',
        description: error.message,
        variant: 'destructive',
      });
    },
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: typeof formData }) => {
      const { data: saved, error } = await supabase
        .from('departments')
        .update({
          name: data.name,
          code: data.code || null,
          description: data.description || null,
        })
        .eq('id', id)
        .select('id');
      if (error) throw error;
      // A refused update returns no error, only no row.
      if (!saved?.length) throw new Error('Nothing was changed.');
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['departments'] });
      setEditingDept(null);
      resetForm();
      toast({ title: 'Department updated' });
    },
    onError: (error: Error) => {
      toast({
        title: 'Could not save the department',
        description: error.message,
        variant: 'destructive',
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async ({ id, reason }: { id: string; reason: string }) => {
      const { data: removed, error } = await supabase
        .from('departments')
        .update({ is_active: false })
        .eq('id', id)
        .select('id');
      if (error) throw error;
      if (!removed?.length) throw new Error('Nothing was changed.');
      void logActivity({
        actionType: 'DEPARTMENT_DEACTIVATED',
        entityType: 'departments',
        entityId: id,
        details: { reason },
        severity: 'warning',
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['departments'] });
      toast({ title: 'Department removed' });
    },
    onError: (error: Error) => {
      toast({
        title: 'Could not remove the department',
        description: error.message,
        variant: 'destructive',
      });
    },
  });

  const resetForm = () => {
    setFormData({ name: '', code: '', description: '' });
  };

  const openEdit = (dept: Department) => {
    setEditingDept(dept);
    setFormData({
      name: dept.name,
      code: dept.code || '',
      description: dept.description || '',
    });
  };

  const handleSubmit = () => {
    if (editingDept) {
      updateMutation.mutate({ id: editingDept.id, data: formData });
    } else {
      addMutation.mutate(formData);
    }
  };

  const activeDepartments = departments?.filter((d) => d.is_active) || [];

  const closeForm = () => {
    setIsAddOpen(false);
    setEditingDept(null);
    resetForm();
  };

  return (
    <section className="surface min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b px-4 py-3">
        <h2 className="text-base font-semibold">Departments</h2>
        <Button variant="outline" size="sm" onClick={() => setIsAddOpen(true)}>
          <Plus aria-hidden="true" />
          Add department
        </Button>
      </div>

      {isError ? (
        <div className="p-4">
          <DataError resource="departments" onRetry={() => void refetch()} />
        </div>
      ) : isLoading ? (
        <div className="space-y-3 p-4" role="status" aria-label="Loading departments">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      ) : activeDepartments.length === 0 ? (
        <EmptyState
          icon={Building2}
          title="No departments yet"
          description="Departments are used for staff assignment and scheduling."
        />
      ) : (
        <ul className="divide-y">
          {activeDepartments.map((dept) => (
            <li key={dept.id} className="flex items-center justify-between gap-4 px-4 py-2.5">
              <div className="min-w-0">
                <h3 className="break-words text-sm font-medium">
                  {dept.name}
                  {dept.code && (
                    <span className="identifier ml-2 font-normal text-muted-foreground">
                      {dept.code}
                    </span>
                  )}
                </h3>
                {dept.description && (
                  <p className="break-words text-sm text-muted-foreground">{dept.description}</p>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Edit ${dept.name}`}
                  onClick={() => openEdit(dept)}
                >
                  <Pencil aria-hidden="true" />
                </Button>
                <ConfirmDestructiveAction
                  trigger={
                    <Button variant="ghost" size="icon" aria-label={`Remove ${dept.name}`}>
                      <Trash2 aria-hidden="true" />
                    </Button>
                  }
                  title={`Remove ${dept.name}?`}
                  description={
                    <p>
                      The department will be hidden from staff assignment and scheduling. The reason
                      is saved in the audit history.
                    </p>
                  }
                  confirmLabel="Remove department"
                  isPending={deleteMutation.isPending}
                  onConfirm={(reason) => deleteMutation.mutateAsync({ id: dept.id, reason })}
                />
              </div>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={isAddOpen || !!editingDept} onOpenChange={(open) => !open && closeForm()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingDept ? `Edit ${editingDept.name}` : 'Add department'}</DialogTitle>
            <DialogDescription>
              Departments are used for staff assignment and scheduling.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="department-name">Department name (required)</Label>
              <Input
                id="department-name"
                value={formData.name}
                onChange={(e) => setFormData((p) => ({ ...p, name: e.target.value }))}
                placeholder="Emergency department"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="department-code">Department code</Label>
              <Input
                id="department-code"
                value={formData.code}
                onChange={(e) => setFormData((p) => ({ ...p, code: e.target.value }))}
                placeholder="ED"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="department-description">Description</Label>
              <Textarea
                id="department-description"
                value={formData.description}
                onChange={(e) => setFormData((p) => ({ ...p, description: e.target.value }))}
                rows={3}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={closeForm}>
              Cancel
            </Button>
            <Button
              onClick={handleSubmit}
              disabled={!formData.name}
              loading={addMutation.isPending || updateMutation.isPending}
            >
              {editingDept ? 'Save department' : 'Add department'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
