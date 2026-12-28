import { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { SearchX } from 'lucide-react';
import { TEMPLATES, type VisitTemplate } from './prompts';

interface ConsultationTemplateSelectorProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onApply: (template: VisitTemplate) => void;
}

export function ConsultationTemplateSelector({
  open,
  onOpenChange,
  onApply,
}: ConsultationTemplateSelectorProps) {
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<VisitTemplate | null>(null);

  const filtered = TEMPLATES.filter(
    (t) =>
      !search ||
      t.specialty.toLowerCase().includes(search.toLowerCase()) ||
      t.description.toLowerCase().includes(search.toLowerCase())
  );

  const handleApply = () => {
    if (selected) {
      onApply(selected);
      onOpenChange(false);
      setSelected(null);
      setSearch('');
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Add prompts from a template</DialogTitle>
          <DialogDescription>
            A template adds questions to the history and the examination for you to answer. It never
            changes what you wrote, and it fills in no findings.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-1.5">
          <Label htmlFor="template-search">Search by specialty or symptom</Label>
          <Input
            id="template-search"
            type="search"
            autoComplete="off"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            size="sm"
            icon={SearchX}
            title="No template matches this search"
            action={
              <Button variant="outline" size="sm" onClick={() => setSearch('')}>
                Clear search
              </Button>
            }
          />
        ) : (
          <RadioGroup
            aria-label="Template"
            value={selected?.id ?? ''}
            onValueChange={(id) => setSelected(TEMPLATES.find((t) => t.id === id) ?? null)}
            className="gap-0 divide-y border-y"
          >
            {filtered.map((template) => (
              <label
                key={template.id}
                htmlFor={`template-${template.id}`}
                className="flex cursor-pointer items-start gap-3 py-3"
              >
                <RadioGroupItem
                  id={`template-${template.id}`}
                  value={template.id}
                  className="mt-0.5 shrink-0"
                />
                <span className="min-w-0 text-sm">
                  <span className="block font-medium">{template.specialty}</span>
                  <span className="block text-muted-foreground">{template.description}</span>
                  <span className="block text-muted-foreground">
                    Tests offered: {template.tests.join(', ')}
                  </span>
                </span>
              </label>
            ))}
          </RadioGroup>
        )}

        <div className="sticky -bottom-6 -mx-6 -mb-6 space-y-3 border-t bg-popover px-6 py-4 [@media(max-height:30rem)]:static">
          <p className="text-sm text-muted-foreground">
            {selected ? 'Prompts you leave empty are not saved.' : 'Choose a template to continue.'}
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button onClick={handleApply} disabled={!selected}>
              Add prompts
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}
