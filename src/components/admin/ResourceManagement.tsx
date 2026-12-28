import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Stat, StatGroup } from '@/components/ui/stat-group';
import { DataError, StatValue } from '@/components/common/DataStatus';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { Bed, Building, Plus, Wrench } from 'lucide-react';

type ResourceType = 'bed' | 'room' | 'equipment';
type ResourceStatus = 'available' | 'occupied' | 'maintenance' | 'reserved';

interface Resource {
  id: string;
  resource_type: ResourceType;
  name: string;
  code: string | null;
  status: ResourceStatus;
  floor: string | null;
  wing: string | null;
  capacity: number;
  notes: string | null;
  department_id: string | null;
  current_patient_id: string | null;
}

const STATUS_LABEL: Record<ResourceStatus, string> = {
  available: 'Available',
  occupied: 'Occupied',
  maintenance: 'Maintenance',
  reserved: 'Reserved',
};

const typeIcons: Record<ResourceType, typeof Bed> = {
  bed: Bed,
  room: Building,
  equipment: Wrench,
};

export function ResourceManagement() {
  const { hospital } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [filterType, setFilterType] = useState<ResourceType | 'all'>('all');
  const [filterStatus, setFilterStatus] = useState<ResourceStatus | 'all'>('all');
  const [newResource, setNewResource] = useState({
    resource_type: 'bed' as ResourceType,
    name: '',
    code: '',
    floor: '',
    wing: '',
    capacity: 1,
    notes: '',
  });

  const {
    data: resources,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['hospital-resources', hospital?.id],
    queryFn: async () => {
      if (!hospital?.id) return [];
      const { data, error } = await supabase
        .from('hospital_resources')
        .select('*')
        .eq('hospital_id', hospital.id)
        .eq('is_active', true)
        .order('resource_type', { ascending: true })
        .order('name', { ascending: true });

      if (error) throw error;
      return (data || []) as Resource[];
    },
    enabled: !!hospital?.id,
  });

  const addMutation = useMutation({
    mutationFn: async (resource: typeof newResource) => {
      if (!hospital?.id) throw new Error('No hospital');
      const { error } = await supabase.from('hospital_resources').insert({
        hospital_id: hospital.id,
        ...resource,
        status: 'available',
      });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['hospital-resources'] });
      setIsAddOpen(false);
      setNewResource({
        resource_type: 'bed',
        name: '',
        code: '',
        floor: '',
        wing: '',
        capacity: 1,
        notes: '',
      });
      toast({ title: 'Resource added' });
    },
    onError: (error: Error) => {
      toast({
        title: 'Could not add the resource',
        description: error.message,
        variant: 'destructive',
      });
    },
  });

  const updateStatusMutation = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: ResourceStatus }) => {
      const { data: saved, error } = await supabase
        .from('hospital_resources')
        .update({ status })
        .eq('id', id)
        .select('id');
      if (error) throw error;
      // A refused update returns no error, only no row.
      if (!saved?.length) throw new Error('Nothing was changed.');
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['hospital-resources'] });
      toast({ title: 'Status updated' });
    },
    onError: (error: Error) => {
      toast({
        title: 'Could not save the status',
        description: error.message,
        variant: 'destructive',
      });
    },
  });

  const filteredResources = resources?.filter((r) => {
    if (filterType !== 'all' && r.resource_type !== filterType) return false;
    if (filterStatus !== 'all' && r.status !== filterStatus) return false;
    return true;
  });

  const stats = {
    total: resources?.length || 0,
    available: resources?.filter((r) => r.status === 'available').length || 0,
    occupied: resources?.filter((r) => r.status === 'occupied').length || 0,
    maintenance: resources?.filter((r) => r.status === 'maintenance').length || 0,
  };

  const isFiltered = filterType !== 'all' || filterStatus !== 'all';
  const figure = (value: number) => (
    <StatValue isLoading={isLoading} isError={isError} value={value} resource="resources" />
  );
  const setField = (field: keyof typeof newResource) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setNewResource((p) => ({ ...p, [field]: e.target.value }));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 className="text-lg font-semibold">Beds, rooms and equipment</h2>
        <Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
          <DialogTrigger asChild>
            <Button variant="outline">
              <Plus aria-hidden="true" />
              Add resource
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Add resource</DialogTitle>
              <DialogDescription>It is added as available.</DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="resource-type">Type</Label>
                <Select
                  value={newResource.resource_type}
                  onValueChange={(v) =>
                    setNewResource((p) => ({ ...p, resource_type: v as ResourceType }))
                  }
                >
                  <SelectTrigger id="resource-type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="bed">Bed</SelectItem>
                    <SelectItem value="room">Room</SelectItem>
                    <SelectItem value="equipment">Equipment</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="resource-name">Name (required)</Label>
                  <Input
                    id="resource-name"
                    value={newResource.name}
                    onChange={setField('name')}
                    placeholder="Bed 101"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="resource-code">Code</Label>
                  <Input
                    id="resource-code"
                    value={newResource.code}
                    onChange={setField('code')}
                    placeholder="B-101"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="resource-floor">Floor</Label>
                  <Input
                    id="resource-floor"
                    value={newResource.floor}
                    onChange={setField('floor')}
                    placeholder="1st"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="resource-wing">Wing</Label>
                  <Input
                    id="resource-wing"
                    value={newResource.wing}
                    onChange={setField('wing')}
                    placeholder="East"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="resource-capacity">Capacity</Label>
                  <Input
                    id="resource-capacity"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    value={newResource.capacity}
                    onChange={(e) =>
                      setNewResource((p) => ({ ...p, capacity: parseInt(e.target.value) || 1 }))
                    }
                  />
                </div>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setIsAddOpen(false)}>
                Cancel
              </Button>
              <Button
                onClick={() => addMutation.mutate(newResource)}
                disabled={!newResource.name.trim()}
                loading={addMutation.isPending}
              >
                Add resource
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      <StatGroup>
        <Stat label="Total" value={figure(stats.total)} />
        <Stat label="Available" value={figure(stats.available)} />
        <Stat label="Occupied" value={figure(stats.occupied)} />
        <Stat label="Maintenance" value={figure(stats.maintenance)} />
      </StatGroup>

      <div className="flex flex-wrap gap-3">
        <Select value={filterType} onValueChange={(v) => setFilterType(v as ResourceType | 'all')}>
          <SelectTrigger className="w-40" aria-label="Filter by type">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All types</SelectItem>
            <SelectItem value="bed">Beds</SelectItem>
            <SelectItem value="room">Rooms</SelectItem>
            <SelectItem value="equipment">Equipment</SelectItem>
          </SelectContent>
        </Select>
        <Select
          value={filterStatus}
          onValueChange={(v) => setFilterStatus(v as ResourceStatus | 'all')}
        >
          <SelectTrigger className="w-40" aria-label="Filter by status">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Any status</SelectItem>
            {Object.entries(STATUS_LABEL).map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {isError ? (
        <DataError resource="resources" onRetry={() => void refetch()} />
      ) : isLoading ? (
        <div className="surface space-y-3 p-4" role="status" aria-label="Loading resources">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      ) : !filteredResources?.length ? (
        <div className="surface">
          <EmptyState
            icon={Bed}
            title={isFiltered ? 'No resources match these filters' : 'No resources yet'}
            description={isFiltered ? undefined : 'Add a bed, room or piece of equipment.'}
            action={
              isFiltered && (
                <Button
                  variant="outline"
                  onClick={() => {
                    setFilterType('all');
                    setFilterStatus('all');
                  }}
                >
                  Clear filters
                </Button>
              )
            }
          />
        </div>
      ) : (
        <ul className="surface divide-y">
          {filteredResources.map((resource) => {
            const Icon = typeIcons[resource.resource_type] ?? Building;
            const place = [
              resource.floor && `Floor ${resource.floor}`,
              resource.wing && `${resource.wing} wing`,
            ].filter(Boolean);
            return (
              <li
                key={resource.id}
                className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2.5"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="break-words font-medium">{resource.name}</p>
                    {place.length > 0 && (
                      <p className="text-sm text-muted-foreground">{place.join(', ')}</p>
                    )}
                  </div>
                </div>
                <Select
                  value={resource.status}
                  onValueChange={(v) =>
                    updateStatusMutation.mutate({
                      id: resource.id,
                      status: v as ResourceStatus,
                    })
                  }
                >
                  <SelectTrigger className="w-40" aria-label={`Status of ${resource.name}`}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(STATUS_LABEL).map(([value, label]) => (
                      <SelectItem key={value} value={value}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
