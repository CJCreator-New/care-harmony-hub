import React, { useState } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Textarea } from '@/components/ui/textarea';
import { HPIData, TemplateField } from '@/types/soap';
import { StepSection } from './steps/StepSection';

interface HPITemplateSelectorProps {
  value: HPIData;
  onChange: (hpi: HPIData) => void;
  showErrors?: boolean;
}

const TEMPLATES = {
  OLDCARTS: {
    name: 'OLDCARTS',
    description:
      'Onset, Location, Duration, Character, Aggravating factors, Relieving factors, Timing, Severity',
    fields: [
      { key: 'onset', label: 'Onset', type: 'text' as const, required: true },
      { key: 'location', label: 'Location', type: 'text' as const, required: true },
      { key: 'duration', label: 'Duration', type: 'text' as const, required: true },
      { key: 'character', label: 'Character', type: 'text' as const, required: true },
      { key: 'aggravating', label: 'Aggravating Factors', type: 'text' as const },
      { key: 'relieving', label: 'Relieving Factors', type: 'text' as const },
      { key: 'timing', label: 'Timing', type: 'text' as const },
      { key: 'severity', label: 'Severity (1-10)', type: 'number' as const, min: 1, max: 10 },
    ],
  },
  OPQRST: {
    name: 'OPQRST',
    description: 'Onset, Provocation, Quality, Radiation, Severity, Timing',
    fields: [
      { key: 'onset', label: 'Onset', type: 'text' as const, required: true },
      { key: 'provocation', label: 'Provocation/Palliation', type: 'text' as const },
      { key: 'quality', label: 'Quality', type: 'text' as const, required: true },
      { key: 'radiation', label: 'Radiation', type: 'text' as const },
      {
        key: 'severity',
        label: 'Severity (1-10)',
        type: 'number' as const,
        min: 1,
        max: 10,
        required: true,
      },
      { key: 'timing', label: 'Timing', type: 'text' as const, required: true },
    ],
  },
};

export const HPITemplateSelector: React.FC<HPITemplateSelectorProps> = ({
  value,
  onChange,
  showErrors,
}) => {
  const [selectedTemplate, setSelectedTemplate] = useState<'OLDCARTS' | 'OPQRST'>(
    value.template_type || 'OLDCARTS'
  );

  const handleTemplateChange = (template: 'OLDCARTS' | 'OPQRST') => {
    setSelectedTemplate(template);
    onChange({ ...value, template_type: template });
  };

  const handleFieldChange = (key: string, fieldValue: string | number) => {
    onChange({ ...value, [key]: fieldValue });
  };

  const renderField = (field: TemplateField, hasError: boolean) => {
    const fieldValue = value[field.key as keyof HPIData] || '';

    const aria = {
      id: `hpi-${field.key}`,
      'aria-required': field.required,
      'aria-invalid': hasError || undefined,
      'aria-describedby': hasError ? `hpi-${field.key}-error` : undefined,
    };

    if (field.type === 'number') {
      return (
        <Input
          {...aria}
          type="number"
          inputMode="numeric"
          value={fieldValue}
          onChange={(e) => handleFieldChange(field.key, parseInt(e.target.value) || 0)}
          min={field.min}
          max={field.max}
        />
      );
    }

    return (
      <Textarea
        {...aria}
        value={fieldValue}
        onChange={(e) => handleFieldChange(field.key, e.target.value)}
        rows={2}
      />
    );
  };

  return (
    <StepSection
      title="History of Present Illness (HPI)"
      description={TEMPLATES[selectedTemplate].description}
      action={
        <SegmentedControl
          label="HPI template"
          value={selectedTemplate}
          onValueChange={handleTemplateChange}
          options={[
            { value: 'OLDCARTS', label: TEMPLATES.OLDCARTS.name },
            { value: 'OPQRST', label: TEMPLATES.OPQRST.name },
          ]}
        />
      }
    >
      <div className="grid gap-4 md:grid-cols-2">
        {TEMPLATES[selectedTemplate].fields.map((field: TemplateField) => {
          const fieldValue = value[field.key as keyof HPIData] || '';
          const hasError = Boolean(showErrors && field.required && !fieldValue.toString().trim());
          return (
            <div key={field.key} className="space-y-2">
              <Label htmlFor={`hpi-${field.key}`}>
                {field.label}
                {field.required && ' *'}
              </Label>
              {renderField(field, hasError)}
              {hasError && (
                <p id={`hpi-${field.key}-error`} className="text-sm font-medium text-destructive">
                  {field.label} is required.
                </p>
              )}
            </div>
          );
        })}
      </div>
    </StepSection>
  );
};
