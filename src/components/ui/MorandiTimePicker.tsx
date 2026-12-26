import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Clock, X } from 'lucide-react';

export interface MorandiTimePickerProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  sheetTitle?: string;
  ariaLabel?: string;
  disabled?: boolean;
  allowClear?: boolean;
  presets?: readonly string[];
  className?: string;
  triggerClassName?: string;
  align?: 'left' | 'right';
}

const DEFAULT_PRESETS = ['05:30', '06:00', '07:00', '08:00', '09:00', '10:00'] as const;
const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
const MINUTES_STEP_5 = ['00', '05', '10', '15', '20', '25', '30', '35', '40', '45', '50', '55'] as const;

function parseTimeParts(raw: string): { hour: string; minute: string; valid: boolean } {
  const m = String(raw || '').trim().match(/^(\d{1,2}):(\d{1,2})$/);
  if (!m) return { hour: '08', minute: '00', valid: false };
  const h = Math.min(23, Math.max(0, parseInt(m[1], 10)));
  const min = Math.min(59, Math.max(0, parseInt(m[2], 10)));
  return {
    hour: String(h).padStart(2, '0'),
    minute: String(min).padStart(2, '0'),
    valid: true
  };
}

const DEFAULT_TRIGGER_CLASS =
  'w-full h-12 lg:h-11 px-3.5 bg-[#FAF9F6] border border-[#E4E0D8] rounded-xl text-sm font-semibold text-morandi-charcoal outline-none hover:border-[#CFCAC0] focus:bg-white focus:border-morandi-blue focus:ring-2 focus:ring-morandi-blue/15 transition-all';

