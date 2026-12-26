import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Plus,
  Trash2,
  Save,
  Smile,
  AlertCircle,
  ShieldAlert,
  ChevronDown,
  ChevronRight,
  Clock,
  Users,
  FileText
} from 'lucide-react';
const EmojiPicker = React.lazy(() => import('emoji-picker-react'));
import {
  ReminderRule,
  ReminderDateMode,
  ReminderRecipientMode,
  ReminderConditionStatus
} from '../../types';
import { MorandiSelect } from '../ui/MorandiSelect';
import { MorandiTimePicker } from '../ui/MorandiTimePicker';

export interface StaffOption {
  userId: string;
  name: string;
  role?: string;
  line_user_id?: string;
}

export type QuickPresetKind = 'evening_unordered';

export const QUICK_PRESET_META: Record<
  QuickPresetKind,
  {
    id: string;
    title: string;
    subtitle: string;
    defaultTime: string;
    defaultDateMode: ReminderDateMode;
    defaultRecipient: ReminderRecipientMode;
    metaLine: string;
  }
> = {
  evening_unordered: {
    id: 'preset_evening_unordered',
    title: '晚間漏單',
    subtitle: '檢查明日未下單的常訂店家',
    defaultTime: '20:00',
    defaultDateMode: 'TOMORROW',
    defaultRecipient: 'DEFAULT_ADMIN',
    metaLine: '檢查明日 · 僅常訂店家'
  }
};

export const createRuleFromPreset = (_kind: QuickPresetKind, overrides?: Partial<ReminderRule>): ReminderRule => {
  const meta = QUICK_PRESET_META.evening_unordered;
  return {
    id: meta.id,
    name: meta.title,
    schedule: ['1', '2', '3', '4', '5', '6'],
    targetDateMode: 'TOMORROW',
    targetOrderDays: [],
    conditions: [
      {
        customers: [],
        status: 'UNORDERED',
        products: [],
        productMatchMode: 'ANY_MISSING',
        onlyRegularBuyers: true
      }
    ],
    timeToNotify: meta.defaultTime,
    isActive: true,
    customMessage: '',
    outputFormat: 'SUMMARY_NAMES',
    includeItemTotals: false,
    recipientMode: 'DEFAULT_ADMIN',
    targetStaffIds: [],
    fallbackToAdminIfUnassigned: true,
    priorityCustomerIds: [],
    ...overrides
  };
};

export const findRuleForPreset = (rules: ReminderRule[], _kind: QuickPresetKind): ReminderRule | undefined => {
  const meta = QUICK_PRESET_META.evening_unordered;
  const byId = rules.find((r) => r.id === meta.id);
  if (byId) return byId;
  return rules.find(
    (r) =>
      r.name === '晚間漏單' ||
      r.name === '未訂購品項／漏單提醒'
  );
};

const hasAdvancedConfig = (rule: ReminderRule): boolean => {
  const conds = rule.conditions || [];
  if (conds.length > 1) return true;
  const first = conds[0];
  if (first) {
    if ((first.customers || []).length > 0) return true;
    if ((first.products || []).length > 0) return true;
    if (first.status !== 'UNORDERED' && first.status !== 'READY_OR_PENDING' && first.status !== 'UNASSIGNED') {
      return true;
    }
    if (first.status === 'UNORDERED' && first.onlyRegularBuyers === false) return true;
  }
  if ((rule.priorityCustomerIds || []).length > 0) return true;
  if ((rule.customMessage || '').trim().length > 0) return true;
  return false;
};

export const summarizeScheduleDays = (schedule?: string[] | string): string => {
  if (schedule === '每天') return '每天';
  const list = Array.isArray(schedule)
    ? schedule
    : typeof schedule === 'string' && schedule.trim()
    ? [schedule.trim()]
    : [];
  const arr = Array.from(new Set(list.map(String))).sort();
  if (arr.length === 0) return '未設星期';
  if (arr.length === 7) return '每天';
  if (arr.join(',') === '1,2,3,4,5,6') return '週一至六';
  if (arr.join(',') === '1,2,3,4,5') return '週一至五';
  const labels: Record<string, string> = { '0': '日', '1': '一', '2': '二', '3': '三', '4': '四', '5': '五', '6': '六' };
  return '週' + arr.map((d) => labels[d] || d).join('');
};

interface RuleBuilderProps {
  rule: ReminderRule;
  setRule: React.Dispatch<React.SetStateAction<ReminderRule | null>>;
  customers: any[];
  products: any[];
  staffList?: StaffOption[];
  findRegularBuyerIdsForProducts?: (productNames: string[]) => string[];
  onSave: (normalizedRule: ReminderRule) => void;
  onCancel: () => void;
  previewText: string;
}

const DAYS_LIST = [
  { label: '日', val: '0' },
  { label: '一', val: '1' },
  { label: '二', val: '2' },
  { label: '三', val: '3' },
  { label: '四', val: '4' },
  { label: '五', val: '5' },
  { label: '六', val: '6' }
];

