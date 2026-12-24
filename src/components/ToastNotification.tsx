import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { CheckCircle2, AlertCircle, AlertTriangle, Bell, X } from 'lucide-react';
import { Toast, ToastType } from '../types';

interface ToastNotificationProps {
  toasts?: Toast[];
  removeToast?: (id: string) => void;
  /** 相容舊版單筆 toast prop */
  toast?: Toast | null;
}

const TOAST_STYLES: Record<
  ToastType,
  { border: string; iconBg: string; text: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  success: {
    border: 'border-emerald-200',
    iconBg: 'bg-emerald-100 text-emerald-600',
    text: 'text-emerald-800',
    Icon: CheckCircle2
  },
  error: {
    border: 'border-rose-200',
    iconBg: 'bg-rose-100 text-rose-600',
    text: 'text-rose-800',
    Icon: AlertCircle
  },
  warning: {
    border: 'border-amber-200',
    iconBg: 'bg-amber-100 text-amber-600',
    text: 'text-amber-800',
    Icon: AlertTriangle
  },
  info: {
    border: 'border-slate-200',
    iconBg: 'bg-slate-100 text-slate-600',
    text: 'text-slate-800',
    Icon: Bell
  }
};

export const ToastNotification: React.FC<ToastNotificationProps> = ({ toasts, removeToast, toast }) => {
  const list: Toast[] = Array.isArray(toasts) ? toasts : toast ? [toast] : [];

  return (
    <div className="fixed top-5 inset-x-0 flex flex-col items-center gap-2 z-[220] pointer-events-none px-4">
      <AnimatePresence initial={false}>
        {list.map((item) => {
          const style = TOAST_STYLES[item.type] || TOAST_STYLES.info;
          const Icon = style.Icon;
          return (
            <motion.div
              key={item.id}
              layout
              initial={{ opacity: 0, y: -16, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12, scale: 0.94 }}
              className={`pointer-events-auto w-full max-w-md bg-white/95 backdrop-blur-md px-4 py-3 rounded-2xl shadow-2xl flex items-start gap-3 border ${style.border}`}
              role={item.type === 'error' ? 'alert' : 'status'}
            >
              <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${style.iconBg}`}>
                <Icon className="w-4 h-4" />
              </div>
              <div className="flex-1 min-w-0 pt-0.5">
                <p className={`font-bold text-sm leading-snug whitespace-pre-line break-words ${style.text}`}>
                  {item.message}
                </p>
                {item.action && (
                  <button
                    type="button"
                    onClick={() => {
                      item.action?.onClick();
                      removeToast?.(item.id);
                    }}
                    className="mt-1.5 text-xs font-extrabold underline underline-offset-2 text-slate-700 hover:text-slate-900"
                  >
                    {item.action.label}
                  </button>
                )}
              </div>
              {removeToast && (
                <button
                  type="button"
                  onClick={() => removeToast(item.id)}
                  aria-label="關閉通知"
                  className="p-1 -mr-1 -mt-0.5 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
};
