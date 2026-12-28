import { useCallback, useState } from 'react';
import { useDropzone } from 'react-dropzone';
import { Upload, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { cn } from '@/lib/utils';
import { formatFileSize } from './documentTypes';

interface FileUploadZoneProps {
  /** Uploads the files and returns those that were not saved. They stay in the list. */
  onUpload: (files: File[]) => Promise<File[]>;
  accept?: Record<string, string[]>;
  maxSize?: number;
  maxFiles?: number;
  isUploading?: boolean;
  progress?: number;
  /** Why the upload cannot start yet. Shown next to the button it disables. */
  blockedReason?: string;
  className?: string;
}

const defaultAccept = {
  'application/pdf': ['.pdf'],
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/png': ['.png'],
  'image/gif': ['.gif'],
  'application/msword': ['.doc'],
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'],
  'application/vnd.ms-excel': ['.xls'],
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'],
};

export const FileUploadZone = ({
  onUpload,
  accept = defaultAccept,
  maxSize = 50 * 1024 * 1024, // 50MB
  maxFiles = 5,
  isUploading = false,
  progress = 0,
  blockedReason,
  className,
}: FileUploadZoneProps) => {
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);

  const onDrop = useCallback(
    (acceptedFiles: File[]) => {
      setSelectedFiles((prev) => [...prev, ...acceptedFiles].slice(0, maxFiles));
    },
    [maxFiles]
  );

  const { getRootProps, getInputProps, isDragActive, fileRejections } = useDropzone({
    onDrop,
    accept,
    maxSize,
    maxFiles: maxFiles - selectedFiles.length,
    disabled: isUploading,
  });

  const removeFile = (index: number) => {
    setSelectedFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const handleUpload = async () => {
    if (selectedFiles.length > 0) setSelectedFiles(await onUpload(selectedFiles));
  };

  const clearAll = () => {
    setSelectedFiles([]);
  };

  return (
    <div className={cn('space-y-4', className)}>
      <div
        {...getRootProps({
          role: 'button',
          'aria-label': 'Choose files or drop them here',
          className: cn(
            'cursor-pointer rounded-xl border-2 border-dashed border-border-strong px-4 py-6 text-center text-sm transition-colors duration-press hover:bg-accent',
            isDragActive && 'border-primary bg-primary-subtle',
            isUploading && 'pointer-events-none opacity-50'
          ),
        })}
      >
        <input {...getInputProps()} />
        <Upload className="mx-auto mb-2 size-5 text-muted-foreground" aria-hidden="true" />
        <p className="font-medium">
          {isDragActive ? 'Drop the files here' : 'Choose files or drop them here'}
        </p>
        <p className="text-muted-foreground">
          PDF, image, Word or Excel. Up to {maxFiles} files, {formatFileSize(maxSize)} each.
        </p>
      </div>

      {fileRejections.length > 0 && (
        <div role="alert" className="space-y-1 text-sm text-destructive">
          {fileRejections.map(({ file, errors }) => (
            <p key={file.name} className="break-words">
              {file.name}: {errors.map((e) => e.message).join(', ')}
            </p>
          ))}
        </div>
      )}

      {selectedFiles.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium">
              {selectedFiles.length} {selectedFiles.length === 1 ? 'file' : 'files'} chosen
            </p>
            <Button variant="ghost" size="sm" onClick={clearAll} disabled={isUploading}>
              Remove all
            </Button>
          </div>

          <ul className="divide-y rounded-xl border">
            {selectedFiles.map((file, index) => (
              <li
                key={`${file.name}-${index}`}
                className="flex items-center gap-3 px-3 py-2 text-sm"
              >
                <div className="min-w-0 flex-1">
                  <p className="break-all font-medium">{file.name}</p>
                  <p className="text-muted-foreground">{formatFileSize(file.size)}</p>
                </div>
                {!isUploading && (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove ${file.name}`}
                    onClick={() => removeFile(index)}
                  >
                    <X />
                  </Button>
                )}
              </li>
            ))}
          </ul>

          {isUploading ? (
            <div className="space-y-2">
              <Progress value={progress} aria-label="Upload progress" />
              <p role="status" className="text-sm tabular-nums text-muted-foreground">
                Uploading, {progress}%
              </p>
            </div>
          ) : (
            <Button
              onClick={() => void handleUpload()}
              className="w-full"
              disabled={!!blockedReason}
            >
              <Upload />
              Upload {selectedFiles.length} {selectedFiles.length === 1 ? 'file' : 'files'}
            </Button>
          )}
        </div>
      )}
      {blockedReason && <p className="text-sm text-muted-foreground">{blockedReason}</p>}
    </div>
  );
};
