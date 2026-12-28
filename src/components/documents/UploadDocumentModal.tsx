import { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { DOCUMENT_TYPES } from './documentTypes';
import { FileUploadZone } from './FileUploadZone';
import { useDocumentUpload } from '@/hooks/useDocumentUpload';

interface UploadDocumentModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  patientId?: string;
  consultationId?: string;
  onSuccess?: () => void;
}

export const UploadDocumentModal = ({
  open,
  onOpenChange,
  patientId,
  consultationId,
  onSuccess,
}: UploadDocumentModalProps) => {
  const { uploadDocument, isUploading, progress } = useDocumentUpload();
  const [documentType, setDocumentType] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [isConfidential, setIsConfidential] = useState(false);

  const handleFilesSelected = async (files: File[]) => {
    if (!documentType || !title) {
      return;
    }

    for (const file of files) {
      await uploadDocument(file, {
        patientId,
        consultationId,
        documentType,
        title: files.length > 1 ? `${title} - ${file.name}` : title,
        description,
        isConfidential,
      });
    }

    // Reset form
    setDocumentType('');
    setTitle('');
    setDescription('');
    setIsConfidential(false);
    onOpenChange(false);
    onSuccess?.();
  };

  const handleOpenChange = (isOpen: boolean) => {
    if (!isOpen) {
      setDocumentType('');
      setTitle('');
      setDescription('');
      setIsConfidential(false);
    }
    onOpenChange(isOpen);
  };

  const isReady = !!documentType && !!title;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Upload a document</DialogTitle>
          <DialogDescription>Say what it is, then add the file.</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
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
            <Switch
              id="confidential"
              checked={isConfidential}
              onCheckedChange={setIsConfidential}
            />
            <Label htmlFor="confidential">Mark as confidential</Label>
          </div>

          <FileUploadZone
            onFilesSelected={handleFilesSelected}
            isUploading={isUploading}
            progress={progress?.percentage || 0}
            blockedReason={isReady ? undefined : 'Choose the document type and add a title first.'}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
};
