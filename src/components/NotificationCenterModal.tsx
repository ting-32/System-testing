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
  Calendar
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

interface StaffOption {
  userId: string;
  username: string;
  name: string;
  role: string;
  line_user_id?: string;
}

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
    setEditingBriefing({
      ...DEFAULT_DAILY_BRIEFING,
      id: `briefing_${Date.now()}`,
      name: `出車簡報 ${dailyBriefings.length + 1}`,
      enabled: true,
      schedule: ['1', '2', '3', '4', '5', '6'],
      timeToNotify: '06:00',
      includedCustomerIds: [],
      targetStaffIds: [],
      targetStaffNames: {}
    });
  };

  const startEditingBriefing = (target: DailyBriefingConfig) => {
    setBriefingStaffSearch('');
    setEditingBriefing({
      ...DEFAULT_DAILY_BRIEFING,
      ...target,
      id: target.id || `briefing_${Date.now()}`,
      name: target.name || '每日出車簡報'
    });
  };

  const cancelEditingBriefing = () => {
    setEditingBriefing(null);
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
      showToast('請先在「簡報分組與接收對象」勾選至少 1 位系統用戶！', 'warning');
      return false;
    }
    if (target.briefingMode === 'CUSTOM_TEMPLATE' && (!target.includedCustomerIds || target.includedCustomerIds.length === 0)) {
      showToast('請先在「① 添加要通知的店家」至少選取 1 家店家！', 'warning');
      return false;
    }
    return true;
  };

  const handleSaveBriefing = async () => {
    if (!editingBriefing) return;
    if (editingBriefing.groupBy === 'SPECIFIC_STAFF' && (!editingBriefing.targetStaffIds || editingBriefing.targetStaffIds.length === 0)) {
      showToast('已選擇「指定系統用戶接收」，請至少勾選 1 位接收用戶！', 'warning');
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
        return '（尚未輸入模板內容，請於上方輸入文字並插入店家標籤）';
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
                                <input
                                  type="time"
                                  aria-label={`${meta.title}提醒時間`}
                                  value={currentTime}
                                  onChange={e => {
                                    const nextTime = normalizeTime(e.target.value);
                                    if (!nextTime) return;
                                    upsertPresetRule(kind, { timeToNotify: nextTime });
                                  }}
                                  className="w-full min-h-[44px] px-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold text-slate-900 tabular-nums outline-none focus:border-slate-400"
                                />
                                <select
                                  aria-label={`${meta.title}推播對象`}
                                  value={currentRecipient}
                                  onChange={e => {
                                    const nextMode = e.target.value as ReminderRecipientMode;
                                    const { rule: nextRule } = upsertPresetRule(kind, {
                                      recipientMode: nextMode
                                    });
                                    if (nextMode === 'SPECIFIC_STAFF' && (!nextRule.targetStaffIds || nextRule.targetStaffIds.length === 0)) {
                                      setEditingRule(nextRule);
                                    }
                                  }}
                                  className="w-full min-h-[44px] px-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium text-slate-800 outline-none focus:border-slate-400"
                                >
                                  <option value="DEFAULT_ADMIN">預設管理員</option>
                                  <option value="SPECIFIC_STAFF">
                                    {staffCount > 0 ? `指定同仁 (${staffCount})` : '指定同仁…'}
                                  </option>
                                </select>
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

            {activeTab === 'briefing' && (() => {
              const watchlistCustomers = customers.filter(c => c.isWatchlist && !c.isArchived);
              const boundDriversCount = staffList.filter(s => Boolean(s.line_user_id)).length;
              const daysList = [
                { label: '日', val: '0' },
                { label: '一', val: '1' },
                { label: '二', val: '2' },
                { label: '三', val: '3' },
                { label: '四', val: '4' },
                { label: '五', val: '5' },
                { label: '六', val: '6' }
              ];


              const resolveStaffName = (staffId: string, namesMap?: Record<string, string>) => {
                const found = staffList.find(s => s.userId === staffId);
                return found?.name || namesMap?.[staffId] || staffId;
              };

              if (!editingBriefing) {
                return (
                  <div className="space-y-4 pb-20">
                    {dailyBriefings.length === 0 ? (
                      <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center text-slate-500 text-sm">
                        尚未建立任何出車簡報，請點擊下方按鈕新增。
                      </div>
                    ) : (
                      <AnimatePresence mode="popLayout">
                        {dailyBriefings.map((briefing, idx) => {
                          const bId = briefing.id || `briefing_${idx}`;
                          const assignedIds = briefing.targetStaffIds || [];
                          const isCustom = briefing.briefingMode === 'CUSTOM_TEMPLATE';
                          const scheduleLabels = (briefing.schedule || [])
                            .slice()
                            .sort((a, b) => Number(a) - Number(b))
                            .map(v => daysList.find(d => d.val === v)?.label || v)
                            .join('');

                          const briefingAsRule: ReminderRule = {
                            id: bId,
                            name: briefing.name || '每日出車簡報',
                            schedule: briefing.schedule || [],
                            conditions: [],
                            timeToNotify: briefing.timeToNotify || '06:00',
                            isActive: briefing.enabled
                          };

                          return (
                            <motion.div
                              layout
                              key={bId}
                              initial={{ opacity: 0, scale: 0.95, y: -20 }}
                              animate={{ opacity: 1, scale: 1, y: 0 }}
                              exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.15 } }}
                              transition={{ type: 'spring', stiffness: 300, damping: 25 }}
                              className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm relative overflow-hidden mb-4"
                            >
                              <div className="flex justify-between items-start mb-2 gap-2">
                                <div className="min-w-0">
                                  <h3 className="font-bold text-slate-800 text-base flex items-center gap-2 flex-wrap">
                                    <span className="truncate">{briefing.name || '每日出車簡報'}</span>
                                    {briefing.enabled ? (
                                      <span className="text-[10px] bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded-full font-bold">
                                        ● 已啟用
                                      </span>
                                    ) : (
                                      <span className="text-[10px] bg-slate-100 text-slate-500 px-2 py-0.5 rounded-full font-bold">
                                        ○ 未啟用
                                      </span>
                                    )}
                                  </h3>

                                  {/* 排程與模式標籤 */}
                                  <div className="flex flex-wrap gap-1.5 mt-1.5">
                                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${
                                      isCustom
                                        ? 'bg-rose-50 text-rose-700 border-rose-200'
                                        : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                    }`}>
                                      {isCustom
                                        ? `✨ 標籤模板 (${(briefing.includedCustomerIds || []).length} 家)`
                                        : '📋 標準三段式'}
                                    </span>
                                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 border border-slate-200">
                                      🕒 週{scheduleLabels || '未設定'} {briefing.timeToNotify || '06:00'}
                                    </span>
                                    {(isCustom ? briefing.customIncludeItemTotals === true : briefing.includeItemTotals !== false) && (
                                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200">
                                        📦 含備貨小計
                                      </span>
                                    )}
                                    {briefing.includeTripInfo === true && (
                                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 border border-amber-200">
                                        含趟數
                                      </span>
                                    )}
                                    {briefing.includeDeliveryTime === true && (
                                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 border border-amber-200">
                                        含配送時間
                                      </span>
                                    )}
                                  </div>

                                  {/* 指派接收對象標籤列 */}
                                  <div className="flex flex-wrap items-center gap-1.5 mt-2 pt-2 border-t border-slate-100">
                                    <span className="text-[11px] font-bold text-slate-500">接收對象：</span>
                                    {briefing.groupBy === 'SPECIFIC_STAFF' ? (
                                      assignedIds.length > 0 ? (
                                        assignedIds.map(id => {
                                          const matchedStaff = staffList.find(s => s.userId === id);
                                          const unbound = matchedStaff && !matchedStaff.line_user_id;
                                          return (
                                            <span
                                              key={id}
                                              className={`inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                                                unbound
                                                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                                                  : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                              }`}
                                            >
                                              <Users className="w-3 h-3" />
                                              <span>{resolveStaffName(id, briefing.targetStaffNames)}</span>
                                              {unbound && <span className="text-[10px] opacity-80">(未綁定LINE)</span>}
                                            </span>
                                          );
                                        })
                                      ) : (
                                        <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                                          ⚠️ 尚未指派系統用戶
                                        </span>
                                      )
                                    ) : briefing.groupBy === 'BY_DRIVER' ? (
                                      <>
                                        <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                                          🚚 依指派司機自動拆發
                                        </span>
                                        {briefing.fallbackToAdminIfUnassigned !== false && (
                                          <span className="inline-flex items-center text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                                            + 未指派轉管理員
                                          </span>
                                        )}
                                      </>
                                    ) : (
                                      <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                                        📨 預設管理員／群組 (User ID)
                                      </span>
                                    )}
                                  </div>

                                  <NextRunIndicator rule={briefingAsRule} />
                                </div>

                                <div className="flex gap-2 items-center shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => handleDryRunBriefing(briefing)}
                                    disabled={isSaving || isDryRunning}
                                    className="text-indigo-600 text-[11px] px-2 py-1 flex items-center gap-1 bg-indigo-50 hover:bg-indigo-100 rounded-md font-semibold transition-colors disabled:opacity-50"
                                  >
                                    <Sparkles className="w-3 h-3" />
                                    診斷
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => startEditingBriefing(briefing)}
                                    className="text-amber-600 text-sm font-semibold hover:underline border-l border-slate-200 pl-2"
                                  >
                                    編輯
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteBriefing(bId)}
                                    className="text-rose-500 text-sm pl-1 hover:text-rose-700"
                                    title="刪除此出車簡報"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </div>
                              </div>

                              <p className="text-xs text-slate-600 mt-2 bg-slate-50 p-2.5 rounded-xl whitespace-pre-line leading-relaxed max-h-48 overflow-y-auto border border-slate-100">
                                {calculateBriefingPreview(briefing)}
                              </p>

                              <div className="mt-3 pt-3 border-t border-slate-100 flex gap-2">
                                <button
                                  type="button"
                                  onClick={() => startEditingBriefing(briefing)}
                                  className="flex-1 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-colors"
                                >
                                  編輯簡報與接收對象
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleSendBriefingNow(briefing)}
                                  disabled={isSaving}
                                  className="flex-1 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors shadow-sm disabled:opacity-50"
                                >
                                  <Send className="w-3.5 h-3.5" />
                                  立即發送今日簡報
                                </button>
                              </div>
                            </motion.div>
                          );
                        })}
                      </AnimatePresence>
                    )}

                    <button
                      type="button"
                      onClick={handleCreateBriefing}
                      className="w-full py-4 border-2 border-dashed border-slate-300 rounded-2xl text-slate-500 hover:bg-rose-50 hover:border-rose-300 hover:text-rose-600 transition-all flex items-center justify-center gap-2 font-semibold"
                    >
                      <Plus className="w-5 h-5" />
                      新增出車簡報
                    </button>
                  </div>
                );
              }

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

              const filteredStaff = staffList.filter(s => {
                const q = briefingStaffSearch.trim().toLowerCase();
                if (!q) return true;
                return (
                  String(s.name || '').toLowerCase().includes(q) ||
                  String(s.username || '').toLowerCase().includes(q)
                );
              });

              return (
                <div className="space-y-4 pb-16">
                  {/* 編輯頂部返回列 */}
                  <div className="flex items-center justify-between gap-2 bg-white px-3.5 py-2.5 rounded-2xl border border-slate-200 shadow-sm">
                    <button
                      type="button"
                      onClick={cancelEditingBriefing}
                      className="text-xs font-bold text-slate-600 hover:text-slate-900 px-2 py-1 rounded-lg hover:bg-slate-100 transition-colors"
                    >
                      ← 取消返回列表
                    </button>
                    <span className="text-xs font-bold text-rose-600">
                      {dailyBriefings.some(b => b.id === editingBriefing.id) ? '編輯出車簡報' : '新增出車簡報'}
                    </span>
                  </div>

                  {/* 基本名稱、啟用開關與狀態摘要卡 */}
                  <div className="bg-gradient-to-br from-rose-50 via-amber-50/70 to-white p-4 rounded-2xl border border-rose-200/70 shadow-sm space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex-1">
                        <label className="block text-xs font-bold text-slate-500 uppercase tracking-widest mb-1">
                          簡報名稱
                        </label>
                        <input
                          type="text"
                          value={editingBriefing.name || ''}
                          onChange={e => setEditingBriefing({ ...editingBriefing, name: e.target.value })}
                          placeholder="例如：早班司機出車簡報 / 內勤盯哨總表"
                          className="w-full px-3 py-2 bg-white border border-rose-200 rounded-xl font-bold text-sm text-slate-800 outline-none focus:ring-2 focus:ring-rose-400"
                        />
                      </div>
                      <div className="pt-5">
                        <button
                          type="button"
                          onClick={() => setEditingBriefing({ ...editingBriefing, enabled: !editingBriefing.enabled })}
                          className={`shrink-0 px-3 py-2 rounded-xl text-xs font-bold border transition-colors ${
                            editingBriefing.enabled
                              ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                              : 'bg-white text-slate-500 border-slate-300'
                          }`}
                        >
                          {editingBriefing.enabled ? '● 已啟用' : '○ 未啟用'}
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <span className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border ${
                        watchlistCustomers.length > 0
                          ? 'bg-amber-100/80 text-amber-800 border-amber-200'
                          : 'bg-slate-100 text-slate-500 border-slate-200'
                      }`}>
                        🚨 易漏盯哨店家：{watchlistCustomers.length} 家
                      </span>
                      <span className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200">
                        🚚 已綁定 LINE 司機：{boundDriversCount} 人
                      </span>
                      {editingBriefing.briefingMode === 'CUSTOM_TEMPLATE' && (
                        <span className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200">
                          🏷️ 白名單標籤：{(editingBriefing.includedCustomerIds || []).length} 家
                        </span>
                      )}
                    </div>

                    {/* 模式切換：標準全店 vs 自訂標籤模板 */}
                    <div>
                      <div className="grid grid-cols-2 gap-1.5 bg-white/80 p-1 rounded-xl border border-rose-200/70">
                        <button
                          type="button"
                          onClick={() => setEditingBriefing({ ...editingBriefing, briefingMode: 'STANDARD_ALL' })}
                          className={`py-2 px-2 rounded-lg text-xs font-bold transition-all ${
                            (editingBriefing.briefingMode || 'STANDARD_ALL') === 'STANDARD_ALL'
                              ? 'bg-slate-800 text-white shadow-sm'
                              : 'text-slate-600 hover:bg-slate-100'
                          }`}
                        >
                          標準三段式（全部店家）
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingBriefing({ ...editingBriefing, briefingMode: 'CUSTOM_TEMPLATE' })}
                          className={`py-2 px-2 rounded-lg text-xs font-bold transition-all ${
                            editingBriefing.briefingMode === 'CUSTOM_TEMPLATE'
                              ? 'bg-rose-600 text-white shadow-sm'
                              : 'text-slate-600 hover:bg-slate-100'
                          }`}
                        >
                          ✨ 標籤模板（僅傳指定店家）
                        </button>
                      </div>
                    </div>

                    {(editingBriefing.briefingMode || 'STANDARD_ALL') === 'STANDARD_ALL' && watchlistCustomers.length === 0 && (
                      <div className="text-[11px] text-amber-800 bg-amber-100/60 border border-amber-200 rounded-xl px-3 py-2">
                        💡 目前尚未標記任何「易漏盯哨」店家；可前往「客戶管理 → 編輯客戶 → 配送與習慣」打開「🚨 易漏盯哨店家」開關，即會自動列入第一段置頂與第三段漏單確認。
                      </div>
                    )}
                  </div>

                  {/* 方案 B：標籤模板編輯器 */}
                  {editingBriefing.briefingMode === 'CUSTOM_TEMPLATE' && (
                    <BriefingTemplateEditor
                      briefing={editingBriefing}
                      onChange={setEditingBriefing}
                      customers={customers}
                    />
                  )}

                  {/* 每日推播排程 */}
                  <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm space-y-3">
                    <label className="block text-xs font-bold text-slate-500 uppercase tracking-widest">
                      {editingBriefing.briefingMode === 'CUSTOM_TEMPLATE' ? '④ 每日推播排程' : '① 每日推播排程'}
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {daysList.map(d => {
                        const active = (editingBriefing.schedule || []).includes(d.val);
                        return (
                          <button
                            key={d.val}
                            type="button"
                            onClick={() => toggleBriefingDay(d.val)}
                            className={`w-9 h-9 rounded-full font-bold text-xs transition-colors ${
                              active ? 'bg-rose-500 text-white shadow-sm' : 'bg-slate-100 text-slate-400 hover:bg-slate-200'
                            }`}
                          >
                            {d.label}
                          </button>
                        );
                      })}
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-500 mb-1">推播時間（建議設整點，系統將於該小時推播一次）</label>
                      <input
                        type="time"
                        value={editingBriefing.timeToNotify || '06:00'}
                        onChange={e => {
                          let val = e.target.value;
                          if (val && val.includes(':')) {
                            const [h, m] = val.split(':');
                            val = `${h.padStart(2, '0')}:${m.padStart(2, '0')}`;
                          }
                          setEditingBriefing({ ...editingBriefing, timeToNotify: val });
                        }}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold"
                      />
                    </div>
                  </div>

                  {/* 分組與發送對象 */}
                  <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm space-y-3">
                    <label className="block text-xs font-bold text-slate-500 uppercase tracking-widest">
                      {editingBriefing.briefingMode === 'CUSTOM_TEMPLATE' ? '⑤ 簡報分組與接收對象' : '② 簡報分組與接收對象'}
                    </label>
                    <div className="grid grid-cols-1 gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingBriefing({ ...editingBriefing, groupBy: 'BY_DRIVER' })}
                        className={`p-3 rounded-xl border text-left transition-all ${
                          editingBriefing.groupBy === 'BY_DRIVER'
                            ? 'bg-emerald-50 border-emerald-500 ring-1 ring-emerald-500'
                            : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        <div className="text-sm font-bold text-slate-800 flex items-center justify-between">
                          <span>👤 依指派司機自動拆發</span>
                          <span className="text-[10px] bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded-md font-bold">推薦現場使用</span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          每位司機只看自己今日要送的店家與品項；{editingBriefing.briefingMode === 'CUSTOM_TEMPLATE' ? '未指派給該司機的白名單店家會自動隱藏。' : '「盯哨無單確認」會另發給管理員避免干擾司機。'}
                        </div>
                      </button>

                      {editingBriefing.groupBy === 'BY_DRIVER' && (
                        <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 bg-amber-50/70 px-3 py-2 rounded-xl border border-amber-200/70 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={editingBriefing.fallbackToAdminIfUnassigned !== false}
                            onChange={e => setEditingBriefing({ ...editingBriefing, fallbackToAdminIfUnassigned: e.target.checked })}
                            className="rounded text-amber-500 focus:ring-amber-500"
                          />
                          <span>有未指派司機或司機尚未綁定 LINE 的訂單時，併入管理員摘要中提醒</span>
                        </label>
                      )}

                      <button
                        type="button"
                        onClick={() => setEditingBriefing({ ...editingBriefing, groupBy: 'SPECIFIC_STAFF' })}
                        className={`p-3 rounded-xl border text-left transition-all ${
                          editingBriefing.groupBy === 'SPECIFIC_STAFF'
                            ? 'bg-amber-50 border-amber-500 ring-1 ring-amber-500'
                            : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        <div className="text-sm font-bold text-slate-800 flex items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5">
                            <Users className="w-4 h-4 text-amber-600" />
                            👥 指定系統用戶接收（直接勾選指派）
                          </span>
                          {(editingBriefing.targetStaffIds || []).length > 0 && (
                            <span className="text-[10px] bg-amber-100 text-amber-800 px-2 py-0.5 rounded-md font-bold">
                              已指派 {(editingBriefing.targetStaffIds || []).length} 人
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          從系統帳號列表中直接指派 1 位或多位同仁接收此簡報（不論訂單指派給誰）。
                        </div>
                      </button>

                      {editingBriefing.groupBy === 'SPECIFIC_STAFF' && (
                        <div className="p-3 bg-slate-50 rounded-xl border border-amber-200/80 space-y-2.5">
                          {/* 已選用戶標籤列 */}
                          {(editingBriefing.targetStaffIds || []).length > 0 && (
                            <div className="flex flex-wrap gap-1.5 pb-2 border-b border-slate-200/80">
                              {(editingBriefing.targetStaffIds || []).map(id => {
                                const staffObj = staffList.find(s => s.userId === id);
                                return (
                                  <span
                                    key={id}
                                    className="inline-flex items-center gap-1 bg-amber-100 text-amber-900 border border-amber-300 text-xs font-bold px-2.5 py-1 rounded-full"
                                  >
                                    <span>👤 {resolveStaffName(id, editingBriefing.targetStaffNames)}</span>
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
                                      className="text-amber-700 hover:text-rose-600"
                                      title="移除指派"
                                    >
                                      <X className="w-3 h-3" />
                                    </button>
                                  </span>
                                );
                              })}
                            </div>
                          )}

                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-slate-600">系統用戶列表（點選指派接收）：</span>
                            <div className="flex items-center gap-2">
                              <span className="text-[11px] text-slate-400">
                                已綁定 {boundDriversCount} / {staffList.length} 人
                              </span>
                              <button
                                type="button"
                                onClick={loadStaffList}
                                disabled={isLoadingStaff}
                                className="text-[11px] font-bold text-amber-700 hover:text-amber-900 bg-white border border-amber-200 px-2 py-0.5 rounded-md flex items-center gap-1 disabled:opacity-50"
                                title="重新整理系統用戶列表"
                              >
                                <RefreshCw className={`w-3 h-3 ${isLoadingStaff ? 'animate-spin' : ''}`} />
                                重新載入
                              </button>
                            </div>
                          </div>

                          {staffList.length > 4 && (
                            <input
                              type="text"
                              value={briefingStaffSearch}
                              onChange={e => setBriefingStaffSearch(e.target.value)}
                              placeholder="🔍 搜尋系統用戶姓名或帳號..."
                              className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs outline-none focus:ring-1 focus:ring-amber-400"
                            />
                          )}

                          {isLoadingStaff && staffList.length === 0 ? (
                            <div className="text-xs text-slate-500 py-2 flex items-center gap-1.5">
                              <RefreshCw className="w-3.5 h-3.5 animate-spin text-amber-600" />
                              正在載入系統用戶列表...
                            </div>
                          ) : staffList.length === 0 ? (
                            <div className="text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-2">
                              {staffLoadError
                                ? `載入失敗：${staffLoadError}（請確認登入帳號具備管理員／領班權限，或點右上「重新載入」）`
                                : '目前尚無可用的系統用戶資料（請先於「權限設定」確認已建立帳號，並點右上「重新載入」）。'}
                            </div>
                          ) : filteredStaff.length === 0 ? (
                            <div className="text-xs text-slate-400 py-2">找不到符合「{briefingStaffSearch}」的系統用戶</div>
                          ) : (
                            <div className="grid grid-cols-2 gap-2 max-h-48 overflow-y-auto pr-0.5">
                              {filteredStaff.map(s => {
                                const isSelected = (editingBriefing.targetStaffIds || []).includes(s.userId);
                                const hasLine = Boolean(s.line_user_id);
                                return (
                                  <button
                                    key={s.userId}
                                    type="button"
                                    disabled={!hasLine}
                                    onClick={() => toggleBriefingStaff(s)}
                                    className={`text-left px-2.5 py-2 rounded-lg text-xs border transition-all ${
                                      !hasLine
                                        ? 'bg-slate-100 text-slate-400 border-slate-200 opacity-65 cursor-not-allowed'
                                        : isSelected
                                        ? 'bg-amber-50 border-amber-500 text-amber-900 font-bold ring-1 ring-amber-500'
                                        : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                                    }`}
                                  >
                                    <div className="flex items-center justify-between gap-1">
                                      <span className="truncate font-semibold">{s.name}</span>
                                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 shrink-0">
                                        {getRoleLabel(s.role)}
                                      </span>
                                    </div>
                                    <div className="text-[10px] mt-0.5">
                                      {hasLine ? '✅ 已綁定 LINE' : '未綁定 LINE（需先綁定）'}
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => setEditingBriefing({ ...editingBriefing, groupBy: 'BY_TRIP' })}
                        className={`p-3 rounded-xl border text-left transition-all ${
                          editingBriefing.groupBy === 'BY_TRIP'
                            ? 'bg-indigo-50 border-indigo-500 ring-1 ring-indigo-500'
                            : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        <div className="text-sm font-bold text-slate-800">
                          {editingBriefing.briefingMode === 'CUSTOM_TEMPLATE' ? '📨 統一發給預設管理員／群組' : '🚚 依車趟彙整總表（發給預設管理員／群組）'}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {editingBriefing.briefingMode === 'CUSTOM_TEMPLATE'
                            ? '依您編輯的模板格式，將白名單店家今日訂單統一發給 LINE 設定內的預設 User ID。'
                            : '將今日全部訂單依車趟（第一趟、第二趟...）與時間排序，統一發給 LINE 設定內的預設 User ID。'}
                        </div>
                      </button>
                    </div>
                  </div>

                  {/* 標準模式才顯示的三段式開關 */}
                  {(editingBriefing.briefingMode || 'STANDARD_ALL') === 'STANDARD_ALL' && (
                    <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm space-y-2.5">
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-widest mb-1">
                        ③ 簡報內容開關
                      </label>
                      <label className="flex items-center gap-2.5 text-xs font-semibold text-slate-700 bg-slate-50 px-3 py-2.5 rounded-xl border border-slate-200/70 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={editingBriefing.includeItemTotals !== false}
                          onChange={e => setEditingBriefing({ ...editingBriefing, includeItemTotals: e.target.checked })}
                          className="rounded text-emerald-600 focus:ring-emerald-500"
                        />
                        <span>附上「📦 總備貨量小計」（依今日品項自動加總斤數/數量）</span>
                      </label>

                      <label className="flex items-center gap-2.5 text-xs font-semibold text-slate-700 bg-slate-50 px-3 py-2.5 rounded-xl border border-slate-200/70 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={editingBriefing.includeWatchlistMissingCheck !== false}
                          onChange={e => setEditingBriefing({ ...editingBriefing, includeWatchlistMissingCheck: e.target.checked })}
                          className="rounded text-rose-500 focus:ring-rose-500"
                        />
                        <span>附上「❓ 第三段｜盯哨店家今日無單確認」（傳送給管理員）</span>
                      </label>

                      {editingBriefing.includeWatchlistMissingCheck !== false && (
                        <label className="flex items-center gap-2 ml-4 text-[11px] font-semibold text-slate-600 bg-rose-50/60 px-3 py-2 rounded-xl border border-rose-200/70 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={editingBriefing.watchlistMissingOnlyRegular !== false}
                            onChange={e => setEditingBriefing({ ...editingBriefing, watchlistMissingOnlyRegular: e.target.checked })}
                            className="rounded text-rose-500 focus:ring-rose-500"
                          />
                          <span>僅檢查「固定預訂客 (regular)」，排除臨時散客／偶爾叫貨避免誤報</span>
                        </label>
                      )}

                      <div className="bg-slate-50 px-3 py-2.5 rounded-xl border border-slate-200/70 space-y-2">
                        <div className="text-[11px] font-bold text-slate-500">
                          店家明細附加欄位（選填，預設不顯示）：
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 bg-white px-2.5 py-2 rounded-lg border border-slate-200 cursor-pointer hover:border-amber-300 transition-colors">
                            <input
                              type="checkbox"
                              checked={editingBriefing.includeTripInfo === true}
                              onChange={e => setEditingBriefing({ ...editingBriefing, includeTripInfo: e.target.checked })}
                              className="rounded text-amber-600 focus:ring-amber-500"
                            />
                            <span>顯示趟數資訊</span>
                          </label>
                          <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 bg-white px-2.5 py-2 rounded-lg border border-slate-200 cursor-pointer hover:border-amber-300 transition-colors">
                            <input
                              type="checkbox"
                              checked={editingBriefing.includeDeliveryTime === true}
                              onChange={e => setEditingBriefing({ ...editingBriefing, includeDeliveryTime: e.target.checked })}
                              className="rounded text-amber-600 focus:ring-amber-500"
                            />
                            <span>顯示配送時間</span>
                          </label>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* 即時排版預覽 */}
                  <div className="bg-blue-50/50 p-4 rounded-2xl border border-blue-100/70">
                    <h4 className="text-xs font-bold text-blue-800 flex items-center gap-1.5 mb-2">
                      <ClipboardCheck className="w-4 h-4" />
                      {editingBriefing.briefingMode === 'CUSTOM_TEMPLATE' ? '客製化標籤模板即時預覽（範例貨量）' : '固定三段式 LINE 簡報排版預覽'}
                    </h4>
                    <pre className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap font-sans bg-white/85 p-3 rounded-xl border border-blue-100">
                      {calculateBriefingPreview(editingBriefing)}
                    </pre>
                  </div>

                  {/* 操作按鈕區 */}
                  <div className="flex flex-col gap-2 pt-1">
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={handleSaveBriefing}
                        disabled={isSaving}
                        className="flex-1 py-2.5 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-sm font-bold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
                      >
                        <Save className="w-4 h-4" />
                        儲存簡報設定
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDryRunBriefing(editingBriefing)}
                        disabled={isSaving || isDryRunning}
                        className="flex-1 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-bold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
                      >
                        <Sparkles className="w-4 h-4" />
                        預覽今日簡報 (Dry-Run)
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleSendBriefingNow(editingBriefing)}
                      disabled={isSaving}
                      className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-bold flex items-center justify-center gap-1.5 transition-colors shadow-sm disabled:opacity-50"
                    >
                      <Send className="w-4 h-4" />
                      立即發送今日出車簡報
                    </button>
                  </div>
                </div>
              );
            })()}

            {activeTab === 'logs' && (
              <NotificationLogViewer apiEndpoint={apiEndpoint} />
            )}

            {activeTab === 'settings' && (
              <div className="space-y-6">
                 <div className="bg-white p-5 rounded-2xl border border-emerald-100 shadow-sm relative overflow-hidden">
                    <div className="absolute top-0 right-0 p-4 opacity-10">
                      <MessageCircle className="w-24 h-24 text-emerald-600" />
                    </div>
                    <h3 className="font-bold text-slate-800 text-lg mb-2 relative z-10">LINE Messaging API 串接</h3>
                    <p className="text-sm text-slate-500 mb-4 relative z-10 leading-relaxed">
                      請前往 LINE Developers 建立官方帳號 (Messaging API)，並貼上對應的憑證與您想接收對象的 User ID。<br/>
                      這會讓系統在背景自動發送提醒到您的手機。
                    </p>
                    
                    <div className="space-y-4">
                      <div>
                        <label className="block text-xs font-bold text-slate-500 uppercase tracking-widest mb-1.5">Channel Access Token</label>
                        <input 
                          type="text" 
                          value={lineChannelToken}
                          onChange={(e) => setLineChannelToken(e.target.value)}
                          placeholder="請輸入長期有效的 Channel Access Token..."
                          className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent transition-shadow font-mono text-sm relative z-10"
                        />
                      </div>
                      
                      <div>
                        <label className="block text-xs font-bold text-slate-500 uppercase tracking-widest mb-1.5">Your User ID (可填寫多個)</label>
                        <input 
                          type="text" 
                          value={lineUserId}
                          onChange={(e) => setLineUserId(e.target.value)}
                          placeholder="請輸入 User ID，多個人請用半形逗號 (,) 分隔"
                          className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent transition-shadow font-mono text-sm relative z-10"
                        />
                        <p className="text-[11px] text-slate-400 mt-1">
                          範例: U123..., U456... (最多支援 500 人)。
                          <br/>
                          💡 <b>獲取提示：</b>請到 LINE 將該機器人加為好友，並傳送「<b>查ID</b>」，機器人就會自動回覆您的 User ID。
                        </p>
                      </div>
                    </div>

                    <div className="mt-4 flex justify-end relative z-10 gap-2">
                      <button onClick={handleSaveSettingsOnly} disabled={isSaving} className="bg-slate-100 text-slate-700 px-4 py-2 rounded-xl font-semibold hover:bg-slate-200 transition-colors disabled:opacity-50">
                        僅儲存設定
                      </button>
                      <button onClick={handleSaveAndTestToken} disabled={isSaving} className="bg-emerald-600 text-white px-6 py-2 rounded-xl font-semibold shadow-sm hover:bg-emerald-700 transition-colors disabled:opacity-50">
                        {isSaving ? '儲存中...' : '儲存與測試'}
                      </button>
                    </div>
                 </div>

                 <div className="bg-white p-5 rounded-2xl border border-indigo-100 shadow-sm space-y-4">
                   <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                     <div>
                       <h4 className="font-bold text-slate-800 text-base flex items-center gap-2">
                         🎛️ LINE 聊天室底部固定按鈕選單 (Rich Menu)
                       </h4>
                       <p className="text-xs text-slate-500 mt-1">
                         一鍵將「新增訂單、更改狀態（加大寬版）＋ 修改訂單、設定公休、刪除訂單」5 大按鍵固定在 LINE 對話框最下方（輸入「選單」可隨時叫出文字備援面板）。
                       </p>
                     </div>
                     <button
                       onClick={handleDeployLineRichMenu}
                       disabled={isDeployingRichMenu}
                       className="shrink-0 bg-indigo-600 text-white px-4 py-2.5 rounded-xl text-sm font-bold shadow-sm hover:bg-indigo-700 transition-colors disabled:opacity-50"
                     >
                       {isDeployingRichMenu ? '部署選單中...' : '📲 一鍵安裝底部按鈕選單'}
                     </button>
                   </div>

                   <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                     <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                       <label className="text-xs font-bold text-slate-700">
                         ⚡ LIFF ID（選填，開啟「5 格極速大按鈕網頁版」）
                       </label>
                       <span className={`text-[11px] font-bold px-2 py-0.5 rounded-md ${liffIdInput.trim() ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'}`}>
                         {liffIdInput.trim() ? '⚡ 5 格 LIFF 極速大按鈕' : '💬 5 格純 Bot 指令'}
                       </span>
                     </div>
                     <div className="flex gap-2">
                       <input
                         type="text"
                         value={liffIdInput}
                         onChange={(e) => setLiffIdInput(e.target.value)}
                         onBlur={() => setLineLiffId(liffIdInput.trim())}
                         placeholder="例如：2001234567-AbCdEfGh"
                         className="min-w-0 flex-1 px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
                       />
                       <button
                         type="button"
                         onClick={handleSaveSettingsOnly}
                         disabled={isSaving}
                         className="shrink-0 px-3.5 py-2 bg-slate-800 text-white rounded-lg text-xs font-bold hover:bg-slate-700 disabled:opacity-50"
                       >
                         儲存
                       </button>
                     </div>
                     <p className="text-[11px] text-slate-500 leading-relaxed">
                       LINE Developers Endpoint URL 請填：<code className="bg-white px-1.5 py-0.5 rounded border border-slate-200 font-mono text-slate-700">{typeof window !== 'undefined' ? window.location.origin : 'https://你的網域.vercel.app'}</code>（Scope 勾選 <code className="font-mono">profile</code> 與 <code className="font-mono">openid</code>）
                     </p>
                   </div>

                   <div className="grid grid-cols-6 gap-2.5 p-3 bg-[#E7E4DC] rounded-2xl border border-black/[0.06] text-center font-bold">
                     <div className="col-span-3 bg-[#4A6356] border border-[#3D5247] text-white rounded-xl py-4 px-2 flex flex-col items-center justify-center gap-1.5 shadow-sm">
                       <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center">
                         <Plus className="w-5 h-5" />
                       </div>
                       <div className="text-sm">新增訂單</div>
                       <div className="text-[10px] font-medium text-white/80">
                         {liffIdInput.trim() ? 'LIFF 滿版大鍵' : 'Bot 指令'}
                       </div>
                     </div>
                     <div className="col-span-3 bg-[#5D7586] border border-[#4B6070] text-white rounded-xl py-4 px-2 flex flex-col items-center justify-center gap-1.5 shadow-sm">
                       <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center">
                         <CheckCircle2 className="w-5 h-5" />
                       </div>
                       <div className="text-sm">更改狀態</div>
                       <div className="text-[10px] font-medium text-white/80">
                         {liffIdInput.trim() ? 'LIFF 滿版大鍵' : 'Bot 指令'}
                       </div>
                     </div>
                     <div className="col-span-2 bg-[#FFFFFF] border border-[#D8D3C8] text-[#3E3C3A] rounded-xl py-3.5 px-1.5 flex flex-col items-center justify-center gap-1 shadow-sm">
                       <div className="w-8 h-8 rounded-lg bg-[#EDF2F5] text-[#5D7586] flex items-center justify-center">
                         <Edit3 className="w-4 h-4" />
                       </div>
                       <div className="text-xs">修改訂單</div>
                       <div className="text-[10px] font-medium text-[#8C8984]">
                         {liffIdInput.trim() ? 'LIFF 快控頁' : 'Bot 指令'}
                       </div>
                     </div>
                     <div className="col-span-2 bg-[#F7F3E8] border border-[#E0C9A6] text-[#6E5A44] rounded-xl py-3.5 px-1.5 flex flex-col items-center justify-center gap-1 shadow-sm">
                       <div className="w-8 h-8 rounded-lg bg-[#EFE5D2] text-[#9C7C58] flex items-center justify-center">
                         <Calendar className="w-4 h-4" />
                       </div>
                       <div className="text-xs">設定公休</div>
                       <div className="text-[10px] font-medium text-[#9C7C58]">
                         {liffIdInput.trim() ? 'LIFF 快控頁' : 'Bot 指令'}
                       </div>
                     </div>
                     <div className="col-span-2 bg-[#F9EEEC] border border-[#DFC0BB] text-[#8F514B] rounded-xl py-3.5 px-1.5 flex flex-col items-center justify-center gap-1 shadow-sm">
                       <div className="w-8 h-8 rounded-lg bg-[#F1DCDA] text-[#A6635D] flex items-center justify-center">
                         <Trash2 className="w-4 h-4" />
                       </div>
                       <div className="text-xs">刪除訂單</div>
                       <div className="text-[10px] font-medium text-[#A6635D]">
                         {liffIdInput.trim() ? 'LIFF 快控頁' : 'Bot 指令'}
                       </div>
                     </div>
                   </div>
                 </div>

                 <div className="bg-white p-5 rounded-2xl border border-amber-200/80 shadow-sm space-y-3.5">
                   <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                     <div>
                       <h4 className="font-bold text-slate-800 text-base flex items-center gap-2">
                         ⚡ Cloudflare Worker Edge Webhook 加速設定
                       </h4>
                       <p className="text-xs text-slate-500 mt-1">
                         設定與 Worker 相同的 <code className="font-mono">EDGE_SHARED_SECRET</code> 後，GAS 會自動維持 Firebase <code className="font-mono">/edgeMirror</code> 輕量鏡像，讓「今日訂單、主選單、改狀態」在 0.3 秒內秒回。
                       </p>
                     </div>
                     <span className={`shrink-0 text-[11px] font-bold px-2.5 py-1 rounded-lg ${edgeConfigured ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'}`}>
                       {edgeConfigured ? '✓ GAS 密鑰已就緒' : '尚未設定密鑰'}
                     </span>
                   </div>

                   <div className="space-y-3">
                     <div className="min-w-0">
                       <label className="block text-xs font-bold text-slate-700 mb-1">
                         Edge Shared Secret（需與 Cloudflare Worker 一致）
                       </label>
                       <div className="flex items-center gap-1.5">
                         <input
                           type="text"
                           value={edgeSecretInput}
                           onChange={(e) => setEdgeSecretInput(e.target.value)}
                           placeholder={edgeConfigured ? '已設定（留空不變更，或貼新密鑰覆蓋）' : '至少 16 字元密鑰'}
                           className="min-w-0 flex-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono focus:outline-none focus:ring-2 focus:ring-amber-500"
                         />
                         <button
                           type="button"
                           onClick={generateRandomEdgeSecret}
                           className="shrink-0 px-3 py-2 bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 rounded-lg text-xs font-bold whitespace-nowrap"
                           title="產生 32 字元隨機密鑰"
                         >
                           🎲 產生
                         </button>
                         {edgeSecretInput.trim() && (
                           <button
                             type="button"
                             onClick={() => {
                               navigator.clipboard?.writeText(edgeSecretInput.trim());
                               showToast('已複製 Edge Shared Secret！請記得同步貼到 Cloudflare Worker 的 EDGE_SHARED_SECRET', 'success');
                             }}
                             className="shrink-0 px-3 py-2 bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 rounded-lg text-xs font-bold whitespace-nowrap"
                           >
                             複製
                           </button>
                         )}
                       </div>
                     </div>

                     <div className="min-w-0">
                       <label className="block text-xs font-bold text-slate-700 mb-1">
                         Firebase DB Secret（選填，若 RTDB 有開權限規則）
                       </label>
                       <input
                         type="password"
                         value={firebaseDbAuthInput}
                         onChange={(e) => setFirebaseDbAuthInput(e.target.value)}
                         placeholder="選填：Firebase Database Secret"
                         className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono focus:outline-none focus:ring-2 focus:ring-amber-500"
                       />
                     </div>
                   </div>

                   <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                     <button
                       type="button"
                       onClick={handleSyncEdgeMirrorNow}
                       disabled={isSyncingEdgeMirror}
                       className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold disabled:opacity-50"
                     >
                       {isSyncingEdgeMirror ? '同步中...' : '🔄 立即同步 Edge 鏡像'}
                     </button>
                     <button
                       type="button"
                       onClick={handleSaveEdgeConfig}
                       disabled={isSyncingEdgeMirror}
                       className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold shadow-sm disabled:opacity-50"
                     >
                       {isSyncingEdgeMirror ? '處理中...' : '儲存密鑰並同步鏡像'}
                     </button>
                   </div>
                 </div>

                 <div className="bg-amber-50 rounded-2xl p-4 border border-amber-100 text-amber-800 text-sm flex gap-3">
                   <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                   <p className="leading-relaxed">
                     提醒功能依賴背景排程 (Google Apps Script 時間觸發器)。當您儲存規則後，雲端每天會自動執行檢查腳本。如果客戶的「公休日」設定包含當天，則會自動跳過不提醒。
                   </p>
                 </div>
              </div>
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

