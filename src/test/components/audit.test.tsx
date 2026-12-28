import { render, screen, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { vi } from 'vitest';
import { DataExportTool } from '@/components/audit/DataExportTool';
import { Pagination } from '@/components/ui/pagination';

// Mock auth context
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    profile: { hospital_id: 'test-hospital' },
  }),
}));

const createWrapper = () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
};

describe('DataExportTool', () => {
  it('renders export options', () => {
    render(<DataExportTool />, { wrapper: createWrapper() });

    expect(screen.getByText('HIPAA-Compliant Data Export')).toBeInTheDocument();
    expect(screen.getByText('Export Data')).toBeInTheDocument();
  });
});

describe('Pagination', () => {
  const defaultProps = {
    currentPage: 0,
    totalPages: 5,
    onPageChange: vi.fn(),
    onPrevious: vi.fn(),
    onNext: vi.fn(),
    pageSize: 25,
    totalCount: 100,
  };

  it('renders pagination controls', () => {
    render(<Pagination {...defaultProps} />);

    expect(screen.getByText('Page 1 of 5')).toBeInTheDocument();
    expect(screen.getByText('Showing 1 to 25 of 100 results')).toBeInTheDocument();
  });

  it('calls onNext when next button clicked', () => {
    render(<Pagination {...defaultProps} />);

    const buttons = screen.getAllByRole('button');
    const nextButton = buttons[2]; // Third button is next
    fireEvent.click(nextButton);

    expect(defaultProps.onNext).toHaveBeenCalled();
  });
});
