import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, ChevronLeft, ChevronRight, Edit2, CalendarDays, Bot, Search, MoreVertical, Info, PauseCircle, RotateCcw } from 'lucide-react';
import { Customer, Product } from '../../types';
import { formatDateStr } from '../../utils';

interface AutoOrderDashboardModalProps {
  isOpen: boolean;
  onClose: () => void;
  previewDate: Date;
  setPreviewDate: (date: Date) => void;
  greenZone: Customer[];
  grayZone: (Customer & { skipReason: string })[];
  products: Product[];
  onToggleAutoOrder: (customerId: string) => void;
  onToggleSkipDate?: (customerId: string, dateStr: string) => Promise<boolean> | void;
  onEditItems: (customer: Customer) => void;
  onSetHoliday: (customerId: string) => void;
}

const getRelativeDayLabel = (dateStr: Date) => {
  const targetDate = new Date(dateStr);
  targetDate.setHours(0, 0, 0, 0);
  
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  
  const diffTime = targetDate.getTime() - today.getTime();
  const diffDays = Math.round(diffTime / (1000 * 60 * 60 * 24));
  
  if (diffDays === 0) return '(今天)';
  if (diffDays === 1) return '(明天)';
  if (diffDays === 2) return '(後天)';
  if (diffDays === -1) return '(昨天)';
  return '';
};

