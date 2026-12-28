import React, { useState, useEffect } from 'react';
import { AIList, AIWorkspace, FigureList, SampleDataNotice } from './AIToolLayout';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Stat, StatGroup } from '@/components/ui/stat-group';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatCurrency } from '@/lib/format';
import { useAI, AIUnavailableError } from '@/hooks/useAI';
import { usePatients } from '@/lib/hooks/patients';
import { useAppointments } from '@/lib/hooks/appointments';
import { toast } from 'sonner';

interface ResourceOptimization {
  beds: {
    currentOccupancy: number;
    optimalOccupancy: number;
    recommendedCapacity: number;
    utilizationRate: number;
    costSavings: number;
  };
  staffing: {
    nurses: {
      current: number;
      recommended: number;
      optimal: number;
      costImpact: number;
    };
    physicians: {
      current: number;
      recommended: number;
      optimal: number;
      costImpact: number;
    };
    support: {
      current: number;
      recommended: number;
      optimal: number;
      costImpact: number;
    };
  };
  equipment: {
    utilization: Record<string, number>;
    recommendations: string[];
    efficiency: number;
  };
  scheduling: {
    optimizationScore: number;
    bottleneckHours: string[];
    recommendations: string[];
  };
}

interface OptimizationMetrics {
  overallEfficiency: number;
  resourceWaste: number;
  costSavings: number;
  patientSatisfaction: number;
  waitTimeReduction: number;
}

const STAFF_GROUPS = [
  { key: 'nurses', label: 'Nurses' },
  { key: 'physicians', label: 'Physicians' },
  { key: 'support', label: 'Support staff' },
] as const;

const rupees = (amount: number) => formatCurrency(amount, { fractionDigits: 0 });

