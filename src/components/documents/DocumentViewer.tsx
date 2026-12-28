import { useEffect, useState } from 'react';
import { Download, ExternalLink, Lock } from 'lucide-react';

import {
  documentTypeLabel,
  formatFileSize,
  type ClinicalDocument,
} from '@/components/documents/documentTypes';
import { DataError } from '@/components/common/DataStatus';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { useDocumentUpload } from '@/hooks/useDocumentUpload';
import { format } from 'date-fns';

interface DocumentViewerProps {
  document: ClinicalDocument | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export const DocumentViewer = ({ document, open, onOpenChange }: DocumentViewerProps) => {
  const { getDocumentUrl } = useDocumentUpload();
  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const filePath = open ? document?.file_path : undefined;
  useEffect(() => {
    if (!filePath) return;
    // Someone may open the next document before this link arrives. A late answer must not
    // put one patient's file under another patient's name.
    let isCurrent = true;
    setSignedUrl(null);
    setIsLoading(true);
    void getDocumentUrl(filePath).then((url) => {
      if (!isCurrent) return;
      setSignedUrl(url);
      setIsLoading(false);
    });
    return () => {
      isCurrent = false;
      setSignedUrl(null);
    };
  }, [filePath, getDocumentUrl, attempt]);

  if (!document) return null;

  const isImage = document.mime_type?.startsWith('image/');
  const isPdf = document.mime_type === 'application/pdf';

  const handleDownload = () => {
    if (signedUrl) {
      const link = window.document.createElement('a');
      link.href = signedUrl;
      link.download = document.file_name;
      link.click();
    }
  };

  const handleOpenExternal = () => {
    if (signedUrl) {
      window.open(signedUrl, '_blank');
    }
  };

  const facts = [
    { label: 'Type', value: documentTypeLabel(document.document_type) },
    { label: 'Uploaded', value: format(new Date(document.created_at), 'd MMM yyyy, HH:mm') },
    {
      label: 'Uploaded by',
      value: document.uploader && `${document.uploader.first_name} ${document.uploader.last_name}`,
    },
    { label: 'File', value: document.file_name },
    { label: 'Size', value: formatFileSize(document.file_size) },
    { label: 'Description', value: document.description },
  ].filter(({ value }) => value);

  const renderPreview = () => {
    if (isLoading) return <Skeleton role="status" aria-label="Loading document" className="h-72" />;
    if (!signedUrl)
      return <DataError resource="the document" onRetry={() => setAttempt((n) => n + 1)} />;
    if (isImage)
      return (
        <img
          src={signedUrl}
          alt={document.title}
          className="max-h-[60vh] w-full rounded-xl bg-muted object-contain"
        />
      );
    if (isPdf)
      return (
        <iframe
          src={signedUrl}
          title={document.title}
          className="h-[60vh] w-full rounded-xl border bg-muted"
        />
      );
    return (
      <p className="rounded-xl bg-muted px-4 py-8 text-center text-sm text-muted-foreground">
        This type of file has no preview. Download it to read it.
      </p>
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle className="break-words">{document.title}</DialogTitle>
          <DialogDescription>
            {document.patient ? (
              <>
                {document.patient.first_name} {document.patient.last_name}, MRN{' '}
                <span className="identifier">{document.patient.mrn}</span>
              </>
            ) : (
              'Not linked to a patient'
            )}
          </DialogDescription>
          {document.is_confidential && (
            <Badge variant="warning" className="w-fit">
              <Lock aria-hidden="true" />
              Confidential
            </Badge>
          )}
        </DialogHeader>

        {renderPreview()}

        <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-3">
          {facts.map(({ label, value }) => (
            <div key={label} className="min-w-0">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="break-words">{value}</dd>
            </div>
          ))}
        </dl>

        <DialogFooter>
          <Button variant="outline" onClick={handleOpenExternal} disabled={!signedUrl}>
            <ExternalLink />
            Open in a new tab
          </Button>
          <Button onClick={handleDownload} disabled={!signedUrl}>
            <Download />
            Download
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
