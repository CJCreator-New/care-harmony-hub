import { useCallback, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';
import { sanitizeLogMessage } from '@/utils/sanitize';

interface UploadOptions {
  patientId?: string;
  consultationId?: string;
  documentType: string;
  title: string;
  description?: string;
  isConfidential?: boolean;
  tags?: string[];
}

interface UploadProgress {
  loaded: number;
  total: number;
  percentage: number;
}

export const useDocumentUpload = () => {
  const { profile } = useAuth();
  const [isUploading, setIsUploading] = useState(false);
  const [progress, setProgress] = useState<UploadProgress | null>(null);

  /** True once the file and its record are saved. */
  const uploadDocument = useCallback(
    async (file: File, options: UploadOptions): Promise<boolean> => {
      if (!profile?.hospital_id) {
        toast.error('Hospital not found');
        return false;
      }

      const hospitalId = profile.hospital_id;
      const fileExt = file.name.split('.').pop();
      const fileName = `${crypto.randomUUID()}.${fileExt}`;
      const filePath = `${hospitalId}/${options.patientId || 'general'}/${fileName}`;

      setIsUploading(true);
      setProgress({ loaded: 0, total: file.size, percentage: 0 });

      try {
        // Upload file to storage
        const { data: uploadData, error: uploadError } = await supabase.storage
          .from('documents')
          .upload(filePath, file, {
            cacheControl: '3600',
            upsert: false,
          });

        if (uploadError) {
          throw uploadError;
        }

        // Not read back: the front desk may add a document but not read one, so asking for the row
        // would fail although it was saved.
        const { error: docError } = await supabase.from('documents').insert({
          hospital_id: hospitalId,
          patient_id: options.patientId || null,
          consultation_id: options.consultationId || null,
          uploaded_by: profile.id,
          document_type: options.documentType,
          title: options.title,
          description: options.description || null,
          file_name: file.name,
          file_path: uploadData.path,
          file_size: file.size,
          mime_type: file.type,
          is_confidential: options.isConfidential || false,
          tags: options.tags || null,
        });

        if (docError) {
          // Clean up uploaded file if record creation fails
          await supabase.storage.from('documents').remove([uploadData.path]);
          throw docError;
        }

        setProgress({ loaded: file.size, total: file.size, percentage: 100 });
        toast.success('Document uploaded successfully');
        return true;
      } catch (error) {
        console.error(
          'Error uploading document:',
          sanitizeLogMessage(error instanceof Error ? error.message : 'Unknown error')
        );
        toast.error('Failed to upload document');
        return false;
      } finally {
        setIsUploading(false);
        setTimeout(() => setProgress(null), 1000);
      }
    },
    [profile]
  );

  const getDocumentUrl = useCallback(async (filePath: string) => {
    const { data, error } = await supabase.storage
      .from('documents')
      .createSignedUrl(filePath, 3600); // 1 hour expiry

    if (error) {
      console.error('Error getting document URL:', error);
      return null;
    }

    return data.signedUrl;
  }, []);

  const deleteDocument = useCallback(async (documentId: string, filePath: string) => {
    try {
      // The record goes first. Row-level security refuses by deleting nothing, without an error,
      // and a record must never outlive the file it points to.
      const { data: deleted, error: dbError } = await supabase
        .from('documents')
        .delete()
        .eq('id', documentId)
        .select('id');

      if (dbError) throw dbError;
      if (!deleted?.length) {
        toast.error(
          'Document not deleted. Only the person who uploaded it, or an admin, can delete it.'
        );
        return false;
      }

      const { error: storageError } = await supabase.storage.from('documents').remove([filePath]);
      if (storageError) {
        // Nobody can open it any more, but the file still takes space.
        console.error('Document record deleted, file left in storage:', storageError);
      }

      toast.success('Document deleted');
      return true;
    } catch (error) {
      console.error('Error deleting document:', error);
      toast.error('Failed to delete document');
      return false;
    }
  }, []);

  return {
    uploadDocument,
    getDocumentUrl,
    deleteDocument,
    isUploading,
    progress,
  };
};
