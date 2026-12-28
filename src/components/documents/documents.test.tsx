import type { ReactNode } from 'react';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { toast } from 'sonner';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import DocumentsPage from '@/pages/documents/DocumentsPage';
import { createMockAuthContext } from '@/test/mocks/auth';
import type { ClinicalDocument } from './documentTypes';
import { DocumentViewer } from './DocumentViewer';
import { UploadDocumentModal } from './UploadDocumentModal';

const db = await vi.hoisted(async () =>
  (await import('@/test/frontdesk/recordingSupabase')).recordingSupabase()
);
const files = vi.hoisted(() => ({
  uploadDocument: vi.fn(),
  getDocumentUrl: vi.fn(),
  deleteDocument: vi.fn(),
}));
vi.mock('@/integrations/supabase/client', () => ({ supabase: db.client }));
const role = vi.hoisted(() => ({ current: 'doctor' }));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => createMockAuthContext({ primaryRole: role.current, roles: [role.current] }),
}));
vi.mock('@/hooks/useDocumentUpload', () => ({
  useDocumentUpload: () => ({ ...files, isUploading: false, progress: null }),
}));
vi.mock('@/components/layout/DashboardLayout', () => ({
  DashboardLayout: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

// jsdom has no pointer capture, which the Select asks for.
Element.prototype.hasPointerCapture ??= () => false;
Element.prototype.scrollIntoView ??= () => undefined;

const documentOf = (id: string, first_name: string) =>
  ({
    id,
    title: `Report of ${first_name}`,
    document_type: 'lab_report',
    file_name: `${id}.png`,
    file_path: `h/${id}.png`,
    mime_type: 'image/png',
    file_size: 10,
    is_confidential: false,
    created_at: '2026-12-28T04:00:00Z',
    patient: { first_name, last_name: '', mrn: `MRN-${id}` },
  }) as unknown as ClinicalDocument;
const [asha, ravi] = [documentOf('a', 'Asha'), documentOf('b', 'Ravi')];

const show = (children: ReactNode) =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter>{children}</MemoryRouter>
    </QueryClientProvider>
  );

beforeEach(() => {
  vi.clearAllMocks();
  db.reset();
  role.current = 'doctor';
  files.uploadDocument.mockResolvedValue(true);
  files.getDocumentUrl.mockResolvedValue('https://files.test/x');
  files.deleteDocument.mockResolvedValue(true);
});

describe('document viewer', () => {
  it("never shows one patient's file under another patient's name", async () => {
    const answers: Record<string, (url: string) => void> = {};
    files.getDocumentUrl.mockImplementation(
      (path: string) => new Promise((resolve) => (answers[path] = resolve))
    );
    const view = render(<DocumentViewer document={asha} open onOpenChange={vi.fn()} />);
    view.rerender(<DocumentViewer document={ravi} open onOpenChange={vi.fn()} />);
    await act(async () => answers[ravi.file_path]('https://files.test/ravi'));
    // The first request answers last.
    await act(async () => answers[asha.file_path]('https://files.test/asha'));
    expect(screen.getByRole('img', { name: 'Report of Ravi' })).toHaveAttribute(
      'src',
      'https://files.test/ravi'
    );
  });
});

describe('uploading a document', () => {
  const file = (name: string) => new File(['x'], name, { type: 'application/pdf' });
  const fillIn = async (names: string[]) => {
    await userEvent.click(screen.getByLabelText(/Document type/));
    await userEvent.click(await screen.findByRole('option', { name: /lab/i }));
    await userEvent.type(screen.getByLabelText(/^Title/), 'Blood report');
    await userEvent.upload(
      document.querySelector<HTMLInputElement>('input[type="file"]')!,
      names.map(file)
    );
  };
  const upload = () => userEvent.click(screen.getByRole('button', { name: /^Upload \d/ }));

  it('ties the file to the patient that was chosen', async () => {
    db.respond((call) =>
      call.table === 'patients'
        ? {
            data: [
              {
                id: 'p1',
                first_name: 'Asha',
                last_name: '',
                mrn: 'MRN-1',
                date_of_birth: '1986-07-01',
                gender: 'female',
                phone: '98400 12345',
              },
            ],
          }
        : undefined
    );
    const onOpenChange = vi.fn();
    show(<UploadDocumentModal open onOpenChange={onOpenChange} />);
    await fillIn(['a.pdf']);
    expect(screen.getByRole('button', { name: 'Upload 1 file' })).toBeDisabled();
    await userEvent.type(screen.getByRole('searchbox'), 'asha');
    await userEvent.click(await screen.findByRole('button', { name: /Asha/ }));
    await upload();
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(files.uploadDocument.mock.calls[0][1]).toMatchObject({ patientId: 'p1' });
  });

  it('lets a file belong to the hospital, but only when someone says so', async () => {
    show(<UploadDocumentModal open onOpenChange={vi.fn()} />);
    await fillIn(['form.pdf']);
    await userEvent.click(screen.getByLabelText('This file is not about one patient'));
    await upload();
    await waitFor(() => expect(files.uploadDocument).toHaveBeenCalled());
    expect(files.uploadDocument.mock.calls[0][1].patientId).toBeUndefined();
  });

  it('stays open with the files that were not saved, and only those', async () => {
    files.uploadDocument.mockImplementation(async ({ name }: File) => name !== 'b.pdf');
    const onOpenChange = vi.fn();
    show(<UploadDocumentModal open onOpenChange={onOpenChange} patientId="p1" />);
    await fillIn(['a.pdf', 'b.pdf']);
    await upload();
    expect(await screen.findByText('1 file was not uploaded')).toBeInTheDocument();
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(screen.getByText('b.pdf')).toBeInTheDocument();
    expect(screen.queryByText('a.pdf')).not.toBeInTheDocument();
    expect(screen.getByLabelText(/^Title/)).toHaveValue('Blood report');
  });
});

describe('documents page', () => {
  const openMenu = async (item: string) => {
    show(<DocumentsPage />);
    await userEvent.click(
      await screen.findByRole('button', { name: 'Document options for Report of Asha' })
    );
    await userEvent.click(await screen.findByRole('menuitem', { name: item }));
  };
  beforeEach(() =>
    db.respond((call) => (call.table === 'documents' ? { data: [asha] } : undefined))
  );

  it('says so when the list does not load', async () => {
    db.respond(() => ({ error: { message: 'offline' } }));
    show(<DocumentsPage />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load documents');
  });

  it('tells the front desk who opens documents, instead of showing an empty list', async () => {
    role.current = 'receptionist';
    db.respond((call) => (call.table === 'documents' ? { data: [] } : undefined));
    show(<DocumentsPage />);
    expect(
      screen.getByText(
        'You can add documents here, and doctors, nurses and administrators open them.'
      )
    ).toBeInTheDocument();
    expect(screen.queryByText('No documents yet')).not.toBeInTheDocument();
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
    expect(db.find('documents', 'select')).toHaveLength(0);
    await userEvent.click(screen.getByRole('button', { name: 'Upload document' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('says so when a download fails', async () => {
    files.getDocumentUrl.mockResolvedValue(null);
    await openMenu('Download');
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('a.png')));
  });

  it('keeps the question open when the document was not deleted', async () => {
    files.deleteDocument.mockResolvedValue(false);
    await openMenu('Delete');
    const dialog = await screen.findByRole('alertdialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete document' }));
    await waitFor(() => expect(files.deleteDocument).toHaveBeenCalled());
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
  });
});
