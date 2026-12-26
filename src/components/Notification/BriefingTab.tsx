import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Send,
  Sparkles,
  Trash2,
  Plus,
  Clock,
  Users,
  X,
  RefreshCw,
  FileText,
  ChevronDown,
  ChevronRight,
  Save
} from 'lucide-react';
import { Customer, DailyBriefingConfig } from '../../types';
import { BriefingTemplateEditor } from './BriefingTemplateEditor';
import { summarizeScheduleDays } from './RuleBuilder';
import { getRoleLabel } from '../../utils/roles';
import { showToast } from '../../utils/toast';
import { MorandiTimePicker } from '../ui/MorandiTimePicker';

export interface StaffOption {
  userId: string;
  username: string;
  name: string;
  role: string;
  line_user_id?: string;
}

export interface BriefingPresetMeta {
  id: string;
  name: string;
  subtitle: string;
  defaultTime: string;
  groupBy: DailyBriefingConfig['groupBy'];
  briefingMode: DailyBriefingConfig['briefingMode'];
}

export interface BriefingTabProps {
  customers: Customer[];
  staffList: StaffOption[];
  dailyBriefings: DailyBriefingConfig[];
  editingBriefing: DailyBriefingConfig | null;
  setEditingBriefing: React.Dispatch<React.SetStateAction<DailyBriefingConfig | null>>;
  showBriefingLayoutEditor: boolean;
  setShowBriefingLayoutEditor: React.Dispatch<React.SetStateAction<boolean>>;
  showBriefingAdvanced: boolean;
  setShowBriefingAdvanced: React.Dispatch<React.SetStateAction<boolean>>;
  briefingStaffSearch: string;
  setBriefingStaffSearch: React.Dispatch<React.SetStateAction<string>>;
  isLoadingStaff: boolean;
  staffLoadError: string | null;
  isSaving: boolean;
  isDryRunning: boolean;
  briefingPresetMeta: Record<'driver' | 'admin', BriefingPresetMeta>;
  findBriefingForPreset: (kind: 'driver' | 'admin') => DailyBriefingConfig | undefined;
  makeBriefingFromPreset: (kind: 'driver' | 'admin', patch?: Partial<DailyBriefingConfig>) => DailyBriefingConfig;
  upsertBriefingPreset: (kind: 'driver' | 'admin', patch: Partial<DailyBriefingConfig>) => Promise<void> | void;
  startEditingBriefing: (target: DailyBriefingConfig) => void;
  cancelEditingBriefing: () => void;
  handleCreateBriefing: () => void;
  handleSaveBriefing: () => void;
  handleDeleteBriefing: (briefingId: string) => void;
  handleDryRunBriefing: (target: DailyBriefingConfig) => void;
  handleSendBriefingNow: (target: DailyBriefingConfig) => void;
  calculateBriefingPreview: (targetBriefing: DailyBriefingConfig) => string;
  loadStaffList: () => void;
}

const DAYS_LIST = [
  { label: '日', val: '0' },
  { label: '一', val: '1' },
  { label: '二', val: '2' },
  { label: '三', val: '3' },
  { label: '四', val: '4' },
  { label: '五', val: '5' },
  { label: '六', val: '6' }
] as const;

const normalizeTime = (val: string) => {
  if (val && val.includes(':')) {
    const [h, m] = val.split(':');
    return `${h.padStart(2, '0')}:${m.padStart(2, '0')}`;
  }
  return val;
};

