import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle } from 'lucide-react';

import { PatientFacts, PatientSearch } from '@/components/patients/PatientSearch';
import { fullName } from '@/components/patients/patientFormat';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { useDocumentUpload } from '@/hooks/useDocumentUpload';
import type { Patient } from '@/lib/hooks/patients';
import { DOCUMENT_TYPES } from './documentTypes';
import { FileUploadZone } from './FileUploadZone';

interface UploadDocumentModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Known when the dialog opens from a patient. Otherwise the person uploading chooses. */
  patientId?: string;
  consultationId?: string;
  onSuccess?: () => void;
}

export const UploadDocumentModal = ({ open, onOpenChange, ...rest }: UploadDocumentModalProps) => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="sm:max-w-lg">
      <DialogHeader>
        <DialogTitle>Upload a document</DialogTitle>
        <DialogDescription>
          {rest.patientId
            ? 'Say what it is, then add the file.'
            : 'Say who it is about and what it is, then add the file.'}
        </DialogDescription>
      </DialogHeader>
      {/* Mounted with the dialog, so every opening starts empty. */}
      <UploadForm {...rest} onClose={() => onOpenChange(false)} />
    </DialogContent>
  </Dialog>
);

function UploadForm({
  patientId,
  consultationId,
  onSuccess,
  onClose,
}: Omit<UploadDocumentModalProps, 'open' | 'onOpenChange'> & { onClose: () => void }) {
  const queryClient = useQueryClient();
  const { uploadDocument, isUploading, progress } = useDocumentUpload();
  const [patient, setPatient] = useState<Patient | null>(null);
  const [term, setTerm] = useState('');
  const [isGeneral, setIsGeneral] = useState(false);
  const [documentType, setDocumentType] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [isConfidential, setIsConfidential] = useState(false);
  const [notSaved, setNotSaved] = useState(0);

  const missing = [
    !patientId && !patient && !isGeneral && 'the patient',
    !documentType && 'the document type',
    !title.trim() && 'a title',
  ].filter((part): part is string => !!part);

  const upload = async (files: File[]) => {
    setNotSaved(0);
    const failed: File[] = [];
    for (const file of files) {
      const saved = await uploadDocument(file, {
        patientId: patientId ?? (isGeneral ? undefined : patient?.id),
        consultationId,
        documentType,
        title: files.length > 1 ? `${title.trim()} - ${file.name}` : title.trim(),
        description: description.trim(),
        isConfidential,
      });
      if (!saved) failed.push(file);
    }
    if (failed.length < files.length) {
      void queryClient.invalidateQueries({ queryKey: ['documents'] });
      onSuccess?.();
    }
    setNotSaved(failed.length);
    if (failed.length === 0) onClose();
    return failed;
  };

  return (
    <div className="space-y-4">
      {!patientId &&
        (patient ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3">
            <div className="min-w-0 flex-1">
              <p className="break-words text-sm font-medium">{fullName(patient)}</p>
              <PatientFacts patient={patient} />
            </div>
            <Button type="button" variant="ghost" size="sm" onClick={() => setPatient(null)}>
              Change
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm font-medium">Patient</p>
            {!isGeneral && (
              <PatientSearch
                term={term}
                onTermChange={setTerm}
                onChoose={setPatient}
                hint="Type two letters of the name, the MRN or the phone number. The file goes on this patient's record."
              />
            )}
            <div className="flex items-center gap-3">
              <Checkbox
                id="general-document"
                checked={isGeneral}
                onCheckedChange={(checked) => setIsGeneral(checked === true)}
              />
              <Label htmlFor="general-document">This file is not about one patient</Label>
            </div>
          </div>
        ))}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="documentType">Document type</Label>
          <Select value={documentType} onValueChange={setDocumentType}>
            <SelectTrigger id="documentType" aria-required="true">
              <SelectValue placeholder="Choose a type" />
            </SelectTrigger>
            <SelectContent>
              {DOCUMENT_TYPES.map((type) => (
                <SelectItem key={type.value} value={type.value}>
                  {type.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="title">Title</Label>
          <Input
            id="title"
            aria-required="true"
            autoComplete="off"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="description">Description (optional)</Label>
        <Textarea
          id="description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={2}
        />
      </div>

      <div className="flex items-center gap-3">
        <Switch id="confidential" checked={isConfidential} onCheckedChange={setIsConfidential} />
        <Label htmlFor="confidential">Mark as confidential</Label>
      </div>

      {notSaved > 0 && (
        <Alert variant="destructive">
          <AlertTriangle aria-hidden="true" />
          <AlertTitle>
            {notSaved === 1 ? '1 file was not uploaded' : `${notSaved} files were not uploaded`}
          </AlertTitle>
          <AlertDescription>
            {notSaved === 1 ? 'It is' : 'They are'} still in the list below. Upload again to retry.
          </AlertDescription>
        </Alert>
      )}

      <FileUploadZone
        onUpload={upload}
        isUploading={isUploading}
        progress={progress?.percentage || 0}
        blockedReason={
          missing.length > 0
            ? `Still needed: ${missing.join(', ').replace(/, ([^,]*)$/, ' and $1')}.`
            : undefined
        }
      />
    </div>
  );
}
