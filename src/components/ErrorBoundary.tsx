import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'An unexpected runtime error occurred.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('Magic Mind ErrorBoundary:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#05070B] text-slate-100 flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-[#0D121F] border border-amber-500/20 rounded-2xl p-8">
            <h1 className="font-display text-xl text-amber-300 mb-2">Session Interrupted</h1>
            <p className="text-sm text-slate-300 leading-relaxed mb-6">
              A component encountered an unexpected state. Your performance controls can be safely reloaded.
            </p>
            <div className="bg-black/50 border border-slate-800 rounded-lg p-3 mb-6 text-xs font-mono-tabular text-slate-400 break-words max-h-36 overflow-auto">
              {this.state.message}
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-medium rounded-lg transition-colors"
            >
              Reload Magic Mind
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
