import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X,
  Plus,
  BellRing,
  Trash2,
  Save,
  MessageCircle,
  AlertCircle,
  Sparkles,
  RefreshCw,
  CheckCircle2,
  Users,
  Send,
  ClipboardCheck,
  Edit3,
  Calendar,
  ChevronDown,
  ChevronRight,
  Clock,
  FileText
} from 'lucide-react';
import {
  Customer,
  Product,
  ReminderRule,
  ReminderDateMode,
  ReminderRecipientMode,
  DailyBriefingConfig
} from '../types';
import { NotificationLogViewer } from './NotificationLogViewer';
import { DiagnosticFunnelModal } from './DiagnosticFunnelModal';
import { BriefingTemplateEditor } from './Notification/BriefingTemplateEditor';
import { BriefingTab, StaffOption } from './Notification/BriefingTab';
import { MorandiSelect } from './ui/MorandiSelect';
import { MorandiTimePicker } from './ui/MorandiTimePicker';
import { NotificationSettingsTab } from './Notification/NotificationSettingsTab';
import {
  RuleBuilder,
  QUICK_PRESET_META,
  QuickPresetKind,
  createRuleFromPreset,
  findRuleForPreset,
  summarizeScheduleDays
} from './Notification/RuleBuilder';
import { container } from '../core/di/AppContainer';
import { fetchWithRetry } from '../utils/fetchUtils';
import { getAuthToken } from '../utils/authStorage';
import { getRoleLabel } from '../utils/roles';
import { showToast } from '../utils/toast';
import { useAuth } from '../context/AuthContext';
import { broadcastDataChange } from '../services/firebaseSync';
import { useSettingsStore, DEFAULT_DAILY_BRIEFING } from '../store/useSettingsStore';
import { useLogStore } from '../store/useLogStore';

// 1. 取得該規則下次執行的具體 Date 物件
function getNextRunDate(schedule: string | string[], timeToNotify: string): Date | null {
  if (!timeToNotify) return null;
  
  const now = new Date();
  const [hourStr, minuteStr] = timeToNotify.split(':');
  const targetHour = parseInt(hourStr, 10);
  const targetMinute = parseInt(minuteStr || '0', 10);

  // 轉換排程為數字陣列 (0=星期日, 1=星期一...)
  const targetDays = schedule === '每天' 
    ? [0, 1, 2, 3, 4, 5, 6] 
    : (Array.isArray(schedule) ? schedule.map(Number) : [Number(schedule)]);

  if (targetDays.length === 0 || isNaN(targetDays[0])) return null;

  // 從今天開始往後推 7 天內，找出最近的一個觸發時間
  for (let i = 0; i <= 7; i++) {
    const checkDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    const dayOfWeek = checkDate.getDay();

    if (targetDays.includes(dayOfWeek)) {
      checkDate.setHours(targetHour, targetMinute, 0, 0);
      // 如果時間是大於現在的 (也就是未來的時間)，這就是最接近的下一班車
      if (checkDate > now) {
         return checkDate;
      }
    }
  }
  return null;
}

// 2. 將 Date 物件轉為「今天 19:00 (約 2 小時 15 分後)」的格式
function formatNextRunText(nextRun: Date | null): string {
  if (!nextRun) return "無法計算預計時間";
  const now = new Date();
  const diffMs = nextRun.getTime() - now.getTime();
  const diffMinutes = Math.floor(diffMs / (1000 * 60));
  const hours = Math.floor(diffMinutes / 60);
  const mins = diffMinutes % 60;
  
  const isToday = nextRun.getDate() === now.getDate();
  const isTomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getDate() === nextRun.getDate();
  
  let dayStr = "";
  if (isToday) dayStr = "今天";
  else if (isTomorrow) dayStr = "明天";
  else {
    const days = ['日', '一', '二', '三', '四', '五', '六'];
    dayStr = `星期${days[nextRun.getDay()]}`;
  }

  const timeStr = `${String(nextRun.getHours()).padStart(2, '0')}:${String(nextRun.getMinutes()).padStart(2, '0')}`;
  
  if (hours === 0 && mins === 0) return `預計下次執行：${dayStr} ${timeStr} (即將執行)`;
  if (hours === 0) return `預計下次執行：${dayStr} ${timeStr} (約 ${mins} 分後)`;
  return `預計下次執行：${dayStr} ${timeStr} (約 ${hours} 小時 ${mins} 分後)`;
}

