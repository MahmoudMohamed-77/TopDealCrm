import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
  isPermissionError: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    message: '',
    isPermissionError: false,
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    const raw = error?.message || 'حدث خطأ غير متوقع في التطبيق.';
    let friendly = raw;
    let isPermissionError = false;

    try {
      const parsed = JSON.parse(raw) as { error?: string; operationType?: string; path?: string };
      if (parsed && typeof parsed.error === 'string') {
        isPermissionError = parsed.error.toLowerCase().includes('permission');
        friendly = isPermissionError
          ? 'صلاحيات حسابك الحالية لا تسمح بالوصول إلى هذا الجزء من قاعدة البيانات. يرجى التواصل مع المدير التنفيذي أو إعادة تحميل الصفحة.'
          : parsed.error;
      }
    } catch {
      // Not a JSON FirestoreErrorInfo payload
    }

    return {
      hasError: true,
      message: friendly,
      isPermissionError,
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Top Deal Hub ErrorBoundary caught:', error, info);
  }

  handleReload = () => {
    this.setState({ hasError: false, message: '', isPermissionError: false });
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div
          dir="rtl"
          className="min-h-screen bg-slate-50 dark:bg-[#0F172A] text-slate-900 dark:text-slate-100 flex items-center justify-center p-6"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] p-7 text-center space-y-4 shadow-xl">
            <div className="w-12 h-12 rounded-xl bg-amber-500/15 border border-amber-500/30 text-[#D4AF37] flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h1 className="text-lg font-extrabold text-slate-900 dark:text-white">
              {this.state.isPermissionError
                ? 'تنبيه صلاحيات قاعدة البيانات'
                : 'حدث خطأ أثناء تحميل الصفحة'}
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#D4AF37] hover:bg-[#c5a02e] text-[#0F172A] text-sm font-extrabold transition-colors cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>إعادة تحميل البوابة</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
