import { TriangleAlert } from 'lucide-react';

import { Badge } from '@/components/ui/badge';

const isUnreadable = (name: unknown) =>
  typeof name !== 'string' ||
  !name.trim() ||
  name.startsWith('__ENCRYPTED__') ||
  name === '[Encrypted]';

/** Drug, strength, frequency and quantity of every item, never shortened. */
export function PrescriptionItemLines({ items }: { items?: any[] | null }) {
  if (!items?.length) return <p className="text-muted-foreground">No medication listed</p>;
  return (
    <ul className="space-y-1">
      {items.map((item, index) => (
        <li key={item.id ?? index} className="break-words">
          <span className="font-medium">
            {isUnreadable(item.medication_name)
              ? 'Unreadable (decryption failed)'
              : item.medication_name}
          </span>{' '}
          <span className="identifier">{item.dosage}</span>
          {(item.frequency || item.quantity != null) && (
            <span className="text-muted-foreground">
              {item.frequency && `, ${item.frequency}`}
              {item.quantity != null && `, qty ${item.quantity}`}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Allergy and interaction findings saved with a prescription. */
export function SafetyAlertBadges({ prescription }: { prescription: any }) {
  const allergies = prescription.allergy_alerts?.length ?? 0;
  const interactions = prescription.drug_interactions?.length ?? 0;
  if (!allergies && !interactions) return null;
  return (
    <span className="flex flex-wrap gap-1">
      {allergies > 0 && (
        <Badge variant="destructive">
          <TriangleAlert aria-hidden="true" />
          {allergies === 1 ? 'Allergy alert' : `${allergies} allergy alerts`}
        </Badge>
      )}
      {interactions > 0 && (
        <Badge variant="destructive">
          <TriangleAlert aria-hidden="true" />
          {interactions === 1 ? 'Interaction alert' : `${interactions} interaction alerts`}
        </Badge>
      )}
    </span>
  );
}