export const AutoOrderDashboardModal: React.FC<AutoOrderDashboardModalProps> = ({
  onClose,
  previewDate,
  setPreviewDate,
  greenZone,
  grayZone,
  products,
  onToggleAutoOrder,
  onToggleSkipDate,
  onEditItems,
  onSetHoliday
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [direction, setDirection] = useState(0);
  const [activeDropdownId, setActiveDropdownId] = useState<string | null>(null);
  const [syncingCustomerIds, setSyncingCustomerIds] = useState<Set<string>>(new Set());
  const [skippingCustomerIds, setSkippingCustomerIds] = useState<Set<string>>(new Set());
  const [undoBanner, setUndoBanner] = useState<{
    customerId: string;
    customerName: string;
    dateStr: string;
    shortDate: string;
    action: 'skip' | 'restore';
  } | null>(null);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [mobileZoneTab, setMobileZoneTab] = useState<'green' | 'gray'>('green');
  const [showMobileSearch, setShowMobileSearch] = useState(false);
  const [showMobileTip, setShowMobileTip] = useState(false);
  const [expandedMobileIds, setExpandedMobileIds] = useState<Set<string>>(new Set());

  const targetDateStr = formatDateStr(previewDate);
  const shortDateLabel = `${previewDate.getMonth() + 1}/${previewDate.getDate()}`;

  useEffect(() => {
    return () => {
      if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    };
  }, []);

  const handleToggleSkip = async (customer: Customer, isRestoring: boolean, skipUndoBanner = false) => {
    if (!onToggleSkipDate || skippingCustomerIds.has(customer.id)) return;
    setSkippingCustomerIds(prev => new Set(prev).add(customer.id));
    try {
      const result = await onToggleSkipDate(customer.id, targetDateStr);
      if (result !== false && !skipUndoBanner) {
        if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
        setUndoBanner({
          customerId: customer.id,
          customerName: customer.name,
          dateStr: targetDateStr,
          shortDate: shortDateLabel,
          action: isRestoring ? 'restore' : 'skip'
        });
        undoTimerRef.current = setTimeout(() => {
          setUndoBanner(null);
        }, 5000);
      }
    } finally {
      setSkippingCustomerIds(prev => {
        const next = new Set(prev);
        next.delete(customer.id);
        return next;
      });
    }
  };

  const handleUndoSkip = async () => {
    if (!undoBanner || !onToggleSkipDate) return;
    const { customerId, dateStr } = undoBanner;
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    setUndoBanner(null);
    setSkippingCustomerIds(prev => new Set(prev).add(customerId));
    try {
      await onToggleSkipDate(customerId, dateStr);
    } finally {
      setSkippingCustomerIds(prev => {
        const next = new Set(prev);
        next.delete(customerId);
        return next;
      });
    }
  };

  const getProductName = (id: string) => {
    return products.find(p => p.id === id)?.name || '未知商品';
  };

  const handlePrevDay = () => {
    setDirection(-1);
    setPreviewDate(new Date(previewDate.getTime() - 24 * 60 * 60 * 1000));
  };

  const handleNextDay = () => {
    setDirection(1);
    setPreviewDate(new Date(previewDate.getTime() + 24 * 60 * 60 * 1000));
  };

  const filteredGreenZone = greenZone.filter(c => String(c.name || '').toLowerCase().includes(searchQuery.toLowerCase()));
  const filteredGrayZone = grayZone.filter(c => String(c.name || '').toLowerCase().includes(searchQuery.toLowerCase()));

  const slideVariants = {
    enter: (direction: number) => ({
      x: direction > 0 ? 300 : -300,
      opacity: 0
    }),
    center: {
      zIndex: 1,
      x: 0,
      opacity: 1
    },
    exit: (direction: number) => ({
      zIndex: 0,
      x: direction < 0 ? 300 : -300,
      opacity: 0
    })
  };

  const renderCard = (customer: Customer, skipReason?: string) => {
    const defaultItems = customer.defaultItems || [];
    const hasWarning = !skipReason && defaultItems.length === 0;

    return (
      <motion.div 
        key={customer.id}
        className={`bg-white p-5 rounded-2xl shadow-sm border flex flex-col ${hasWarning ? 'border-amber-400 ring-1 ring-amber-400' : 'border-slate-100'}`}
      >
        {/* Header */}
        <div className="flex items-center justify-between mb-4">
          <h4 className="font-bold text-slate-800 text-lg">{customer.name}</h4>
          
          <div className="flex items-center gap-3">
            <button
              type="button"
              disabled={syncingCustomerIds.has(customer.id)}
              onClick={async () => {
                setSyncingCustomerIds(prev => new Set(prev).add(customer.id));
                try {
                  await onToggleAutoOrder(customer.id);
                } finally {
                  setSyncingCustomerIds(prev => {
                    const next = new Set(prev);
                    next.delete(customer.id);
                    return next;
                  });
                }
              }}
              className={`relative inline-flex h-6 w-11 items-center rounded-full transition-all ${
                customer.autoOrderEnabled ? 'bg-emerald-500' : 'bg-gray-200'
              } ${syncingCustomerIds.has(customer.id) ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
            >
              <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                customer.autoOrderEnabled ? 'translate-x-6' : 'translate-x-1'
              }`} />
            </button>
            
            <div className="relative">
              <button 
                onClick={() => setActiveDropdownId(activeDropdownId === customer.id ? null : customer.id)}
                className="p-1 text-slate-400 hover:text-slate-600 hover:bg-slate-50 rounded-lg transition-colors"
              >
                <MoreVertical className="w-5 h-5" />
              </button>

              {activeDropdownId === customer.id && (
                <>
                  <div 
                    className="fixed inset-0 z-40" 
                    onClick={(e) => { e.stopPropagation(); setActiveDropdownId(null); }} 
                  />
                  <div className="absolute right-0 top-full mt-2 w-36 bg-white rounded-xl shadow-[0_4px_20px_-4px_rgba(0,0,0,0.1)] border border-slate-100 z-50 overflow-hidden py-1">
                    <button 
                      onClick={(e) => { e.stopPropagation(); onEditItems(customer); setActiveDropdownId(null); }}
                      className="w-full text-left px-4 py-3 text-sm font-bold text-slate-700 hover:bg-slate-50 flex items-center gap-2 transition-colors"
                    >
                      <Edit2 className="w-4 h-4 text-blue-500" /> 修改品項
                    </button>
                    <button 
                      onClick={(e) => { e.stopPropagation(); onSetHoliday(customer.id); setActiveDropdownId(null); }}
                      className="w-full text-left px-4 py-3 text-sm font-bold text-slate-700 hover:bg-slate-50 flex items-center gap-2 transition-colors"
                    >
                      <CalendarDays className="w-4 h-4 text-orange-500" /> 設定公休
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="mt-3 flex-1">
          {skipReason && (
            <span className={`inline-flex items-center gap-1 text-xs font-bold px-2 py-1 rounded-md mb-2 ${
              skipReason === '剩貨暫停'
                ? 'bg-morandi-amber-bg text-morandi-amber-text border border-[#EADBC8]'
                : skipReason.includes('公休')
                ? 'bg-[#F7E8E6] text-[#9A5B52]'
                : 'bg-[#F2F0E9] text-morandi-pebble'
            }`}>
              {skipReason === '剩貨暫停' && <PauseCircle className="w-3.5 h-3.5" />}
              {skipReason === '剩貨暫停'
                ? '剩貨暫停一天'
                : skipReason.includes('公休')
                ? '目標日公休'
                : skipReason}
            </span>
          )}
          
          <div className="hidden sm:flex flex-wrap gap-1.5">
            {defaultItems.slice(0, 3).map((item, idx) => (
              <span key={idx} className="text-[11px] bg-slate-100 text-slate-600 px-2 py-1 rounded-lg font-medium">
                {getProductName(item.productId)} x {item.quantity}{item.unit || '斤'}
              </span>
            ))}
            {defaultItems.length > 3 && (
              <span className="text-[11px] text-morandi-blue font-bold px-1 py-1">
                ...等 {defaultItems.length} 項
              </span>
            )}
            {!skipReason && defaultItems.length === 0 && (
              <span className="text-[11px] text-slate-400">目前沒有預設品項</span>
            )}
          </div>

          <div className="sm:hidden text-[13px] font-medium text-slate-600 bg-slate-50 rounded-xl px-3 py-2.5 border border-slate-100 truncate">
            {!skipReason && defaultItems.length === 0 ? (
              <span className="text-slate-400">目前沒有預設品項</span>
            ) : defaultItems.length > 0 ? (
              <span>{getProductName(defaultItems[0]?.productId)}等共 <span className="font-bold text-slate-800">{defaultItems.length}</span> 項商品</span>
            ) : (
              <span>沒有品項</span>
            )}
          </div>
        </div>

        {hasWarning && (
          <div className="mt-4 pt-4 border-t border-amber-100">
            <button 
              onClick={() => onEditItems(customer)}
              className="w-full flex items-center justify-center gap-2 py-2.5 bg-amber-50 hover:bg-amber-100 text-amber-700 active:bg-amber-200 rounded-xl text-sm font-bold transition-colors"
            >
              立即設定預設品項
            </button>
          </div>
        )}

        {/* 桌機版底部操作列：暫停一天／恢復建單 */}
        {onToggleSkipDate && (!skipReason || skipReason === '剩貨暫停') && (
          <div className="mt-3.5 pt-3 border-t border-[#F2F0E9] flex items-center justify-end">
            {skipReason === '剩貨暫停' ? (
              <button
                type="button"
                disabled={skippingCustomerIds.has(customer.id)}
                onClick={() => handleToggleSkip(customer, true)}
                className="w-full h-9 px-3 rounded-xl bg-morandi-green-bg hover:brightness-95 text-morandi-green-text text-xs font-bold flex items-center justify-center gap-1.5 transition-all disabled:opacity-50 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                恢復 {shortDateLabel} 建單
              </button>
            ) : (
              <button
                type="button"
                disabled={skippingCustomerIds.has(customer.id)}
                onClick={() => handleToggleSkip(customer, false)}
                className="w-full h-9 px-3 rounded-xl bg-[#FAF9F6] border border-[#E4E0D8] hover:bg-morandi-amber-bg hover:border-[#E6D5BF] text-morandi-amber-text text-xs font-bold flex items-center justify-center gap-1.5 transition-all disabled:opacity-50 cursor-pointer"
              >
                <PauseCircle className="w-3.5 h-3.5" />
                暫停 {shortDateLabel}（剩貨）
              </button>
            )}
          </div>
        )}
      </motion.div>
    );
  };

  const handleToggleSwitch = async (customerId: string) => {
    setSyncingCustomerIds(prev => new Set(prev).add(customerId));
    try {
      await onToggleAutoOrder(customerId);
    } finally {
      setSyncingCustomerIds(prev => {
        const next = new Set(prev);
        next.delete(customerId);
        return next;
      });
    }
  };

  const toggleMobileExpand = (customerId: string) => {
    setExpandedMobileIds(prev => {
      const next = new Set(prev);
      if (next.has(customerId)) next.delete(customerId);
      else next.add(customerId);
      return next;
    });
  };

  const renderMobileRow = (customer: Customer, skipReason?: string) => {
    const defaultItems = customer.defaultItems || [];
    const hasWarning = !skipReason && defaultItems.length === 0;
    const isExpanded = expandedMobileIds.has(customer.id);
    const itemsSummary = defaultItems.length > 0
      ? defaultItems.map(item => `${getProductName(item.productId)} ${item.quantity}${item.unit || '斤'}`).join('、')
      : '';

    return (
      <div
        key={customer.id}
        className={`px-3.5 py-2.5 border-b border-slate-100 flex items-center gap-2 ${
          hasWarning ? 'bg-amber-50/50' : skipReason ? 'bg-slate-50/40' : 'bg-white'
        }`}
      >
        <div
          className="flex-1 min-w-0 cursor-pointer"
          onClick={() => {
            if (hasWarning) onEditItems(customer);
            else if (defaultItems.length > 0) toggleMobileExpand(customer.id);
          }}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <span className={`font-bold text-[15px] leading-snug truncate ${skipReason ? 'text-slate-500' : 'text-slate-800'}`}>
              {customer.name}
            </span>
            {skipReason && (
              <span className={`shrink-0 text-[10px] font-bold px-1.5 py-0.5 rounded ${
                skipReason === '剩貨暫停'
                  ? 'bg-morandi-amber-bg text-morandi-amber-text border border-[#EADBC8]'
                  : skipReason.includes('公休')
                  ? 'bg-[#F7E8E6] text-[#9A5B52]'
                  : 'bg-[#F2F0E9] text-morandi-pebble'
              }`}>
                {skipReason === '剩貨暫停' ? '剩貨' : skipReason.includes('公休') ? '公休' : '暫停'}
              </span>
            )}
            {hasWarning && (
              <span className="shrink-0 text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-700">
                未設品項
              </span>
            )}
          </div>
          {hasWarning ? (
            <p className="text-xs font-medium text-amber-700 mt-0.5">點此立即設定預設品項</p>
          ) : itemsSummary ? (
            <p className={`text-xs text-slate-500 mt-0.5 ${isExpanded ? 'whitespace-normal break-words' : 'truncate'}`}>
              {itemsSummary}
            </p>
          ) : (
            <p className="text-xs text-slate-400 mt-0.5">沒有品項</p>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {onToggleSkipDate && (!skipReason || skipReason === '剩貨暫停') && (
            skipReason === '剩貨暫停' ? (
              <button
                type="button"
                disabled={skippingCustomerIds.has(customer.id)}
                onClick={(e) => {
                  e.stopPropagation();
                  handleToggleSkip(customer, true);
                }}
                className="h-7 px-2 rounded-lg bg-morandi-green-bg text-morandi-green-text text-[11px] font-bold flex items-center gap-1 whitespace-nowrap disabled:opacity-50"
              >
                <RotateCcw className="w-3 h-3" />
                恢復
              </button>
            ) : (
              <button
                type="button"
                disabled={skippingCustomerIds.has(customer.id)}
                onClick={(e) => {
                  e.stopPropagation();
                  handleToggleSkip(customer, false);
                }}
                className="h-7 px-2 rounded-lg bg-[#FAF9F6] border border-[#E4E0D8] text-morandi-amber-text active:bg-morandi-amber-bg text-[11px] font-bold flex items-center gap-1 whitespace-nowrap disabled:opacity-50"
              >
                <PauseCircle className="w-3 h-3" />
                跳1天
              </button>
            )
          )}

          <button
            type="button"
            disabled={syncingCustomerIds.has(customer.id)}
            onClick={() => handleToggleSwitch(customer.id)}
            className={`relative inline-flex h-5 w-9 items-center rounded-full transition-all ${
              customer.autoOrderEnabled ? 'bg-emerald-500' : 'bg-gray-200'
            } ${syncingCustomerIds.has(customer.id) ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
          >
            <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
              customer.autoOrderEnabled ? 'translate-x-[18px]' : 'translate-x-0.5'
            }`} />
          </button>

          <div className="relative">
            <button
              onClick={() => setActiveDropdownId(activeDropdownId === customer.id ? null : customer.id)}
              className="p-1 text-slate-400 hover:text-slate-600 rounded-lg transition-colors"
            >
              <MoreVertical className="w-4 h-4" />
            </button>

            {activeDropdownId === customer.id && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={(e) => { e.stopPropagation(); setActiveDropdownId(null); }}
                />
                <div className="absolute right-0 top-full mt-1 w-36 bg-white rounded-xl shadow-[0_4px_20px_-4px_rgba(0,0,0,0.12)] border border-slate-100 z-50 overflow-hidden py-1">
                  <button
                    onClick={(e) => { e.stopPropagation(); onEditItems(customer); setActiveDropdownId(null); }}
                    className="w-full text-left px-3.5 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50 flex items-center gap-2 transition-colors"
                  >
                    <Edit2 className="w-4 h-4 text-blue-500" /> 修改品項
                  </button>
                  <button
                    onClick={(e) => { e.stopPropagation(); onSetHoliday(customer.id); setActiveDropdownId(null); }}
                    className="w-full text-left px-3.5 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50 flex items-center gap-2 transition-colors"
                  >
                    <CalendarDays className="w-4 h-4 text-orange-500" /> 設定公休
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 bg-black/50 flex justify-center items-end sm:items-center p-0 sm:p-4 z-[100]"
    >
      <motion.div 
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 20 }}
        className="bg-white w-full h-[100dvh] sm:h-[85vh] sm:max-w-5xl rounded-none sm:rounded-3xl flex flex-col overflow-hidden shadow-2xl"
      >
        {/* Sticky Header */}
        <div className="px-3.5 py-2.5 sm:p-6 border-b flex flex-col sticky top-0 bg-white z-10 gap-2 sm:gap-4">
          <div className="flex justify-between items-center gap-2">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <div className="hidden sm:flex w-10 h-10 rounded-xl bg-gradient-to-br from-morandi-blue to-indigo-500 items-center justify-center text-white shadow-sm">
                <Bot className="w-6 h-6" />
              </div>
              <div className="flex items-center gap-1.5 sm:block min-w-0">
                <h2 className="text-lg sm:text-xl font-bold text-slate-800 whitespace-nowrap">自動建單預覽</h2>
                <button
                  type="button"
                  onClick={() => setShowMobileTip(prev => !prev)}
                  className={`sm:hidden p-1 rounded-full transition-colors ${showMobileTip ? 'bg-amber-100 text-amber-700' : 'text-slate-400 hover:text-slate-600'}`}
                  title="查看排程說明"
                >
                  <Info className="w-4 h-4" />
                </button>
                <p className="hidden sm:block text-xs text-slate-500 font-medium mt-0.5">預測系統執行結果</p>
              </div>
            </div>
            
            {/* Mobile Compact Controls */}
            <div className="flex sm:hidden items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setShowMobileSearch(prev => {
                    if (prev && searchQuery) setSearchQuery('');
                    return !prev;
                  });
                }}
                className={`p-2 rounded-xl transition-colors ${showMobileSearch || searchQuery ? 'bg-slate-700 text-white' : 'bg-slate-50 text-slate-500 hover:bg-slate-100'}`}
                title="搜尋客戶"
              >
                <Search className="w-4 h-4" />
              </button>
              <button onClick={onClose} className="p-2 bg-slate-50 rounded-xl hover:bg-slate-100 text-slate-500 transition-colors">
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Mobile Expandable Tip */}
          {showMobileTip && (
            <div className="sm:hidden bg-amber-50/90 border border-amber-200/90 rounded-xl px-3 py-2 text-xs text-amber-900 flex items-start gap-2">
              <span className="text-sm leading-tight">💡</span>
              <span className="leading-relaxed">
                <strong>工作小抄連動支援：</strong>因工廠週一公休，系統已設定<strong>每週六自動建單排程將連同「週一訂單」一併生成</strong>，確保週日凌晨工作小抄不漏產！
              </span>
            </div>
          )}

          {/* Mobile Expandable Search */}
          {(showMobileSearch || searchQuery) && (
            <div className="sm:hidden relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                <Search className="h-4 w-4 text-slate-400" />
              </div>
              <input
                type="text"
                autoFocus
                placeholder="搜尋客戶名稱..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-8 py-2 bg-slate-100 border-transparent rounded-xl text-sm focus:bg-white focus:border-morandi-blue focus:ring-2 focus:ring-morandi-blue/20 transition-all outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute inset-y-0 right-0 pr-2.5 flex items-center text-slate-400"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          )}
          
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 sm:gap-4">
            <div className="hidden sm:block relative flex-1">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                <Search className="h-4 w-4 text-slate-400" />
              </div>
              <input
                type="text"
                placeholder="搜尋客戶名稱..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-2 bg-slate-100 border-transparent rounded-xl text-sm focus:bg-white focus:border-morandi-blue focus:ring-2 focus:ring-morandi-blue/20 transition-all outline-none"
              />
            </div>
            {/* Date Controls */}
            <div className="flex-1 sm:flex-none flex items-center justify-between bg-slate-50 rounded-xl p-0.5 sm:p-1 border border-slate-100">
              <button onClick={handlePrevDay} className="p-1.5 sm:p-2 hover:bg-white rounded-lg transition-colors text-slate-600"><ChevronLeft className="w-5 h-5" /></button>
              <div className="px-2 sm:px-4 font-bold text-sm text-slate-700 sm:min-w-[120px] text-center flex items-baseline justify-center gap-1 whitespace-nowrap">
                {formatDateStr(previewDate)} 
                <span className="text-xs font-bold text-slate-400">
                  {getRelativeDayLabel(previewDate)}
                </span>
              </div>
              <button onClick={handleNextDay} className="p-1.5 sm:p-2 hover:bg-white rounded-lg transition-colors text-slate-600"><ChevronRight className="w-5 h-5" /></button>
            </div>
            {/* Close Button on Desktop */}
            <button onClick={onClose} className="hidden sm:block p-2.5 bg-slate-50 rounded-xl hover:bg-slate-100 text-slate-500 transition-colors">
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Mobile Zone Switcher Tabs */}
          <div className="grid sm:hidden grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setMobileZoneTab('green')}
              className={`py-1.5 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                mobileZoneTab === 'green' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-500'
              }`}
            >
              <span>預計建單</span>
              <span className={`px-1.5 py-0.5 rounded-full text-[10px] leading-none font-black ${
                mobileZoneTab === 'green' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-500'
              }`}>
                {filteredGreenZone.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setMobileZoneTab('gray')}
              className={`py-1.5 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                mobileZoneTab === 'gray' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500'
              }`}
            >
              <span>暫停/公休</span>
              <span className={`px-1.5 py-0.5 rounded-full text-[10px] leading-none font-black ${
                mobileZoneTab === 'gray' ? 'bg-slate-200 text-slate-700' : 'bg-slate-200/80 text-slate-500'
              }`}>
                {filteredGrayZone.length}
              </span>
            </button>
          </div>

          <div className="hidden sm:flex bg-amber-50/80 border border-amber-200/90 rounded-xl px-3 py-2 text-xs text-amber-900 items-center gap-2">
            <span className="text-sm">💡</span>
            <span>
              <strong>工作小抄連動支援：</strong>因工廠週一公休，系統已設定<strong>每週六自動建單排程將連同「週一訂單」一併生成</strong>，確保週日凌晨工作小抄不漏產！
            </span>
          </div>
        </div>

        {/* Scrollable Body with Gesture wrapper */}
        <div className="relative overflow-hidden flex-1 bg-white sm:bg-slate-50/50">
          <AnimatePresence initial={false} custom={direction} mode="wait">
            <motion.div
              key={previewDate.toISOString()}
              custom={direction}
              variants={slideVariants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ type: "spring", stiffness: 300, damping: 30 }}
              drag="x"
              dragConstraints={{ left: 0, right: 0 }}
              dragElastic={0.2}
              onDragEnd={(_, { offset }) => {
                const swipeThreshold = 50;
                if (offset.x < -swipeThreshold) {
                  handleNextDay();
                } else if (offset.x > swipeThreshold) {
                  handlePrevDay();
                }
              }}
              className="absolute w-full h-full overflow-y-auto p-0 sm:p-6 pb-20 sm:pb-6 space-y-2 sm:space-y-8"
            >
              
              {/* Mobile Compact List View */}
              <div className="sm:hidden pb-20">
                {mobileZoneTab === 'green' ? (
                  filteredGreenZone.length > 0 ? (
                    <div className="divide-y divide-slate-100">
                      {filteredGreenZone.map(customer => renderMobileRow(customer))}
                    </div>
                  ) : (
                    <div className="text-center py-10 px-4 text-emerald-600/70 font-medium text-sm">
                      {searchQuery ? `找不到包含 "${searchQuery}" 的目標` : '🎉 目標日沒有預設訂單需要產生'}
                    </div>
                  )
                ) : (
                  filteredGrayZone.length > 0 ? (
                    <div className="divide-y divide-slate-100">
                      {filteredGrayZone.map(customer => renderMobileRow(customer, customer.skipReason))}
                    </div>
                  ) : (
                    <div className="text-center py-10 px-4 text-slate-400 font-medium text-sm">
                      {searchQuery ? `找不到包含 "${searchQuery}" 的目標` : '🚀 所有開啟自動建單的客戶皆正常出貨'}
                    </div>
                  )
                )}
              </div>

              {/* Desktop Green Zone (unchanged 3-col cards) */}
              <div className="hidden sm:block bg-emerald-50/50 p-6 rounded-2xl border border-emerald-100">
                <h3 className="text-emerald-700 font-bold mb-4 flex items-center gap-2">
                  <span className="text-xl">✅</span> 預計將自動建單 ({filteredGreenZone.length})
                </h3>
                {filteredGreenZone.length > 0 ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {filteredGreenZone.map(customer => renderCard(customer))}
                  </div>
                ) : (
                  <div className="text-center py-8 text-emerald-600/70 font-medium rounded-xl">
                    {searchQuery ? `找不到包含 "${searchQuery}" 的目標` : '🎉 目標日沒有預設訂單需要產生'}
                  </div>
                )}
              </div>

              {/* Desktop Gray Zone (unchanged 3-col cards) */}
              <div className="hidden sm:block bg-slate-50 p-6 rounded-2xl border border-slate-200">
                <h3 className="text-slate-500 font-bold mb-4 flex items-center gap-2">
                  <span className="text-xl">⏸️</span> 已暫停或目標日公休 ({filteredGrayZone.length})
                </h3>
                {filteredGrayZone.length > 0 ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {filteredGrayZone.map(customer => renderCard(customer, customer.skipReason))}
                  </div>
                ) : (
                  <div className="text-center py-8 text-slate-400 font-medium">
                    {searchQuery ? `找不到包含 "${searchQuery}" 的目標` : '🚀 所有開啟自動建單的客戶皆正常出貨'}
                  </div>
                )}
              </div>

            </motion.div>
          </AnimatePresence>
        </div>

        {/* 內建復原提示列（暫停一天 / 恢復建單） */}
        <AnimatePresence>
          {undoBanner && (
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 20 }}
              className="fixed sm:absolute bottom-4 left-3 right-3 sm:left-auto sm:right-6 sm:w-auto sm:min-w-[300px] z-[120] bg-morandi-charcoal text-white px-4 py-3 rounded-2xl shadow-xl flex items-center justify-between gap-3"
            >
              <span className="text-xs sm:text-sm font-bold truncate">
                {undoBanner.action === 'skip'
                  ? `已暫停「${undoBanner.customerName}」${undoBanner.shortDate} 建單`
                  : `已恢復「${undoBanner.customerName}」${undoBanner.shortDate} 建單`}
              </span>
              <button
                type="button"
                onClick={handleUndoSkip}
                className="px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-extrabold text-[#F9F1E6] whitespace-nowrap shrink-0 transition-colors cursor-pointer"
              >
                復原
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </motion.div>
  );
};
