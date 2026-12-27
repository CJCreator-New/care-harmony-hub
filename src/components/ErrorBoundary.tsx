import React, { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { sanitizeLogMessage } from '@/utils/sanitize';
import { captureError, captureException } from '@/lib/monitoring/sentry';
import { getCorrelationId } from '@/utils/correlationId';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error?: Error;
  errorInfo?: ErrorInfo;
  /** Incremented on every reset so that React remounts the full child tree (PAT-011) */
  resetKey: number;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, resetKey: 0 };
  }

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('ErrorBoundary caught an error:', sanitizeLogMessage(error.message));

    const correlationId = getCorrelationId();

    // Send error to Sentry with component stack and location context
    captureError(error, {
      componentStack: errorInfo.componentStack,
      url: typeof window !== 'undefined' ? window.location.href : 'unknown',
      correlationId,
    });

    // Also send to error tracking system
    captureException(error, {
      context: 'react.error_boundary',
      severity: 'fatal',
      attributes: {
        entityType: 'ui_component',
      },
    });

    // Log error for debugging in development
    if (import.meta.env.DEV) {
      console.group('Error Boundary Details');
      console.error('Error:', sanitizeLogMessage(error.message));
      console.error('Correlation ID:', correlationId);
      console.error('Error Info:', sanitizeLogMessage(errorInfo.componentStack || ''));
      console.groupEnd();
    }

    // Log error to monitoring service in production
    if (import.meta.env.PROD) {
      this.logErrorToService(error, errorInfo, correlationId);
    }

    this.setState({
      error,
      errorInfo,
    });
  }

  private logErrorToService = (error: Error, errorInfo: ErrorInfo, correlationId: string) => {
    try {
      const errorData = {
        message: error.message,
        stack: error.stack,
        componentStack: errorInfo.componentStack,
        timestamp: new Date().toISOString(),
        url: window.location.href,
        userAgent: navigator.userAgent,
        correlationId,
      };
      // Send to error tracking service (e.g., Sentry, LogRocket)
      console.warn('Error logged:', sanitizeLogMessage(JSON.stringify(errorData)));
    } catch (e) {
      console.error('Failed to log error:', e);
    }
  };

  handleReload = () => {
    window.location.reload();
  };

  handleReset = () => {
    this.setState((prev) => ({
      hasError: false,
      error: undefined,
      errorInfo: undefined,
      resetKey: prev.resetKey + 1,
    }));
  };

  render() {
    if (this.state.hasError) {
      const correlationId = getCorrelationId();
      return (
        <div className="min-h-screen flex items-center justify-center bg-muted px-4">
          <div className="max-w-md w-full bg-card rounded-lg shadow-lg p-6 text-center">
            <div className="flex justify-center mb-4">
              <AlertTriangle className="h-12 w-12 text-destructive" />
            </div>

            <h1 className="text-xl font-semibold text-foreground mb-2">Something went wrong</h1>

            <p className="text-muted-foreground mb-6">
              We're sorry, but something unexpected happened. Please try refreshing the page or
              contact support if the problem persists.
            </p>

            {correlationId && (
              <div className="mb-6 p-3 bg-info-subtle rounded-lg">
                <p className="text-xs text-info font-semibold mb-1">Support Reference ID</p>
                <p className="text-xs text-info font-mono break-all">{correlationId}</p>
              </div>
            )}

            {import.meta.env.DEV &&
              this.state.error &&
              !window.location.pathname.startsWith('/patient') && (
                <div className="mb-6 p-4 bg-destructive-subtle rounded-lg text-left">
                  <h3 className="font-medium text-destructive mb-2">Error Details (Development)</h3>
                  <p className="text-sm text-destructive font-mono break-all">
                    {this.state.error.message}
                  </p>
                  {this.state.errorInfo?.componentStack && (
                    <details className="mt-2">
                      <summary className="text-sm text-destructive cursor-pointer">
                        Component Stack
                      </summary>
                      <pre className="text-xs text-destructive mt-1 whitespace-pre-wrap">
                        {this.state.errorInfo.componentStack}
                      </pre>
                    </details>
                  )}
                </div>
              )}

            <div className="flex gap-3 justify-center">
              <Button onClick={this.handleReset} variant="outline">
                Try Again
              </Button>
              <Button onClick={this.handleReload} className="flex items-center gap-2">
                <RefreshCw className="h-4 w-4" />
                Reload Page
              </Button>
            </div>
          </div>
        </div>
      );
    }

    return (
      // key forces a full child remount after every reset, preventing stale error state
      <React.Fragment key={this.state.resetKey}>{this.props.children}</React.Fragment>
    );
  }
}
