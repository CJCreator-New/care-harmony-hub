import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useInventoryAutomation } from '@/hooks/useInventoryAutomation';
import { AlertTriangle, Package, Check, Clock } from 'lucide-react';

export const LowStockAlertCard = () => {
  const { activeAlerts, acknowledgeAlert, resolveAlert } = useInventoryAutomation();

  const getAlertColor = (type: string) => {
    switch (type) {
      case 'out_of_stock':
        return 'bg-destructive/10 text-destructive border-destructive';
      case 'low_stock':
        return 'bg-warning/10 text-warning border-warning';
      case 'expiring_soon':
        return 'bg-warning/10 text-warning border-warning';
      case 'expired':
        return 'bg-destructive/10 text-destructive border-destructive';
      default:
        return 'bg-muted-foreground text-muted-foreground';
    }
  };

  const getAlertIcon = (type: string) => {
    switch (type) {
      case 'out_of_stock':
        return <Package className="w-4 h-4" />;
      case 'low_stock':
        return <AlertTriangle className="w-4 h-4" />;
      case 'expiring_soon':
        return <Clock className="w-4 h-4" />;
      case 'expired':
        return <AlertTriangle className="w-4 h-4" />;
      default:
        return <AlertTriangle className="w-4 h-4" />;
    }
  };

  if (activeAlerts.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Check className="w-5 h-5 text-success" />
            Inventory Status
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-muted-foreground text-center py-4">All inventory levels are healthy</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="border-warning">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-warning">
          <AlertTriangle className="w-5 h-5" />
          Stock Alerts ({activeAlerts.length})
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="space-y-3 max-h-[300px] overflow-y-auto">
          {activeAlerts.slice(0, 10).map((alert) => (
            <div
              key={alert.id}
              className={`flex items-center justify-between p-3 rounded-lg border ${getAlertColor(alert.alert_type)}`}
            >
              <div className="flex items-center gap-3">
                {getAlertIcon(alert.alert_type)}
                <div>
                  <p className="font-medium text-sm">{alert.medication?.name}</p>
                  <p className="text-xs opacity-80">
                    {alert.current_quantity} / {alert.threshold_quantity} units
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant="outline" className="text-xs">
                  {alert.alert_type.replace('_', ' ')}
                </Badge>
                <Button size="sm" variant="ghost" onClick={() => acknowledgeAlert.mutate(alert.id)}>
                  <Check className="w-4 h-4" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
};
