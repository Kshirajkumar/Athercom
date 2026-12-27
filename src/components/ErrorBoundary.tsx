import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Button } from './ui';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    let readable = 'Something went wrong while syncing data.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string; path?: string };
      if (parsed.error) {
        readable = `${parsed.error}${parsed.path ? ` (${parsed.path})` : ''}`;
      }
    } catch {
      if (error.message) readable = error.message;
    }
    return { hasError: true, message: readable };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Campus Chat boundary caught error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="content-canvas flex h-full w-full items-center justify-center p-6">
          <div className="content-grouped-card flex max-w-[400px] flex-col items-start gap-4 p-6">
            <div className="grid h-11 w-11 place-items-center rounded-[12px] bg-[var(--danger-soft)] text-[var(--danger)]">
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="m-0 text-[20px] font-bold tracking-[-0.02em] text-[var(--label)]">
                Unable to load view
              </h2>
              <p className="m-0 mt-1.5 text-[14px] leading-relaxed text-[var(--label-secondary)]">
                {this.state.message}
              </p>
            </div>
            <Button
              variant="primary"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                window.location.reload();
              }}
            >
              Reload app
            </Button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
