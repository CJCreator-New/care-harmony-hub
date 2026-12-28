import React, { Component, ErrorInfo, ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { sanitizeLogMessage } from '@/utils/sanitize';

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
  roleName?: string;
}

interface State {
  hasError: boolean;
  error?: Error;
  errorInfo?: ErrorInfo;
  retryCount: number;
}

export class DashboardErrorBoundary extends Component<Props, State> {
  private maxRetries = 2;

  constructor(props: Props) {
    super(props);
    this.state = {
      hasError: false,
      retryCount: 0,
    };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      error,
      retryCount: 0,
    };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error(
      `DashboardErrorBoundary caught an error${this.props.roleName ? ` in ${this.props.roleName} dashboard` : ''}:`,
      sanitizeLogMessage(error.message)
    );

    // Log detailed error info in development
    if (import.meta.env.DEV) {
      console.group('Dashboard Error Boundary Details');
      console.error('Error:', sanitizeLogMessage(error.message));
      console.error('Component Stack:', sanitizeLogMessage(errorInfo.componentStack || ''));
      console.error('Role:', this.props.roleName || 'Unknown');
      console.groupEnd();
    }

    this.setState({
      error,
      errorInfo,
    });
  }

  // Reset error state when the role changes so switching roles clears stale errors
  componentDidUpdate(prevProps: Props) {
    if (prevProps.roleName !== this.props.roleName && this.state.hasError) {
      this.setState({
        hasError: false,
        error: undefined,
        errorInfo: undefined,
        retryCount: 0,
      });
    }
  }

  handleRetry = () => {
    const { retryCount } = this.state;
    if (retryCount < this.maxRetries) {
      this.setState({
        hasError: false,
        error: undefined,
        errorInfo: undefined,
        retryCount: retryCount + 1,
      });
    }
  };

  handleReload = () => {
    window.location.reload();
  };

  handleGoHome = () => {
    window.location.href = '/';
  };

  render() {
    if (this.state.hasError) {
      // Custom fallback if provided
      if (this.props.fallback) {
        return this.props.fallback;
      }

      const { error, retryCount } = this.state;
      const canRetry = retryCount < this.maxRetries;

      return (
        <DashboardErrorMessage
          title={this.props.roleName ? `${this.props.roleName} Dashboard Error` : 'Dashboard Error'}
        >
          <p className="text-sm">
            {error?.message || 'An unexpected error occurred'}
            {retryCount > 0 && ` (Retry attempt ${retryCount}/${this.maxRetries})`}
          </p>
          <div className="flex flex-wrap gap-2">
            {canRetry && <Button onClick={this.handleRetry}>Try again</Button>}
            <Button onClick={this.handleReload} variant="outline">
              Reload page
            </Button>
            <Button onClick={this.handleGoHome} variant="ghost">
              Go to start page
            </Button>
          </div>
          {import.meta.env.DEV && error && this.props.roleName !== 'patient' && (
            <details className="text-sm">
              <summary className="cursor-pointer text-muted-foreground">
                Error details (development)
              </summary>
              <pre className="mt-2 max-h-40 overflow-auto rounded-lg bg-muted p-3 text-xs">
                {error.stack}
              </pre>
            </details>
          )}
        </DashboardErrorMessage>
      );
    }

    return this.props.children;
  }
}

function DashboardErrorMessage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div role="alert" className="surface max-w-measure space-y-4 p-6">
      <div>
        <h1 className="text-lg font-semibold">{title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          The dashboard did not load. You can still open other pages from the menu.
        </p>
      </div>
      {children}
    </div>
  );
}

// Specialized error boundary for role switching
export const RoleSwitchErrorBoundary: React.FC<{ children: ReactNode; currentRole?: string }> = ({
  children,
  currentRole,
}) => (
  <DashboardErrorBoundary
    roleName={currentRole}
    fallback={
      <DashboardErrorMessage title="Dashboard Loading Error">
        <Button onClick={() => window.location.reload()}>Reload page</Button>
      </DashboardErrorMessage>
    }
  >
    {children}
  </DashboardErrorBoundary>
);
