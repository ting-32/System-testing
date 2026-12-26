import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Check, Search, X } from 'lucide-react';

export interface MorandiSelectOption {
  value: string;
  label: string;
  hint?: string;
  dotClassName?: string;
  disabled?: boolean;
}

export interface MorandiSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: readonly MorandiSelectOption[];
  placeholder?: string;
  /** Optional title displayed on mobile bottom sheet header */
  sheetTitle?: string;
  ariaLabel?: string;
  disabled?: boolean;
  searchable?: boolean;
  searchPlaceholder?: string;
  emptyText?: string;
  className?: string;
  triggerClassName?: string;
  triggerStyle?: React.CSSProperties;
  chevronClassName?: string;
  hideChevron?: boolean;
  menuMinWidth?: number;
  align?: 'left' | 'right';
}

const DEFAULT_TRIGGER_CLASS =
  'w-full h-12 lg:h-11 px-3.5 bg-[#FAF9F6] border border-[#E4E0D8] rounded-xl text-sm font-semibold text-morandi-charcoal outline-none hover:border-[#CFCAC0] focus:bg-white focus:border-morandi-blue focus:ring-2 focus:ring-morandi-blue/15 transition-all';

export const MorandiSelect: React.FC<MorandiSelectProps> = ({
  value,
  onChange,
  options,
  placeholder = '請選擇...',
  sheetTitle,
  ariaLabel,
  disabled = false,
  searchable,
  searchPlaceholder = '搜尋選項...',
  emptyText = '找不到符合的選項',
  className = '',
  triggerClassName,
  triggerStyle,
  chevronClassName,
  hideChevron = false,
  menuMinWidth = 180,
  align = 'left'
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isMobile, setIsMobile] = useState(false);
  const [position, setPosition] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    width: number;
    maxHeight: number;
  }>({ left: 0, width: 200, maxHeight: 280 });

  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const selectedOption = useMemo(
    () => options.find((o) => o.value === value),
    [options, value]
  );

  const showSearch = searchable ?? options.length > 6;

  const filteredOptions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        o.value.toLowerCase().includes(q) ||
        (o.hint && o.hint.toLowerCase().includes(q))
    );
  }, [options, searchQuery]);

  const computePosition = useCallback(() => {
    if (!triggerRef.current || typeof window === 'undefined') return;
    const mobile = window.innerWidth < 640;
    setIsMobile(mobile);
    if (mobile) return;

    const rect = triggerRef.current.getBoundingClientRect();
    const gap = 6;
    const viewportMargin = 12;
    const width = Math.min(Math.max(rect.width, menuMinWidth), window.innerWidth - viewportMargin * 2);

    let left = align === 'right' ? rect.right - width : rect.left;
    if (left + width > window.innerWidth - viewportMargin) {
      left = window.innerWidth - viewportMargin - width;
    }
    if (left < viewportMargin) left = viewportMargin;

    const spaceBelow = window.innerHeight - rect.bottom - viewportMargin - gap;
    const spaceAbove = rect.top - viewportMargin - gap;
    const openUpward = spaceBelow < 200 && spaceAbove > spaceBelow;

    if (openUpward) {
      setPosition({
        bottom: window.innerHeight - rect.top + gap,
        left,
        width,
        maxHeight: Math.min(Math.max(spaceAbove, 140), 320)
      });
    } else {
      setPosition({
        top: rect.bottom + gap,
        left,
        width,
        maxHeight: Math.min(Math.max(spaceBelow, 140), 320)
      });
    }
  }, [align, menuMinWidth]);

  useEffect(() => {
    if (!isOpen) return;
    setSearchQuery('');
    computePosition();

    const timer = showSearch && !isMobile ? setTimeout(() => searchInputRef.current?.focus(), 20) : null;

    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setIsOpen(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };

    const handleScrollOrResize = (e: Event) => {
      // Ignore scrolling inside the dropdown itself
      if (e.type === 'scroll' && menuRef.current?.contains(e.target as Node)) return;
      computePosition();
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);

    return () => {
      if (timer) clearTimeout(timer);
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
    };
  }, [isOpen, computePosition, showSearch, isMobile]);

  const handleToggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (disabled) return;
    setIsOpen((prev) => !prev);
  };

  const handleSelect = (opt: MorandiSelectOption) => {
    if (opt.disabled) return;
    onChange(opt.value);
    setIsOpen(false);
  };

  const displayLabel = selectedOption ? selectedOption.label : placeholder;
  const isPlaceholder = !selectedOption || (selectedOption.value === '' && !selectedOption.label);

  return (
    <div className={`relative ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-label={ariaLabel || sheetTitle || placeholder}
        onClick={handleToggle}
        style={triggerStyle}
        className={`flex items-center justify-between gap-2 text-left disabled:opacity-50 disabled:cursor-not-allowed ${
          triggerClassName || DEFAULT_TRIGGER_CLASS
        } ${isOpen && !triggerStyle ? 'bg-white border-morandi-blue ring-2 ring-morandi-blue/15' : ''}`}
      >
        <span className="flex items-center gap-2 min-w-0 truncate">
          {selectedOption?.dotClassName && (
            <span className={`w-2 h-2 rounded-full shrink-0 ${selectedOption.dotClassName}`} />
          )}
          <span
            className={`truncate ${
              triggerStyle
                ? ''
                : isPlaceholder || selectedOption?.value === ''
                ? 'text-[#AEAAA2] font-medium'
                : ''
            }`}
          >
            {displayLabel}
          </span>
        </span>
        {!hideChevron && (
          <ChevronDown
            className={`w-4 h-4 shrink-0 transition-transform duration-150 ${
              isOpen ? 'rotate-180' : ''
            } ${chevronClassName || (triggerStyle ? 'opacity-70' : 'text-morandi-pebble')}`}
          />
        )}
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
                ref={menuRef}
                role="listbox"
                onClick={(e) => e.stopPropagation()}
                className="w-full bg-white rounded-t-[24px] shadow-2xl border-t border-black/[0.06] flex flex-col max-h-[75vh] overflow-hidden pb-[max(0.75rem,env(safe-area-inset-bottom))]"
              >
                <div className="flex justify-center pt-2.5 pb-1 shrink-0">
                  <div className="w-10 h-1 rounded-full bg-[#DDD9D0]" />
                </div>
                <div className="px-4 py-2.5 border-b border-[#F2F0E9] flex items-center justify-between gap-2 shrink-0">
                  <span className="text-sm font-extrabold text-morandi-charcoal truncate">
                    {sheetTitle || ariaLabel || placeholder}
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsOpen(false)}
                    aria-label="關閉選單"
                    className="w-8 h-8 rounded-lg bg-[#F4F2EC] flex items-center justify-center text-morandi-pebble"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {showSearch && (
                  <div className="px-4 pt-3 pb-1 shrink-0">
                    <div className="flex items-center gap-2 h-10 px-3 bg-[#FAF9F6] border border-[#E4E0D8] rounded-xl focus-within:border-morandi-blue focus-within:bg-white">
                      <Search className="w-4 h-4 text-morandi-pebble shrink-0" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder={searchPlaceholder}
                        className="w-full min-w-0 bg-transparent text-sm text-morandi-charcoal placeholder:text-[#AEAAA2] outline-none"
                      />
                      {searchQuery && (
                        <button
                          type="button"
                          onClick={() => setSearchQuery('')}
                          className="text-morandi-pebble"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                )}

                <div className="overflow-y-auto px-3 py-2 space-y-1">
                  {filteredOptions.length === 0 ? (
                    <div className="py-8 text-center text-xs text-morandi-pebble">{emptyText}</div>
                  ) : (
                    filteredOptions.map((opt) => {
                      const active = opt.value === value;
                      return (
                        <button
                          key={`${opt.value}-${opt.label}`}
                          type="button"
                          role="option"
                          aria-selected={active}
                          disabled={opt.disabled}
                          onClick={() => handleSelect(opt)}
                          className={`w-full min-h-[48px] px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-3 text-left transition-colors ${
                            opt.disabled
                              ? 'opacity-40 cursor-not-allowed'
                              : active
                              ? 'bg-[#EEF2F5] text-morandi-blue font-bold'
                              : 'text-morandi-charcoal hover:bg-[#FAF9F6] active:bg-[#F2F0E9] font-semibold'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            {opt.dotClassName && (
                              <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${opt.dotClassName}`} />
                            )}
                            <div className="min-w-0">
                              <div className="text-sm truncate">{opt.label}</div>
                              {opt.hint && (
                                <div className="text-[11px] font-medium text-morandi-pebble truncate mt-0.5">
                                  {opt.hint}
                                </div>
                              )}
                            </div>
                          </div>
                          {active && <Check className="w-4 h-4 text-morandi-blue shrink-0" />}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div
              ref={menuRef}
              role="listbox"
              onClick={(e) => e.stopPropagation()}
              style={{
                position: 'fixed',
                top: position.top,
                bottom: position.bottom,
                left: position.left,
                width: position.width,
                maxHeight: position.maxHeight
              }}
              className="z-[220] bg-white rounded-2xl border border-black/[0.08] shadow-[0_12px_32px_-6px_rgba(62,60,58,0.16)] flex flex-col overflow-hidden"
            >
              {showSearch && (
                <div className="p-2 border-b border-[#F2F0E9] shrink-0">
                  <div className="flex items-center gap-2 h-9 px-2.5 bg-[#FAF9F6] border border-[#E4E0D8] rounded-lg focus-within:border-morandi-blue focus-within:bg-white">
                    <Search className="w-3.5 h-3.5 text-morandi-pebble shrink-0" />
                    <input
                      ref={searchInputRef}
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={searchPlaceholder}
                      className="w-full min-w-0 bg-transparent text-xs font-medium text-morandi-charcoal placeholder:text-[#AEAAA2] outline-none"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        className="text-morandi-pebble hover:text-morandi-charcoal"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              )}

              <div className="overflow-y-auto p-1.5 space-y-0.5">
                {filteredOptions.length === 0 ? (
                  <div className="py-5 text-center text-xs text-morandi-pebble">{emptyText}</div>
                ) : (
                  filteredOptions.map((opt) => {
                    const active = opt.value === value;
                    return (
                      <button
                        key={`${opt.value}-${opt.label}`}
                        type="button"
                        role="option"
                        aria-selected={active}
                        disabled={opt.disabled}
                        onClick={() => handleSelect(opt)}
                        className={`w-full px-3 py-2 rounded-xl flex items-center justify-between gap-2.5 text-left transition-colors ${
                          opt.disabled
                            ? 'opacity-40 cursor-not-allowed'
                            : active
                            ? 'bg-[#EEF2F5] text-morandi-blue font-bold'
                            : 'text-morandi-charcoal hover:bg-[#FAF9F6] font-medium'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {opt.dotClassName && (
                            <span className={`w-2 h-2 rounded-full shrink-0 ${opt.dotClassName}`} />
                          )}
                          <div className="min-w-0">
                            <div className="text-xs sm:text-sm truncate">{opt.label}</div>
                            {opt.hint && (
                              <div className="text-[11px] font-normal text-morandi-pebble truncate">
                                {opt.hint}
                              </div>
                            )}
                          </div>
                        </div>
                        {active && <Check className="w-3.5 h-3.5 text-morandi-blue shrink-0" />}
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          ),
          document.body
        )}
    </div>
  );
};
