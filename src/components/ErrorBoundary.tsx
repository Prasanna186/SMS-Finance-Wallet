import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'An unexpected error occurred.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#F5F7FC] p-6 text-[#172033] dark:bg-[#08111F] dark:text-[#F3F6FC]">
          <div className="fw-card w-full max-w-md p-6 text-center">
            <h1 className="font-display text-lg font-semibold text-[#172033] dark:text-[#F3F6FC]">
              Something went wrong
            </h1>
            <p className="mt-2 text-sm text-[#64748B] dark:text-[#A4B1C4]">
              Unable to complete the operation. Please reload and try again.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="fw-btn-primary mt-5 min-h-[40px] px-4 py-2 text-sm"
            >
              Reload Application
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
