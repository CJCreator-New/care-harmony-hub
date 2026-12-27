import { Button } from '@/components/ui/button';
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';

interface PaginationProps {
  currentPage: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  onPrevious: () => void;
  onNext: () => void;
  pageSize: number;
  totalCount: number;
}

export function Pagination({
  currentPage,
  totalPages,
  onPageChange,
  onPrevious,
  onNext,
  pageSize,
  totalCount,
}: PaginationProps) {
  const startItem = totalCount === 0 ? 0 : currentPage * pageSize + 1;
  const endItem = Math.min((currentPage + 1) * pageSize, totalCount);

  const steps = [
    {
      label: 'First page',
      icon: ChevronsLeft,
      onClick: () => onPageChange(0),
      disabled: currentPage === 0,
    },
    { label: 'Previous page', icon: ChevronLeft, onClick: onPrevious, disabled: currentPage === 0 },
    {
      label: 'Next page',
      icon: ChevronRight,
      onClick: onNext,
      disabled: currentPage >= totalPages - 1,
    },
    {
      label: 'Last page',
      icon: ChevronsRight,
      onClick: () => onPageChange(totalPages - 1),
      disabled: currentPage >= totalPages - 1,
    },
  ].map(({ label, icon: Icon, ...props }) => (
    <Button key={label} variant="outline" size="icon" aria-label={label} {...props}>
      <Icon />
    </Button>
  ));

  return (
    <nav
      aria-label="Pages"
      className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 text-sm"
    >
      <p className="text-muted-foreground" data-numeric>
        Showing {startItem} to {endItem} of {totalCount} results
      </p>
      <div className="flex items-center gap-2">
        {steps.slice(0, 2)}
        <span className="px-1" data-numeric>
          Page {currentPage + 1} of {totalPages}
        </span>
        {steps.slice(2)}
      </div>
    </nav>
  );
}
