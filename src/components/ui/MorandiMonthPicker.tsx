import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, ChevronDown, ChevronLeft, ChevronRight, X } from 'lucide-react';

export interface MorandiMonthPickerProps {
  /** Format: YYYY-MM */
  value: string;
  onChange: (value: string) => void;
  sheetTitle?: string;
  ariaLabel?: string;
  disabled?: boolean;
  className?: string;
  triggerClassName?: string;
  align?: 'left' | 'right';
}

const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);

function parseYearMonth(raw: string): { year: number; month: number } {
  const m = String(raw || '').trim().match(/^(\d{4})-(\d{1,2})$/);
  if (!m) {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() + 1 };
  }
  return {
    year: parseInt(m[1], 10),
    month: Math.min(12, Math.max(1, parseInt(m[2], 10)))
  };
}

const DEFAULT_TRIGGER_CLASS =
  'w-full h-10 px-3 bg-[#FAF9F6] border border-[#E4E0D8] rounded-xl text-sm font-bold text-morandi-charcoal hover:border-[#CFCAC0] focus:bg-white focus:border-morandi-blue focus:ring-2 focus:ring-morandi-blue/15 outline-none transition-all';

export const MorandiMonthPicker: React.FC<MorandiMonthPickerProps> = ({
  value,
  onChange,
  sheetTitle = '選擇對帳月份',
  ariaLabel = '選擇月份',
  disabled = false,
  className = '',
  triggerClassName,
  align = 'right'
}) => {
  const parsed = parseYearMonth(value);
  const [isOpen, setIsOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [viewYear, setViewYear] = useState(parsed.year);
  const [position, setPosition] = useState<{ top?: number; bottom?: number; left: number }>({
    left: 0
  });

  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const computePosition = useCallback(() => {
    if (!triggerRef.current || typeof window === 'undefined') return;
    const mobile = window.innerWidth < 640;
    setIsMobile(mobile);
    if (mobile) return;

    const rect = triggerRef.current.getBoundingClientRect();
    const width = 272;
    const margin = 12;
    const gap = 6;
    let left = align === 'right' ? rect.right - width : rect.left;
    if (left + width > window.innerWidth - margin) left = window.innerWidth - margin - width;
    if (left < margin) left = margin;

    const spaceBelow = window.innerHeight - rect.bottom - margin - gap;
    const spaceAbove = rect.top - margin - gap;
    if (spaceBelow < 280 && spaceAbove > spaceBelow) {
      setPosition({ bottom: window.innerHeight - rect.top + gap, left });
    } else {
      setPosition({ top: rect.bottom + gap, left });
    }
  }, [align]);

  useEffect(() => {
    if (!isOpen) return;
    setViewYear(parseYearMonth(value).year);
    computePosition();

    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      setIsOpen(false);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    const handleScrollOrResize = (e: Event) => {
      if (e.type === 'scroll' && panelRef.current?.contains(e.target as Node)) return;
      computePosition();
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);

    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
    };
  }, [isOpen, value, computePosition]);

  const selectMonth = (year: number, month: number) => {
    onChange(`${year}-${String(month).padStart(2, '0')}`);
    setIsOpen(false);
  };

  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;

  const renderBody = () => (
    <div className="space-y-3">
      {/* 年份切換 */}
      <div className="flex items-center justify-between px-1">
        <button
          type="button"
          onClick={() => setViewYear((y) => y - 1)}
          aria-label="上一年"
          className="w-9 h-9 rounded-xl bg-[#FAF9F6] hover:bg-[#EFECE4] border border-[#EAE6DD] flex items-center justify-center text-morandi-charcoal transition-colors"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <span className="text-sm font-extrabold text-morandi-charcoal tabular-nums">
          {viewYear} 年
        </span>
        <button
          type="button"
          onClick={() => setViewYear((y) => y + 1)}
          aria-label="下一年"
          className="w-9 h-9 rounded-xl bg-[#FAF9F6] hover:bg-[#EFECE4] border border-[#EAE6DD] flex items-center justify-center text-morandi-charcoal transition-colors"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {/* 1-12 月網格 */}
      <div className="grid grid-cols-3 gap-2">
        {MONTHS.map((m) => {
          const active = parsed.year === viewYear && parsed.month === m;
          const isCurrent = currentYear === viewYear && currentMonth === m;
          return (
            <button
              key={m}
              type="button"
              onClick={() => selectMonth(viewYear, m)}
              className={`h-10 rounded-xl text-xs font-bold tabular-nums border transition-all ${
                active
                  ? 'bg-morandi-blue border-morandi-blue text-white shadow-sm'
                  : isCurrent
                  ? 'bg-[#EEF2F5] border-morandi-blue/30 text-morandi-blue hover:bg-[#E4EBF0]'
                  : 'bg-[#FAF9F6] border-[#EAE6DD] text-morandi-charcoal hover:bg-[#F2F0E9]'
              }`}
            >
              {m} 月
            </button>
          );
        })}
      </div>

      {/* 快速切回本月 */}
      <div className="pt-2 border-t border-[#F2F0E9] flex justify-end">
        <button
          type="button"
          onClick={() => selectMonth(currentYear, currentMonth)}
          className="h-8 px-3 rounded-lg bg-[#F4F2EC] hover:bg-[#EAE7DF] text-morandi-charcoal text-xs font-bold transition-colors"
        >
          回到本月
        </button>
      </div>
    </div>
  );

  return (
    <div className={`relative ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-label={ariaLabel}
        onClick={(e) => {
          e.stopPropagation();
          if (!disabled) setIsOpen((prev) => !prev);
        }}
        className={`flex items-center justify-between gap-2 tabular-nums whitespace-nowrap disabled:opacity-50 ${
          triggerClassName || DEFAULT_TRIGGER_CLASS
        } ${isOpen ? 'bg-white border-morandi-blue ring-2 ring-morandi-blue/15' : ''}`}
      >
        <span className="flex items-center gap-2 min-w-0">
          <Calendar className="w-4 h-4 text-morandi-pebble shrink-0" />
          <span className="truncate">
            {parsed.year}年{String(parsed.month).padStart(2, '0')}月
          </span>
        </span>
        <ChevronDown
          className={`w-4 h-4 text-morandi-pebble shrink-0 transition-transform duration-150 ${
            isOpen ? 'rotate-180' : ''
          }`}
        />
      </button>

      {isOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          isMobile ? (
            <div
              className="fixed inset-0 z-[220] bg-morandi-charcoal/40 backdrop-blur-[2px] flex items-end justify-center"
              onClick={(e) => {
                e.stopPropagation();
                setIsOpen(false);
              }}
            >
              <div
                ref={panelRef}
                role="dialog"
                onClick={(e) => e.stopPropagation()}
                className="w-full bg-white rounded-t-[24px] shadow-2xl border-t border-black/[0.06] overflow-hidden pb-[max(0.875rem,env(safe-area-inset-bottom))]"
              >
                <div className="flex justify-center pt-2.5 pb-1">
                  <div className="w-10 h-1 rounded-full bg-[#DDD9D0]" />
                </div>
                <div className="px-4 py-2.5 border-b border-[#F2F0E9] flex items-center justify-between gap-2">
                  <span className="text-sm font-extrabold text-morandi-charcoal">{sheetTitle}</span>
                  <button
                    type="button"
                    onClick={() => setIsOpen(false)}
                    aria-label="關閉月份選擇器"
                    className="w-8 h-8 rounded-lg bg-[#F4F2EC] flex items-center justify-center text-morandi-pebble"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="p-4">{renderBody()}</div>
              </div>
            </div>
          ) : (
            <div
              ref={panelRef}
              role="dialog"
              onClick={(e) => e.stopPropagation()}
              style={{
                position: 'fixed',
                top: position.top,
                bottom: position.bottom,
                left: position.left,
                width: 272
              }}
              className="z-[220] bg-white rounded-2xl border border-black/[0.08] shadow-[0_12px_32px_-6px_rgba(62,60,58,0.16)] p-3.5"
            >
              {renderBody()}
            </div>
          ),
          document.body
        )}
    </div>
  );
};