export const MorandiTimePicker: React.FC<MorandiTimePickerProps> = ({
  value,
  onChange,
  placeholder = '選擇時間',
  sheetTitle = '選擇時間 (24 小時制)',
  ariaLabel,
  disabled = false,
  allowClear = false,
  presets = DEFAULT_PRESETS,
  className = '',
  triggerClassName,
  align = 'left'
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [draftHour, setDraftHour] = useState('08');
  const [draftMinute, setDraftMinute] = useState('00');
  const [position, setPosition] = useState<{ top?: number; bottom?: number; left: number }>({
    left: 0
  });

  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const hourListRef = useRef<HTMLDivElement>(null);

  const parsed = parseTimeParts(value);
  const displayValue = parsed.valid ? `${parsed.hour}:${parsed.minute}` : '';

  const computePosition = useCallback(() => {
    if (!triggerRef.current || typeof window === 'undefined') return;
    const mobile = window.innerWidth < 640;
    setIsMobile(mobile);
    if (mobile) return;

    const rect = triggerRef.current.getBoundingClientRect();
    const width = 300;
    const margin = 12;
    const gap = 6;
    let left = align === 'right' ? rect.right - width : rect.left;
    if (left + width > window.innerWidth - margin) left = window.innerWidth - margin - width;
    if (left < margin) left = margin;

    const spaceBelow = window.innerHeight - rect.bottom - margin - gap;
    const spaceAbove = rect.top - margin - gap;
    if (spaceBelow < 320 && spaceAbove > spaceBelow) {
      setPosition({ bottom: window.innerHeight - rect.top + gap, left });
    } else {
      setPosition({ top: rect.bottom + gap, left });
    }
  }, [align]);

  useEffect(() => {
    if (!isOpen) return;
    const next = parseTimeParts(value);
    setDraftHour(next.hour);
    setDraftMinute(next.minute);
    computePosition();

    // Auto-scroll selected hour into view
    const scrollTimer = setTimeout(() => {
      const btn = hourListRef.current?.querySelector(`[data-hour="${next.hour}"]`);
      if (btn && 'scrollIntoView' in btn) {
        (btn as HTMLElement).scrollIntoView({ block: 'center' });
      }
    }, 20);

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
      clearTimeout(scrollTimer);
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
    };
  }, [isOpen, value, computePosition]);

  const commit = (h: string, m: string) => {
    const cleanH = String(Math.min(23, Math.max(0, parseInt(h, 10) || 0))).padStart(2, '0');
    const cleanM = String(Math.min(59, Math.max(0, parseInt(m, 10) || 0))).padStart(2, '0');
    setDraftHour(cleanH);
    setDraftMinute(cleanM);
    onChange(`${cleanH}:${cleanM}`);
  };

  const renderBody = () => (
    <div className="space-y-3.5">
      {/* 常用時段快捷 */}
      {presets.length > 0 && (
        <div>
          <div className="text-[11px] font-semibold text-morandi-pebble mb-1.5">常用時段</div>
          <div className="grid grid-cols-3 gap-1.5">
            {presets.map((p) => {
              const active = `${draftHour}:${draftMinute}` === p;
              return (
                <button
                  key={p}
                  type="button"
                  onClick={() => {
                    const next = parseTimeParts(p);
                    commit(next.hour, next.minute);
                    setIsOpen(false);
                  }}
                  className={`h-9 rounded-lg text-xs font-bold tabular-nums border transition-colors ${
                    active
                      ? 'bg-morandi-blue border-morandi-blue text-white shadow-sm'
                      : 'bg-[#FAF9F6] border-[#E4E0D8] text-morandi-charcoal hover:bg-[#F2F0E9]'
                  }`}
                >
                  {p}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* 24 小時 / 分鐘雙欄選擇 */}
      <div className="grid grid-cols-2 gap-2.5">
        <div>
          <div className="text-[11px] font-semibold text-morandi-pebble mb-1 text-center">時</div>
          <div
            ref={hourListRef}
            className="h-44 overflow-y-auto bg-[#FAF9F6] border border-[#EAE6DD] rounded-xl p-1 space-y-0.5"
          >
            {HOURS.map((h) => {
              const active = draftHour === h;
              return (
                <button
                  key={h}
                  type="button"
                  data-hour={h}
                  onClick={() => commit(h, draftMinute)}
                  className={`w-full h-9 rounded-lg text-sm font-bold tabular-nums transition-colors ${
                    active
                      ? 'bg-morandi-blue text-white'
                      : 'text-morandi-charcoal hover:bg-[#EDEAE2]'
                  }`}
                >
                  {h}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div className="text-[11px] font-semibold text-morandi-pebble mb-1 text-center">分</div>
          <div className="h-44 overflow-y-auto bg-[#FAF9F6] border border-[#EAE6DD] rounded-xl p-1 space-y-0.5">
            {MINUTES_STEP_5.map((m) => {
              const active = draftMinute === m;
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => commit(draftHour, m)}
                  className={`w-full h-9 rounded-lg text-sm font-bold tabular-nums transition-colors ${
                    active
                      ? 'bg-morandi-blue text-white'
                      : 'text-morandi-charcoal hover:bg-[#EDEAE2]'
                  }`}
                >
                  {m}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 手動微調精準分鐘 + 動作按鈕 */}
      <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#F2F0E9]">
        <div className="flex items-center gap-1">
          <input
            type="text"
            inputMode="numeric"
            maxLength={2}
            aria-label="小時"
            value={draftHour}
            onChange={(e) => {
              const v = e.target.value.replace(/\D/g, '').slice(0, 2);
              setDraftHour(v);
              if (v.length === 2) commit(v, draftMinute);
            }}
            onBlur={() => commit(draftHour, draftMinute)}
            className="w-10 h-9 text-center text-sm font-bold tabular-nums bg-[#FAF9F6] border border-[#E4E0D8] rounded-lg outline-none focus:border-morandi-blue focus:bg-white"
          />
          <span className="font-bold text-morandi-pebble">:</span>
          <input
            type="text"
            inputMode="numeric"
            maxLength={2}
            aria-label="分鐘"
            value={draftMinute}
            onChange={(e) => {
              const v = e.target.value.replace(/\D/g, '').slice(0, 2);
              setDraftMinute(v);
              if (v.length === 2) commit(draftHour, v);
            }}
            onBlur={() => commit(draftHour, draftMinute)}
            className="w-10 h-9 text-center text-sm font-bold tabular-nums bg-[#FAF9F6] border border-[#E4E0D8] rounded-lg outline-none focus:border-morandi-blue focus:bg-white"
          />
        </div>

        <div className="flex items-center gap-1.5">
          {allowClear && (
            <button
              type="button"
              onClick={() => {
                onChange('');
                setIsOpen(false);
              }}
              className="h-9 px-3 rounded-lg bg-[#F4F2EC] hover:bg-[#EAE7DF] text-morandi-pebble text-xs font-bold"
            >
              清除
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              commit(draftHour, draftMinute);
              setIsOpen(false);
            }}
            className="h-9 px-3.5 rounded-lg bg-morandi-blue hover:bg-[#4B6070] text-white text-xs font-bold"
          >
            確定
          </button>
        </div>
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
        aria-label={ariaLabel || sheetTitle}
        onClick={(e) => {
          e.stopPropagation();
          if (!disabled) setIsOpen((prev) => !prev);
        }}
        className={`flex items-center justify-between gap-2 tabular-nums disabled:opacity-50 ${
          triggerClassName || DEFAULT_TRIGGER_CLASS
        } ${isOpen ? 'bg-white border-morandi-blue ring-2 ring-morandi-blue/15' : ''}`}
      >
        <span className={displayValue ? 'text-morandi-charcoal' : 'text-[#AEAAA2] font-medium'}>
          {displayValue || placeholder}
        </span>
        <Clock className="w-4 h-4 text-morandi-pebble shrink-0" />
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
                    aria-label="關閉時間選擇器"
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
                width: 300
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
