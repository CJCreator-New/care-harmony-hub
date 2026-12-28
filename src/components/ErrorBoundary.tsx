import React, { Component, ErrorInfo, ReactNode } from 'react';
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
      const showDetails =
        import.meta.env.DEV && this.state.error && !window.location.pathname.startsWith('/patient');
      return (
        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto flex min-h-dvh w-full max-w-lg flex-col justify-center px-4 py-16 focus:outline-none"
        >
          <div role="alert">
            <h1 className="text-2xl font-semibold">Something went wrong</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              This page stopped working. If you were saving something, check whether it was saved
              before you enter it again. If this keeps happening, tell your administrator and give
              them the reference.
            </p>

            <div className="mt-6 flex flex-wrap gap-2">
              <Button size="lg" onClick={this.handleReload}>
                Reload page
              </Button>
              <Button size="lg" variant="outline" onClick={this.handleReset}>
                Try again
              </Button>
              <Button size="lg" variant="ghost" asChild>
                {/* A full page load, so no broken state is carried over. */}
                <a href="/">Go to start page</a>
              </Button>
            </div>

            {correlationId && (
              <dl className="mt-8 border-t pt-4 text-sm">
                <dt className="text-muted-foreground">Support reference ID</dt>
                <dd className="identifier mt-1 select-all break-all">{correlationId}</dd>
              </dl>
            )}

            {showDetails && (
              <details className="mt-6 text-sm">
                <summary className="cursor-pointer text-muted-foreground">
                  Error details (development)
                </summary>
                <p className="mt-2 break-all font-mono text-destructive">
                  {this.state.error?.message}
                </p>
                {this.state.errorInfo?.componentStack && (
                  <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap rounded-lg bg-muted p-3 text-xs">
                    {this.state.errorInfo.componentStack}
                  </pre>
                )}
              </details>
            )}
          </div>
        </main>
      );
    }

    return (
      // key forces a full child remount after every reset, preventing stale error state
      <React.Fragment key={this.state.resetKey}>{this.props.children}</React.Fragment>
    );
  }
}
