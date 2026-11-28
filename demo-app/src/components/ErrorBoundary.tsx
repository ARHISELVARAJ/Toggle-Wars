import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
  fallbackTitle?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: null,
  };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'An unexpected UI error occurred.',
    };
  }

  public componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[ToggleStore ErrorBoundary]', error, info.componentStack);
  }

  private handleReset = (): void => {
    this.setState({ hasError: false, errorMessage: null });
  };

  public render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="error-boundary-card" role="alert">
          <span className="chip chip-err" style={{ marginBottom: 10 }}>
            Recovered Safely
          </span>
          <h3 className="pricing-name" style={{ marginBottom: 6 }}>
            {this.props.fallbackTitle ?? 'Component Fallback Active'}
          </h3>
          <p className="pricing-desc" style={{ marginBottom: 14 }}>
            {this.state.errorMessage}
          </p>
          <button type="button" className="btn btn-secondary btn-sm" onClick={this.handleReset}>
            Retry Component
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
