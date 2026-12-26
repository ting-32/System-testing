import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import {
  X,
  ChevronDown,
  Plus,
  Trash2,
  Info,
  Settings,
  Store,
  Truck,
  Package,
  Tag,
  CalendarDays,
  SlidersHorizontal,
  Bell,
  Clock
} from 'lucide-react';
import { Customer, Product } from '../../types';
import { WEEKDAYS, DELIVERY_METHODS, ORDERING_HABITS, UNITS, isWalkInCustomer } from '../../constants';
import { buttonTap } from '../animations';
import { ProductPicker } from '../ProductPicker';
import { HolidayCalendar } from '../HolidayCalendar';
import { MorandiSelect } from '../ui/MorandiSelect';
import { MorandiTimePicker } from '../ui/MorandiTimePicker';
import { getUpcomingHolidays, isDateInOffDays } from '../../utils';

interface CustomerFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (formData: any) => void;
  initialData?: any;
  products: Product[];
  isSaving: boolean;
  editMode?: 'full' | 'itemsOnly' | 'holidayOnly';
  availableTrips?: string[];
}

type MobileTab = 'basic' | 'items' | 'advanced';

const INPUT_CLASS =
  'w-full h-12 lg:h-11 px-3.5 bg-[#FAF9F6] border border-[#E4E0D8] rounded-xl text-sm font-semibold text-morandi-charcoal placeholder:text-[#AEAAA2] outline-none focus:bg-white focus:border-morandi-blue focus:ring-2 focus:ring-morandi-blue/15 transition-all';

const LABEL_CLASS = 'block text-xs font-semibold text-morandi-pebble mb-1.5';

const CARD_CLASS = 'bg-white rounded-2xl border border-black/[0.06] shadow-[0_2px_12px_-2px_rgba(62,60,58,0.05)]';

