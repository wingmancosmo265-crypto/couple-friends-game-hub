import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let friendly = 'Something unexpected happened while syncing your session.';
    if (error?.message) {
      if (error.message.includes('Missing or insufficient permissions')) {
        friendly = 'Your session needs a quick refresh or sign-in to access this room.';
      } else if (error.message.includes('Quota exceeded')) {
        friendly = 'Daily cloud database quota has been reached. Local & Pass-and-Play modes still work!';
      }
    }
    return { hasError: true, message: friendly };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[BondBox ErrorBoundary]', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-stone-50 dark:bg-slate-950 text-stone-900 dark:text-slate-100">
          <div className="max-w-md w-full rounded-3xl p-7 bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-800 text-center space-y-4 shadow-sm">
            <div className="w-12 h-12 rounded-2xl bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h1 className="font-display text-xl font-bold">Connection Interrupted</h1>
            <p className="text-sm text-stone-600 dark:text-slate-300 leading-relaxed">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                window.location.reload();
              }}
              className="min-h-[46px] px-5 rounded-xl bg-stone-900 dark:bg-white text-white dark:text-slate-900 text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Reload BondBox</span>
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
