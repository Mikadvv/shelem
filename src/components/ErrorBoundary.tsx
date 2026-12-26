import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    // Log to the console (for diagnostics) — the recovery UI never shows internals.
    try {
      console.error('[Shelem ErrorBoundary]', error && error.stack ? error.stack : error, info && info.componentStack ? info.componentStack : '');
    } catch {
      // ignore
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          dir="rtl"
          className="min-h-screen w-full flex flex-col items-center justify-center p-6 text-center bg-[#061c1a] text-[#f5e9c2] gap-4"
        >
          <div className="max-w-sm rounded-2xl border border-[#d4af37]/50 bg-[#08241d] p-6 space-y-3 shadow-2xl">
            <h1 className="text-lg font-black text-[#f5d87d]">خطای موقت در نمایش صفحه</h1>
            <p className="text-xs text-[#d9c79b] leading-relaxed">
              یک خطای پیش‌بینی‌نشده رخ داد. اطلاعات حساب و دفتر کل سرور محفوظ است.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full py-2.5 rounded-xl royal-btn-gold text-xs font-extrabold cursor-pointer"
            >
              بارگذاری مجدد برنامه
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
