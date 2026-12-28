import { useMemo, useState } from 'react';
import { FolderOpen, Upload } from 'lucide-react';
import { toast } from 'sonner';

import { ConfirmDestructiveAction } from '@/components/common/ConfirmDestructiveAction';
import { DataError } from '@/components/common/DataStatus';
import { DocumentCard } from '@/components/documents/DocumentCard';
import { DOCUMENT_TYPES, type ClinicalDocument } from '@/components/documents/documentTypes';
import { DocumentViewer } from '@/components/documents/DocumentViewer';
import { UploadDocumentModal } from '@/components/documents/UploadDocumentModal';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { SearchField } from '@/components/patients/SearchField';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { useDocuments } from '@/hooks/useDocuments';
import { useDocumentUpload } from '@/hooks/useDocumentUpload';

const DocumentsPage = () => {
  const { canRead, documents, documentsByType, isLoading, isError, refetch } = useDocuments();
  const { getDocumentUrl, deleteDocument: deleteDocumentWithStorage } = useDocumentUpload();

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedType, setSelectedType] = useState('all');
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [selectedDocument, setSelectedDocument] = useState<ClinicalDocument | null>(null);
  const [isViewerOpen, setIsViewerOpen] = useState(false);
  const [documentToDelete, setDocumentToDelete] = useState<ClinicalDocument | null>(null);

  const filteredDocuments = useMemo(() => {
    if (!documents) return [];

    return documents.filter((doc) => {
      const matchesSearch =
        doc.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        doc.file_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        doc.description?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        doc.patient?.first_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        doc.patient?.last_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        doc.patient?.mrn.toLowerCase().includes(searchQuery.toLowerCase());

      const matchesType = selectedType === 'all' || doc.document_type === selectedType;

      return matchesSearch && matchesType;
    });
  }, [documents, searchQuery, selectedType]);

  const handleViewDocument = (doc: ClinicalDocument) => {
    setSelectedDocument(doc);
    setIsViewerOpen(true);
  };

  const handleDownloadDocument = async (doc: ClinicalDocument) => {
    const url = await getDocumentUrl(doc.file_path);
    if (!url) {
      toast.error(`${doc.file_name} did not download. Try again.`);
      return;
    }
    const link = window.document.createElement('a');
    link.href = url;
    link.download = doc.file_name;
    link.click();
  };

  const renderList = () => {
    if (isError) return <DataError resource="documents" onRetry={() => void refetch()} />;
    if (!documents)
      return (
        <div role="status" aria-label="Loading documents" className="surface divide-y">
          {Array.from({ length: 6 }, (_, index) => (
            <div key={index} className="space-y-2 px-4 py-4">
              <Skeleton className="h-4 w-2/5" />
              <Skeleton className="h-4 w-3/5" />
            </div>
          ))}
        </div>
      );
    if (filteredDocuments.length === 0)
      return documents.length > 0 ? (
        <EmptyState
          icon={FolderOpen}
          className="surface"
          title="No document matches"
          description="Check the title, name or MRN, or clear the filters."
          action={
            <Button
              variant="outline"
              onClick={() => {
                setSearchQuery('');
                setSelectedType('all');
              }}
            >
              Clear search and filters
            </Button>
          }
        />
      ) : (
        <EmptyState
          icon={FolderOpen}
          className="surface"
          title="No documents yet"
          description="Uploaded reports, consent forms and letters appear here."
        />
      );
    return (
      <ul className="surface divide-y">
        {filteredDocuments.map((doc) => (
          <DocumentCard
            key={doc.id}
            document={doc}
            onView={handleViewDocument}
            onDownload={handleDownloadDocument}
            onDelete={setDocumentToDelete}
          />
        ))}
      </ul>
    );
  };

  const uploadButton = (
    <Button onClick={() => setIsUploadModalOpen(true)}>
      <Upload />
      Upload document
    </Button>
  );
  const uploadDialog = (
    <UploadDocumentModal open={isUploadModalOpen} onOpenChange={setIsUploadModalOpen} />
  );

  if (!canRead)
    return (
      <DashboardLayout>
        <div className="space-y-6">
          <PageHeader title="Documents" />
          <EmptyState
            icon={FolderOpen}
            className="surface"
            title="Add a document to a patient's record"
            description="You can add documents here, and doctors, nurses and administrators open them."
            action={uploadButton}
          />
        </div>
        {uploadDialog}
      </DashboardLayout>
    );

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <PageHeader
          title="Documents"
          description={
            documents
              ? `${documents.length} ${documents.length === 1 ? 'document' : 'documents'} on file`
              : undefined
          }
          descriptionPending={isLoading}
          actions={uploadButton}
        />

        <div className="flex flex-wrap items-center gap-3">
          <SearchField
            label="Search by title, file name, patient name or MRN"
            placeholder="Search title, file, patient or MRN"
            className="min-w-0 flex-1 basis-60"
            value={searchQuery}
            onChange={setSearchQuery}
          />
          <Select value={selectedType} onValueChange={setSelectedType}>
            <SelectTrigger
              className="min-w-0 flex-1 basis-40 sm:max-w-64"
              aria-label="Filter by document type"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All types</SelectItem>
              {DOCUMENT_TYPES.map(({ value, label }) => (
                <SelectItem key={value} value={value}>
                  {documents ? `${label} (${documentsByType[value]?.length ?? 0})` : label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {renderList()}
      </div>

      {uploadDialog}

      <DocumentViewer
        document={selectedDocument}
        open={isViewerOpen}
        onOpenChange={setIsViewerOpen}
      />

      <ConfirmDestructiveAction
        open={!!documentToDelete}
        onOpenChange={(open) => !open && setDocumentToDelete(null)}
        title="Delete this document?"
        description={
          <p className="break-words">
            &quot;{documentToDelete?.title}&quot; is removed for everyone. This cannot be undone.
          </p>
        }
        confirmLabel="Delete document"
        requireReason={false}
        onConfirm={async () => {
          if (!documentToDelete) return;
          const { id, file_path } = documentToDelete;
          // The hook says what went wrong. Throwing keeps the question open.
          if (!(await deleteDocumentWithStorage(id, file_path))) throw new Error('Not deleted');
        }}
      />
    </DashboardLayout>
  );
};

export default DocumentsPage;
