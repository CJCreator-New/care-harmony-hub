import { useState } from 'react';
import { ExternalLink, FileText } from 'lucide-react';

import { DataError } from '@/components/common/DataStatus';
import { DocumentViewer } from '@/components/documents/DocumentViewer';
import { LabOrderSummary } from '@/components/lab/LabOrderSummary';
import { OrderDialog } from '@/components/lab/OrderDialog';
import { formatDay } from '@/components/patients/patientFormat';
import { Button } from '@/components/ui/button';
import { DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import type { ImagingDocument, RadiologyOrder } from '@/hooks/useRadiologyOrders';
import { imagingOf } from './imaging';

interface ImagesModalProps {
  order: RadiologyOrder | null;
  onClose: () => void;
  documents: ImagingDocument[];
  documentsFailed: boolean;
  onRetry: () => void;
}

/** The images that exist: a link to the system that keeps them, and files uploaded for the patient. */
export function ImagesModal({
  order,
  onClose,
  documents,
  documentsFailed,
  onRetry,
}: ImagesModalProps) {
  const [viewing, setViewing] = useState<ImagingDocument | null>(null);
  return (
    <>
      <OrderDialog order={order} onClose={onClose}>
        {(study) => {
          const { studyLink } = imagingOf(study);
          return (
            <>
              <DialogHeader>
                <DialogTitle>Images</DialogTitle>
                <DialogDescription>
                  {documents.length > 0
                    ? 'Uploaded files belong to the patient. Check the date to see which scan they show.'
                    : 'Where the images of this scan are kept.'}
                </DialogDescription>
              </DialogHeader>
              <LabOrderSummary order={study} />
              {studyLink && (
                <Button variant="outline" className="justify-start" asChild>
                  <a href={studyLink} target="_blank" rel="noopener noreferrer">
                    <ExternalLink aria-hidden="true" />
                    Open this scan in the image system
                    <span className="sr-only"> (new tab)</span>
                  </a>
                </Button>
              )}
              {documentsFailed && <DataError resource="uploaded images" onRetry={onRetry} />}
              {documents.length > 0 && (
                <ul aria-label="Uploaded files" className="divide-y rounded-xl border bg-card">
                  {documents.map((file) => (
                    <li key={file.id}>
                      <button
                        type="button"
                        onClick={() => setViewing(file)}
                        className="flex min-h-11 w-full items-center gap-3 px-3 py-2 text-left text-sm transition-colors duration-press hover:bg-accent focus-visible:-outline-offset-2"
                      >
                        <FileText
                          className="size-4 shrink-0 text-muted-foreground"
                          aria-hidden="true"
                        />
                        <span className="min-w-0">
                          <span className="block break-words font-medium">{file.title}</span>
                          <span className="text-muted-foreground">
                            Uploaded {formatDay(file.created_at)}
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          );
        }}
      </OrderDialog>
      <DocumentViewer
        document={viewing}
        open={!!viewing}
        onOpenChange={(open) => !open && setViewing(null)}
      />
    </>
  );
}
