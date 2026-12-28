import { Lock, MoreHorizontal } from 'lucide-react';

import {
  documentTypeLabel,
  formatFileSize,
  type ClinicalDocument,
} from '@/components/documents/documentTypes';
import { formatDay } from '@/components/patients/patientFormat';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

interface DocumentCardProps {
  document: ClinicalDocument;
  onView: (doc: ClinicalDocument) => void;
  onDownload: (doc: ClinicalDocument) => void;
  onDelete: (doc: ClinicalDocument) => void;
}

/** One row of the documents list. The title opens the document. */
export const DocumentCard = ({ document, onView, onDownload, onDelete }: DocumentCardProps) => {
  const facts = [
    documentTypeLabel(document.document_type),
    formatDay(document.created_at),
    formatFileSize(document.file_size),
  ].filter(Boolean);

  return (
    <li className="flex items-start gap-3 px-4 py-3 text-sm">
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <button
            type="button"
            className="min-w-0 break-words rounded text-left font-medium hover:underline"
            onClick={() => onView(document)}
          >
            {document.title}
          </button>
          {document.is_confidential && (
            <Badge variant="warning">
              <Lock aria-hidden="true" />
              Confidential
            </Badge>
          )}
        </div>
        {document.patient && (
          <p className="break-words">
            {document.patient.first_name} {document.patient.last_name}{' '}
            <span className="identifier text-muted-foreground">{document.patient.mrn}</span>
          </p>
        )}
        <p className="break-words text-muted-foreground">{facts.join(', ')}</p>
        <p className="break-all text-muted-foreground">{document.file_name}</p>
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" aria-label={`Document options for ${document.title}`}>
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => onView(document)}>View</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => onDownload(document)}>Download</DropdownMenuItem>
          <DropdownMenuItem
            className="text-destructive focus:text-destructive"
            onSelect={() => onDelete(document)}
          >
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
};