export const RuleBuilder: React.FC<RuleBuilderProps> = ({
  rule,
  setRule,
  customers,
  products,
  staffList = [],
  findRegularBuyerIdsForProducts,
  onSave,
  onCancel,
  previewText
}) => {
  const [showAdvanced, setShowAdvanced] = useState<boolean>(() => hasAdvancedConfig(rule));
  const [activePicker, setActivePicker] = useState<{ index: number; type: 'customers' | 'products' | 'priority' } | null>(null);
  const [customerSearchTerm, setCustomerSearchTerm] = useState('');
  const [productSearchTerm, setProductSearchTerm] = useState('');
  const [prioritySearchTerm, setPrioritySearchTerm] = useState('');
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const emojiPickerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (emojiPickerRef.current && !emojiPickerRef.current.contains(event.target as Node)) {
        setShowEmojiPicker(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const updateRule = (patch: Partial<ReminderRule>) => {
    setRule({ ...rule, ...patch });
  };

  const toggleDay = (dayStr: string) => {
    const curr = [...(rule.schedule || [])];
    const next = curr.includes(dayStr) ? curr.filter((d) => d !== dayStr) : [...curr, dayStr];
    updateRule({ schedule: next });
  };

  const toggleTargetDay = (dayStr: string) => {
    const curr = [...(rule.targetOrderDays || [])];
    const next = curr.includes(dayStr) ? curr.filter((d) => d !== dayStr) : [...curr, dayStr];
    updateRule({ targetOrderDays: next });
  };

  const addConditionGroup = (operator: 'AND' | 'OR') => {
    updateRule({
      conditions: [
        ...(rule.conditions || []),
        { operator, customers: [], status: 'UNORDERED' as ReminderConditionStatus, products: [] }
      ]
    });
  };

  const toggleItem = (cIdx: number, type: 'customers' | 'products', val: string) => {
    const newConds = [...(rule.conditions || [])];
    const targetCond = { ...newConds[cIdx] };
    const arr = [...(targetCond[type] || [])];
    const isAdding = !arr.includes(val);
    targetCond[type] = isAdding ? [...arr, val] : arr.filter((item) => item !== val);

    if (
      isAdding &&
      type === 'customers' &&
      targetCond.status === 'UNORDERED' &&
      targetCond.onlyRegularBuyers &&
      findRegularBuyerIdsForProducts
    ) {
      const regularSet = new Set(findRegularBuyerIdsForProducts(targetCond.products || []));
      if (!regularSet.has(val)) {
        targetCond.onlyRegularBuyers = false;
      }
    }
    newConds[cIdx] = targetCond;
    updateRule({ conditions: newConds });
  };

  const togglePriorityCustomer = (custId: string) => {
    const curr: string[] = [...(rule.priorityCustomerIds || [])];
    updateRule({
      priorityCustomerIds: curr.includes(custId) ? curr.filter((id) => id !== custId) : [...curr, custId]
    });
  };

  const toggleTargetStaff = (staffId: string) => {
    const curr: string[] = [...(rule.targetStaffIds || [])];
    updateRule({
      targetStaffIds: curr.includes(staffId) ? curr.filter((id) => id !== staffId) : [...curr, staffId]
    });
  };

  const insertTemplateVar = (token: string) => {
    updateRule({ customMessage: (rule.customMessage || '') + token });
  };

  const dateMode: ReminderDateMode =
    rule.targetDateMode || (rule.targetOrderDays && rule.targetOrderDays.length > 0 ? 'WEEKDAYS' : 'TOMORROW');
  const recipientMode: ReminderRecipientMode = rule.recipientMode || 'DEFAULT_ADMIN';
  const isLegacyDriverMode = recipientMode === 'ASSIGNED_DRIVER';
  const boundDriversCount = staffList.filter((s) => Boolean(s.line_user_id)).length;
  const isPureUnordered = (rule.conditions || []).length > 0 && (rule.conditions || []).every((c: any) => c.status === 'UNORDERED');

  const advancedCount =
    Math.max(0, (rule.conditions || []).length - 1) +
    (rule.conditions || []).reduce(
      (sum, c) => sum + (c.customers?.length || 0) + (c.products?.length || 0),
      0
    ) +
    (rule.priorityCustomerIds?.length || 0) +
    ((rule.customMessage || '').trim() ? 1 : 0);

  const applyContentKind = (mode: 'UNORDERED_ALERT' | 'STATUS_ALERT') => {
    setValidationError(null);
    const currentName = String(rule.name || '').trim();
    const isDefaultName =
      !currentName ||
      ['晚間漏單', '未訂購品項／漏單提醒', '訂單狀態提醒'].includes(currentName);

    const existingCustomers = rule.conditions?.[0]?.customers || [];
    const existingProducts = rule.conditions?.[0]?.products || [];

    if (mode === 'UNORDERED_ALERT') {
      const regularSet = new Set(findRegularBuyerIdsForProducts ? findRegularBuyerIdsForProducts(existingProducts) : []);
      const hasNonRegular = existingCustomers.some((cid: string) => !regularSet.has(cid));
      updateRule({
        name: isDefaultName ? '晚間漏單' : currentName,
        targetDateMode: 'TOMORROW',
        timeToNotify: rule.timeToNotify || '20:00',
        conditions: [
          {
            customers: existingCustomers,
            status: 'UNORDERED',
            products: existingProducts,
            productMatchMode: rule.conditions?.[0]?.productMatchMode || 'ANY_MISSING',
            onlyRegularBuyers: existingCustomers.length === 0 ? true : !hasNonRegular
          }
        ],
        outputFormat: 'SUMMARY_NAMES',
        includeItemTotals: false,
        recipientMode: recipientMode === 'ASSIGNED_DRIVER' ? 'DEFAULT_ADMIN' : recipientMode
      });
    } else {
      updateRule({
        name: isDefaultName ? '訂單狀態提醒' : currentName,
        conditions: [
          {
            customers: existingCustomers,
            status: 'UNASSIGNED',
            products: existingProducts
          }
        ],
        outputFormat: 'SUMMARY_NAMES',
        includeItemTotals: false,
        recipientMode: recipientMode === 'ASSIGNED_DRIVER' ? 'DEFAULT_ADMIN' : recipientMode
      });
    }
  };

  const handleAttemptSave = () => {
    if (!String(rule.name || '').trim()) {
      setValidationError('請輸入提醒名稱');
      return;
    }
    if (!rule.schedule || rule.schedule.length === 0) {
      setValidationError('請至少選擇一個重複星期');
      return;
    }
    if (!rule.timeToNotify) {
      setValidationError('請設定提醒時間');
      return;
    }
    if (dateMode === 'WEEKDAYS' && (!rule.targetOrderDays || rule.targetOrderDays.length === 0)) {
      setValidationError('請至少勾選一天目標配送星期');
      return;
    }
    if (recipientMode === 'SPECIFIC_STAFF' && (!rule.targetStaffIds || rule.targetStaffIds.length === 0)) {
      setValidationError('請至少勾選一位已綁定 LINE 的同仁');
      return;
    }
    for (const cond of rule.conditions || []) {
      if (
        cond.status === 'UNORDERED' &&
        cond.onlyRegularBuyers &&
        (cond.customers || []).length > 0 &&
        findRegularBuyerIdsForProducts
      ) {
        const regularSet = new Set(findRegularBuyerIdsForProducts(cond.products || []));
        const eligibleCount = (cond.customers || []).filter((cid: string) => regularSet.has(cid)).length;
        if (eligibleCount === 0) {
          const pickedNames = (cond.customers || [])
            .map((cid: string) => customers.find((c: any) => c.id === cid)?.name || cid)
            .slice(0, 3)
            .join('、');
          setValidationError(
            `設定衝突：「${pickedNames}」並未將所選品項設為常規品項。請到進階設定關閉「僅檢查常訂店家」或改選店家。`
          );
          setShowAdvanced(true);
          return;
        }
      }
    }
    setValidationError(null);
    onSave({
      ...rule,
      outputFormat: 'SUMMARY_NAMES',
      includeItemTotals: false,
      recipientMode: recipientMode === 'ASSIGNED_DRIVER' ? 'DEFAULT_ADMIN' : recipientMode
    });
  };

  return (
    <div className="space-y-4">
      {/* 標題列 + 啟用開關（Apple Reminders 風格） */}
      <div className="bg-white rounded-2xl p-4 border border-slate-200 flex items-center gap-3">
        <div className="flex-1 min-w-0">
          <label className="block text-xs font-medium text-slate-500 mb-1">提醒名稱</label>
          <input
            type="text"
            value={rule.name || ''}
            onChange={(e) => updateRule({ name: e.target.value })}
            placeholder="例如：晚間漏單、未指派司機提醒"
            className="w-full min-h-[44px] px-3 bg-slate-50 border border-slate-200 rounded-xl font-bold text-base text-slate-900 outline-none focus:border-slate-400 focus-visible:ring-2 focus-visible:ring-amber-400/50"
          />
        </div>
        <div className="pt-5 shrink-0">
          <button
            type="button"
            role="switch"
            aria-checked={rule.isActive !== false}
            aria-label={rule.isActive !== false ? '停用提醒' : '啟用提醒'}
            onClick={() => updateRule({ isActive: rule.isActive === false })}
            className={`relative inline-flex h-8 w-14 items-center rounded-full transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
              rule.isActive !== false ? 'bg-emerald-500' : 'bg-slate-300'
            }`}
          >
            <span
              className={`inline-block h-6 w-6 transform rounded-full bg-white shadow transition-transform ${
                rule.isActive !== false ? 'translate-x-7' : 'translate-x-1'
              }`}
            />
          </button>
        </div>
      </div>

      {/* 1. When：何時提醒 */}
      <section className="bg-white rounded-2xl p-4 border border-slate-200 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Clock className="w-4 h-4 text-slate-500" />
            <span>何時提醒</span>
          </h3>
          <span className="text-xs text-slate-500 tabular-nums">
            {summarizeScheduleDays(rule.schedule)} · {rule.timeToNotify || '未設時間'}
          </span>
        </div>

        <div className="grid grid-cols-7 gap-1.5">
          {DAYS_LIST.map((d) => {
            const active = rule.schedule?.includes(d.val);
            return (
              <button
                key={d.val}
                type="button"
                onClick={() => toggleDay(d.val)}
                className={`min-h-[44px] rounded-xl font-bold text-sm transition-colors cursor-pointer ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                }`}
              >
                {d.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <div className="flex-1">
            <label className="block text-xs font-medium text-slate-500 mb-1.5">提醒時間</label>
            <MorandiTimePicker
              value={rule.timeToNotify || ''}
              sheetTitle="選擇提醒時間"
              ariaLabel="提醒時間"
              onChange={(val) => {
                if (val && val.includes(':')) {
                  const [h, m] = val.split(':');
                  val = `${h.padStart(2, '0')}:${m.padStart(2, '0')}`;
                }
                updateRule({ timeToNotify: val });
              }}
              triggerClassName="w-full min-h-[44px] px-3 bg-slate-50 border border-slate-200 rounded-xl text-base font-bold text-slate-900 tabular-nums hover:border-[#CFCAC0] focus:border-morandi-blue focus:ring-2 focus:ring-morandi-blue/15 outline-none transition-all"
            />
          </div>

          <div className="flex-1">
            <label className="block text-xs font-medium text-slate-500 mb-1.5">檢查範圍</label>
            <div className="grid grid-cols-3 gap-1 bg-slate-100 p-1 rounded-xl min-h-[44px]">
              {(
                [
                  { id: 'TODAY', label: '今日' },
                  { id: 'TOMORROW', label: '明日' },
                  { id: 'WEEKDAYS', label: '指定日' }
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => updateRule({ targetDateMode: opt.id })}
                  className={`rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    dateMode === opt.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-500 hover:text-slate-700'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {dateMode === 'WEEKDAYS' && (
          <div className="pt-3 border-t border-slate-100">
            <p className="text-xs text-slate-500 mb-2">未來 7 天內符合的配送星期</p>
            <div className="grid grid-cols-7 gap-1.5">
              {DAYS_LIST.map((d) => {
                const active = rule.targetOrderDays?.includes(d.val);
                return (
                  <button
                    key={'target_' + d.val}
                    type="button"
                    onClick={() => toggleTargetDay(d.val)}
                    className={`min-h-[40px] rounded-lg font-bold text-xs transition-colors cursor-pointer ${
                      active
                        ? 'bg-amber-500 text-white'
                        : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                    }`}
                  >
                    {d.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}
        <p className="text-xs text-slate-400">建議設整點（如 06:00、20:00），系統會自動防止重複推播。</p>
      </section>

      {/* 2. Who：發給誰 */}
      <section className="bg-white rounded-2xl p-4 border border-slate-200 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Users className="w-4 h-4 text-slate-500" />
            <span>發給誰</span>
          </h3>
          <span className="text-xs text-slate-500 tabular-nums">已綁定 LINE {boundDriversCount} 人</span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {(
            [
              { id: 'DEFAULT_ADMIN', label: '管理員', hint: '預設帳號' },
              { id: 'SPECIFIC_STAFF', label: '指定同仁', hint: '自行勾選' }
            ] as const
          ).map((opt) => {
            const active = recipientMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => updateRule({ recipientMode: opt.id })}
                className={`min-h-[56px] px-2 py-2.5 rounded-xl border text-center transition-colors cursor-pointer ${
                  active
                    ? 'bg-slate-900 border-slate-900 text-white'
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <div className="text-sm font-bold whitespace-nowrap">{opt.label}</div>
                <div className={`text-[11px] mt-0.5 whitespace-nowrap ${active ? 'text-slate-300' : 'text-slate-500'}`}>
                  {opt.hint}
                </div>
              </button>
            );
          })}
        </div>

        {isLegacyDriverMode && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-900 leading-snug">
            依指派司機拆發已整合至「出車簡報」，此規則儲存後將改發給管理員或指定同仁。
          </div>
        )}

        {recipientMode === 'SPECIFIC_STAFF' && (
          <div className="pt-2 border-t border-slate-100 space-y-2">
            {staffList.length === 0 ? (
              <p className="text-xs text-slate-400">正在載入人員名單或尚無資料</p>
            ) : (
              <div className="grid grid-cols-2 gap-2 max-h-44 overflow-y-auto">
                {staffList.map((s) => {
                  const isSelected = (rule.targetStaffIds || []).includes(s.userId);
                  const hasLine = Boolean(s.line_user_id);
                  return (
                    <button
                      key={s.userId}
                      type="button"
                      disabled={!hasLine}
                      onClick={() => toggleTargetStaff(s.userId)}
                      className={`min-h-[48px] text-left px-3 py-2 rounded-xl text-xs border transition-colors ${
                        !hasLine
                          ? 'bg-slate-50 text-slate-400 border-slate-200 opacity-60 cursor-not-allowed'
                          : isSelected
                          ? 'bg-amber-50 border-amber-500 text-amber-900 font-bold cursor-pointer'
                          : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300 cursor-pointer'
                      }`}
                    >
                      <div className="truncate font-semibold">{s.name}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">{hasLine ? '已綁定' : '未綁定'}</div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>

      {/* 3. What：推播內容 */}
      <section className="bg-white rounded-2xl p-4 border border-slate-200 space-y-3">
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
          <FileText className="w-4 h-4 text-slate-500" />
          <span>推播內容</span>
        </h3>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => applyContentKind('UNORDERED_ALERT')}
            className={`min-h-[60px] p-3 rounded-xl border text-left transition-colors cursor-pointer ${
              isPureUnordered
                ? 'bg-rose-50 border-rose-400 text-slate-900'
                : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
            }`}
          >
            <div className="text-sm font-bold">漏單未訂提醒</div>
            <div className="text-xs text-slate-500 mt-0.5">抓出沒下單的常客</div>
          </button>
          <button
            type="button"
            onClick={() => applyContentKind('STATUS_ALERT')}
            className={`min-h-[60px] p-3 rounded-xl border text-left transition-colors cursor-pointer ${
              !isPureUnordered
                ? 'bg-amber-50 border-amber-400 text-slate-900'
                : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
            }`}
          >
            <div className="text-sm font-bold">訂單狀態提醒</div>
            <div className="text-xs text-slate-500 mt-0.5">未派車、待出貨或指定品項</div>
          </button>
        </div>

        <div className="pt-3 border-t border-slate-100">
          <div className="text-xs font-medium text-slate-500 mb-1.5">LINE 訊息預覽</div>
          <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-line bg-slate-50 p-3 rounded-xl max-h-40 overflow-y-auto">
            {previewText}
          </p>
        </div>
      </section>

      {/* 折疊式進階設定（保留所有 AND/OR、特定店家/品項、易漏標記、變數與 Emoji） */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <button
          type="button"
          onClick={() => setShowAdvanced((v) => !v)}
          className="w-full min-h-[52px] px-4 py-3 flex items-center justify-between text-left hover:bg-slate-50 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2 min-w-0">
            {showAdvanced ? (
              <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
            ) : (
              <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
            )}
            <span className="text-sm font-bold text-slate-800 whitespace-nowrap">進階設定</span>
            <span className="text-xs text-slate-400 truncate">
              {advancedCount > 0 ? `已自訂 ${advancedCount} 項` : '指定店家、品項、AND/OR、附註變數'}
            </span>
          </div>
        </button>

        {showAdvanced && (
          <div className="px-4 pb-4 pt-3 border-t border-slate-100 space-y-5">
            {/* 條件組件 (AND / OR + 特定店家/品項) */}
            <div className="space-y-3">
              <div className="text-xs font-bold text-slate-600">篩選條件</div>
              {(rule.conditions || []).map((cond: any, cIdx: number) => (
                <div key={cIdx} className="bg-slate-50 rounded-xl p-3 border border-slate-200 relative space-y-3">
                  {cIdx > 0 && (
                    <div className="text-xs font-bold text-slate-600 pb-1 border-b border-slate-200">
                      {cond.operator === 'AND' ? '且（AND）' : '或（OR）'}
                    </div>
                  )}

                  {rule.conditions.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        updateRule({
                          conditions: rule.conditions.filter((_: any, i: number) => i !== cIdx)
                        });
                        setActivePicker(null);
                      }}
                      aria-label="刪除條件"
                      className="absolute top-2 right-2 p-2 text-slate-400 hover:text-rose-500 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}

                  {/* 狀況 */}
                  <div>
                    <label className="block text-xs text-slate-500 mb-1">發生狀況</label>
                    <MorandiSelect
                      value={cond.status}
                      searchable={false}
                      sheetTitle="選擇發生狀況"
                      ariaLabel="發生狀況"
                      menuMinWidth={240}
                      options={[
                        { value: 'UNORDERED', label: '未訂購', hint: '異常與漏單 · 非公休日無有效單', dotClassName: 'bg-[#C79F98]' },
                        { value: 'PENDING', label: '狀態為待處理', hint: '異常與漏單', dotClassName: 'bg-[#C7A680]' },
                        { value: 'UNASSIGNED', label: '尚未指派司機', hint: '訂單狀態監控', dotClassName: 'bg-[#9C7C58]' },
                        { value: 'READY_OR_PENDING', label: '尚待出貨／未結案', hint: '訂單狀態監控', dotClassName: 'bg-[#5D7586]' },
                        { value: 'HAS_PRODUCT', label: '含下列指定品項', hint: '訂單狀態監控', dotClassName: 'bg-[#4A6356]' },
                        ...(cond.status === 'ACTIVE_ORDERS'
                          ? [{ value: 'ACTIVE_ORDERS', label: '有有效訂單（舊版）', hint: '訂單狀態監控', dotClassName: 'bg-[#8C8984]' }]
                          : [])
                      ]}
                      onChange={(val) => {
                        const nextStatus = val as ReminderConditionStatus;
                        const newConds = [...rule.conditions];
                        const updatedCond = { ...newConds[cIdx], status: nextStatus };
                        if (nextStatus === 'UNORDERED') {
                          if (!updatedCond.productMatchMode) updatedCond.productMatchMode = 'ANY_MISSING';
                          if (updatedCond.onlyRegularBuyers === undefined) {
                            const existingCusts = updatedCond.customers || [];
                            if (existingCusts.length === 0) {
                              updatedCond.onlyRegularBuyers = true;
                            } else if (findRegularBuyerIdsForProducts) {
                              const regularSet = new Set(findRegularBuyerIdsForProducts(updatedCond.products || []));
                              updatedCond.onlyRegularBuyers = existingCusts.every((cid: string) => regularSet.has(cid));
                            } else {
                              updatedCond.onlyRegularBuyers = false;
                            }
                          }
                        }
                        newConds[cIdx] = updatedCond;
                        const allUnordered = newConds.every((c: any) => c.status === 'UNORDERED');
                        updateRule({
                          conditions: newConds,
                          outputFormat: 'SUMMARY_NAMES',
                          includeItemTotals: false,
                          ...(allUnordered && recipientMode === 'ASSIGNED_DRIVER'
                            ? { recipientMode: 'DEFAULT_ADMIN' }
                            : {})
                        });
                      }}
                      triggerClassName="w-full min-h-[42px] bg-white border border-slate-200 rounded-xl text-sm px-3 font-medium text-morandi-charcoal hover:border-[#CFCAC0] focus:border-morandi-blue focus:ring-2 focus:ring-morandi-blue/15 outline-none transition-all"
                    />
                  </div>

                  {/* 指定店家 */}
                  <div className="space-y-2">
                    <div className="text-xs text-slate-500">限定店家（不選＝全部客戶）</div>
                    <div className="flex flex-wrap gap-1.5 items-center">
                      {(cond.customers || []).map((cId: string) => {
                        const cName = customers.find((c: any) => c.id === cId)?.name || cId;
                        return (
                          <span
                            key={cId}
                            className="bg-white border border-slate-200 text-slate-700 text-xs px-2.5 py-1 rounded-lg flex items-center gap-1"
                          >
                            {cName}
                            <button
                              type="button"
                              onClick={() => toggleItem(cIdx, 'customers', cId)}
                              className="text-slate-400 hover:text-rose-500 cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => {
                          setActivePicker(
                            activePicker?.index === cIdx && activePicker.type === 'customers'
                              ? null
                              : { index: cIdx, type: 'customers' }
                          );
                          setCustomerSearchTerm('');
                        }}
                        className="text-xs font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-3 py-1.5 rounded-lg cursor-pointer"
                      >
                        ＋ 挑選店家
                      </button>
                      {cond.status === 'UNORDERED' &&
                        (cond.products || []).length > 0 &&
                        findRegularBuyerIdsForProducts &&
                        (() => {
                          const regularIds: string[] = findRegularBuyerIdsForProducts(cond.products || []);
                          if (regularIds.length === 0) return null;
                          return (
                            <button
                              type="button"
                              onClick={() => {
                                const merged = Array.from(new Set([...(cond.customers || []), ...regularIds]));
                                const newConds = [...rule.conditions];
                                newConds[cIdx] = { ...newConds[cIdx], customers: merged };
                                updateRule({ conditions: newConds });
                              }}
                              className="text-xs font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 px-3 py-1.5 rounded-lg cursor-pointer"
                            >
                              帶入常訂 ({regularIds.length})
                            </button>
                          );
                        })()}
                    </div>

                    {cond.status === 'UNORDERED' && (() => {
                      const selectedIds: string[] = cond.customers || [];
                      const regularSet = new Set(
                        findRegularBuyerIdsForProducts ? findRegularBuyerIdsForProducts(cond.products || []) : []
                      );
                      const excludedSelectedCusts =
                        cond.onlyRegularBuyers && selectedIds.length > 0 && findRegularBuyerIdsForProducts
                          ? selectedIds
                              .filter((cid) => !regularSet.has(cid))
                              .map((cid) => customers.find((c: any) => c.id === cid))
                              .filter(Boolean)
                          : [];

                      return (
                        <div className="space-y-1.5">
                          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(cond.onlyRegularBuyers)}
                              onChange={(e) => {
                                const newConds = [...rule.conditions];
                                newConds[cIdx] = { ...newConds[cIdx], onlyRegularBuyers: e.target.checked };
                                updateRule({ conditions: newConds });
                              }}
                              className="rounded accent-slate-900"
                            />
                            <span>僅檢查「預設常規品項」含目標商品的店家</span>
                          </label>
                          {excludedSelectedCusts.length > 0 && (
                            <div className="text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg p-2.5 flex items-center justify-between gap-2">
                              <span className="leading-snug flex items-start gap-1.5">
                                <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5 text-rose-600" />
                                <span>
                                  {excludedSelectedCusts.map((c: any) => c.name).join('、')} 未設為常規品項，將被排除。
                                </span>
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  const newConds = [...rule.conditions];
                                  newConds[cIdx] = { ...newConds[cIdx], onlyRegularBuyers: false };
                                  updateRule({ conditions: newConds });
                                  setValidationError(null);
                                }}
                                className="shrink-0 px-2.5 py-1 bg-rose-600 text-white rounded-md font-bold whitespace-nowrap cursor-pointer"
                              >
                                關閉過濾
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {activePicker?.index === cIdx && activePicker.type === 'customers' && (
                      <div className="bg-white rounded-xl p-2.5 border border-slate-200 space-y-2">
                        <input
                          type="text"
                          placeholder="搜尋店家..."
                          value={customerSearchTerm}
                          onChange={(e) => setCustomerSearchTerm(e.target.value)}
                          className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm outline-none focus:border-slate-400"
                        />
                        <div className="grid grid-cols-2 gap-1.5 max-h-44 overflow-y-auto">
                          {customers
                            .filter((c: any) =>
                              String(c?.name || '').toLowerCase().includes(customerSearchTerm.toLowerCase())
                            )
                            .map((c: any) => {
                              const selected = (cond.customers || []).includes(c.id);
                              return (
                                <button
                                  key={c.id}
                                  type="button"
                                  onClick={() => toggleItem(cIdx, 'customers', c.id)}
                                  className={`text-left px-3 py-2 rounded-lg text-xs border transition-colors cursor-pointer ${
                                    selected
                                      ? 'border-amber-500 bg-amber-50 text-amber-800 font-bold'
                                      : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                                  }`}
                                >
                                  {c.name}
                                </button>
                              );
                            })}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* 限定品項 */}
                  <div className="space-y-2">
                    <div className="text-xs text-slate-500">限定品項（不選＝全部品項）</div>
                    <div className="flex flex-wrap gap-1.5 items-center">
                      {(cond.products || []).map((pId: string) => (
                        <span
                          key={pId}
                          className="bg-white border border-slate-200 text-slate-700 text-xs px-2.5 py-1 rounded-lg flex items-center gap-1"
                        >
                          {pId}
                          <button
                            type="button"
                            onClick={() => toggleItem(cIdx, 'products', pId)}
                            className="text-slate-400 hover:text-rose-500 cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                      <button
                        type="button"
                        onClick={() => {
                          setActivePicker(
                            activePicker?.index === cIdx && activePicker.type === 'products'
                              ? null
                              : { index: cIdx, type: 'products' }
                          );
                          setProductSearchTerm('');
                        }}
                        className="text-xs font-bold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 px-3 py-1.5 rounded-lg cursor-pointer"
                      >
                        ＋ 挑選品項
                      </button>
                    </div>

                    {cond.status === 'UNORDERED' && (cond.products || []).length > 1 && (
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            const newConds = [...rule.conditions];
                            newConds[cIdx] = { ...newConds[cIdx], productMatchMode: 'ANY_MISSING' };
                            updateRule({ conditions: newConds });
                          }}
                          className={`py-2 px-2 rounded-lg text-xs font-bold border cursor-pointer ${
                            (cond.productMatchMode || 'ANY_MISSING') === 'ANY_MISSING'
                              ? 'bg-rose-50 border-rose-400 text-rose-700'
                              : 'bg-white border-slate-200 text-slate-600'
                          }`}
                        >
                          缺任一品項
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const newConds = [...rule.conditions];
                            newConds[cIdx] = { ...newConds[cIdx], productMatchMode: 'ALL_MISSING' };
                            updateRule({ conditions: newConds });
                          }}
                          className={`py-2 px-2 rounded-lg text-xs font-bold border cursor-pointer ${
                            cond.productMatchMode === 'ALL_MISSING'
                              ? 'bg-rose-50 border-rose-400 text-rose-700'
                              : 'bg-white border-slate-200 text-slate-600'
                          }`}
                        >
                          全都沒訂
                        </button>
                      </div>
                    )}

                    {activePicker?.index === cIdx && activePicker.type === 'products' && (
                      <div className="bg-white rounded-xl p-2.5 border border-slate-200 space-y-2">
                        <input
                          type="text"
                          placeholder="搜尋品項..."
                          value={productSearchTerm}
                          onChange={(e) => setProductSearchTerm(e.target.value)}
                          className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm outline-none focus:border-slate-400"
                        />
                        <div className="grid grid-cols-2 gap-1.5 max-h-44 overflow-y-auto">
                          {products
                            .filter((p: any) =>
                              String(p?.name || '').toLowerCase().includes(productSearchTerm.toLowerCase())
                            )
                            .map((p: any) => {
                              const selected = (cond.products || []).includes(p.name);
                              return (
                                <button
                                  key={p.name}
                                  type="button"
                                  onClick={() => toggleItem(cIdx, 'products', p.name)}
                                  className={`text-left px-3 py-2 rounded-lg text-xs border transition-colors cursor-pointer ${
                                    selected
                                      ? 'border-blue-500 bg-blue-50 text-blue-800 font-bold'
                                      : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                                  }`}
                                >
                                  {p.name}
                                </button>
                              );
                            })}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              ))}

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => addConditionGroup('OR')}
                  className="flex-1 min-h-[42px] bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold flex justify-center items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  新增條件 (OR)
                </button>
                <button
                  type="button"
                  onClick={() => addConditionGroup('AND')}
                  className="flex-1 min-h-[42px] bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold flex justify-center items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  新增條件 (AND)
                </button>
              </div>
            </div>

            {/* 易漏店家置頂 */}
            <div className="pt-4 border-t border-slate-100 space-y-2">
              <div className="text-xs font-bold text-slate-600">置頂易漏店家</div>
              <div className="flex flex-wrap gap-1.5 items-center">
                {(rule.priorityCustomerIds || []).map((cId: string) => {
                  const cName = customers.find((c: any) => c.id === cId)?.name || cId;
                  return (
                    <span
                      key={'pri_' + cId}
                      className="bg-rose-50 border border-rose-200 text-rose-700 text-xs px-2.5 py-1 rounded-lg flex items-center gap-1 font-medium"
                    >
                      {cName}
                      <button
                        type="button"
                        onClick={() => togglePriorityCustomer(cId)}
                        className="text-rose-400 hover:text-rose-600 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  );
                })}
                <button
                  type="button"
                  onClick={() => {
                    setActivePicker(activePicker?.type === 'priority' ? null : { index: -1, type: 'priority' });
                    setPrioritySearchTerm('');
                  }}
                  className="text-xs font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 px-3 py-1.5 rounded-lg cursor-pointer"
                >
                  ＋ 標記店家
                </button>
              </div>
              {activePicker?.type === 'priority' && (
                <div className="bg-slate-50 rounded-xl p-2.5 border border-slate-200 space-y-2">
                  <input
                    type="text"
                    placeholder="搜尋易漏店家..."
                    value={prioritySearchTerm}
                    onChange={(e) => setPrioritySearchTerm(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm outline-none focus:border-slate-400"
                  />
                  <div className="grid grid-cols-2 gap-1.5 max-h-40 overflow-y-auto">
                    {customers
                      .filter((c: any) =>
                        String(c?.name || '').toLowerCase().includes(prioritySearchTerm.toLowerCase())
                      )
                      .map((c: any) => {
                        const selected = (rule.priorityCustomerIds || []).includes(c.id);
                        return (
                          <button
                            key={'p_opt_' + c.id}
                            type="button"
                            onClick={() => togglePriorityCustomer(c.id)}
                            className={`text-left px-3 py-2 rounded-lg text-xs border transition-colors cursor-pointer ${
                              selected
                                ? 'border-rose-500 bg-rose-50 text-rose-800 font-bold'
                                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                            }`}
                          >
                            {c.name}
                          </button>
                        );
                      })}
                  </div>
                </div>
              )}
            </div>

            {/* 自訂附註與變數 */}
            <div className="pt-4 border-t border-slate-100 space-y-2">
              <div className="flex justify-between items-center flex-wrap gap-1.5">
                <span className="text-xs font-bold text-slate-600">自訂附註結尾</span>
                <div className="flex gap-1 flex-wrap">
                  {['{日期}', '{總店數}', '{總單數}', '{品項}'].map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => insertTemplateVar(v)}
                      className="text-[11px] font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 px-2 py-1 rounded-md cursor-pointer"
                    >
                      +{v}
                    </button>
                  ))}
                </div>
              </div>
              <div className="relative">
                <textarea
                  value={rule.customMessage || ''}
                  onChange={(e) => updateRule({ customMessage: e.target.value })}
                  placeholder="選填：例如「請確認重點店家是否上車」"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:border-slate-400 pr-10"
                  rows={2}
                />
                <button
                  type="button"
                  onClick={() => setShowEmojiPicker(!showEmojiPicker)}
                  aria-label="插入表情符號"
                  className="absolute right-2 top-2 p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  <Smile className="w-5 h-5" />
                </button>
                {showEmojiPicker && (
                  <div className="absolute right-0 bottom-full mb-2 z-50 shadow-2xl rounded-lg bg-white" ref={emojiPickerRef}>
                    <React.Suspense fallback={<div className="w-[280px] h-[120px] flex items-center justify-center text-xs text-slate-400">載入表情符號中...</div>}>
                      <EmojiPicker
                        onEmojiClick={(emojiData: any) =>
                          updateRule({ customMessage: (rule.customMessage || '') + emojiData.emoji })
                        }
                        width={280}
                        height={360}
                      />
                    </React.Suspense>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {validationError && (
        <div className="bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold px-3.5 py-2.5 rounded-xl flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{validationError}</span>
        </div>
      )}

      {/* 底部操作列（符合拇指熱區 >= 48px） */}
      <div className="flex gap-3 pt-2 pb-6">
        <button
          type="button"
          onClick={onCancel}
          className="flex-1 min-h-[48px] bg-slate-100 text-slate-700 rounded-xl font-bold hover:bg-slate-200 transition-colors cursor-pointer"
        >
          取消
        </button>
        <button
          type="button"
          onClick={handleAttemptSave}
          className="flex-1 min-h-[48px] bg-amber-500 text-white rounded-xl font-bold hover:bg-amber-600 transition-colors flex justify-center items-center gap-2 cursor-pointer"
        >
          <Save className="w-4 h-4" />
          儲存規則
        </button>
      </div>
    </div>
  );
};