export const CustomerFormModal: React.FC<CustomerFormModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  initialData,
  products,
  isSaving,
  editMode = 'full',
  availableTrips = []
}) => {
  const [customerForm, setCustomerForm] = useState<Partial<Customer>>(initialData || {});
  const [holidayEditorId, setHolidayEditorId] = useState<string | null>(null);
  const [tempPriceProdId, setTempPriceProdId] = useState('');
  const [tempPriceValue, setTempPriceValue] = useState('');
  const [tempPriceUnit, setTempPriceUnit] = useState('斤');
  const [pickerConfig, setPickerConfig] = useState<{
    isOpen: boolean;
    currentProductId?: string;
    onSelect: (id: string) => void;
  }>({ isOpen: false, onSelect: () => {} });
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [expandedItemIdxs, setExpandedItemIdxs] = useState<number[]>([]);
  const [isDefaultItemsOpen, setIsDefaultItemsOpen] = useState(true);
  const [mobileTab, setMobileTab] = useState<MobileTab>('basic');

  const handlePaymentTermChange = (term: string) => {
    if (isWalkInCustomer(term)) {
      setCustomerForm(prev => ({
        ...prev,
        paymentTerm: term,
        deliveryTime: '',
        defaultItems: (prev.defaultItems || []).map(item => ({ ...item, deliveryTime: '' }))
      }));
      setIsDefaultItemsOpen(false);
    } else {
      setCustomerForm(prev => ({
        ...prev,
        paymentTerm: term,
        deliveryTime: prev.deliveryTime || '08:00'
      }));
      setIsDefaultItemsOpen(true);
    }
  };

  const handleAddPrice = () => {
    if (!tempPriceProdId || !tempPriceValue) return;
    const newPriceList = [...(customerForm.priceList || [])];
    const existingIdx = newPriceList.findIndex(x => x.productId === tempPriceProdId);
    if (existingIdx >= 0) {
      newPriceList[existingIdx] = {
        ...newPriceList[existingIdx],
        price: Number(tempPriceValue),
        unit: tempPriceUnit
      };
    } else {
      newPriceList.push({
        productId: tempPriceProdId,
        price: Number(tempPriceValue),
        unit: tempPriceUnit
      });
    }
    setCustomerForm({ ...customerForm, priceList: newPriceList });
    setTempPriceProdId('');
    setTempPriceValue('');
    setTempPriceUnit('斤');
  };

  const handleSubmit = () => {
    onSubmit(customerForm);
  };

  useEffect(() => {
    if (isOpen) {
      const initial = initialData || {
        name: '',
        phone: '',
        address: '',
        coordinates: '',
        deliveryTime: '08:00',
        defaultItems: [],
        offDays: [],
        holidayDates: [],
        priceList: [],
        deliveryMethod: '',
        paymentTerm: 'regular',
        autoOrderEnabled: false,
        isWatchlist: false,
        isPaused: false,
        isArchived: false
      };
      setCustomerForm(initial);
      setIsDefaultItemsOpen(!isWalkInCustomer(initial.paymentTerm));
      setTempPriceProdId('');
      setTempPriceValue('');
      setTempPriceUnit('斤');
      setHolidayEditorId(null);
      setExpandedItemIdxs([]);
      setShowAdvanced(editMode === 'holidayOnly');
      setMobileTab(editMode === 'itemsOnly' ? 'items' : editMode === 'holidayOnly' ? 'advanced' : 'basic');
    }
  }, [isOpen, initialData, editMode]);

  if (!isOpen) return null;

  const isCompactModal = editMode === 'itemsOnly' || editMode === 'holidayOnly';
  const isWalkIn = isWalkInCustomer(customerForm.paymentTerm);
  const defaultItemsCount = (customerForm.defaultItems || []).length;
  const priceListCount = (customerForm.priceList || []).length;
  const offDaysCount = (customerForm.offDays || []).length;
  const holidayDatesCount = (customerForm.holidayDates || []).length;

  const modalTitle =
    editMode === 'itemsOnly'
      ? '修改預設品項'
      : editMode === 'holidayOnly'
      ? '設定公休'
      : '店家詳細資料';

  const advancedSummary = [
    customerForm.autoOrderEnabled ? '自動建單已開' : '未開自動建單',
    offDaysCount > 0 ? `固定公休 ${offDaysCount} 天` : '',
    holidayDatesCount > 0 ? `特定公休 ${holidayDatesCount} 日` : '',
    customerForm.isPaused ? '暫停供貨' : '',
    customerForm.isArchived ? '已封存' : ''
  ]
    .filter(Boolean)
    .join(' · ');

  const tabVisibility = (tab: MobileTab) =>
    editMode !== 'full' ? 'block' : mobileTab === tab ? 'block' : 'hidden lg:block';

  return (
    <div
      className={`fixed inset-0 z-[110] flex ${
        isCompactModal
          ? 'bg-morandi-charcoal/40 backdrop-blur-sm items-center justify-center p-3 sm:p-4'
          : 'bg-morandi-oatmeal flex-col'
      }`}
    >
      <motion.div
        initial={{ opacity: 0, y: isCompactModal ? 20 : '100%' }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: isCompactModal ? 20 : '100%' }}
        transition={{ type: 'spring', damping: 28, stiffness: 320 }}
        className={`flex flex-col ${
          isCompactModal
            ? 'bg-morandi-oatmeal w-full max-w-2xl rounded-[28px] overflow-hidden shadow-xl max-h-[90vh]'
            : 'h-full w-full'
        }`}
      >
        {/* 頂部標題列：桌機版與內容區同寬置中；手機版簡潔固定 */}
        <header className="bg-white/95 backdrop-blur-sm border-b border-black/[0.06] sticky top-0 z-20 shrink-0">
          <div
            className={`${
              isCompactModal ? 'px-5' : 'max-w-5xl mx-auto px-4 sm:px-6'
            } h-16 flex items-center justify-between gap-3`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <motion.button
                whileTap={buttonTap}
                type="button"
                onClick={onClose}
                aria-label="關閉"
                className="w-10 h-10 rounded-xl bg-[#F4F2EC] hover:bg-[#EAE7DF] flex items-center justify-center text-morandi-charcoal shrink-0 transition-colors"
              >
                <X className="w-5 h-5" />
              </motion.button>
              <div className="min-w-0">
                <h2 className="text-base lg:text-lg font-extrabold text-morandi-charcoal tracking-tight truncate">
                  {modalTitle}
                </h2>
                {editMode === 'full' && customerForm.name?.trim() && (
                  <p className="text-[11px] font-medium text-morandi-pebble truncate leading-tight">
                    {customerForm.name}
                  </p>
                )}
              </div>
            </div>

            <motion.button
              whileTap={buttonTap}
              type="button"
              onClick={handleSubmit}
              disabled={isSaving}
              className="shrink-0 h-10 px-4 lg:px-5 rounded-xl bg-morandi-blue hover:bg-[#4B6070] text-white text-sm font-bold shadow-sm transition-colors disabled:opacity-50"
            >
              {isSaving ? '儲存中...' : '儲存'}
            </motion.button>
          </div>

          {/* 手機版限定分段標籤（<lg 顯示，桌機版隱藏） */}
          {editMode === 'full' && (
            <div className="lg:hidden px-4 pb-3">
              <div className="grid grid-cols-3 gap-1 p-1 bg-[#F2F0E9] rounded-xl">
                {(
                  [
                    { id: 'basic', label: '基本配送' },
                    {
                      id: 'items',
                      label:
                        defaultItemsCount + priceListCount > 0
                          ? `品項價目 (${defaultItemsCount}/${priceListCount})`
                          : '品項價目'
                    },
                    {
                      id: 'advanced',
                      label: offDaysCount + holidayDatesCount > 0 ? `公休進階 (${offDaysCount + holidayDatesCount})` : '公休進階'
                    }
                  ] as const
                ).map(tab => {
                  const active = mobileTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setMobileTab(tab.id)}
                      className={`h-9 px-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-all ${
                        active
                          ? 'bg-white text-morandi-charcoal shadow-sm'
                          : 'text-morandi-pebble hover:text-morandi-charcoal'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </header>

        {/* 主內容區 */}
        <div className="flex-1 overflow-y-auto">
          <div
            className={`${
              isCompactModal ? 'p-4 sm:p-5' : 'max-w-5xl mx-auto px-4 py-4 sm:px-6 sm:py-6'
            } pb-24 lg:pb-10`}
          >
            <div
              className={`grid grid-cols-1 ${
                editMode === 'full' ? 'lg:grid-cols-12 gap-4 lg:gap-5 items-start' : 'gap-4'
              }`}
            >
              {/* 左欄 (桌機 5/12)：基本資訊 + 配送與習慣 + 重點標記 */}
              {editMode === 'full' && (
                <div className={`lg:col-span-5 space-y-4 lg:space-y-5 ${tabVisibility('basic')}`}>
                  {/* 卡片 1：基本資訊 */}
                  <section className={`${CARD_CLASS} p-4 sm:p-5 space-y-4`}>
                    <div className="flex items-center gap-2 pb-3 border-b border-[#F2F0E9]">
                      <div className="w-7 h-7 rounded-lg bg-[#EEF2F5] flex items-center justify-center text-morandi-blue">
                        <Store className="w-4 h-4" />
                      </div>
                      <h3 className="text-sm font-bold text-morandi-charcoal">基本資訊</h3>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <label className={LABEL_CLASS}>店名</label>
                        <input
                          type="text"
                          className={INPUT_CLASS}
                          placeholder="輸入店家名稱"
                          value={customerForm.name || ''}
                          onChange={(e) => setCustomerForm({ ...customerForm, name: e.target.value })}
                        />
                      </div>
                      <div>
                        <label className={LABEL_CLASS}>電話</label>
                        <input
                          type="tel"
                          className={`${INPUT_CLASS} tabular-nums`}
                          placeholder="聯絡電話"
                          value={customerForm.phone || ''}
                          onChange={(e) => setCustomerForm({ ...customerForm, phone: e.target.value })}
                        />
                      </div>
                    </div>

                    <div>
                      <label className={LABEL_CLASS}>配送地址</label>
                      <input
                        type="text"
                        className={INPUT_CLASS}
                        placeholder="請輸入完整地址"
                        value={customerForm.address || ''}
                        onChange={(e) => setCustomerForm({ ...customerForm, address: e.target.value })}
                      />
                    </div>
                  </section>

                  {/* 卡片 2：配送與習慣 */}
                  <section className={`${CARD_CLASS} p-4 sm:p-5 space-y-4`}>
                    <div className="flex items-center gap-2 pb-3 border-b border-[#F2F0E9]">
                      <div className="w-7 h-7 rounded-lg bg-morandi-green-bg flex items-center justify-center text-morandi-green-text">
                        <Truck className="w-4 h-4" />
                      </div>
                      <h3 className="text-sm font-bold text-morandi-charcoal">配送與習慣</h3>
                    </div>

                    <div className="space-y-4">
                      {/* 配送方式：4 項直接攤開 2×2 按鈕 */}
                      <div>
                        <label className={LABEL_CLASS}>配送方式</label>
                        <div className="grid grid-cols-2 gap-2">
                          {DELIVERY_METHODS.map((method) => {
                            const active = (customerForm.deliveryMethod || '') === method;
                            return (
                              <button
                                key={method}
                                type="button"
                                onClick={() =>
                                  setCustomerForm({
                                    ...customerForm,
                                    deliveryMethod: active ? '' : method
                                  })
                                }
                                className={`h-11 px-3 rounded-xl border text-sm font-semibold transition-all ${
                                  active
                                    ? 'bg-[#EEF2F5] border-morandi-blue text-morandi-blue font-bold ring-1 ring-morandi-blue/25'
                                    : 'bg-[#FAF9F6] border-[#E4E0D8] text-morandi-charcoal hover:bg-[#F2F0E9]'
                                }`}
                              >
                                {method}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* 預定習慣：3 項分段按鈕 + 色點 */}
                      <div>
                        <label className={LABEL_CLASS}>預定習慣</label>
                        <div className="grid grid-cols-3 gap-1.5">
                          {ORDERING_HABITS.map((habit) => {
                            const currentTerm = customerForm.paymentTerm || 'regular';
                            const active =
                              currentTerm === habit.value ||
                              (habit.value === 'regular' && currentTerm === 'daily') ||
                              (habit.value === 'occasional' && currentTerm === 'weekly');
                            const shortLabel =
                              habit.value === 'regular'
                                ? '固定預訂'
                                : habit.value === 'occasional'
                                ? '非每日預訂'
                                : '散客';
                            const dotClass =
                              habit.value === 'regular'
                                ? 'bg-morandi-green-text'
                                : habit.value === 'occasional'
                                ? 'bg-morandi-amber-text'
                                : 'bg-morandi-pebble';
                            const activeClass =
                              habit.value === 'regular'
                                ? 'bg-morandi-green-bg border-morandi-green-text/60 text-morandi-green-text ring-1 ring-morandi-green-text/25'
                                : habit.value === 'occasional'
                                ? 'bg-morandi-amber-bg border-morandi-amber-text/60 text-morandi-amber-text ring-1 ring-morandi-amber-text/25'
                                : 'bg-[#ECEAE4] border-morandi-pebble/60 text-morandi-charcoal ring-1 ring-morandi-pebble/25';

                            return (
                              <button
                                key={habit.value}
                                type="button"
                                onClick={() => handlePaymentTermChange(habit.value)}
                                className={`h-11 px-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-all whitespace-nowrap ${
                                  active
                                    ? activeClass
                                    : 'bg-[#FAF9F6] border-[#E4E0D8] text-morandi-pebble hover:bg-[#F2F0E9] hover:text-morandi-charcoal'
                                }`}
                              >
                                <span className={`w-2 h-2 rounded-full shrink-0 ${dotClass}`} />
                                <span>{shortLabel}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* 配送時間 + 預設趟數：客製莫蘭迪選擇器 */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        {!isWalkIn && (
                          <div>
                            <label className={LABEL_CLASS}>配送時間</label>
                            <MorandiTimePicker
                              value={customerForm.deliveryTime || '08:00'}
                              onChange={(nextTime) =>
                                setCustomerForm({ ...customerForm, deliveryTime: nextTime })
                              }
                              sheetTitle="選擇配送時間"
                            />
                          </div>
                        )}

                        <div className={isWalkIn ? 'sm:col-span-2' : ''}>
                          <label className={LABEL_CLASS}>預設趟數</label>
                          <MorandiSelect
                            value={customerForm.defaultTrip || ''}
                            onChange={(val) =>
                              setCustomerForm((prev) => ({ ...prev, defaultTrip: val }))
                            }
                            placeholder="選擇預設趟數..."
                            sheetTitle="選擇預設趟數"
                            options={[
                              { value: '', label: '未指定' },
                              ...availableTrips
                                .filter((t) => t !== '未分配')
                                .map((trip) => ({ value: trip, label: trip }))
                            ]}
                          />
                        </div>
                      </div>
                    </div>
                  </section>

                  {/* 卡片 3：重點提醒（易漏盯哨） */}
                  <section
                    className={`rounded-2xl border p-4 transition-colors ${
                      customerForm.isWatchlist
                        ? 'bg-morandi-amber-bg border-[#DFC9A8]'
                        : 'bg-white border-black/[0.06] shadow-[0_2px_12px_-2px_rgba(62,60,58,0.05)]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <div
                          className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                            customerForm.isWatchlist
                              ? 'bg-[#EBD9BE] text-morandi-amber-text'
                              : 'bg-[#F4F2EC] text-morandi-pebble'
                          }`}
                        >
                          <Bell className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-morandi-charcoal leading-snug">
                            設為「易漏盯哨」重點店家
                          </div>
                          <p className="text-xs text-morandi-pebble mt-1 leading-relaxed">
                            開啟後，每日出車簡報會將此店家置頂提醒，避免忘記配送或漏打單。
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={Boolean(customerForm.isWatchlist)}
                        aria-label="切換易漏盯哨"
                        onClick={() => setCustomerForm({ ...customerForm, isWatchlist: !customerForm.isWatchlist })}
                        className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors mt-0.5 ${
                          customerForm.isWatchlist ? 'bg-morandi-amber-text' : 'bg-[#DDD9D0]'
                        }`}
                      >
                        <span
                          className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform ${
                            customerForm.isWatchlist ? 'translate-x-6' : 'translate-x-1'
                          }`}
                        />
                      </button>
                    </div>
                  </section>
                </div>
              )}

              {/* 右欄 (桌機 7/12)：常用預設品項 + 專屬價目表 */}
              {(editMode === 'full' || editMode === 'itemsOnly') && (
                <div
                  className={`${
                    editMode === 'full' ? 'lg:col-span-7' : ''
                  } space-y-4 lg:space-y-5 ${tabVisibility('items')}`}
                >
                  {/* 卡片 4：常用預設品項 */}
                  <section className={`${CARD_CLASS} overflow-hidden`}>
                    <button
                      type="button"
                      onClick={() => setIsDefaultItemsOpen(v => !v)}
                      className="w-full p-4 sm:p-5 flex items-center justify-between gap-3 text-left hover:bg-[#FAF9F6] transition-colors"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-7 h-7 rounded-lg bg-[#EEF2F5] flex items-center justify-center text-morandi-blue shrink-0">
                          <Package className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-sm font-bold text-morandi-charcoal flex items-center gap-2">
                            <span>常用預設品項</span>
                            <span className="text-xs font-semibold text-morandi-pebble tabular-nums">
                              {defaultItemsCount} 項
                            </span>
                          </h3>
                          {isWalkIn && (
                            <p className="text-[11px] text-morandi-pebble mt-0.5 truncate">
                              散客建議依每次叫貨即時填寫，需要時再展開
                            </p>
                          )}
                        </div>
                      </div>
                      <ChevronDown
                        className={`w-4 h-4 text-morandi-pebble shrink-0 transition-transform ${
                          isDefaultItemsOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>

                    {isDefaultItemsOpen && (
                      <div className="px-4 sm:px-5 pb-4 sm:pb-5 pt-3 border-t border-[#F2F0E9] space-y-2.5">
                        {(customerForm.defaultItems || []).length === 0 && (
                          <p className="text-xs text-morandi-pebble text-center py-3">
                            尚未設定預設品項，點下方按鈕新增
                          </p>
                        )}

                        {(customerForm.defaultItems || []).map((item: any, idx: number) => {
                          const prodName = products.find(p => p.id === item.productId)?.name;
                          const isExpanded = expandedItemIdxs.includes(idx) || Boolean(item.deliveryTime);

                          return (
                            <div
                              key={idx}
                              className="rounded-xl bg-[#FAF9F6] border border-[#EAE6DD] p-2.5 space-y-2"
                            >
                              {/* 桌機單列緊湊 / 手機上下雙層不擠壓 */}
                              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPickerConfig({
                                      isOpen: true,
                                      currentProductId: item.productId,
                                      onSelect: (pid) => {
                                        const newItems = [...(customerForm.defaultItems || [])];
                                        const p = products.find(x => x.id === pid);
                                        newItems[idx] = { ...item, productId: pid, unit: p?.unit || '斤' };
                                        setCustomerForm({ ...customerForm, defaultItems: newItems });
                                      }
                                    })
                                  }
                                  className="flex-1 min-w-0 h-11 sm:h-10 px-3 bg-white rounded-lg border border-[#E4E0D8] hover:border-morandi-blue flex items-center justify-between gap-2 text-left transition-colors"
                                >
                                  <span
                                    className={`text-sm font-semibold truncate ${
                                      prodName ? 'text-morandi-charcoal' : 'text-[#AEAAA2]'
                                    }`}
                                  >
                                    {prodName || '選擇品項...'}
                                  </span>
                                  <ChevronDown className="w-4 h-4 text-morandi-pebble shrink-0" />
                                </button>

                                <div className="flex items-center gap-1.5 shrink-0">
                                  <input
                                    type="number"
                                    min="0"
                                    inputMode="decimal"
                                    aria-label="數量"
                                    onKeyDown={(e) => ['e', 'E', '+', '-'].includes(e.key) && e.preventDefault()}
                                    className="w-20 sm:w-16 h-11 sm:h-10 px-2 bg-white rounded-lg text-center text-sm font-bold text-morandi-charcoal tabular-nums outline-none border border-[#E4E0D8] focus:border-morandi-blue"
                                    value={item.quantity === 0 ? '' : item.quantity}
                                    onChange={(e) => {
                                      const newItems = [...(customerForm.defaultItems || [])];
                                      const val = parseFloat(e.target.value);
                                      newItems[idx].quantity = isNaN(val) ? 0 : Math.max(0, val);
                                      setCustomerForm({ ...customerForm, defaultItems: newItems });
                                    }}
                                  />

                                  <MorandiSelect
                                    value={item.unit || '斤'}
                                    ariaLabel="單位"
                                    sheetTitle="選擇單位"
                                    searchable={false}
                                    menuMinWidth={120}
                                    onChange={(val) => {
                                      const newItems = [...(customerForm.defaultItems || [])];
                                      newItems[idx].unit = val;
                                      setCustomerForm({ ...customerForm, defaultItems: newItems });
                                    }}
                                    options={UNITS.map((u) => ({ value: u, label: u }))}
                                    triggerClassName="w-[4.5rem] h-11 sm:h-10 px-2.5 bg-white rounded-lg text-sm font-semibold text-morandi-charcoal outline-none border border-[#E4E0D8] hover:border-morandi-blue transition-colors"
                                  />

                                  <button
                                    type="button"
                                    aria-label="獨立配送時間"
                                    title="獨立配送時間"
                                    onClick={() =>
                                      setExpandedItemIdxs(prev =>
                                        prev.includes(idx) ? prev.filter(i => i !== idx) : [...prev, idx]
                                      )
                                    }
                                    className={`w-10 h-11 sm:h-10 rounded-lg flex items-center justify-center transition-colors ml-auto sm:ml-0 ${
                                      isExpanded
                                        ? 'bg-[#E6ECF0] text-morandi-blue'
                                        : 'bg-white border border-[#E4E0D8] text-morandi-pebble hover:text-morandi-charcoal'
                                    }`}
                                  >
                                    <Settings className="w-4 h-4" />
                                  </button>

                                  <button
                                    type="button"
                                    aria-label="刪除品項"
                                    onClick={() =>
                                      setCustomerForm({
                                        ...customerForm,
                                        defaultItems: customerForm.defaultItems?.filter((_, i) => i !== idx)
                                      })
                                    }
                                    className="w-10 h-11 sm:h-10 rounded-lg bg-[#F7ECEA] hover:bg-[#F1DDD9] text-[#A6635D] flex items-center justify-center transition-colors"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </div>
                              </div>

                              {isExpanded && (
                                <div className="pt-2 border-t border-[#EAE6DD] flex flex-wrap items-center justify-between gap-2 px-1">
                                  <div className="flex items-center gap-2">
                                    <Clock className="w-3.5 h-3.5 text-morandi-blue" />
                                    <label className="text-xs font-semibold text-morandi-pebble">
                                      獨立時間 (選填)
                                    </label>
                                    <MorandiTimePicker
                                      value={item.deliveryTime || ''}
                                      placeholder="未設定"
                                      sheetTitle="獨立配送時間 (選填)"
                                      allowClear
                                      onChange={(val) => {
                                        const newItems = [...(customerForm.defaultItems || [])];
                                        newItems[idx].deliveryTime = val;
                                        setCustomerForm({ ...customerForm, defaultItems: newItems });
                                      }}
                                      triggerClassName="h-9 w-28 px-2.5 text-xs bg-white border border-[#E4E0D8] rounded-lg font-semibold text-morandi-charcoal tabular-nums outline-none hover:border-morandi-blue transition-colors"
                                    />
                                  </div>
                                  {item.deliveryTime && (
                                    <span className="text-[11px] font-semibold text-morandi-blue">
                                      將獨立拆單配送
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}

                        <button
                          type="button"
                          onClick={() =>
                            setCustomerForm({
                              ...customerForm,
                              defaultItems: [
                                ...(customerForm.defaultItems || []),
                                { productId: '', quantity: 10, unit: '斤' }
                              ]
                            })
                          }
                          className="w-full h-11 rounded-xl border border-dashed border-[#D3CFC6] text-morandi-pebble hover:text-morandi-blue hover:border-morandi-blue hover:bg-[#FAF9F6] font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <Plus className="w-4 h-4" />
                          新增預設品項
                        </button>
                      </div>
                    )}
                  </section>

                  {/* 卡片 5：專屬價目表（統一莫蘭迪色，取消刺眼亮黃） */}
                  <section className={`${CARD_CLASS} p-4 sm:p-5 space-y-4`}>
                    <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#F2F0E9]">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <div className="w-7 h-7 rounded-lg bg-morandi-amber-bg flex items-center justify-center text-morandi-amber-text shrink-0 mt-0.5">
                          <Tag className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-sm font-bold text-morandi-charcoal flex items-center gap-2">
                            <span>專屬價目表</span>
                            <span className="text-xs font-semibold text-morandi-pebble tabular-nums">
                              {priceListCount} 項
                            </span>
                          </h3>
                          <p className="text-[11px] text-morandi-pebble mt-0.5 leading-relaxed flex items-center gap-1">
                            <Info className="w-3 h-3 shrink-0" />
                            <span>修改價格僅套用於新訂單，不影響歷史帳單</span>
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* 新增專屬價格列 */}
                    <div className="flex flex-col sm:flex-row sm:items-center gap-2 p-2.5 rounded-xl bg-[#FAF9F6] border border-[#EAE6DD]">
                      <button
                        type="button"
                        onClick={() =>
                          setPickerConfig({
                            isOpen: true,
                            currentProductId: tempPriceProdId,
                            onSelect: (pid) => {
                              setTempPriceProdId(pid);
                              const p = products.find(x => x.id === pid);
                              if (p?.unit) setTempPriceUnit(p.unit);
                            }
                          })
                        }
                        className="flex-1 min-w-0 h-11 sm:h-10 px-3 bg-white rounded-lg border border-[#E4E0D8] hover:border-morandi-blue flex items-center justify-between gap-2 text-left transition-colors"
                      >
                        <span
                          className={`text-sm font-semibold truncate ${
                            tempPriceProdId ? 'text-morandi-charcoal' : 'text-[#AEAAA2]'
                          }`}
                        >
                          {products.find(p => p.id === tempPriceProdId)?.name || '選擇品項...'}
                        </span>
                        <ChevronDown className="w-4 h-4 text-morandi-pebble shrink-0" />
                      </button>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <input
                          type="number"
                          min="0"
                          inputMode="decimal"
                          placeholder="單價"
                          onKeyDown={(e) => ['e', 'E', '+', '-'].includes(e.key) && e.preventDefault()}
                          className="w-24 sm:w-20 h-11 sm:h-10 px-2.5 bg-white rounded-lg text-center text-sm font-bold text-morandi-charcoal tabular-nums outline-none border border-[#E4E0D8] focus:border-morandi-blue"
                          value={tempPriceValue}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (val === '' || (!isNaN(Number(val)) && Number(val) >= 0)) {
                              setTempPriceValue(val);
                            }
                          }}
                        />

                        <MorandiSelect
                          value={tempPriceUnit}
                          ariaLabel="計價單位"
                          sheetTitle="選擇計價單位"
                          searchable={false}
                          menuMinWidth={120}
                          onChange={setTempPriceUnit}
                          options={UNITS.map((u) => ({ value: u, label: u }))}
                          triggerClassName="w-[4.5rem] h-11 sm:h-10 px-2.5 bg-white rounded-lg text-sm font-semibold text-morandi-charcoal outline-none border border-[#E4E0D8] hover:border-morandi-blue transition-colors"
                        />

                        <button
                          type="button"
                          onClick={handleAddPrice}
                          disabled={!tempPriceProdId || !tempPriceValue}
                          aria-label="加入專屬價目"
                          className="h-11 sm:h-10 px-3.5 rounded-lg bg-morandi-green-text hover:bg-[#3D5247] text-white font-bold text-xs flex items-center justify-center gap-1 transition-colors disabled:opacity-40 ml-auto sm:ml-0"
                        >
                          <Plus className="w-4 h-4" />
                          <span className="sm:hidden">加入</span>
                        </button>
                      </div>
                    </div>

                    {/* 價目清單 */}
                    {(customerForm.priceList || []).length === 0 ? (
                      <p className="text-xs text-morandi-pebble text-center py-3">
                        尚未設定專屬價格，預設將套用商品標準單價
                      </p>
                    ) : (
                      <div className="divide-y divide-[#F2F0E9] border border-[#EAE6DD] rounded-xl overflow-hidden">
                        {(customerForm.priceList || []).map((pl, idx) => {
                          const p = products.find(prod => prod.id === pl.productId);
                          return (
                            <div
                              key={idx}
                              className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-white hover:bg-[#FAF9F6] transition-colors"
                            >
                              <span className="text-sm font-semibold text-morandi-charcoal truncate min-w-0">
                                {p?.name || pl.productId}
                              </span>
                              <div className="flex items-center gap-2 shrink-0">
                                <div className="inline-flex items-center bg-[#FAF9F6] border border-[#E4E0D8] rounded-lg px-2.5 h-9 focus-within:border-morandi-blue focus-within:bg-white transition-colors">
                                  <span className="text-xs font-bold text-morandi-amber-text mr-1">$</span>
                                  <input
                                    type="number"
                                    min="0"
                                    inputMode="decimal"
                                    aria-label={`${p?.name || pl.productId}專屬單價`}
                                    className="w-14 bg-transparent text-sm font-bold text-morandi-charcoal tabular-nums text-right outline-none"
                                    value={pl.price}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      if (val === '' || (!isNaN(Number(val)) && Number(val) >= 0)) {
                                        const newPriceList = [...(customerForm.priceList || [])];
                                        newPriceList[idx].price = Number(val);
                                        setCustomerForm({ ...customerForm, priceList: newPriceList });
                                      }
                                    }}
                                  />
                                  <span className="text-xs text-morandi-pebble font-medium ml-1.5 whitespace-nowrap">
                                    / {pl.unit || '斤'}
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  aria-label="移除專屬價格"
                                  onClick={() =>
                                    setCustomerForm({
                                      ...customerForm,
                                      priceList: customerForm.priceList?.filter((_, i) => i !== idx)
                                    })
                                  }
                                  className="w-8 h-8 rounded-lg flex items-center justify-center text-[#C4BFB6] hover:text-[#A6635D] hover:bg-[#F7ECEA] transition-colors"
                                >
                                  <X className="w-4 h-4" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </section>
                </div>
              )}

              {/* 底部整欄 (桌機 12/12)：進階設定與公休（手機切到「公休進階」時直接展開） */}
              {(editMode === 'full' || editMode === 'holidayOnly') && (
                <div className={`${editMode === 'full' ? 'lg:col-span-12' : ''} ${tabVisibility('advanced')}`}>
                  <section className={`${CARD_CLASS} overflow-hidden`}>
                    {editMode === 'full' && (
                      <button
                        type="button"
                        onClick={() => setShowAdvanced(v => !v)}
                        className="hidden lg:flex w-full px-5 py-4 items-center justify-between gap-3 text-left hover:bg-[#FAF9F6] transition-colors"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-7 h-7 rounded-lg bg-[#F4F2EC] flex items-center justify-center text-morandi-pebble shrink-0">
                            <SlidersHorizontal className="w-4 h-4" />
                          </div>
                          <span className="text-sm font-bold text-morandi-charcoal whitespace-nowrap">
                            進階設定與公休
                          </span>
                          <span className="text-xs text-morandi-pebble truncate">
                            {advancedSummary}
                          </span>
                        </div>
                        <ChevronDown
                          className={`w-4 h-4 text-morandi-pebble shrink-0 transition-transform ${
                            showAdvanced ? 'rotate-180' : ''
                          }`}
                        />
                      </button>
                    )}

                    {/* 手機版直接顯示，桌機版依 showAdvanced 控制（holidayOnly 永遠顯示） */}
                    <div
                      className={`${
                        editMode === 'holidayOnly'
                          ? 'block'
                          : showAdvanced
                          ? 'block lg:border-t lg:border-[#F2F0E9]'
                          : 'block lg:hidden'
                      } p-4 sm:p-5`}
                    >
                      <div
                        className={`grid grid-cols-1 ${
                          editMode === 'full' ? 'lg:grid-cols-2 gap-5 lg:gap-6' : 'gap-5'
                        }`}
                      >
                        {/* 左側：座標與狀態開關 */}
                        {editMode === 'full' && (
                          <div className="space-y-3.5">
                            <div>
                              <label className={LABEL_CLASS}>地圖座標（選填）</label>
                              <input
                                type="text"
                                className={`${INPUT_CLASS} tabular-nums`}
                                placeholder="例如: 25.033964, 121.564468"
                                value={customerForm.coordinates || ''}
                                onChange={(e) => setCustomerForm({ ...customerForm, coordinates: e.target.value })}
                              />
                              <p className="text-[11px] text-morandi-pebble mt-1.5 flex items-center gap-1">
                                <Info className="w-3 h-3 shrink-0" />
                                <span>在 Google 地圖上對地點按右鍵即可複製座標</span>
                              </p>
                            </div>

                            <div className="divide-y divide-[#F2F0E9] border border-[#EAE6DD] rounded-xl overflow-hidden bg-white">
                              {/* 自動建單 */}
                              <div className="p-3.5 flex items-center justify-between gap-3">
                                <div className="min-w-0">
                                  <div className="text-sm font-semibold text-morandi-charcoal">
                                    自動產生預設訂單
                                  </div>
                                  <p className="text-[11px] text-morandi-pebble mt-0.5">
                                    每日半夜自動依預設品項建立當日訂單
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  role="switch"
                                  aria-checked={Boolean(customerForm.autoOrderEnabled)}
                                  onClick={() =>
                                    setCustomerForm({
                                      ...customerForm,
                                      autoOrderEnabled: !customerForm.autoOrderEnabled
                                    })
                                  }
                                  className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
                                    customerForm.autoOrderEnabled ? 'bg-morandi-green-text' : 'bg-[#DDD9D0]'
                                  }`}
                                >
                                  <span
                                    className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform ${
                                      customerForm.autoOrderEnabled ? 'translate-x-6' : 'translate-x-1'
                                    }`}
                                  />
                                </button>
                              </div>

                              {/* 暫停供貨 */}
                              <div
                                className={`p-3.5 flex items-center justify-between gap-3 transition-colors ${
                                  customerForm.isPaused ? 'bg-[#F9EEEC]' : 'bg-white'
                                }`}
                              >
                                <div className="min-w-0">
                                  <div className="text-sm font-semibold text-morandi-charcoal">
                                    暫停供貨（無限期休假）
                                  </div>
                                  <p className="text-[11px] text-morandi-pebble mt-0.5">
                                    開啟後停止自動建單與相關排程
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  role="switch"
                                  aria-checked={Boolean(customerForm.isPaused)}
                                  onClick={() => setCustomerForm({ ...customerForm, isPaused: !customerForm.isPaused })}
                                  className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
                                    customerForm.isPaused ? 'bg-[#A6635D]' : 'bg-[#DDD9D0]'
                                  }`}
                                >
                                  <span
                                    className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform ${
                                      customerForm.isPaused ? 'translate-x-6' : 'translate-x-1'
                                    }`}
                                  />
                                </button>
                              </div>

                              {/* 永久停業 */}
                              <div
                                className={`p-3.5 flex items-center justify-between gap-3 transition-colors ${
                                  customerForm.isArchived ? 'bg-[#F2F0E9]' : 'bg-white'
                                }`}
                              >
                                <div className="min-w-0">
                                  <div className="text-sm font-semibold text-morandi-charcoal">
                                    永久停業（封存）
                                  </div>
                                  <p className="text-[11px] text-morandi-pebble mt-0.5">
                                    從客戶列表與建單選單隱藏，保留歷史帳單
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  role="switch"
                                  aria-checked={Boolean(customerForm.isArchived)}
                                  onClick={() =>
                                    setCustomerForm({ ...customerForm, isArchived: !customerForm.isArchived })
                                  }
                                  className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
                                    customerForm.isArchived ? 'bg-morandi-charcoal' : 'bg-[#DDD9D0]'
                                  }`}
                                >
                                  <span
                                    className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform ${
                                      customerForm.isArchived ? 'translate-x-6' : 'translate-x-1'
                                    }`}
                                  />
                                </button>
                              </div>
                            </div>
                          </div>
                        )}

                        {/* 右側：公休設定 */}
                        <div className="space-y-4">
                          <div className="flex items-center gap-2 pb-2.5 border-b border-[#F2F0E9]">
                            <div className="w-7 h-7 rounded-lg bg-[#F7ECEA] flex items-center justify-center text-[#A6635D]">
                              <CalendarDays className="w-4 h-4" />
                            </div>
                            <h3 className="text-sm font-bold text-morandi-charcoal">公休設定</h3>
                          </div>

                          <div>
                            <label className={LABEL_CLASS}>每週固定公休</label>
                            <div className="grid grid-cols-7 gap-1.5">
                              {WEEKDAYS.map(d => {
                                const isOff = (customerForm.offDays || []).includes(d.value);
                                return (
                                  <button
                                    key={d.value}
                                    type="button"
                                    onClick={() => {
                                      const current = customerForm.offDays || [];
                                      const newOff = isOff
                                        ? current.filter(x => x !== d.value)
                                        : [...current, d.value];
                                      setCustomerForm({ ...customerForm, offDays: newOff });
                                    }}
                                    className={`h-11 rounded-xl font-bold text-xs transition-all ${
                                      isOff
                                        ? 'bg-[#A6635D] text-white shadow-sm'
                                        : 'bg-[#FAF9F6] text-morandi-pebble border border-[#E4E0D8] hover:border-[#C79F98]'
                                    }`}
                                  >
                                    {d.label}
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          <div>
                            <label className={LABEL_CLASS}>特定日期公休</label>
                            <div className="flex flex-wrap gap-2">
                              {getUpcomingHolidays(customerForm.offDays || [], customerForm.holidayDates || []).map(
                                date => {
                                  const isWeeklyOff = isDateInOffDays(date, customerForm.offDays || []);
                                  return (
                                    <span
                                      key={date}
                                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 border tabular-nums ${
                                        isWeeklyOff
                                          ? 'bg-[#F4F2EC] text-morandi-pebble border-[#E4E0D8]'
                                          : 'bg-[#F9EEEC] text-[#A6635D] border-[#E8CEC9]'
                                      }`}
                                    >
                                      <span>{date}</span>
                                      {isWeeklyOff ? (
                                        <span className="text-[10px]">(固定)</span>
                                      ) : (
                                        <button
                                          type="button"
                                          aria-label={`移除 ${date}`}
                                          onClick={() =>
                                            setCustomerForm({
                                              ...customerForm,
                                              holidayDates: customerForm.holidayDates?.filter(d => d !== date)
                                            })
                                          }
                                          className="hover:text-[#7E3E39]"
                                        >
                                          <X className="w-3.5 h-3.5" />
                                        </button>
                                      )}
                                    </span>
                                  );
                                }
                              )}
                              <button
                                type="button"
                                onClick={() => setHolidayEditorId('new')}
                                className="h-8 px-3 rounded-lg bg-[#FAF9F6] hover:bg-[#F2F0E9] border border-dashed border-[#D3CFC6] text-morandi-pebble hover:text-morandi-charcoal text-xs font-bold flex items-center gap-1 transition-colors"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                新增日期
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </section>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* 手機版限定底部固定儲存列 */}
        {editMode === 'full' && (
          <div className="lg:hidden sticky bottom-0 z-20 bg-white/95 backdrop-blur-sm border-t border-black/[0.06] px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shrink-0">
            <motion.button
              whileTap={buttonTap}
              type="button"
              onClick={handleSubmit}
              disabled={isSaving}
              className="w-full h-12 rounded-xl bg-morandi-blue hover:bg-[#4B6070] text-white font-bold text-sm shadow-sm transition-colors disabled:opacity-50"
            >
              {isSaving ? '儲存中...' : '儲存店家資料'}
            </motion.button>
          </div>
        )}
      </motion.div>

      <ProductPicker
        isOpen={pickerConfig.isOpen}
        onClose={() => setPickerConfig(prev => ({ ...prev, isOpen: false }))}
        onSelect={(id) => {
          pickerConfig.onSelect(id);
          setPickerConfig(prev => ({ ...prev, isOpen: false }));
        }}
        products={products}
        currentSelectedId={pickerConfig.currentProductId}
      />

      {holidayEditorId && (
        <HolidayCalendar
          storeName={customerForm.name || ''}
          holidays={customerForm.holidayDates || []}
          offDays={customerForm.offDays || []}
          onToggle={(date) => {
            const current = customerForm.holidayDates || [];
            const newHolidays = current.includes(date) ? current.filter(d => d !== date) : [...current, date];
            setCustomerForm({ ...customerForm, holidayDates: newHolidays });
          }}
          onClose={() => setHolidayEditorId(null)}
        />
      )}
    </div>
  );
};