// 實時更新的下一班車徽章元件
const NextRunIndicator = ({ rule }: { rule: ReminderRule }) => {
  const [, setNow] = useState(new Date());

  useEffect(() => {
    // 設定每 60 秒喚醒一次，重新設定當下時間來重算倒數
    const timer = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);

  if (!rule.isActive) {
    return (
      <div className="mt-1 flex items-center gap-1.5 text-[12px] text-slate-400 font-medium">
         <span className="w-2 h-2 rounded-full bg-slate-300"></span>
         規則已停用，暫且停止排程
      </div>
    );
  }

  const nextRunDate = getNextRunDate(rule.schedule, rule.timeToNotify);
  const text = formatNextRunText(nextRunDate);

  return (
    <div className="mt-1 flex items-center gap-1.5 text-[12px] text-emerald-600 font-medium">
       <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shadow-[0_0_8px_rgba(52,211,153,0.8)]"></span>
       {text}
    </div>
  );
};

interface Props {
  isOpen: boolean;
  onClose: () => void;
  customers: Customer[];
  products: Product[];
  lineChannelToken: string;
  setLineChannelToken: (token: string) => void;
  lineUserId: string;
  setLineUserId: (id: string) => void;
  apiEndpoint: string;
}

export const NotificationCenterModal: React.FC<Props> = ({
  isOpen,
  onClose,
  customers,
  products,
  lineChannelToken,
  setLineChannelToken,
  lineUserId,
  setLineUserId,
  apiEndpoint
}) => {
  const { 
    rules, 
    lineChannelToken: storeLineChannelToken, 
    lineUserId: storeLineUserId, 
    lineLiffId: storeLineLiffId,
    dailyBriefing,
    dailyBriefings,
    hasCloudUpdate, 
    setRules, 
    setLineLiffId,
    setDailyBriefings,
    resetCloudUpdateFlag 
  } = useSettingsStore();

  const [liffIdInput, setLiffIdInput] = useState(() => {
    const envId = String((import.meta as any).env?.VITE_LIFF_ID || '').trim();
    return (storeLineLiffId || localStorage.getItem('nm_liff_id') || envId || '').trim();
  });

  useEffect(() => {
    if (storeLineLiffId && storeLineLiffId !== liffIdInput) {
      setLiffIdInput(storeLineLiffId);
    }
  }, [storeLineLiffId]);

  const [activeTab, setActiveTab] = useState<'rules' | 'briefing' | 'settings' | 'logs'>('rules');
  const [editingRule, setEditingRule] = useState<ReminderRule | null>(null);
  const [editingBriefing, setEditingBriefing] = useState<DailyBriefingConfig | null>(null);
  const [showBriefingLayoutEditor, setShowBriefingLayoutEditor] = useState(false);
  const [showBriefingAdvanced, setShowBriefingAdvanced] = useState(false);
  const [briefingStaffSearch, setBriefingStaffSearch] = useState('');
  const [dryRunBriefingTarget, setDryRunBriefingTarget] = useState<DailyBriefingConfig | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [edgeConfigured, setEdgeConfigured] = useState(false);
  const [edgeSecretInput, setEdgeSecretInput] = useState('');
  const [firebaseDbAuthInput, setFirebaseDbAuthInput] = useState('');
  const [isSyncingEdgeMirror, setIsSyncingEdgeMirror] = useState(false);
  const [staffList, setStaffList] = useState<StaffOption[]>([]);
  const [isLoadingStaff, setIsLoadingStaff] = useState(false);
  const [staffLoadError, setStaffLoadError] = useState<string | null>(null);
  const { setUnreadLogs } = useLogStore();
  const { apiFetch } = useAuth();

  useEffect(() => {
    if (activeTab === 'logs') {
      setUnreadLogs(false);
    }
  }, [activeTab, setUnreadLogs]);
  
  const [isFunnelOpen, setIsFunnelOpen] = useState(false);
  const [isDryRunning, setIsDryRunning] = useState(false);
  const [dryRunResult, setDryRunResult] = useState<any>(null);
  const [currentDryRunRuleId, setCurrentDryRunRuleId] = useState<string | null>(null);

  const normalizeStaffArray = (rawList: any[]): StaffOption[] =>
    rawList
      .filter((u: any) => !u?.status || ['ACTIVE', 'TRUE', ''].includes(String(u.status).trim().toUpperCase()))
      .map((s: any) => ({
        userId: String(s.userId || s.id || s.username || '').trim(),
        username: String(s.username || s.userId || s.name || '').trim(),
        name: String(s.name || s.username || s.userId || '未命名用戶').trim(),
        role: String(s.role || 'staff').trim().toLowerCase(),
        line_user_id: String(s.line_user_id || s.lineUserId || '').trim()
      }))
      .filter((s: StaffOption) => Boolean(s.userId));

  const extractUsersFromPayload = (res: any): any[] | null => {
    if (!res) return null;
    const candidate =
      res.users ||
      res.staff ||
      res.data?.users ||
      res.data?.staff ||
      (Array.isArray(res.data) ? res.data : null);
    return Array.isArray(candidate) ? candidate : null;
  };

  const loadStaffList = React.useCallback(async () => {
    setIsLoadingStaff(true);
    setStaffLoadError(null);
    try {
      // 1. 透過 AuthContext apiFetch（自動帶入 APP_TOKEN / APP_SESSION_TOKEN 與解構 GAS data 包裝）
      const allRes = await apiFetch('getAllUsers');
      const allArr = extractUsersFromPayload(allRes);
      if (allRes?.success && allArr && allArr.length > 0) {
        setStaffList(normalizeStaffArray(allArr));
        return;
      }

      const staffRes = await apiFetch('getStaffList');
      const staffArr = extractUsersFromPayload(staffRes);
      if (staffRes?.success && staffArr && staffArr.length > 0) {
        setStaffList(normalizeStaffArray(staffArr));
        return;
      }

      // 2. 若外部傳入的 apiEndpoint 與 AuthContext 不同，補查一次指定端點並相容 data.staff 包裝
      if (apiEndpoint) {
        const token = getAuthToken() || '';
        for (const action of ['getAllUsers', 'getStaffList']) {
          try {
            const resp = await fetchWithRetry(apiEndpoint, {
              method: 'POST',
              headers: { 'Content-Type': 'text/plain;charset=utf-8' },
              body: JSON.stringify({ action, token, data: {} })
            });
            const json = await resp.json();
            const arr = extractUsersFromPayload(json);
            if ((json?.success || json?.data?.success) && arr && arr.length > 0) {
              setStaffList(normalizeStaffArray(arr));
              return;
            }
          } catch {
            // continue fallback
          }
        }
      }

      const errText = staffRes?.error || allRes?.error || staffRes?.data?.error || allRes?.data?.error || null;
      if (errText) {
        setStaffLoadError(String(errText));
      } else {
        setStaffList([]);
      }
    } catch (e: any) {
      setStaffLoadError(e?.message || '載入系統用戶失敗');
    } finally {
      setIsLoadingStaff(false);
    }
  }, [apiFetch, apiEndpoint]);

  useEffect(() => {
    if (isOpen) {
      resetCloudUpdateFlag();
      if (activeTab === 'logs') {
        setUnreadLogs(false);
      }
      loadStaffList();
      if (apiEndpoint) {
        apiFetch('getEdgeConfigStatus')
          .then((res: any) => {
            const payload = res?.data && typeof res.data === 'object' ? { ...res.data, ...res } : res;
            if (payload?.success) {
              setEdgeConfigured(Boolean(payload.configured));
            }
          })
          .catch(() => {});
      }
    } else {
      setEditingBriefing(null);
      setEditingRule(null);
    }
  }, [isOpen, resetCloudUpdateFlag, activeTab, setUnreadLogs, loadStaffList, apiEndpoint, apiFetch]);

  useEffect(() => {
    if (hasCloudUpdate) {
      if (editingRule || editingBriefing) {
        // 使用者正在編輯中：靜靜等待，不改變其正在編輯的內容
      } else {
        // 使用者沒有在編輯：利用 AnimatePresence 讓列表自行觸發動畫刷新
      }
      resetCloudUpdateFlag();
    }
  }, [hasCloudUpdate, editingRule, editingBriefing, resetCloudUpdateFlag]);

  const saveToGas = async (
    currentRules: ReminderRule[],
    channelToken: string,
    userId: string,
    throwOnError = false,
    briefingsOverride?: DailyBriefingConfig[],
    liffIdOverride?: string
  ) => {
    const store = useSettingsStore.getState();
    const nextBriefings = briefingsOverride ?? store.dailyBriefings;
    const primaryBriefing = nextBriefings[0] || DEFAULT_DAILY_BRIEFING;
    const resolvedLiffId = (liffIdOverride !== undefined ? liffIdOverride : (liffIdInput || store.lineLiffId || '')).trim();
    store.setRules(currentRules);
    store.setLineSettings(channelToken, userId, resolvedLiffId);
    store.setDailyBriefings(nextBriefings);

    if (!apiEndpoint) return;
    setIsSaving(true);
    store.setSavingToCloud(true);
    try {
      container.updateApiEndpoint(apiEndpoint);
      await container.apiClient.post('saveSettings', {
        rules: currentRules,
        lineChannelToken: channelToken,
        lineUserId: userId,
        lineLiffId: resolvedLiffId,
        dailyBriefings: nextBriefings,
        dailyBriefing: primaryBriefing
      });
      // 寫入完成後再次刷新本地鎖定時間窗，避免隨後的同步拉取到舊快照覆蓋
      useSettingsStore.getState().markLocalUpdate();
      // 廣播給其他裝置更新設定與規則
      broadcastDataChange();
    } catch(e) {
      console.error(e);
      if (throwOnError) throw e;
    } finally {
      useSettingsStore.getState().markLocalUpdate();
      useSettingsStore.getState().setSavingToCloud(false);
      setIsSaving(false);
    }
  };

  const saveRules = (newRules: ReminderRule[]) => {
    setRules(newRules); // Store 狀態改變 -> 畫面瞬間更新
    
    // 呼叫原本的 API 同步給 GAS
    saveToGas(newRules, storeLineChannelToken ?? lineChannelToken, storeLineUserId ?? lineUserId);
  };
  
  const handleDryRunRule = async (ruleId: string, rulesOverride?: ReminderRule[]) => {
    const activeRules = rulesOverride || rules;
    const targetRule = activeRules.find(r => r.id === ruleId);
    const needsDefaultAdminId = !targetRule?.recipientMode || targetRule.recipientMode === 'DEFAULT_ADMIN';
    if (!apiEndpoint || !lineChannelToken || (needsDefaultAdminId && !lineUserId)) {
      showToast(needsDefaultAdminId ? '請填寫完整 Token 與預設 User ID' : '請先填寫 LINE Channel Access Token', 'warning');
      return;
    }
    
    setIsFunnelOpen(true);
    setIsDryRunning(true);
    setDryRunResult(null);
    setCurrentDryRunRuleId(ruleId);
    
    try {
      container.updateApiEndpoint(apiEndpoint);
      await saveToGas(activeRules, lineChannelToken, lineUserId);
      const res = await container.logRepo.runDryRun(ruleId);
      if (res?.data) {
        setDryRunResult(res.data);
      } else {
        // Fallback for API structure changes
        setDryRunResult(res);
      }
    } catch(err: any) {
      console.error(err);
      showToast('推演時發生錯誤: ' + err.message, 'error');
      setIsFunnelOpen(false);
    } finally {
      setIsDryRunning(false);
    }
  };

  const handleCreateBriefing = () => {
    setBriefingStaffSearch('');
    setShowBriefingLayoutEditor(false);
    setShowBriefingAdvanced(false);
    setEditingBriefing({
      ...DEFAULT_DAILY_BRIEFING,
      id: `briefing_${Date.now()}`,
      name: `出車簡報 ${dailyBriefings.length + 1}`,
      enabled: true,
      schedule: ['1', '2', '3', '4', '5', '6'],
      timeToNotify: '06:00',
      briefingMode: 'CUSTOM_TEMPLATE',
      includedCustomerIds: [],
      customTemplate: '🚚【今日重點出車】{{今日日期}}\n{{總備貨小計}}',
      customIncludeItemTotals: true,
      emptyStoreBehavior: 'HIDE_LINE',
      targetStaffIds: [],
      targetStaffNames: {}
    });
  };

  const startEditingBriefing = (target: DailyBriefingConfig) => {
    setBriefingStaffSearch('');
    setShowBriefingLayoutEditor(false);
    setShowBriefingAdvanced(
      target.includeTripInfo === true ||
        target.includeDeliveryTime === true ||
        target.watchlistMissingOnlyRegular === false ||
        target.fallbackToAdminIfUnassigned === false
    );
    setEditingBriefing({
      ...DEFAULT_DAILY_BRIEFING,
      ...target,
      id: target.id || `briefing_${Date.now()}`,
      name: target.name || '每日出車簡報'
    });
  };

  const cancelEditingBriefing = () => {
    setShowBriefingLayoutEditor(false);
    setEditingBriefing(null);
  };

  const BRIEFING_PRESET_META: Record<
    'driver' | 'admin',
    {
      id: string;
      name: string;
      subtitle: string;
      defaultTime: string;
      groupBy: DailyBriefingConfig['groupBy'];
      briefingMode: DailyBriefingConfig['briefingMode'];
    }
  > = {
    driver: {
      id: 'preset_briefing_driver',
      name: '早班司機出車單',
      subtitle: '依指派司機自動拆發 · 只發指定店家（自訂排序）',
      defaultTime: '06:00',
      groupBy: 'BY_DRIVER',
      briefingMode: 'CUSTOM_TEMPLATE'
    },
    admin: {
      id: 'preset_briefing_admin',
      name: '內勤總表',
      subtitle: '發給預設管理員 · 自動彙整全部店家',
      defaultTime: '06:30',
      groupBy: 'BY_TRIP',
      briefingMode: 'STANDARD_ALL'
    }
  };

  const findBriefingForPreset = (kind: 'driver' | 'admin'): DailyBriefingConfig | undefined => {
    const meta = BRIEFING_PRESET_META[kind];
    return (
      dailyBriefings.find(b => b.id === meta.id) ||
      dailyBriefings.find(b => b.name === meta.name)
    );
  };

  const makeBriefingFromPreset = (kind: 'driver' | 'admin', patch?: Partial<DailyBriefingConfig>): DailyBriefingConfig => {
    const meta = BRIEFING_PRESET_META[kind];
    const isCustom = meta.briefingMode === 'CUSTOM_TEMPLATE';
    return {
      ...DEFAULT_DAILY_BRIEFING,
      id: meta.id,
      name: meta.name,
      enabled: false,
      schedule: ['1', '2', '3', '4', '5', '6'],
      timeToNotify: meta.defaultTime,
      groupBy: meta.groupBy,
      briefingMode: meta.briefingMode,
      includedCustomerIds: [],
      customTemplate: isCustom ? '🚚【今日重點出車】{{今日日期}}\n{{總備貨小計}}' : DEFAULT_DAILY_BRIEFING.customTemplate,
      customIncludeItemTotals: isCustom,
      includeItemTotals: true,
      includeWatchlistMissingCheck: true,
      watchlistMissingOnlyRegular: true,
      fallbackToAdminIfUnassigned: true,
      emptyStoreBehavior: 'HIDE_LINE',
      targetStaffIds: [],
      targetStaffNames: {},
      ...patch
    };
  };

  const upsertBriefingPreset = async (
    kind: 'driver' | 'admin',
    patch: Partial<DailyBriefingConfig>
  ) => {
    const existing = findBriefingForPreset(kind);
    const updated = existing
      ? { ...DEFAULT_DAILY_BRIEFING, ...existing, ...patch }
      : makeBriefingFromPreset(kind, patch);
    const nextList = existing
      ? dailyBriefings.map(b => (b.id === existing.id ? updated : b))
      : [...dailyBriefings, updated];
    setDailyBriefings(nextList);
    try {
      await saveToGas(
        rules,
        storeLineChannelToken ?? lineChannelToken,
        storeLineUserId ?? lineUserId,
        false,
        nextList
      );
    } catch (e: any) {
      showToast('儲存簡報設定失敗：' + (e?.message || '網路異常'), 'error');
    }
  };

  const upsertBriefingList = (target: DailyBriefingConfig): { finalized: DailyBriefingConfig; nextList: DailyBriefingConfig[] } => {
    const finalized: DailyBriefingConfig = {
      ...DEFAULT_DAILY_BRIEFING,
      ...target,
      id: target.id || `briefing_${Date.now()}`,
      name: (target.name || '').trim() || '每日出車簡報'
    };
    const exists = dailyBriefings.some(b => b.id === finalized.id);
    const nextList = exists
      ? dailyBriefings.map(b => (b.id === finalized.id ? finalized : b))
      : [...dailyBriefings, finalized];
    return { finalized, nextList };
  };

  const validateBriefingBeforeSend = (target: DailyBriefingConfig): boolean => {
    const activeToken = (storeLineChannelToken || lineChannelToken || '').trim();
    const activeUserId = (storeLineUserId || lineUserId || '').trim();
    if (!apiEndpoint || !activeToken) {
      showToast('請先於「LINE 設定」填寫 Channel Access Token', 'warning');
      return false;
    }
    if (target.groupBy === 'BY_TRIP' && !activeUserId) {
      showToast('「預設管理員／群組」模式需填寫預設 User ID', 'warning');
      return false;
    }
    if (target.groupBy === 'SPECIFIC_STAFF' && (!target.targetStaffIds || target.targetStaffIds.length === 0)) {
      showToast('請先在「給誰」勾選至少 1 位系統用戶！', 'warning');
      return false;
    }
    if (target.briefingMode === 'CUSTOM_TEMPLATE' && (!target.includedCustomerIds || target.includedCustomerIds.length === 0)) {
      showToast('請先到「自訂版面與排序」至少挑選 1 家店家！', 'warning');
      return false;
    }
    return true;
  };

  const handleSaveBriefing = async () => {
    if (!editingBriefing) return;
    if (editingBriefing.groupBy === 'SPECIFIC_STAFF' && (!editingBriefing.targetStaffIds || editingBriefing.targetStaffIds.length === 0)) {
      showToast('已選擇「指定同仁」，請至少勾選 1 位接收用戶！', 'warning');
      return;
    }
    const { nextList } = upsertBriefingList(editingBriefing);
    try {
      await saveToGas(
        rules,
        storeLineChannelToken ?? lineChannelToken,
        storeLineUserId ?? lineUserId,
        true,
        nextList
      );
      setShowBriefingLayoutEditor(false);
      setEditingBriefing(null);
      showToast('出車簡報設定已儲存至雲端！', 'success');
    } catch (e: any) {
      showToast('儲存簡報設定失敗：' + (e?.message || '網路異常'), 'error');
    }
  };

  const handleDeleteBriefing = async (briefingId: string) => {
    const nextList = dailyBriefings.filter((b, idx) => (b.id || `briefing_${idx}`) !== briefingId);
    setDailyBriefings(nextList);
    try {
      await saveToGas(
        rules,
        storeLineChannelToken ?? lineChannelToken,
        storeLineUserId ?? lineUserId,
        false,
        nextList
      );
    } catch (e) {
      console.error(e);
    }
  };

  const handleDryRunBriefing = async (target: DailyBriefingConfig) => {
    if (!validateBriefingBeforeSend(target)) return;
    const activeToken = (storeLineChannelToken || lineChannelToken || '').trim();
    const activeUserId = (storeLineUserId || lineUserId || '').trim();
    const { finalized, nextList } = upsertBriefingList(target);

    setDryRunBriefingTarget(finalized);
    setIsFunnelOpen(true);
    setIsDryRunning(true);
    setDryRunResult(null);
    setCurrentDryRunRuleId(finalized.id || 'DAILY_BRIEFING');

    try {
      await saveToGas(rules, activeToken, activeUserId, true, nextList);
      if (editingBriefing && editingBriefing.id === finalized.id) {
        setEditingBriefing(finalized);
      }
      const token = getAuthToken() || '';
      const res = await fetchWithRetry(apiEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'dryRunBriefing',
          token,
          data: { briefing: finalized }
        })
      });
      const json = await res.json();
      setDryRunResult(json?.data ?? json);
    } catch (err: any) {
      console.error(err);
      showToast('推演出車簡報時發生錯誤: ' + (err?.message || '未知錯誤'), 'error');
      setIsFunnelOpen(false);
    } finally {
      setIsDryRunning(false);
    }
  };

  const handleSendBriefingNow = async (target: DailyBriefingConfig) => {
    if (!validateBriefingBeforeSend(target)) return;
    const activeToken = (storeLineChannelToken || lineChannelToken || '').trim();
    const activeUserId = (storeLineUserId || lineUserId || '').trim();
    const { finalized, nextList } = upsertBriefingList(target);

    setIsSaving(true);
    try {
      await saveToGas(rules, activeToken, activeUserId, true, nextList);
      if (editingBriefing && editingBriefing.id === finalized.id) {
        setEditingBriefing(finalized);
      }
      const token = getAuthToken() || '';
      const res = await fetchWithRetry(apiEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'sendBriefingNow',
          token,
          data: { briefing: finalized }
        })
      });
      const json = await res.json();
      const firstResult = Array.isArray(json?.data) ? json.data[0] : json?.data;
      if (json?.success) {
        if (firstResult?.status === 'SKIPPED') {
          showToast(`「${finalized.name}」未發送：${firstResult?.details?.reason || '條件未達成'}`, 'warning');
        } else {
          showToast(`已成功發送「${finalized.name}」！收件人：${firstResult?.details?.recipients || '已推播'}`, 'success');
        }
      } else {
        showToast('發送失敗: ' + (json?.message || json?.error || '未知錯誤'), 'error');
      }
    } catch (err: any) {
      showToast('發送時發生錯誤: ' + (err?.message || '未知錯誤'), 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const executeRealSend = async () => {
    if (!currentDryRunRuleId) return;
    setIsSaving(true);
    try {
      const token = getAuthToken() || '';
      const isBriefing = Boolean(dryRunBriefingTarget) || currentDryRunRuleId === 'DAILY_BRIEFING';
      const briefingPayload = dryRunBriefingTarget || dailyBriefings[0] || dailyBriefing;
      const res = await fetchWithRetry(apiEndpoint, {
        method: "POST",
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: isBriefing ? "sendBriefingNow" : "testRule",
          token,
          data: isBriefing ? { briefing: briefingPayload } : { ruleId: currentDryRunRuleId }
        })
      });
      const data = await res.json();
      const firstResult = Array.isArray(data?.data) ? data.data[0] : data?.data;
      if (data.success) {
        if (isBriefing && firstResult?.status === 'SKIPPED') {
          showToast(`「${briefingPayload?.name || '今日出車簡報'}」未發送（已記錄於執行日誌）：\n${firstResult?.details?.reason || '今日無有效訂單'}`, 'warning');
        } else if (isBriefing && firstResult?.status === 'ERROR') {
          showToast(`發送失敗（已記錄於執行日誌）：${firstResult?.details?.Error || '未知錯誤'}`, 'error');
        } else {
          showToast(isBriefing ? '今日出車簡報已立即發送！請確認 LINE 訊息。' : '測試觸發指令已送出！應會立即發送 LINE 訊息。', 'success');
        }
        setIsFunnelOpen(false);
        setDryRunBriefingTarget(null);
      } else {
        showToast('測試失敗: ' + (data.message || data.error || '未知錯誤'), 'error');
      }
    } catch(err: any) {
      showToast('測試時發生錯誤: ' + err.message, 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveSettingsOnly = async () => {
    const trimmedToken = lineChannelToken.trim();
    const trimmedUserId = lineUserId.trim();
    const trimmedLiffId = liffIdInput.trim();
    if (!apiEndpoint || !trimmedToken || !trimmedUserId) {
      showToast('請填寫完整 Token 與 User ID', 'warning');
      return;
    }
    useSettingsStore.getState().setLineSettings(trimmedToken, trimmedUserId, trimmedLiffId);
    try {
      await saveToGas(rules, trimmedToken, trimmedUserId, true, undefined, trimmedLiffId);
      showToast('LINE 串接設定已儲存至雲端！', 'success');
    } catch (e: any) {
      showToast('儲存設定失敗：' + (e?.message || '網路異常'), 'error');
    }
  };

  const handleSaveAndTestToken = async () => {
    const trimmedToken = lineChannelToken.trim();
    const trimmedUserId = lineUserId.trim();
    const trimmedLiffId = liffIdInput.trim();
    if (!apiEndpoint || !trimmedToken || !trimmedUserId) {
      showToast('請填寫完整 Token 與 User ID', 'warning');
      return;
    }
    // 原子化寫入本地 Store 與 localStorage，避免閉包殘留舊值
    useSettingsStore.getState().setLineSettings(trimmedToken, trimmedUserId, trimmedLiffId);
    setIsSaving(true);
    try {
      // First save (throw if save fails)
      await saveToGas(rules, trimmedToken, trimmedUserId, true, undefined, trimmedLiffId);
      
      // Then trigger test message
      container.updateApiEndpoint(apiEndpoint);
      await container.apiClient.post('testLineMessage', {
        lineChannelToken: trimmedToken,
        lineUserId: trimmedUserId
      });
      useSettingsStore.getState().markLocalUpdate();
      showToast('已成功儲存並發送測試訊息，請確認您的 LINE！', 'success');
    } catch(e: any) {
      showToast('執行失敗：' + (e?.message || '未知錯誤'), 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const [isDeployingRichMenu, setIsDeployingRichMenu] = useState(false);

  const generateRichMenuPngBase64 = (): string => {
    const canvas = document.createElement('canvas');
    canvas.width = 2500;
    canvas.height = 1686;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';

    // 方案 1：暖燕麥紙感底色 (#E7E4DC)
    ctx.fillStyle = '#E7E4DC';
    ctx.fillRect(0, 0, 2500, 1686);

    type RichMenuIconType = 'add' | 'status' | 'edit' | 'holiday' | 'delete';
    interface RichMenuTile {
      x: number;
      y: number;
      w: number;
      h: number;
      isWide: boolean;
      bg: string;
      border: string;
      badgeBg: string;
      iconColor: string;
      titleColor: string;
      subColor: string;
      icon: RichMenuIconType;
      title: string;
      sub: string;
    }

    const tiles: RichMenuTile[] = [
      // 上排 2 格加大實色主操作（各 1250 × 843）
      {
        x: 0,
        y: 0,
        w: 1250,
        h: 843,
        isWide: true,
        bg: '#4A6356',
        border: '#3D5247',
        badgeBg: 'rgba(255, 255, 255, 0.16)',
        iconColor: '#FFFFFF',
        titleColor: '#FFFFFF',
        subColor: 'rgba(255, 255, 255, 0.86)',
        icon: 'add',
        title: '新增訂單',
        sub: '選店家一鍵帶入或加單',
      },
      {
        x: 1250,
        y: 0,
        w: 1250,
        h: 843,
        isWide: true,
        bg: '#5D7586',
        border: '#4B6070',
        badgeBg: 'rgba(255, 255, 255, 0.16)',
        iconColor: '#FFFFFF',
        titleColor: '#FFFFFF',
        subColor: 'rgba(255, 255, 255, 0.86)',
        icon: 'status',
        title: '更改狀態',
        sub: '已送達 · 已收款 · 待出貨',
      },
      // 下排 3 格莫蘭迪紙卡輔助操作（各 833 × 843）
      {
        x: 0,
        y: 843,
        w: 833,
        h: 843,
        isWide: false,
        bg: '#FFFFFF',
        border: '#D8D3C8',
        badgeBg: '#EDF2F5',
        iconColor: '#5D7586',
        titleColor: '#3E3C3A',
        subColor: '#8C8984',
        icon: 'edit',
        title: '修改訂單',
        sub: '調品項與數量',
      },
      {
        x: 833,
        y: 843,
        w: 834,
        h: 843,
        isWide: false,
        bg: '#F7F3E8',
        border: '#E0C9A6',
        badgeBg: '#EFE5D2',
        iconColor: '#9C7C58',
        titleColor: '#6E5A44',
        subColor: '#9C7C58',
        icon: 'holiday',
        title: '設定公休',
        sub: '特定休或週休',
      },
      {
        x: 1667,
        y: 843,
        w: 833,
        h: 843,
        isWide: false,
        bg: '#F9EEEC',
        border: '#DFC0BB',
        badgeBg: '#F1DCDA',
        iconColor: '#A6635D',
        titleColor: '#8F514B',
        subColor: '#A6635D',
        icon: 'delete',
        title: '刪除訂單',
        sub: '移除誤建重複',
      },
    ];

    const pad = 24;
    const radius = 52;

    const drawRoundRect = (x: number, y: number, w: number, h: number, r: number) => {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + w - r, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + r);
      ctx.lineTo(x + w, y + h - r);
      ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      ctx.lineTo(x + r, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - r);
      ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.closePath();
    };

    const drawVectorIcon = (type: RichMenuIconType, cx: number, cy: number, color: string) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (type === 'add') {
        ctx.lineWidth = 18;
        ctx.beginPath();
        ctx.moveTo(0, -46);
        ctx.lineTo(0, 46);
        ctx.moveTo(-46, 0);
        ctx.lineTo(46, 0);
        ctx.stroke();
      } else if (type === 'status') {
        ctx.lineWidth = 14;
        ctx.beginPath();
        ctx.arc(0, 0, 50, 0, Math.PI * 2);
        ctx.stroke();

        ctx.lineWidth = 15;
        ctx.beginPath();
        ctx.moveTo(-22, 2);
        ctx.lineTo(-5, 20);
        ctx.lineTo(26, -16);
        ctx.stroke();
      } else if (type === 'edit') {
        // 筆身＋筆尖
        ctx.save();
        ctx.rotate(Math.PI / 4);
        ctx.lineWidth = 12;
        ctx.beginPath();
        ctx.moveTo(-14, -42);
        ctx.lineTo(14, -42);
        ctx.lineTo(14, 24);
        ctx.lineTo(0, 48);
        ctx.lineTo(-14, 24);
        ctx.closePath();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-14, -22);
        ctx.lineTo(14, -22);
        ctx.stroke();
        ctx.restore();
        // 下底線
        ctx.lineWidth = 12;
        ctx.beginPath();
        ctx.moveTo(-42, 46);
        ctx.lineTo(42, 46);
        ctx.stroke();
      } else if (type === 'holiday') {
        ctx.lineWidth = 12;
        drawRoundRect(-46, -34, 92, 82, 16);
        ctx.stroke();
        // 上方扣環與分隔線
        ctx.beginPath();
        ctx.moveTo(-24, -48);
        ctx.lineTo(-24, -22);
        ctx.moveTo(24, -48);
        ctx.lineTo(24, -22);
        ctx.moveTo(-46, -8);
        ctx.lineTo(46, -8);
        ctx.stroke();
        // 中間公休橫線標記
        ctx.lineWidth = 14;
        ctx.beginPath();
        ctx.moveTo(-20, 20);
        ctx.lineTo(20, 20);
        ctx.stroke();
      } else if (type === 'delete') {
        ctx.lineWidth = 12;
        // 上蓋與提把
        ctx.beginPath();
        ctx.moveTo(-44, -28);
        ctx.lineTo(44, -28);
        ctx.moveTo(-18, -28);
        ctx.lineTo(-14, -46);
        ctx.lineTo(14, -46);
        ctx.lineTo(18, -28);
        ctx.stroke();
        // 桶身
        ctx.beginPath();
        ctx.moveTo(-34, -28);
        ctx.lineTo(-26, 46);
        ctx.lineTo(26, 46);
        ctx.lineTo(34, -28);
        ctx.stroke();
        // 桶內兩條直線
        ctx.lineWidth = 10;
        ctx.beginPath();
        ctx.moveTo(-11, -8);
        ctx.lineTo(-9, 28);
        ctx.moveTo(11, -8);
        ctx.lineTo(9, 28);
        ctx.stroke();
      }

      ctx.restore();
    };

    tiles.forEach((t) => {
      const rx = t.x + pad;
      const ry = t.y + pad;
      const rw = t.w - pad * 2;
      const rh = t.h - pad * 2;

      drawRoundRect(rx, ry, rw, rh, radius);
      ctx.fillStyle = t.bg;
      ctx.fill();

      ctx.lineWidth = 5;
      ctx.strokeStyle = t.border;
      ctx.stroke();

      // 圓角圖示徽章底框
      const badgeSize = t.isWide ? 220 : 196;
      const badgeX = rx + rw / 2 - badgeSize / 2;
      const badgeY = ry + rh * 0.19;
      drawRoundRect(badgeX, badgeY, badgeSize, badgeSize, 48);
      ctx.fillStyle = t.badgeBg;
      ctx.fill();

      // 自繪粗線條向量 Icon
      drawVectorIcon(t.icon, rx + rw / 2, badgeY + badgeSize / 2, t.iconColor);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      ctx.font = `bold ${t.isWide ? 104 : 88}px "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif`;
      ctx.fillStyle = t.titleColor;
      ctx.fillText(t.title, rx + rw / 2, ry + rh * 0.64);

      ctx.font = `600 ${t.isWide ? 44 : 38}px "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif`;
      ctx.fillStyle = t.subColor;
      ctx.fillText(t.sub, rx + rw / 2, ry + rh * 0.79);
    });

    return canvas.toDataURL('image/png');
  };

  const handleDeployLineRichMenu = async () => {
    const trimmedToken = (storeLineChannelToken || lineChannelToken || '').trim();
    const trimmedLiffId = (liffIdInput || storeLineLiffId || '').trim();
    if (!apiEndpoint || !trimmedToken) {
      showToast('請先填入有效的 LINE Channel Access Token 並儲存設定', 'warning');
      return;
    }
    setIsDeployingRichMenu(true);
    try {
      setLineLiffId(trimmedLiffId);
      const imageBase64 = generateRichMenuPngBase64();
      container.updateApiEndpoint(apiEndpoint);
      const res: any = await container.apiClient.post('setupLineRichMenu', {
        lineChannelToken: trimmedToken,
        imageBase64,
        liffId: trimmedLiffId,
      });
      if (res?.success) {
        showToast(res.message || 'LINE 底部圖文選單部署成功！請重新開啟 LINE 聊天室即可看到 5 格大按鈕選單。', 'success');
      } else {
        showToast('部署失敗：' + (res?.error || '未知錯誤'), 'error');
      }
    } catch (e: any) {
      showToast('部署圖文選單時發生錯誤：' + (e?.message || '未知錯誤'), 'error');
    } finally {
      setIsDeployingRichMenu(false);
    }
  };

  const generateRandomEdgeSecret = () => {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    const arr = new Uint8Array(32);
    crypto.getRandomValues(arr);
    let out = '';
    for (let i = 0; i < arr.length; i++) out += chars[arr[i] % chars.length];
    setEdgeSecretInput(out);
  };

  const handleSaveEdgeConfig = async () => {
    if (!apiEndpoint) return;
    if (!edgeConfigured && edgeSecretInput.trim().length < 16) {
      showToast('請輸入至少 16 字元的 Edge Shared Secret（可點左側「🎲 隨機產生」自動生成）', 'warning');
      return;
    }
    setIsSyncingEdgeMirror(true);
    try {
      const res: any = await apiFetch('saveEdgeConfig', {
        edgeSecret: edgeSecretInput.trim(),
        ...(firebaseDbAuthInput.trim() ? { firebaseDbAuth: firebaseDbAuthInput.trim() } : {}),
      });
      const payload = res?.data && typeof res.data === 'object' ? { ...res.data, ...res } : res;
      if (payload?.success) {
        setEdgeConfigured(true);
        showToast(payload.message || 'Edge Webhook 設定已儲存並完成 Firebase 鏡像同步！', 'success');
      } else {
        showToast('設定失敗：' + (payload?.error || '未知錯誤'), 'error');
      }
    } catch (e: any) {
      showToast('設定 Edge Webhook 失敗：' + (e?.message || '網路異常'), 'error');
    } finally {
      setIsSyncingEdgeMirror(false);
    }
  };

  const handleSyncEdgeMirrorNow = async () => {
    if (!apiEndpoint) return;
    setIsSyncingEdgeMirror(true);
    try {
      const res: any = await apiFetch('syncEdgeMirror');
      const payload = res?.data && typeof res.data === 'object' ? { ...res.data, ...res } : res;
      if (payload?.success) {
        showToast(payload.message || 'Firebase 即時鏡像同步完成！', 'success');
      } else {
        showToast('同步失敗：' + (payload?.error || '未知錯誤'), 'error');
      }
    } catch (e: any) {
      showToast('同步失敗：' + (e?.message || '網路異常'), 'error');
    } finally {
      setIsSyncingEdgeMirror(false);
    }
  };

  const findRegularBuyerIdsForProducts = (selectedProductNames: string[]): string[] => {
    const activeCusts = customers.filter(c => !c.isArchived && !c.isPaused);
    if (!selectedProductNames || selectedProductNames.length === 0) {
      return activeCusts.filter(c => (c.defaultItems || []).length > 0).map(c => c.id);
    }
    const normalizedTargets = selectedProductNames.map(n => String(n || '').trim().toLowerCase()).filter(Boolean);
    const matchedProdIds = new Set(
      products
        .filter(p => normalizedTargets.includes(String(p.name || '').trim().toLowerCase()))
        .map(p => p.id)
    );
    return activeCusts
      .filter(c =>
        (c.defaultItems || []).some(item => {
          const pid = String(item.productId || '').trim();
          const pName = products.find(p => p.id === pid)?.name || pid;
          return matchedProdIds.has(pid) || normalizedTargets.includes(String(pName).trim().toLowerCase());
        })
      )
      .map(c => c.id);
  };

  const upsertPresetRule = (kind: QuickPresetKind, patch: Partial<ReminderRule>): { rule: ReminderRule; nextRules: ReminderRule[] } => {
    const existing = findRuleForPreset(rules, kind);
    const updated: ReminderRule = existing
      ? { ...existing, ...patch }
      : createRuleFromPreset(kind, patch);
    const nextRules = existing
      ? rules.map(r => (r.id === existing.id ? updated : r))
      : [...rules, updated];
    saveRules(nextRules);
    return { rule: updated, nextRules };
  };

  const handleDryRunPreset = (kind: QuickPresetKind) => {
    const existing = findRuleForPreset(rules, kind);
    if (existing) {
      handleDryRunRule(existing.id);
      return;
    }
    const { rule, nextRules } = upsertPresetRule(kind, { isActive: true });
    handleDryRunRule(rule.id, nextRules);
  };

  const handleCreateRule = () => {
    setEditingRule(
      createRuleFromPreset('evening_unordered', {
        id: Date.now().toString(),
        name: ''
      })
    );
  };

  const statusTextMap: Record<string, string> = {
    UNORDERED: '未訂購',
    PENDING: '狀態為待處理',
    ACTIVE_ORDERS: '今日有有效配送單',
    READY_OR_PENDING: '尚待出貨/處理中',
    UNASSIGNED: '尚未指派司機',
    HAS_PRODUCT: '含指定品項訂單'
  };

  const calculatePreview = (rule: ReminderRule) => {
    if (!rule) return "";

    const days = ['日', '一', '二', '三', '四', '五', '六'];
    const now = new Date();
    const tomorrow = new Date(now.getTime() + 86400000);
    const fakeTime = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}(${days[now.getDay()]}) ${rule.timeToNotify || '06:00'}`;

    const dateMode: ReminderDateMode = rule.targetDateMode || (rule.targetOrderDays && rule.targetOrderDays.length > 0 ? 'WEEKDAYS' : 'TOMORROW');
    let targetDayStr = '';
    if (dateMode === 'TODAY') {
      targetDayStr = `${now.getMonth() + 1}-${now.getDate()}(${days[now.getDay()]})`;
    } else if (dateMode === 'TOMORROW') {
      targetDayStr = `${tomorrow.getMonth() + 1}-${tomorrow.getDate()}(${days[tomorrow.getDay()]})`;
    } else if (rule.targetOrderDays && rule.targetOrderDays.length > 0) {
      targetDayStr = rule.targetOrderDays.map(d => `下個(${days[parseInt(d, 10)]})`).join('、');
    } else {
      targetDayStr = `${tomorrow.getMonth() + 1}-${tomorrow.getDate()}(${days[tomorrow.getDay()]})`;
    }

    const allSelectedProds = Array.from(
      new Set((rule.conditions || []).flatMap(c => c.products || []).filter(Boolean))
    );
    const prodHintStr = allSelectedProds.length > 0 ? allSelectedProds.join('、') : '指定品項';

    if (rule.outputFormat === 'DELIVERY_MANIFEST') {
      const firstPriorityName = (rule.priorityCustomerIds && rule.priorityCustomerIds.length > 0)
        ? (customers.find(c => c.id === rule.priorityCustomerIds![0])?.name || '重點易漏店家')
        : null;
      const sampleProd1 = products[0]?.name || '招牌油麵';
      const sampleProd2 = products[1]?.name || '陽春麵';
      const sampleCust = customers.find(c => !rule.priorityCustomerIds?.includes(c.id))?.name || '示範早餐店';

      let manifest = `【${rule.name || '未命名規則'}】\n`;
      manifest += `📅 配送日：${targetDayStr}（共 ${firstPriorityName ? 2 : 1} 家 / 3 筆明細）\n`;
      if (rule.recipientMode === 'ASSIGNED_DRIVER') {
        manifest += `👤 負責司機：林司機 (依訂單自動拆發)\n`;
      }
      manifest += `🕒 通知時間：${fakeTime}\n`;
      manifest += `━━━━━━━━━━━━━━\n`;
      if (firstPriorityName) {
        manifest += `🚨【重點必送】${firstPriorityName} (第1趟 06:30)\n`;
        manifest += `  • ${sampleProd1} × 15斤\n`;
        manifest += `──────────\n`;
      }
      manifest += `▸ ${sampleCust} (第1趟 07:00)\n`;
      manifest += `  • ${sampleProd1} × 20斤\n`;
      manifest += `  • ${sampleProd2} × 10斤\n`;
      manifest += `  📝 備註：放門口藍色籃子`;
      if (rule.includeItemTotals !== false) {
        manifest += `\n━━━━━━━━━━━━━━\n📦 總備貨小計：\n${sampleProd1} ${firstPriorityName ? 35 : 20}斤、${sampleProd2} 10斤`;
      }
      if (rule.customMessage) {
        const previewMsg = rule.customMessage
          .replace(/{日期}/g, targetDayStr)
          .replace(/{{日期}}/g, targetDayStr)
          .replace(/{總店數}/g, firstPriorityName ? '2' : '1')
          .replace(/{總單數}/g, '3')
          .replace(/{品項}/g, prodHintStr);
        manifest += `\n\n${previewMsg}`;
      }
      return manifest;
    }

    const isPureUnordered =
      (rule.conditions || []).length > 0 &&
      (rule.conditions || []).every(c => c.status === 'UNORDERED');

    if (isPureUnordered) {
      const firstCond = rule.conditions[0];
      const condProds = firstCond.products || [];
      let sampleStoreIds: string[] = [];
      if (firstCond.customers && firstCond.customers.length > 0) {
        sampleStoreIds = firstCond.customers.slice(0, 3);
      } else if (firstCond.onlyRegularBuyers) {
        sampleStoreIds = findRegularBuyerIdsForProducts(condProds).slice(0, 3);
      }
      const sampleNames =
        sampleStoreIds.length > 0
          ? sampleStoreIds.map(id => customers.find(c => c.id === id)?.name || id)
          : customers
              .filter(c => !c.isArchived && !c.isPaused)
              .slice(0, 2)
              .map(c => c.name);
      const displayNames = sampleNames.length > 0 ? sampleNames : ['示範早餐店', '巷口麵攤'];
      const modeLabel =
        condProds.length > 1
          ? firstCond.productMatchMode === 'ALL_MISSING'
            ? '（全部皆未訂）'
            : '（缺任一品項）'
          : '';
      const missingSuffix = condProds.length > 0 ? `（缺：${condProds.slice(0, 2).join('、')}${condProds.length > 2 ? '…' : ''}）` : '';

      let msg = `⚠️【${rule.name || '未訂購提醒'}】\n`;
      msg += `📅 檢查配送日：${targetDayStr}\n`;
      msg += `📌 偵測到 ${displayNames.length} 家尚未訂購${condProds.length > 0 ? `「${condProds.join('、')}」` : ''}${modeLabel}：\n`;
      displayNames.forEach(name => {
        msg += `• ${name}${missingSuffix}\n`;
      });
      if (firstCond.onlyRegularBuyers) {
        msg += `（已自動排除公休日及未常訂此品項店家）`;
      } else {
        msg += `（已自動排除當日公休／暫停供貨店家）`;
      }

      if (rule.customMessage) {
        const previewMsg = rule.customMessage
          .replace(/{日期}/g, targetDayStr)
          .replace(/{{日期}}/g, targetDayStr)
          .replace(/{總店數}/g, String(displayNames.length))
          .replace(/{總單數}/g, '0')
          .replace(/{品項}/g, prodHintStr);
        msg += `\n\n${previewMsg}`;
      }
      return msg.trim();
    }

    let desc = `【${rule.name || '未命名規則'}】:\n`;
    desc += `${fakeTime}\n`;
    
    (rule.conditions || []).forEach((cond, idx) => {
      const custNames = cond.customers && cond.customers.length > 0 ? cond.customers.map(cId => customers.find(c => c.id === cId)?.name || cId).join('、') : '所有客戶';
      const prodNames = cond.products && cond.products.length > 0 ? cond.products.join('、') : '任何品項';
      const statusStr = statusTextMap[cond.status] || cond.status;
      const opStr = idx > 0 ? (cond.operator === 'AND' ? '【且】' : '【或】') : '';
      desc += `${opStr}${custNames} ${statusStr} ${targetDayStr} ${prodNames}\n`;
    });

    if (rule.customMessage) {
      const previewMsg = rule.customMessage
        .replace(/{日期}/g, targetDayStr)
        .replace(/{{日期}}/g, targetDayStr)
        .replace(/{總店數}/g, '3')
        .replace(/{總單數}/g, '5')
        .replace(/{品項}/g, prodHintStr);
      desc += `\n${previewMsg}`;
    }
    
    return desc;
  };

  const calculateBriefingPreview = (targetBriefing: DailyBriefingConfig) => {
    const days = ['日', '一', '二', '三', '四', '五', '六'];
    const now = new Date();
    const titleDate = `${now.getMonth() + 1}/${now.getDate()}(${days[now.getDay()]})`;
    const prod1 = products[0]?.name || '招牌油麵';
    const prod2 = products[1]?.name || '陽春麵';

    const showTrip = targetBriefing.includeTripInfo === true;
    const showTime = targetBriefing.includeDeliveryTime === true;
    const formatMeta = (tripVal?: string, timeVal?: string) => {
      const parts: string[] = [];
      if (showTrip && tripVal && tripVal !== '未分配') parts.push(tripVal);
      if (showTime && timeVal) parts.push(timeVal);
      return parts.length > 0 ? ` (${parts.join(' ')})` : '';
    };

    if (targetBriefing.briefingMode === 'CUSTOM_TEMPLATE') {
      const includedIds = targetBriefing.includedCustomerIds || [];
      const includedCusts = customers.filter(c => includedIds.includes(c.id) && !c.isArchived);
      const custById = new Map<string, Customer>(includedCusts.map(c => [c.id, c] as const));
      const custByName = new Map<string, Customer>(includedCusts.map(c => [c.name, c] as const));

      const sampleQuantities: Record<string, { prod1: number; prod2: number }> = {};
      let total1 = 0;
      let total2 = 0;
      includedCusts.forEach((c, idx) => {
        const q1 = 15 + idx * 5;
        const q2 = idx % 2 === 0 ? 10 : 0;
        sampleQuantities[c.id] = { prod1: q1, prod2: q2 };
        total1 += q1;
        total2 += q2;
      });

      const subtotalText = includedCusts.length > 0
        ? `📦 總備貨小計（已添加店家）：\n${prod1} ${total1}斤${total2 > 0 ? `、${prod2} ${total2}斤` : ''}`
        : `📦 總備貨小計：\n（尚未添加店家）`;

      const rawTpl = targetBriefing.customTemplate || '';
      if (!rawTpl.trim()) {
        return '（尚未挑選店家或積木，請點「自訂版面與排序」加入內容）';
      }

      let rendered = rawTpl
        .replace(/\{\{今日日期\}\}/g, titleDate)
        .replace(/\{\{無單確認名單\}\}/g, includedCusts[0] ? `❓ 以下標籤店家今日無單：\n• ${includedCusts[includedCusts.length - 1].name}（示範）` : '❓（無異常）');

      const hasManualTotals = rendered.includes('{{總備貨小計}}');
      rendered = rendered.replace(/\{\{總備貨小計\}\}/g, subtotalText);

      rendered = rendered.replace(/\{\{店家:([^|}]+)(?:\|([^}]+))?\}\}/g, (_, rawName, rawId) => {
        const c = (rawId && custById.get(rawId)) || custByName.get(rawName);
        if (!c) {
          return targetBriefing.emptyStoreBehavior === 'SHOW_NO_ORDER'
            ? `▸ ${rawName}（⭕ 今日無單）`
            : '__REMOVE_LINE__';
        }
        const q = sampleQuantities[c.id] || { prod1: 15, prod2: 0 };
        const prefix = c.isWatchlist ? '🚨 ' : '▸ ';
        const metaStr = formatMeta(c.defaultTrip || '第1趟', c.deliveryTime || '07:00');
        let block = `${prefix}${c.name}${metaStr}\n  • ${prod1} × ${q.prod1}斤`;
        if (q.prod2 > 0) block += `\n  • ${prod2} × ${q.prod2}斤`;
        return block;
      });

      rendered = rendered
        .split('\n')
        .filter(line => line.trim() !== '__REMOVE_LINE__')
        .map(line => line.replace(/__REMOVE_LINE__/g, ''))
        .join('\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();

      if (targetBriefing.customIncludeItemTotals && !hasManualTotals) {
        rendered += `\n━━━━━━━━━━━━━━\n${subtotalText}`;
      }
      return rendered;
    }

    const watchlistStores = customers.filter(c => c.isWatchlist && !c.isArchived);
    const normalStores = customers.filter(c => !c.isWatchlist && !c.isArchived);

    const watch1 = watchlistStores[0]?.name || '阿明牛肉麵 (範例盯哨)';
    const watchMissing = watchlistStores[1]?.name || (watchlistStores[0]?.name ? null : '老王切仔麵 (範例盯哨)');
    const normal1 = normalStores[0]?.name || '示範早午餐';
    const normal2 = normalStores[1]?.name || '巷口陽春麵';

    const assignedStaffNames = (targetBriefing.targetStaffIds || []).map(id => {
      const s = staffList.find(st => st.userId === id);
      return s?.name || targetBriefing.targetStaffNames?.[id] || id;
    });

    let msg = `🚚【${targetBriefing.name || '今日出車簡報'}】${titleDate}\n`;
    msg += targetBriefing.groupBy === 'BY_DRIVER'
      ? `👤 負責司機：林司機 (依指派拆單)\n`
      : targetBriefing.groupBy === 'SPECIFIC_STAFF'
      ? `👥 指定接收：${assignedStaffNames.length > 0 ? assignedStaffNames.join('、') : '尚未指定用戶'}\n`
      : `🚚 全廠依車趟出車總表\n`;
    msg += `━━━━━━━━━━━━━━\n`;
    msg += `🚨【第一段｜易漏重點必送】(1 家)\n`;
    msg += `▸ ${watch1}${formatMeta('第1趟', '06:30')}\n`;
    msg += `  • ${prod1} × 15斤\n`;
    msg += `  📝 放後門冰櫃旁\n`;
    msg += `━━━━━━━━━━━━━━\n`;
    msg += `🚚【第二段｜今日一般配送】(2 家)\n`;
    if (targetBriefing.groupBy === 'BY_TRIP') {
      msg += `【第一趟】\n`;
    }
    msg += `▸ ${normal1}${formatMeta('第1趟', '07:00')}\n`;
    msg += `  • ${prod1} × 20斤\n`;
    msg += `  • ${prod2} × 10斤\n`;
    msg += `──────────\n`;
    msg += `▸ ${normal2}${formatMeta('第2趟', '09:00')}\n`;
    msg += `  • ${prod2} × 15斤\n`;

    if (targetBriefing.includeItemTotals) {
      msg += `━━━━━━━━━━━━━━\n📦 總備貨小計：\n${prod1} 35斤、${prod2} 25斤\n`;
    }

    if (targetBriefing.includeWatchlistMissingCheck && watchMissing) {
      msg += `━━━━━━━━━━━━━━\n`;
      msg += `❓【第三段｜盯哨店家今日無單確認】(1 家)\n`;
      msg += `以下重點店家今日非公休但 0 筆訂單，請確認是否漏打單：\n`;
      msg += `• ${watchMissing}`;
    }
    return msg.trim();
  };

  if (!isOpen) return null;

  const activeDryRunRule: ReminderRule | undefined = dryRunBriefingTarget
    ? {
        id: dryRunBriefingTarget.id || 'DAILY_BRIEFING',
        name: dryRunBriefingTarget.name || '每日出車簡報',
        schedule: dryRunBriefingTarget.schedule,
        conditions: [],
        timeToNotify: dryRunBriefingTarget.timeToNotify,
        isActive: dryRunBriefingTarget.enabled
      }
    : rules.find(r => r.id === currentDryRunRuleId);

  return (
    <>
      <AnimatePresence>
        <div id="notification-center-modal" className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/40 backdrop-blur-sm">
          <motion.div
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
          exit={{ y: '100%' }}
          transition={{ type: 'spring', damping: 25, stiffness: 300 }}
          className="bg-white w-full max-w-md h-[95dvh] sm:h-[85dvh] sm:rounded-3xl flex flex-col overflow-hidden shadow-2xl relative rounded-t-3xl"
        >
          {/* Header */}
          <div className="flex items-center justify-between p-4 border-b border-slate-100 bg-white/80 backdrop-blur z-10 sticky top-0">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-amber-50 rounded-2xl flex items-center justify-center text-amber-500 relative">
                <BellRing className="w-5 h-5" />
                {isSaving && (
                  <div className="absolute -top-1 -right-1 bg-white rounded-full">
                    <RefreshCw className="w-4 h-4 text-emerald-500 animate-spin" />
                  </div>
                )}
              </div>
              <div className="flex flex-col">
                <h2 className="text-xl font-bold text-slate-800">通知中心</h2>
                <div className="flex items-center gap-1 mt-0.5">
                  {isSaving ? (
                    <span className="text-[10px] font-medium text-emerald-600 flex flex-row items-center gap-1">
                      雲端儲存中...
                    </span>
                  ) : (
                    <span className="text-[10px] font-medium text-slate-400 flex flex-row items-center gap-1">
                      <CheckCircle2 className="w-3 h-3 text-emerald-500" />
                      已同步至雲端
                    </span>
                  )}
                </div>
              </div>
            </div>
            <button
              onClick={() => {
                // 如果正在編輯或新增規則／出車簡報中，點擊叉叉時「返回卡片列表」
                if (activeTab === 'rules' && editingRule) {
                  setEditingRule(null);
                } else if (activeTab === 'briefing' && editingBriefing && showBriefingLayoutEditor) {
                  setShowBriefingLayoutEditor(false);
                } else if (activeTab === 'briefing' && editingBriefing) {
                  cancelEditingBriefing();
                } else {
                  onClose();
                }
              }}
              className="p-2 bg-slate-50 text-slate-400 rounded-full hover:bg-slate-100 hover:text-slate-600 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          
          {/* Tabs */}
          <div className="flex border-b border-slate-100 p-2 gap-1.5 bg-slate-50/50">
            <button
              className={`flex-1 py-2 px-1 rounded-xl text-xs sm:text-sm font-semibold transition-all whitespace-nowrap ${activeTab === 'rules' ? 'bg-white text-amber-600 shadow-sm border border-slate-200/50' : 'text-slate-500 hover:bg-slate-100'}`}
              onClick={() => setActiveTab('rules')}
            >
              提醒規則
            </button>
            <button
              className={`flex-1 py-2 px-1 rounded-xl text-xs sm:text-sm font-semibold transition-all whitespace-nowrap flex items-center justify-center gap-1 ${activeTab === 'briefing' ? 'bg-white text-rose-600 shadow-sm border border-slate-200/50' : 'text-slate-500 hover:bg-slate-100'}`}
              onClick={() => setActiveTab('briefing')}
            >
              <span>出車簡報</span>
              {dailyBriefings.some(b => b.enabled) && <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />}
            </button>
            <button
              className={`flex-1 py-2 px-1 rounded-xl text-xs sm:text-sm font-semibold transition-all whitespace-nowrap ${activeTab === 'logs' ? 'bg-white text-indigo-600 shadow-sm border border-slate-200/50' : 'text-slate-500 hover:bg-slate-100'}`}
              onClick={() => setActiveTab('logs')}
            >
              執行日誌
            </button>
            <button
              className={`flex-1 py-2 px-1 rounded-xl text-xs sm:text-sm font-semibold transition-all whitespace-nowrap ${activeTab === 'settings' ? 'bg-white text-emerald-600 shadow-sm border border-slate-200/50' : 'text-slate-500 hover:bg-slate-100'}`}
              onClick={() => setActiveTab('settings')}
            >
              LINE 設定
            </button>
          </div>

          <div className="flex-1 overflow-y-auto bg-slate-50/30 p-4">
            {activeTab === 'rules' && (
              <div className="space-y-4 pb-20">
                {editingRule ? (
                  <>
                    <RuleBuilder 
                      rule={editingRule} 
                      setRule={setEditingRule} 
                      customers={customers} 
                      products={products}
                      staffList={staffList}
                      findRegularBuyerIdsForProducts={findRegularBuyerIdsForProducts}
                      onSave={(normalizedRule) => {
                        const updated = rules.filter(r => r.id !== normalizedRule.id);
                        saveRules([...updated, normalizedRule]);
                        setEditingRule(null);
                      }}
                      onCancel={() => setEditingRule(null)}
                      previewText={calculatePreview({ ...editingRule, outputFormat: 'SUMMARY_NAMES', includeItemTotals: false })}
                    />
                  </>
                ) : (() => {
                  const presetKinds: QuickPresetKind[] = ['evening_unordered'];
                  const matchedPresetIds = new Set(
                    presetKinds
                      .map(k => findRuleForPreset(rules, k)?.id)
                      .filter((id): id is string => Boolean(id))
                  );
                  const customRules = rules.filter(r => !matchedPresetIds.has(r.id));

                  const normalizeTime = (val: string) => {
                    if (val && val.includes(':')) {
                      const [h, m] = val.split(':');
                      return `${h.padStart(2, '0')}:${m.padStart(2, '0')}`;
                    }
                    return val;
                  };

                  return (
                    <>
                      {/* 常用預設卡片（Apple 提醒事項 + Slack 路線：開關 + 改時間 + 選對象即可用） */}
                      <div className="space-y-3">
                        <div className="flex items-baseline justify-between px-1">
                          <h3 className="text-xs font-bold text-slate-500">常用提醒</h3>
                          <span className="text-[11px] text-slate-400">出車明細請至「出車簡報」設定</span>
                        </div>

                        {presetKinds.map(kind => {
                          const meta = QUICK_PRESET_META[kind];
                          const boundRule = findRuleForPreset(rules, kind);
                          const isActive = Boolean(boundRule?.isActive);
                          const currentTime = boundRule?.timeToNotify || meta.defaultTime;
                          const rawRecipient = boundRule?.recipientMode || meta.defaultRecipient;
                          const currentRecipient: ReminderRecipientMode =
                            rawRecipient === 'ASSIGNED_DRIVER' ? 'DEFAULT_ADMIN' : rawRecipient;
                          const staffCount = boundRule?.targetStaffIds?.length || 0;
                          const scheduleSummary = boundRule
                            ? summarizeScheduleDays(boundRule.schedule)
                            : '週一至六';

                          return (
                            <div
                              key={kind}
                              className={`bg-white border rounded-2xl p-4 transition-colors ${
                                isActive ? 'border-slate-200' : 'border-slate-200/80'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0">
                                  <h4 className="font-bold text-slate-900 text-base leading-snug">
                                    {meta.title}
                                  </h4>
                                  <p className="text-xs text-slate-500 mt-0.5">{meta.subtitle}</p>
                                </div>
                                <button
                                  type="button"
                                  role="switch"
                                  aria-checked={isActive}
                                  aria-label={isActive ? `停用${meta.title}` : `啟用${meta.title}`}
                                  onClick={() => upsertPresetRule(kind, { isActive: !isActive })}
                                  className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-full transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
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

                              <div className="grid grid-cols-2 gap-2.5 mt-3.5">
                                <MorandiTimePicker
                                  ariaLabel={`${meta.title}提醒時間`}
                                  sheetTitle={`${meta.title}提醒時間`}
                                  value={currentTime}
                                  onChange={(val) => {
                                    const nextTime = normalizeTime(val);
                                    if (!nextTime) return;
                                    upsertPresetRule(kind, { timeToNotify: nextTime });
                                  }}
                                  triggerClassName="w-full min-h-[44px] px-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold text-slate-900 tabular-nums hover:border-[#CFCAC0] focus:border-morandi-blue focus:ring-2 focus:ring-morandi-blue/15 outline-none transition-all"
                                />
                                <MorandiSelect
                                  ariaLabel={`${meta.title}推播對象`}
                                  sheetTitle={`${meta.title}推播對象`}
                                  searchable={false}
                                  value={currentRecipient}
                                  onChange={(val) => {
                                    const nextMode = val as ReminderRecipientMode;
                                    const { rule: nextRule } = upsertPresetRule(kind, {
                                      recipientMode: nextMode
                                    });
                                    if (nextMode === 'SPECIFIC_STAFF' && (!nextRule.targetStaffIds || nextRule.targetStaffIds.length === 0)) {
                                      setEditingRule(nextRule);
                                    }
                                  }}
                                  options={[
                                    { value: 'DEFAULT_ADMIN', label: '預設管理員' },
                                    {
                                      value: 'SPECIFIC_STAFF',
                                      label: staffCount > 0 ? `指定同仁 (${staffCount})` : '指定同仁…'
                                    }
                                  ]}
                                  triggerClassName="w-full min-h-[44px] px-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium text-slate-800 hover:border-[#CFCAC0] focus:border-morandi-blue focus:ring-2 focus:ring-morandi-blue/15 outline-none transition-all"
                                />
                              </div>

                              <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
                                <span className="text-xs text-slate-500 truncate tabular-nums">
                                  {isActive ? `${scheduleSummary} · ${meta.metaLine}` : `未啟用 · ${meta.metaLine}`}
                                </span>
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => handleDryRunPreset(kind)}
                                    className="min-h-[36px] px-2.5 text-xs font-semibold text-indigo-600 hover:bg-indigo-50 rounded-lg flex items-center gap-1 whitespace-nowrap cursor-pointer"
                                  >
                                    <Sparkles className="w-3.5 h-3.5" />
                                    診斷
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingRule(boundRule || createRuleFromPreset(kind))}
                                    className="min-h-[36px] px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 rounded-lg whitespace-nowrap cursor-pointer"
                                  >
                                    進階
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {/* 其他自訂規則 */}
                      {customRules.length > 0 && (
                        <div className="space-y-3 pt-2">
                          <h3 className="text-xs font-bold text-slate-500 px-1">其他自訂規則</h3>
                          <AnimatePresence mode="popLayout">
                            {customRules.map(rule => {
                              const dateMode: ReminderDateMode =
                                rule.targetDateMode ||
                                (rule.targetOrderDays && rule.targetOrderDays.length > 0 ? 'WEEKDAYS' : 'TOMORROW');
                              const dateText =
                                dateMode === 'TODAY' ? '今日' : dateMode === 'TOMORROW' ? '明日' : '指定日';
                              const isPureUnordered =
                                (rule.conditions || []).length > 0 &&
                                (rule.conditions || []).every(c => c.status === 'UNORDERED');
                              const formatText = isPureUnordered
                                ? '漏單提醒'
                                : rule.outputFormat === 'DELIVERY_MANIFEST'
                                ? '配送明細（舊版）'
                                : '精簡名單';
                              const recipientText =
                                rule.recipientMode === 'ASSIGNED_DRIVER'
                                  ? '指派司機'
                                  : rule.recipientMode === 'SPECIFIC_STAFF'
                                  ? `指定同仁 ${rule.targetStaffIds?.length || 0} 人`
                                  : '預設管理員';
                              const metaParts = [dateText, formatText, recipientText];
                              if ((rule.priorityCustomerIds?.length || 0) > 0) {
                                metaParts.push(`置頂 ${rule.priorityCustomerIds!.length} 家`);
                              }

                              return (
                                <motion.div
                                  layout
                                  key={rule.id}
                                  initial={{ opacity: 0, scale: 0.98, y: -12 }}
                                  animate={{ opacity: 1, scale: 1, y: 0 }}
                                  exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.15 } }}
                                  transition={{ type: 'spring', stiffness: 300, damping: 25 }}
                                  className="bg-white border border-slate-200 rounded-2xl p-4"
                                >
                                  <div className="flex justify-between items-start gap-3">
                                    <div className="min-w-0">
                                      <h4 className="font-bold text-slate-900 text-base truncate">
                                        {rule.name || '未命名規則'}
                                      </h4>
                                      <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                                        {metaParts.join(' · ')}
                                      </p>
                                      <NextRunIndicator rule={rule} />
                                    </div>
                                    <button
                                      type="button"
                                      role="switch"
                                      aria-checked={Boolean(rule.isActive)}
                                      aria-label={rule.isActive ? `停用${rule.name}` : `啟用${rule.name}`}
                                      onClick={() =>
                                        saveRules(
                                          rules.map(r =>
                                            r.id === rule.id ? { ...r, isActive: !r.isActive } : r
                                          )
                                        )
                                      }
                                      className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                                        rule.isActive ? 'bg-emerald-500' : 'bg-slate-300'
                                      }`}
                                    >
                                      <span
                                        className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                                          rule.isActive ? 'translate-x-6' : 'translate-x-1'
                                        }`}
                                      />
                                    </button>
                                  </div>

                                  <p className="text-xs text-slate-600 mt-3 bg-slate-50 p-2.5 rounded-xl whitespace-pre-line leading-relaxed max-h-28 overflow-y-auto">
                                    {calculatePreview(rule)}
                                  </p>

                                  <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-end gap-1">
                                    <button
                                      type="button"
                                      onClick={() => handleDryRunRule(rule.id)}
                                      className="min-h-[36px] px-2.5 text-xs font-semibold text-indigo-600 hover:bg-indigo-50 rounded-lg flex items-center gap-1 whitespace-nowrap cursor-pointer"
                                    >
                                      <Sparkles className="w-3.5 h-3.5" />
                                      診斷
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditingRule(rule)}
                                      className="min-h-[36px] px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 rounded-lg whitespace-nowrap cursor-pointer"
                                    >
                                      編輯
                                    </button>
                                    <button
                                      type="button"
                                      aria-label={`刪除${rule.name}`}
                                      onClick={() => saveRules(rules.filter(r => r.id !== rule.id))}
                                      className="min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  </div>
                                </motion.div>
                              );
                            })}
                          </AnimatePresence>
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={handleCreateRule}
                        className="w-full min-h-[48px] border border-dashed border-slate-300 rounded-2xl text-slate-600 hover:bg-slate-100/80 hover:border-slate-400 transition-colors flex items-center justify-center gap-2 text-sm font-bold cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        新增自訂規則
                      </button>
                    </>
                  );
                })()}
              </div>
            )}

            {activeTab === 'briefing' && (
              <BriefingTab
                customers={customers}
                staffList={staffList}
                dailyBriefings={dailyBriefings}
                editingBriefing={editingBriefing}
                setEditingBriefing={setEditingBriefing}
                showBriefingLayoutEditor={showBriefingLayoutEditor}
                setShowBriefingLayoutEditor={setShowBriefingLayoutEditor}
                showBriefingAdvanced={showBriefingAdvanced}
                setShowBriefingAdvanced={setShowBriefingAdvanced}
                briefingStaffSearch={briefingStaffSearch}
                setBriefingStaffSearch={setBriefingStaffSearch}
                isLoadingStaff={isLoadingStaff}
                staffLoadError={staffLoadError}
                isSaving={isSaving}
                isDryRunning={isDryRunning}
                briefingPresetMeta={BRIEFING_PRESET_META}
                findBriefingForPreset={findBriefingForPreset}
                makeBriefingFromPreset={makeBriefingFromPreset}
                upsertBriefingPreset={upsertBriefingPreset}
                startEditingBriefing={startEditingBriefing}
                cancelEditingBriefing={cancelEditingBriefing}
                handleCreateBriefing={handleCreateBriefing}
                handleSaveBriefing={handleSaveBriefing}
                handleDeleteBriefing={handleDeleteBriefing}
                handleDryRunBriefing={handleDryRunBriefing}
                handleSendBriefingNow={handleSendBriefingNow}
                calculateBriefingPreview={calculateBriefingPreview}
                loadStaffList={loadStaffList}
              />
            )}

            {activeTab === 'logs' && (
              <NotificationLogViewer apiEndpoint={apiEndpoint} />
            )}

            {activeTab === 'settings' && (
              <NotificationSettingsTab
                lineChannelToken={lineChannelToken}
                setLineChannelToken={setLineChannelToken}
                lineUserId={lineUserId}
                setLineUserId={setLineUserId}
                isSaving={isSaving}
                handleSaveSettingsOnly={handleSaveSettingsOnly}
                handleSaveAndTestToken={handleSaveAndTestToken}
                isDeployingRichMenu={isDeployingRichMenu}
                handleDeployLineRichMenu={handleDeployLineRichMenu}
                liffIdInput={liffIdInput}
                setLiffIdInput={setLiffIdInput}
                setLineLiffId={setLineLiffId}
                edgeConfigured={edgeConfigured}
                edgeSecretInput={edgeSecretInput}
                setEdgeSecretInput={setEdgeSecretInput}
                generateRandomEdgeSecret={generateRandomEdgeSecret}
                firebaseDbAuthInput={firebaseDbAuthInput}
                setFirebaseDbAuthInput={setFirebaseDbAuthInput}
                isSyncingEdgeMirror={isSyncingEdgeMirror}
                handleSyncEdgeMirrorNow={handleSyncEdgeMirrorNow}
                handleSaveEdgeConfig={handleSaveEdgeConfig}
              />
            )}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
    <DiagnosticFunnelModal 
      isOpen={isFunnelOpen} 
      onClose={() => {
        setIsFunnelOpen(false);
        setDryRunBriefingTarget(null);
      }} 
      isLoading={isDryRunning} 
      result={dryRunResult} 
      onRealSend={executeRealSend} 
      rule={activeDryRunRule}
    />
  </>
  );
};