export const ResourceUtilizationOptimizationEngine: React.FC = () => {
  const { data: patients } = usePatients();
  const { data: appointments } = useAppointments();
  const { optimizeResourceUtilization, isLoading } = useAI({ purpose: 'resource_optimization' });

  const [selectedDepartment, setSelectedDepartment] = useState<string>('emergency');
  const [timeframe, setTimeframe] = useState<string>('24h');
  const [optimization, setOptimization] = useState<ResourceOptimization | null>(null);
  const [metrics, setMetrics] = useState<OptimizationMetrics | null>(null);

  // Mock data for demonstration - in production this would come from ML models
  const mockOptimization: ResourceOptimization = {
    beds: {
      currentOccupancy: 78,
      optimalOccupancy: 85,
      recommendedCapacity: 120,
      utilizationRate: 82.3,
      costSavings: 45000,
    },
    staffing: {
      nurses: {
        current: 24,
        recommended: 22,
        optimal: 20,
        costImpact: -15000,
      },
      physicians: {
        current: 8,
        recommended: 9,
        optimal: 8,
        costImpact: 0,
      },
      support: {
        current: 15,
        recommended: 18,
        optimal: 16,
        costImpact: 8000,
      },
    },
    equipment: {
      utilization: {
        ventilators: 65,
        monitors: 78,
        infusion_pumps: 82,
        defibrillators: 45,
      },
      recommendations: [
        'Redistribute 3 ventilators to ICU from general wards',
        'Schedule preventive maintenance for 2 cardiac monitors',
        'Procure 5 additional infusion pumps for peak hours',
      ],
      efficiency: 71.5,
    },
    scheduling: {
      optimizationScore: 87.3,
      bottleneckHours: ['14:00-16:00', '18:00-20:00'],
      recommendations: [
        'Shift 2 nurses from night shift to afternoon bottleneck',
        'Schedule elective procedures during low-demand hours',
        'Implement appointment clustering for similar procedures',
      ],
    },
  };

  const mockMetrics: OptimizationMetrics = {
    overallEfficiency: 78.5,
    resourceWaste: 21.5,
    costSavings: 125000,
    patientSatisfaction: 4.2,
    waitTimeReduction: 35,
  };

  useEffect(() => {
    // Load optimization metrics on component mount
    setMetrics(mockMetrics);
  }, []);

  const handleOptimizeResources = async () => {
    try {
      // In production, this would call the actual AI service
      // const result = await optimizeResourceUtilization({
      //   department: selectedDepartment,
      //   timeframe,
      //   currentPatients: patients?.length || 0,
      //   currentAppointments: appointments?.length || 0
      // });
      setOptimization(mockOptimization);
      toast.success('Sample analysis shown');
    } catch (error) {
      toast.error(
        error instanceof AIUnavailableError
          ? error.message
          : 'Failed to generate optimization analysis'
      );
      console.error('Optimization error:', error);
    }
  };

  // Access is decided by the route policy in @/modules/rbac (admin, doctor), not here.
  return (
    <div className="space-y-6">
      <SampleDataNotice>
        Every figure and recommendation on this page is a sample, and is the same for each
        department and time frame. Do not plan beds, shifts or purchases with it.
      </SampleDataNotice>

      <AIWorkspace
        inputTitle="What to analyze"
        input={
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="ru-department">Department</Label>
                <Select value={selectedDepartment} onValueChange={setSelectedDepartment}>
                  <SelectTrigger id="ru-department">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="emergency">Emergency department</SelectItem>
                    <SelectItem value="icu">Intensive care unit</SelectItem>
                    <SelectItem value="surgery">Surgical ward</SelectItem>
                    <SelectItem value="medicine">Medical ward</SelectItem>
                    <SelectItem value="pediatrics">Pediatrics</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ru-timeframe">Time frame</Label>
                <Select value={timeframe} onValueChange={setTimeframe}>
                  <SelectTrigger id="ru-timeframe">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="24h">Next 24 hours</SelectItem>
                    <SelectItem value="7d">Next 7 days</SelectItem>
                    <SelectItem value="30d">Next 30 days</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <Button onClick={handleOptimizeResources} loading={isLoading}>
              Optimize Resources
            </Button>
          </>
        }
        resultTitle="Suggestions (sample)"
        emptyDescription="Suggestions for scheduling, beds, staffing and equipment appear here."
        isLoading={isLoading}
        result={
          optimization && (
            <div className="space-y-6 text-sm">
              <div className="space-y-3">
                <h3 className="text-base font-semibold">Scheduling</h3>
                <p>
                  Busiest hours: {optimization.scheduling.bottleneckHours.join(' and ')}. Schedule
                  score {optimization.scheduling.optimizationScore.toFixed(1)}%.
                </p>
                <AIList title="To consider" items={optimization.scheduling.recommendations} />
              </div>

              <div className="space-y-3">
                <h3 className="text-base font-semibold">Beds</h3>
                <FigureList
                  rows={[
                    ['Occupied now', `${optimization.beds.currentOccupancy}%`],
                    ['Suggested occupancy', `${optimization.beds.optimalOccupancy}%`],
                    ['Suggested capacity', `${optimization.beds.recommendedCapacity} beds`],
                    ['Use rate', `${optimization.beds.utilizationRate.toFixed(1)}%`],
                    ['Annual savings', rupees(optimization.beds.costSavings)],
                  ]}
                />
                <AIList
                  title="To consider"
                  items={[
                    'Increase bed capacity by 15% during peak hours to reduce patient wait times',
                    'Implement early discharge protocols to free up beds for incoming patients',
                    'Optimize inter-departmental transfers to balance bed utilization across wards',
                  ]}
                />
              </div>

              <div className="space-y-3">
                <h3 className="text-base font-semibold">Staffing</h3>
                <Table scrollLabel="Staffing suggestions">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Staff</TableHead>
                      <TableHead className="text-right">Now</TableHead>
                      <TableHead className="text-right">Suggested</TableHead>
                      <TableHead className="text-right">Optimal</TableHead>
                      <TableHead className="text-right">Cost change</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {STAFF_GROUPS.map(({ key, label }) => {
                      const group = optimization.staffing[key];
                      return (
                        <TableRow key={key}>
                          <TableCell className="font-medium">{label}</TableCell>
                          <TableCell className="text-right tabular-nums">{group.current}</TableCell>
                          <TableCell className="text-right tabular-nums">
                            {group.recommended}
                          </TableCell>
                          <TableCell className="text-right tabular-nums">{group.optimal}</TableCell>
                          <TableCell className="text-right tabular-nums">
                            {rupees(group.costImpact)}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>

              <div className="space-y-3">
                <h3 className="text-base font-semibold">Equipment</h3>
                <FigureList
                  rows={[
                    ['Overall efficiency', `${optimization.equipment.efficiency.toFixed(1)}%`],
                    ...Object.entries(optimization.equipment.utilization).map(
                      ([name, used]): [string, string] => [
                        `${(name[0].toUpperCase() + name.slice(1)).replace('_', ' ')} in use`,
                        `${used}%`,
                      ]
                    ),
                  ]}
                />
                <AIList title="To consider" items={optimization.equipment.recommendations} />
              </div>
            </div>
          )
        }
        disclaimer={
          <AIList
            title="Critical considerations"
            items={[
              'Never compromise patient safety',
              'Maintain clinical quality standards',
              'Consider staff burnout and morale',
              'Account for regulatory compliance',
              'Plan for system failures and contingencies',
            ]}
          />
        }
      />

      {metrics && (
        <StatGroup aria-label="Sample figures">
          <Stat
            label="Overall efficiency"
            value={`${metrics.overallEfficiency.toFixed(1)}%`}
            hint="sample"
          />
          <Stat
            label="Resource waste"
            value={`${metrics.resourceWaste.toFixed(1)}%`}
            hint="sample"
          />
          <Stat label="Annual savings" value={rupees(metrics.costSavings)} hint="sample" />
          <Stat label="Wait time reduction" value={`${metrics.waitTimeReduction}%`} hint="sample" />
        </StatGroup>
      )}
    </div>
  );
};