export const BriefingTab: React.FC<BriefingTabProps> = ({
  customers,
  staffList,
  dailyBriefings,
  editingBriefing,
  setEditingBriefing,
  showBriefingLayoutEditor,
  setShowBriefingLayoutEditor,
  showBriefingAdvanced,
  setShowBriefingAdvanced,
  briefingStaffSearch,
  setBriefingStaffSearch,
  isLoadingStaff,
  staffLoadError,
  isSaving,
  isDryRunning,
  briefingPresetMeta,
  findBriefingForPreset,
  makeBriefingFromPreset,
  upsertBriefingPreset,
  startEditingBriefing,
  cancelEditingBriefing,
  handleCreateBriefing,
  handleSaveBriefing,
  handleDeleteBriefing,
  handleDryRunBriefing,
  handleSendBriefingNow,
  calculateBriefingPreview,
  loadStaffList
}) => {
  const watchlistCustomers = customers.filter(c => c.isWatchlist && !c.isArchived);
  const boundDriversCount = staffList.filter(s => Boolean(s.line_user_id)).length;

  const resolveStaffName = (staffId: string, namesMap?: Record<string, string>) => {
    const found = staffList.find(s => s.userId === staffId);
    return found?.name || namesMap?.[staffId] || staffId;
  };

  const getRecipientLabel = (b: DailyBriefingConfig) => {
    if (b.groupBy === 'BY_DRIVER') return '依司機拆發';
    if (b.groupBy === 'SPECIFIC_STAFF') {
      const count = b.targetStaffIds?.length || 0;
      return count > 0 ? `指定同仁 ${count} 人` : '尚未指派同仁';
    }
    return '預設管理員';
  };

  // 第一層：列表頁（2 張預設卡 + 其他簡報）
  if (!editingBriefing) {
    const presetKinds: Array<'driver' | 'admin'> = ['driver', 'admin'];
    const matchedPresetIds = new Set(
      presetKinds
        .map(k => findBriefingForPreset(k)?.id)
        .filter((id): id is string => Boolean(id))
    );
    const otherBriefings = dailyBriefings.filter(
      (b, idx) => !matchedPresetIds.has(b.id || `briefing_${idx}`)
    );

    return (
      <div className="space-y-4 pb-20">
        {/* 常用簡報預設卡片 */}
        <div className="space-y-3">
          <div className="flex items-baseline justify-between px-1">
            <h3 className="text-xs font-bold text-slate-500">常用簡報</h3>
            <span className="text-[11px] text-slate-400">點開關與時間立即生效</span>
          </div>

          {presetKinds.map(kind => {
            const meta = briefingPresetMeta[kind];
            const bound = findBriefingForPreset(kind);
            const effective = bound || makeBriefingFromPreset(kind);
            const isActive = Boolean(bound?.enabled);
            const isCustom = effective.briefingMode === 'CUSTOM_TEMPLATE';
            const storeCount = (effective.includedCustomerIds || []).length;
            const scheduleSummary = summarizeScheduleDays(effective.schedule);

            return (
              <div
                key={kind}
                className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h4 className="font-bold text-slate-900 text-base leading-snug">
                      {meta.name}
                    </h4>
                    <p className="text-xs text-slate-500 mt-0.5">{meta.subtitle}</p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={isActive}
                    aria-label={isActive ? `停用${meta.name}` : `啟用${meta.name}`}
                    onClick={() => {
                      if (!isActive && isCustom && storeCount === 0) {
                        startEditingBriefing(effective);
                        setShowBriefingLayoutEditor(true);
                        showToast('請先挑選要通知的店家', 'warning');
                        return;
                      }
                      upsertBriefingPreset(kind, { enabled: !isActive });
                    }}
                    className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                      isActive ? 'bg-emerald-500' : 'bg-slate-300'
                    }`}
                  >
                    <span
                      className={`inline-block h-6 w-6 transform rounded-full bg-white shadow transition-transform ${
                        isActive ? 'translate-x-7' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                <div className="flex items-center gap-2.5">
                  <MorandiTimePicker
                    ariaLabel={`${meta.name}推播時間`}
                    sheetTitle={`${meta.name}推播時間`}
                    value={effective.timeToNotify || meta.defaultTime}
                    onChange={(val) => {
                      const nextTime = normalizeTime(val);
                      if (!nextTime) return;
                      upsertBriefingPreset(kind, { timeToNotify: nextTime });
                    }}
                    className="w-32 shrink-0"
                    triggerClassName="w-full min-h-[42px] px-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold text-slate-900 tabular-nums hover:border-[#CFCAC0] focus:border-morandi-blue focus:ring-2 focus:ring-morandi-blue/15 outline-none transition-all"
                  />
                  <span className="text-xs text-slate-500 truncate tabular-nums">
                    {scheduleSummary} · {getRecipientLabel(effective)}
                    {isCustom ? ` · ${storeCount > 0 ? `已選 ${storeCount} 家` : '尚未選店家'}` : ''}
                  </span>
                </div>

                <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => handleSendBriefingNow(effective)}
                    disabled={isSaving}
                    className="min-h-[38px] px-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    立即發送
                  </button>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleDryRunBriefing(effective)}
                      disabled={isSaving || isDryRunning}
                      className="min-h-[38px] px-2.5 text-xs font-semibold text-indigo-600 hover:bg-indigo-50 rounded-lg flex items-center gap-1 disabled:opacity-50 cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      診斷
                    </button>
                    <button
                      type="button"
                      onClick={() => startEditingBriefing(effective)}
                      className="min-h-[38px] px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
                    >
                      編輯
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* 其他出車簡報 */}
        {otherBriefings.length > 0 && (
          <div className="space-y-3 pt-2">
            <h3 className="text-xs font-bold text-slate-500 px-1">其他出車簡報</h3>
            <AnimatePresence mode="popLayout">
              {otherBriefings.map((briefing, idx) => {
                const bId = briefing.id || `briefing_${idx}`;
                const isCustom = briefing.briefingMode === 'CUSTOM_TEMPLATE';
                const storeCount = (briefing.includedCustomerIds || []).length;
                const scheduleSummary = summarizeScheduleDays(briefing.schedule);

                return (
                  <motion.div
                    layout
                    key={bId}
                    initial={{ opacity: 0, scale: 0.98, y: -12 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.15 } }}
                    transition={{ type: 'spring', stiffness: 300, damping: 25 }}
                    className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h4 className="font-bold text-slate-900 text-base truncate">
                          {briefing.name || '每日出車簡報'}
                        </h4>
                        <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                          {briefing.enabled ? '已啟用' : '未啟用'} · {scheduleSummary} {briefing.timeToNotify || '06:00'} · {getRecipientLabel(briefing)}
                        </p>
                        <p className="text-[11px] text-slate-400 mt-1">
                          {isCustom
                            ? `只發指定店家（自訂排序） · ${storeCount > 0 ? `已選 ${storeCount} 家` : '尚未選店家'}`
                            : '自動彙整全部店家'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteBriefing(bId)}
                        className="p-2 text-slate-400 hover:text-rose-600 rounded-lg cursor-pointer shrink-0"
                        title="刪除此出車簡報"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => handleSendBriefingNow(briefing)}
                        disabled={isSaving}
                        className="min-h-[38px] px-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" />
                        立即發送
                      </button>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleDryRunBriefing(briefing)}
                          disabled={isSaving || isDryRunning}
                          className="min-h-[38px] px-2.5 text-xs font-semibold text-indigo-600 hover:bg-indigo-50 rounded-lg flex items-center gap-1 disabled:opacity-50 cursor-pointer"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          診斷
                        </button>
                        <button
                          type="button"
                          onClick={() => startEditingBriefing(briefing)}
                          className="min-h-[38px] px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
                        >
                          編輯
                        </button>
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </div>
        )}

        <button
          type="button"
          onClick={handleCreateBriefing}
          className="w-full min-h-[48px] border border-dashed border-slate-300 rounded-2xl text-slate-600 hover:bg-slate-100/80 hover:border-slate-400 transition-colors flex items-center justify-center gap-2 text-sm font-bold cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          新增出車簡報
        </button>
      </div>
    );
  }

  // 第三層（方案 B）：獨立「自訂版面與排序」積木子頁
  if (showBriefingLayoutEditor) {
    return (
      <BriefingTemplateEditor
        briefing={editingBriefing}
        onChange={setEditingBriefing}
        customers={customers}
        previewText={calculateBriefingPreview(editingBriefing)}
        onBack={() => setShowBriefingLayoutEditor(false)}
      />
    );
  }

  // 第二層（方案 A）：極簡 3 區塊編輯頁
  const isCustomMode = editingBriefing.briefingMode === 'CUSTOM_TEMPLATE';
  const pickedCustomers = (editingBriefing.includedCustomerIds || [])
    .map(id => customers.find(c => c.id === id))
    .filter((c): c is Customer => Boolean(c));

  const toggleBriefingDay = (dayVal: string) => {
    const curr = [...(editingBriefing.schedule || [])];
    const next = curr.includes(dayVal)
      ? curr.filter(d => d !== dayVal)
      : [...curr, dayVal];
    setEditingBriefing({ ...editingBriefing, schedule: next });
  };

  const toggleBriefingStaff = (staff: StaffOption) => {
    const currIds = [...(editingBriefing.targetStaffIds || [])];
    const exists = currIds.includes(staff.userId);
    const nextIds = exists
      ? currIds.filter(id => id !== staff.userId)
      : [...currIds, staff.userId];
    const nextNames = { ...(editingBriefing.targetStaffNames || {}) };
    if (exists) {
      delete nextNames[staff.userId];
    } else {
      nextNames[staff.userId] = staff.name;
    }
    setEditingBriefing({
      ...editingBriefing,
      targetStaffIds: nextIds,
      targetStaffNames: nextNames
    });
  };

  const toggleCustomTotals = (checked: boolean) => {
    let nextTpl = editingBriefing.customTemplate || '';
    if (!checked && nextTpl.includes('{{總備貨小計}}')) {
      nextTpl = nextTpl
        .split('\n')
        .filter(line => line.trim() !== '{{總備貨小計}}')
        .join('\n')
        .replace(/\{\{總備貨小計\}\}/g, '')
        .trim();
    }
    setEditingBriefing({
      ...editingBriefing,
      customIncludeItemTotals: checked,
      customTemplate: nextTpl
    });
  };

  const filteredStaff = staffList.filter(s => {
    const q = briefingStaffSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      String(s.name || '').toLowerCase().includes(q) ||
      String(s.username || '').toLowerCase().includes(q)
    );
  });

  const advancedCount =
    (editingBriefing.includeTripInfo === true ? 1 : 0) +
    (editingBriefing.includeDeliveryTime === true ? 1 : 0) +
    (!isCustomMode && editingBriefing.watchlistMissingOnlyRegular === false ? 1 : 0) +
    (editingBriefing.groupBy === 'BY_DRIVER' && editingBriefing.fallbackToAdminIfUnassigned === false ? 1 : 0);

  return (
    <div className="space-y-4 pb-16">
      {/* 頂部返回列 */}
      <div className="flex items-center justify-between gap-2 bg-white px-3.5 py-2.5 rounded-2xl border border-slate-200">
        <button
          type="button"
          onClick={cancelEditingBriefing}
          className="text-xs font-bold text-slate-600 hover:text-slate-900 px-2 py-1.5 rounded-lg hover:bg-slate-100 cursor-pointer"
        >
          ← 返回列表
        </button>
        <span className="text-xs font-bold text-rose-600">
          {dailyBriefings.some(b => b.id === editingBriefing.id) ? '編輯出車簡報' : '新增出車簡報'}
        </span>
      </div>

      {/* 名稱 + 啟用開關 */}
      <div className="bg-white rounded-2xl p-4 border border-slate-200 flex items-center gap-3">
        <div className="flex-1 min-w-0">
          <label className="block text-xs font-medium text-slate-500 mb-1">簡報名稱</label>
          <input
            type="text"
            value={editingBriefing.name || ''}
            onChange={e => setEditingBriefing({ ...editingBriefing, name: e.target.value })}
            placeholder="例如：早班司機出車單"
            className="w-full min-h-[44px] px-3 bg-slate-50 border border-slate-200 rounded-xl font-bold text-base text-slate-900 outline-none focus:border-slate-400"
          />
        </div>
        <div className="pt-5 shrink-0">
          <button
            type="button"
            role="switch"
            aria-checked={editingBriefing.enabled}
            aria-label={editingBriefing.enabled ? '停用簡報' : '啟用簡報'}
            onClick={() => setEditingBriefing({ ...editingBriefing, enabled: !editingBriefing.enabled })}
            className={`relative inline-flex h-8 w-14 items-center rounded-full transition-colors cursor-pointer ${
              editingBriefing.enabled ? 'bg-emerald-500' : 'bg-slate-300'
            }`}
          >
            <span
              className={`inline-block h-6 w-6 transform rounded-full bg-white shadow transition-transform ${
                editingBriefing.enabled ? 'translate-x-7' : 'translate-x-1'
              }`}
            />
          </button>
        </div>
      </div>

      {/* 模式切換（預設第一項：只發指定店家（自訂排序）） */}
      <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-2xl">
        <button
          type="button"
          onClick={() => setEditingBriefing({ ...editingBriefing, briefingMode: 'CUSTOM_TEMPLATE' })}
          className={`min-h-[44px] px-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
            isCustomMode
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-500 hover:text-slate-700'
          }`}
        >
          只發指定店家（自訂排序）
        </button>
        <button
          type="button"
          onClick={() => setEditingBriefing({ ...editingBriefing, briefingMode: 'STANDARD_ALL' })}
          className={`min-h-[44px] px-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
            !isCustomMode
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-500 hover:text-slate-700'
          }`}
        >
          自動彙整全部店家
        </button>
      </div>

      {/* 1. 何時發 */}
      <section className="bg-white rounded-2xl p-4 border border-slate-200 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Clock className="w-4 h-4 text-slate-500" />
            <span>何時發</span>
          </h3>
          <span className="text-xs text-slate-500 tabular-nums">
            {summarizeScheduleDays(editingBriefing.schedule)} · {editingBriefing.timeToNotify || '06:00'}
          </span>
        </div>

        <div className="grid grid-cols-7 gap-1.5">
          {DAYS_LIST.map(d => {
            const active = (editingBriefing.schedule || []).includes(d.val);
            return (
              <button
                key={d.val}
                type="button"
                onClick={() => toggleBriefingDay(d.val)}
                className={`min-h-[44px] rounded-xl font-bold text-sm transition-colors cursor-pointer ${
                  active ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                }`}
              >
                {d.label}
              </button>
            );
          })}
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1.5">推播時間</label>
          <MorandiTimePicker
            ariaLabel="推播時間"
            sheetTitle="選擇推播時間"
            value={editingBriefing.timeToNotify || '06:00'}
            onChange={(val) => {
              const nextVal = normalizeTime(val);
              setEditingBriefing({ ...editingBriefing, timeToNotify: nextVal });
            }}
            triggerClassName="w-full min-h-[44px] px-3 bg-slate-50 border border-slate-200 rounded-xl text-base font-bold text-slate-900 tabular-nums hover:border-[#CFCAC0] focus:border-morandi-blue focus:ring-2 focus:ring-morandi-blue/15 outline-none transition-all"
          />
        </div>
      </section>

      {/* 2. 給誰 */}
      <section className="bg-white rounded-2xl p-4 border border-slate-200 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Users className="w-4 h-4 text-slate-500" />
            <span>給誰</span>
          </h3>
          <span className="text-xs text-slate-500 tabular-nums">已綁定 LINE {boundDriversCount} 人</span>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {(
            [
              { id: 'BY_DRIVER', label: '依司機拆發', hint: '各看各的單' },
              { id: 'BY_TRIP', label: '管理員', hint: '預設帳號' },
              { id: 'SPECIFIC_STAFF', label: '指定同仁', hint: '自行勾選' }
            ] as const
          ).map(opt => {
            const active = editingBriefing.groupBy === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setEditingBriefing({ ...editingBriefing, groupBy: opt.id })}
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

        {editingBriefing.groupBy === 'SPECIFIC_STAFF' && (
          <div className="pt-2 border-t border-slate-100 space-y-2.5">
            {(editingBriefing.targetStaffIds || []).length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {(editingBriefing.targetStaffIds || []).map(id => {
                  const staffObj = staffList.find(s => s.userId === id);
                  return (
                    <span
                      key={id}
                      className="inline-flex items-center gap-1 bg-amber-50 text-amber-900 border border-amber-200 text-xs font-bold px-2.5 py-1 rounded-lg"
                    >
                      <span>{resolveStaffName(id, editingBriefing.targetStaffNames)}</span>
                      <button
                        type="button"
                        onClick={() => {
                          if (staffObj) {
                            toggleBriefingStaff(staffObj);
                          } else {
                            const nextIds = (editingBriefing.targetStaffIds || []).filter(x => x !== id);
                            const nextNames = { ...(editingBriefing.targetStaffNames || {}) };
                            delete nextNames[id];
                            setEditingBriefing({ ...editingBriefing, targetStaffIds: nextIds, targetStaffNames: nextNames });
                          }
                        }}
                        className="text-amber-700 hover:text-rose-600 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  );
                })}
              </div>
            )}

            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-slate-500">勾選接收同仁</span>
              <button
                type="button"
                onClick={loadStaffList}
                disabled={isLoadingStaff}
                className="text-xs font-bold text-slate-600 hover:text-slate-900 flex items-center gap-1 disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 ${isLoadingStaff ? 'animate-spin' : ''}`} />
                重新載入
              </button>
            </div>

            {staffList.length > 4 && (
              <input
                type="text"
                value={briefingStaffSearch}
                onChange={e => setBriefingStaffSearch(e.target.value)}
                placeholder="搜尋姓名或帳號..."
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs outline-none focus:border-slate-400"
              />
            )}

            {isLoadingStaff && staffList.length === 0 ? (
              <p className="text-xs text-slate-400 py-2">正在載入系統用戶列表...</p>
            ) : staffList.length === 0 ? (
              <div className="text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
                {staffLoadError ? `載入失敗：${staffLoadError}` : '尚無可用的系統用戶資料'}
              </div>
            ) : filteredStaff.length === 0 ? (
              <p className="text-xs text-slate-400 py-2">找不到符合「{briefingStaffSearch}」的用戶</p>
            ) : (
              <div className="grid grid-cols-2 gap-2 max-h-44 overflow-y-auto">
                {filteredStaff.map(s => {
                  const isSelected = (editingBriefing.targetStaffIds || []).includes(s.userId);
                  const hasLine = Boolean(s.line_user_id);
                  return (
                    <button
                      key={s.userId}
                      type="button"
                      disabled={!hasLine}
                      onClick={() => toggleBriefingStaff(s)}
                      className={`min-h-[48px] text-left px-3 py-2 rounded-xl text-xs border transition-colors ${
                        !hasLine
                          ? 'bg-slate-50 text-slate-400 border-slate-200 opacity-60 cursor-not-allowed'
                          : isSelected
                          ? 'bg-amber-50 border-amber-500 text-amber-900 font-bold cursor-pointer'
                          : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300 cursor-pointer'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="truncate font-semibold">{s.name}</span>
                        <span className="text-[10px] text-slate-400 shrink-0">{getRoleLabel(s.role)}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">{hasLine ? '已綁定' : '未綁定'}</div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>

      {/* 3. 要帶哪些資料 */}
      <section className="bg-white rounded-2xl p-4 border border-slate-200 space-y-3">
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
          <FileText className="w-4 h-4 text-slate-500" />
          <span>要帶哪些資料</span>
        </h3>

        {isCustomMode ? (
          <div className="space-y-3">
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-800">
                  {pickedCustomers.length > 0
                    ? `已選 ${pickedCustomers.length} 家店家`
                    : '尚未挑選店家'}
                </div>
                <p className="text-xs text-slate-500 mt-0.5 truncate">
                  {pickedCustomers.length > 0
                    ? pickedCustomers.slice(0, 3).map(c => c.name).join('、') + (pickedCustomers.length > 3 ? '…' : '')
                    : '點右側按鈕挑選店家與調整排序'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowBriefingLayoutEditor(true)}
                className="shrink-0 min-h-[40px] px-3.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer"
              >
                自訂版面與排序 →
              </button>
            </div>

            <label className="flex items-center justify-between gap-3 py-1 text-sm text-slate-700 cursor-pointer">
              <span>附上總備貨量小計</span>
              <input
                type="checkbox"
                checked={editingBriefing.customIncludeItemTotals === true}
                onChange={e => toggleCustomTotals(e.target.checked)}
                className="w-5 h-5 rounded accent-slate-900 cursor-pointer"
              />
            </label>
          </div>
        ) : (
          <div className="space-y-2.5">
            <label className="flex items-center justify-between gap-3 py-1 text-sm text-slate-700 cursor-pointer">
              <span>附上總備貨量小計</span>
              <input
                type="checkbox"
                checked={editingBriefing.includeItemTotals !== false}
                onChange={e => setEditingBriefing({ ...editingBriefing, includeItemTotals: e.target.checked })}
                className="w-5 h-5 rounded accent-slate-900 cursor-pointer"
              />
            </label>
            <label className="flex items-center justify-between gap-3 py-1 text-sm text-slate-700 cursor-pointer">
              <span>附上易漏盯哨無單確認（發管理員）</span>
              <input
                type="checkbox"
                checked={editingBriefing.includeWatchlistMissingCheck !== false}
                onChange={e => setEditingBriefing({ ...editingBriefing, includeWatchlistMissingCheck: e.target.checked })}
                className="w-5 h-5 rounded accent-slate-900 cursor-pointer"
              />
            </label>
          </div>
        )}

        <div className="pt-3 border-t border-slate-100">
          <div className="text-xs font-medium text-slate-500 mb-1.5">LINE 訊息預覽</div>
          <pre className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap font-sans bg-slate-50 p-3 rounded-xl max-h-44 overflow-y-auto">
            {calculateBriefingPreview(editingBriefing)}
          </pre>
        </div>
      </section>

      {/* 折疊式進階設定 */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <button
          type="button"
          onClick={() => setShowBriefingAdvanced(v => !v)}
          className="w-full min-h-[52px] px-4 py-3 flex items-center justify-between text-left hover:bg-slate-50 cursor-pointer"
        >
          <div className="flex items-center gap-2 min-w-0">
            {showBriefingAdvanced ? (
              <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
            ) : (
              <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
            )}
            <span className="text-sm font-bold text-slate-800 whitespace-nowrap">進階設定</span>
            <span className="text-xs text-slate-400 truncate">
              {advancedCount > 0 ? `已調整 ${advancedCount} 項` : '趟數、配送時間、例外處理'}
            </span>
          </div>
        </button>

        {showBriefingAdvanced && (
          <div className="px-4 pb-4 pt-3 border-t border-slate-100 space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 bg-slate-50 px-3 py-2.5 rounded-xl border border-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editingBriefing.includeTripInfo === true}
                  onChange={e => setEditingBriefing({ ...editingBriefing, includeTripInfo: e.target.checked })}
                  className="rounded accent-slate-900"
                />
                <span>顯示趟數資訊</span>
              </label>
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 bg-slate-50 px-3 py-2.5 rounded-xl border border-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editingBriefing.includeDeliveryTime === true}
                  onChange={e => setEditingBriefing({ ...editingBriefing, includeDeliveryTime: e.target.checked })}
                  className="rounded accent-slate-900"
                />
                <span>顯示配送時間</span>
              </label>
            </div>

            {editingBriefing.groupBy === 'BY_DRIVER' && (
              <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editingBriefing.fallbackToAdminIfUnassigned !== false}
                  onChange={e => setEditingBriefing({ ...editingBriefing, fallbackToAdminIfUnassigned: e.target.checked })}
                  className="rounded accent-slate-900"
                />
                <span>未指派司機或未綁定 LINE 時併入管理員摘要</span>
              </label>
            )}

            {!isCustomMode && editingBriefing.includeWatchlistMissingCheck !== false && (
              <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editingBriefing.watchlistMissingOnlyRegular !== false}
                  onChange={e => setEditingBriefing({ ...editingBriefing, watchlistMissingOnlyRegular: e.target.checked })}
                  className="rounded accent-slate-900"
                />
                <span>無單確認僅檢查固定預訂客（排除臨時散客）</span>
              </label>
            )}

            <p className="text-xs text-slate-500 bg-slate-50 rounded-xl px-3 py-2">
              目前易漏盯哨店家：{watchlistCustomers.length} 家（可至「客戶管理 → 編輯客戶」調整）。
            </p>
          </div>
        )}
      </div>

      {/* 底部操作列（只留 2 顆：試算預覽 + 儲存） */}
      <div className="flex gap-3 pt-2 pb-6">
        <button
          type="button"
          onClick={() => handleDryRunBriefing(editingBriefing)}
          disabled={isSaving || isDryRunning}
          className="flex-1 min-h-[48px] bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold text-sm flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
        >
          <Sparkles className="w-4 h-4" />
          試算預覽
        </button>
        <button
          type="button"
          onClick={handleSaveBriefing}
          disabled={isSaving}
          className="flex-1 min-h-[48px] bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-bold text-sm flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
        >
          <Save className="w-4 h-4" />
          儲存
        </button>
      </div>
    </div>
  );
};
