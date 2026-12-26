import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  isUpdating: boolean;
}

const AUTO_RELOAD_KEY = 'nm_chunk_auto_reload_at';
const AUTO_RELOAD_COOLDOWN_MS = 5 * 60 * 1000;
const AUTO_RELOAD_DELAY_MS = 1500; // 預留時間讓訂單快取（延遲 800ms 寫入）先存好

// 發布新版後，舊畫面要下載的分頁檔案已不存在（Chrome / Firefox / Safari / CSS 的錯誤訊息各不相同）
const isMissingChunkError = (message: string): boolean =>
  /dynamically imported module|Importing a module script failed|Unable to preload CSS/i.test(message);

// 5 分鐘內只自動重新載入一次，避免無限重載；離線或無法記錄時不自動重載
const canAutoReload = (): boolean => {
  try {
    if (navigator.onLine === false) return false;
    const last = Number(sessionStorage.getItem(AUTO_RELOAD_KEY) || 0);
    return Date.now() - last > AUTO_RELOAD_COOLDOWN_MS;
  } catch {
    return false;
  }
};

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  declare props: { children: React.ReactNode };
  declare setState: (state: Partial<ErrorBoundaryState>) => void;
  state: ErrorBoundaryState = { hasError: false, errorMessage: '', isUpdating: false };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    const errorMessage = error?.message || String(error) || '未知的畫面渲染錯誤';
    return {
      hasError: true,
      errorMessage,
      isUpdating: isMissingChunkError(errorMessage) && canAutoReload()
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('[ErrorBoundary] Caught render error:', error, info?.componentStack);
    if (!this.state.isUpdating) return;
    try {
      sessionStorage.setItem(AUTO_RELOAD_KEY, String(Date.now()));
    } catch {
      this.setState({ isUpdating: false });
      return;
    }
    window.setTimeout(this.handleReload, AUTO_RELOAD_DELAY_MS);
  }

  private handleReload = () => {
    window.location.reload();
  };

  private handleClearAndReload = () => {
    try {
      const gasUrl = localStorage.getItem('nm_gas_url');
      const liffId = localStorage.getItem('nm_liff_id');
      localStorage.clear();
      sessionStorage.clear();
      if (gasUrl) localStorage.setItem('nm_gas_url', gasUrl);
      if (liffId) localStorage.setItem('nm_liff_id', liffId);
    } catch {
      // ignore storage errors
    }
    window.location.reload();
  };

  render() {
    if (this.state.isUpdating) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F2F0E9] p-6 text-[#3E3C3A]">
          <p role="status" className="text-base font-bold">系統已更新，正在重新載入…</p>
        </div>
      );
    }
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F2F0E9] p-6 text-[#3E3C3A]">
          <div className="w-full max-w-sm bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
            <h1 className="text-lg font-bold text-slate-900">畫面載入發生錯誤</h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              系統遇到非預期錯誤而中止顯示。請先嘗試重新載入，若問題持續可清除本地暫存。
            </p>
            <div className="bg-rose-50 border border-rose-200 text-rose-800 text-xs font-mono rounded-xl p-3 break-words">
              {this.state.errorMessage}
            </div>
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={this.handleReload}
                className="flex-1 min-h-[44px] bg-slate-900 text-white rounded-xl text-sm font-bold hover:bg-slate-800 cursor-pointer"
              >
                重新載入
              </button>
              <button
                type="button"
                onClick={this.handleClearAndReload}
                className="flex-1 min-h-[44px] bg-slate-100 text-slate-700 rounded-xl text-sm font-bold hover:bg-slate-200 cursor-pointer"
              >
                清除暫存重載
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
