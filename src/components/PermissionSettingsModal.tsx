import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { ROLE_LABELS } from '../utils/roles';
import { useStaffUsers } from '../hooks/useStaffUsers';
import { motion, AnimatePresence } from 'framer-motion';
import { MorandiSelect } from './ui/MorandiSelect';
import {
  Users,
  ShieldCheck,
  Plus,
  Save,
  RotateCcw,
  Trash2,
  Lock,
  AlertCircle,
  X,
  Search,
  UserCheck,
  UserX,
  ShieldAlert,
  Loader2,
  Sliders,
  MessageCircle,
  Send,
  Copy,
  Check,
  Pencil,
  LogOut,
  KeyRound,
  RefreshCw,
  Clock
} from 'lucide-react';
import { useAuth, UserRole } from '../context/AuthContext';
import {
  usePermission,
  ActionType,
  ROLE_PERMISSIONS as DEFAULT_ROLE_PERMISSIONS,
  PERMISSION_META,
  PERMISSION_CATEGORIES,
  LOCKED_ADMIN_PERMISSIONS,
  normalizePermissionMatrix
} from '../hooks/usePermission';

export const PERMISSION_CONFIG = PERMISSION_META;

export interface ManagedUser {
  userId: string;
  username: string;
  name: string;
  role: UserRole;
  status: 'ACTIVE' | 'DISABLED';
  line_user_id?: string;
  lastActive?: string;
  tokenVersion?: number;
  source?: 'USERS' | 'ACCOUNTS';
}

interface PermissionSettingsModalProps {
  onClose: () => void;
  addToast?: (msg: string, type: 'success' | 'error' | 'info') => void;
}

interface ConfirmDialogState {
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => Promise<void> | void;
}

export const PermissionSettingsModal: React.FC<PermissionSettingsModalProps> = ({ onClose, addToast }) => {
  const { apiFetch, user: currentUser } = useAuth();
  const { role: currentRole, isAdmin } = usePermission();
  const { fetchStaffUsers } = useStaffUsers();

  const [activeTab, setActiveTab] = useState<'users' | 'matrix'>('users');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [matrixSynced, setMatrixSynced] = useState<'synced' | 'local' | 'loading'>('loading');

  // 内建提示條（避免父層未傳 addToast 時回饋被吃掉）
  const [inlineNotice, setInlineNotice] = useState<{ msg: string; type: 'success' | 'error' | 'info' } | null>(null);
  const notify = useCallback((msg: string, type: 'success' | 'error' | 'info' = 'info') => {
    setInlineNotice({ msg, type });
    if (addToast) addToast(msg, type);
  }, [addToast]);

  useEffect(() => {
    if (!inlineNotice) return;
    const t = setTimeout(() => setInlineNotice(null), 3500);
    return () => clearTimeout(t);
  }, [inlineNotice]);

  // 共用站內確認視窗（取代 window.confirm，避免 iframe 被擋）
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);

  // 1. 人員列表狀態
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [searchKeyword, setSearchKeyword] = useState('');

  // 2. 權限矩陣狀態
  const [matrix, setMatrix] = useState<Record<UserRole, ActionType[]>>(() => {
    try {
      const saved = localStorage.getItem('APP_ROLE_PERMISSIONS');
      if (saved) return normalizePermissionMatrix(JSON.parse(saved));
    } catch {}
    return normalizePermissionMatrix(DEFAULT_ROLE_PERMISSIONS);
  });

  // 新增人員 Modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [newUserData, setNewUserData] = useState<{
    userId: string;
    username: string;
    name: string;
    role: UserRole;
    password: string;
    line_user_id?: string;
  }>({
    userId: '',
    username: '',
    name: '',
    role: 'staff',
    password: '',
    line_user_id: ''
  });

  // 編輯人員基本資料 Modal
  const [editProfileUser, setEditProfileUser] = useState<ManagedUser | null>(null);
  const [editProfileForm, setEditProfileForm] = useState({ name: '', username: '' });

  // 重設密碼 Modal
  const [resetPwdUser, setResetPwdUser] = useState<ManagedUser | null>(null);
  const [newPasswordInput, setNewPasswordInput] = useState('');

  // LINE 派工綁定管理彈窗
  const [lineBindUser, setLineBindUser] = useState<ManagedUser | null>(null);
  const [lineUserIdInput, setLineUserIdInput] = useState('');
  const [testingLine, setTestingLine] = useState(false);
  const [savingLine, setSavingLine] = useState(false);
  const [generatingBindCode, setGeneratingBindCode] = useState(false);
  const [bindCodeInfo, setBindCodeInfo] = useState<{ code: string; command: string; expiresAt: number } | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    try {
      const list = await fetchStaffUsers({ preferFullList: true });
      const mapped: ManagedUser[] = list.map((s) => ({
        userId: s.raw?.userId || s.userId,
        username: s.raw?.username || s.username || s.name,
        name: s.name,
        role: (s.role as UserRole) || 'staff',
        status: s.raw?.status || s.status || 'ACTIVE',
        line_user_id: s.raw?.line_user_id || s.raw?.lineUserId || s.lineUserId || '',
        lastActive: s.raw?.lastActive || '',
        source: s.raw?.source || s.source || 'USERS'
      }));
      setUsers(mapped);
    } catch {
      notify('載入人員清單時發生連線異常', 'error');
    } finally {
      setLoading(false);
    }
  }, [fetchStaffUsers, notify]);

  // 從後端同步最新權限矩陣
  const fetchServerMatrix = useCallback(async () => {
    setMatrixSynced('loading');
    try {
      const res = await apiFetch('getPermissionMatrix');
      const serverMatrix = res?.matrix || res?.data?.matrix;
      if (res?.success && serverMatrix && typeof serverMatrix === 'object') {
        const normalized = normalizePermissionMatrix(serverMatrix);
        setMatrix(normalized);
        localStorage.setItem('APP_ROLE_PERMISSIONS', JSON.stringify(normalized));
        window.dispatchEvent(new Event('app-permissions-updated'));
        setMatrixSynced('synced');
      } else {
        setMatrixSynced('local');
      }
    } catch {
      setMatrixSynced('local');
    }
  }, [apiFetch]);

  useEffect(() => {
    if (!isAdmin) return;
    fetchUsers();
    fetchServerMatrix();
  }, [isAdmin, fetchUsers, fetchServerMatrix]);

  const handleTogglePermission = (targetRole: UserRole, action: ActionType) => {
    if (targetRole === 'admin' && (LOCKED_ADMIN_PERMISSIONS as readonly string[]).includes(action)) {
      notify('此為系統核心安全權限，不可從管理員身分移除', 'info');
      return;
    }

    setMatrix(prev => {
      const currentList = prev[targetRole] || [];
      const hasAction = currentList.includes(action);
      const updatedList = hasAction
        ? currentList.filter(a => a !== action)
        : [...currentList, action];

      return {
        ...prev,
        [targetRole]: updatedList
      };
    });
  };

  const handleSaveMatrix = async () => {
    setSaving(true);
    try {
      const normalized = normalizePermissionMatrix(matrix);
      const res = await apiFetch('savePermissionMatrix', { matrix: normalized });
      if (res.success) {
        const finalMatrix = normalizePermissionMatrix(res.matrix || res.data?.matrix || normalized);
        setMatrix(finalMatrix);
        localStorage.setItem('APP_ROLE_PERMISSIONS', JSON.stringify(finalMatrix));
        window.dispatchEvent(new Event('app-permissions-updated'));
        setMatrixSynced('synced');
        notify('權限矩陣已同步至伺服器，所有裝置將即時生效', 'success');
      } else {
        notify(res.error || '伺服器拒絕更新權限矩陣', 'error');
      }
    } catch {
      notify('網路通訊逾時，未能同步權限矩陣至伺服器', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleResetMatrix = () => {
    setConfirmDialog({
      title: '還原預設權限矩陣',
      message: '確定要將所有角色（管理員、主管、員工）的權限還原為系統初始預設值並同步至伺服器嗎？',
      confirmLabel: '確定還原並儲存',
      danger: true,
      onConfirm: async () => {
        setConfirmDialog(null);
        const defaultState = normalizePermissionMatrix(DEFAULT_ROLE_PERMISSIONS);
        setMatrix(defaultState);
        setSaving(true);
        try {
          const res = await apiFetch('savePermissionMatrix', { matrix: defaultState });
          if (res.success) {
            localStorage.setItem('APP_ROLE_PERMISSIONS', JSON.stringify(defaultState));
            window.dispatchEvent(new Event('app-permissions-updated'));
            setMatrixSynced('synced');
            notify('已還原並同步為系統初始權限矩陣', 'success');
          } else {
            notify(res.error || '已重置畫面，但伺服器同步失敗', 'error');
          }
        } catch {
          notify('網路異常，未能同步預設權限至伺服器', 'error');
        } finally {
          setSaving(false);
        }
      }
    });
  };

  const handleRoleChange = async (targetUser: ManagedUser, newRole: UserRole) => {
    if (targetUser.source === 'ACCOUNTS') {
      notify('此帳號來自舊版 ACCOUNTS 工作表，請直接於試算表調整或改建 Users 帳號', 'info');
      return;
    }
    if (targetUser.userId === currentUser?.userId && newRole !== 'admin') {
      notify('無法將自己目前登入之帳號降級，以免失去管理權限', 'error');
      return;
    }

    const previousUsers = [...users];
    setUsers(prev => prev.map(u => u.userId === targetUser.userId ? { ...u, role: newRole } : u));

    try {
      const res = await apiFetch('saveUser', {
        userId: targetUser.userId,
        role: newRole,
        actionType: 'UPDATE_ROLE'
      });

      if (res.success) {
        notify(`已將 ${targetUser.name} 職位更新為 ${newRole.toUpperCase()}（其舊登入憑證已立即失效）`, 'success');
      } else {
        setUsers(previousUsers);
        notify(res.error || '職位更新失敗', 'error');
      }
    } catch {
      setUsers(previousUsers);
      notify('網路異常，未能更新職位', 'error');
    }
  };

  const handleToggleStatus = async (targetUser: ManagedUser) => {
    if (targetUser.source === 'ACCOUNTS') {
      notify('此帳號來自舊版 ACCOUNTS 工作表，請直接於試算表調整', 'info');
      return;
    }
    if (targetUser.userId === currentUser?.userId) {
      notify('無法停用自己目前登入的帳號', 'error');
      return;
    }

    const newStatus = targetUser.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE';
    const previousUsers = [...users];
    setUsers(prev => prev.map(u => u.userId === targetUser.userId ? { ...u, status: newStatus } : u));

    try {
      const res = await apiFetch('saveUser', {
        userId: targetUser.userId,
        status: newStatus,
        actionType: 'TOGGLE_STATUS'
      });

      if (res.success) {
        notify(
          newStatus === 'ACTIVE'
            ? `帳號 ${targetUser.name} 已重新啟用`
            : `帳號 ${targetUser.name} 已停用，舊登入憑證已立即撤銷`,
          'success'
        );
      } else {
        setUsers(previousUsers);
        notify(res.error || '狀態更新失敗', 'error');
      }
    } catch {
      setUsers(previousUsers);
      notify('通訊逾時，未能更新狀態', 'error');
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUserData.username.trim() || !newUserData.name.trim() || !newUserData.password) {
      notify('請完整填寫帳號、姓名與初始密碼', 'error');
      return;
    }
    if (newUserData.password.length < 8) {
      notify('初始密碼長度至少需 8 碼', 'error');
      return;
    }

    const userId = newUserData.userId.trim() || newUserData.username.trim();
    try {
      const res = await apiFetch('saveUser', {
        userId,
        username: newUserData.username.trim(),
        name: newUserData.name.trim(),
        role: newUserData.role,
        password: newUserData.password,
        status: 'ACTIVE',
        actionType: 'CREATE'
      });

      if (res.success) {
        notify(`人員「${newUserData.name.trim()}」已成功新增`, 'success');
        setShowAddModal(false);
        setNewUserData({ userId: '', username: '', name: '', role: 'staff', password: '', line_user_id: '' });
        fetchUsers();
      } else {
        notify(res.error || '新增人員失敗', 'error');
      }
    } catch {
      notify('通訊失敗，無法新增人員', 'error');
    }
  };

  const handleOpenEditProfile = (targetUser: ManagedUser) => {
    if (targetUser.source === 'ACCOUNTS') {
      notify('此帳號來自舊版 ACCOUNTS 工作表，請直接於試算表編輯', 'info');
      return;
    }
    setEditProfileUser(targetUser);
    setEditProfileForm({ name: targetUser.name, username: targetUser.username });
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editProfileUser) return;
    const name = editProfileForm.name.trim();
    const username = editProfileForm.username.trim();
    if (!name || !username) {
      notify('姓名與登入帳號不可為空白', 'error');
      return;
    }
    try {
      const res = await apiFetch('saveUser', {
        userId: editProfileUser.userId,
        name,
        username,
        actionType: 'UPDATE_PROFILE'
      });
      if (res.success) {
        setUsers(prev => prev.map(u => u.userId === editProfileUser.userId ? { ...u, name, username } : u));
        notify(`已更新「${name}」的基本資料`, 'success');
        setEditProfileUser(null);
      } else {
        notify(res.error || '更新基本資料失敗', 'error');
      }
    } catch {
      notify('網路異常，未能更新資料', 'error');
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetPwdUser || !newPasswordInput || newPasswordInput.length < 8) {
      notify('新密碼長度請至少輸入 8 碼', 'error');
      return;
    }

    try {
      const res = await apiFetch('saveUser', {
        userId: resetPwdUser.userId,
        newPassword: newPasswordInput,
        actionType: 'RESET_PASSWORD'
      });

      if (res.success) {
        notify(`已重設「${resetPwdUser.name}」的密碼，舊裝置需重新登入`, 'success');
        setResetPwdUser(null);
        setNewPasswordInput('');
      } else {
        notify(res.error || '重設密碼失敗', 'error');
      }
    } catch {
      notify('通訊異常，未能重設密碼', 'error');
    }
  };

  const handleRevokeTokens = (targetUser: ManagedUser) => {
    if (targetUser.source === 'ACCOUNTS') {
      notify('舊版 ACCOUNTS 帳號不支援遠端撤銷 Token', 'info');
      return;
    }
    setConfirmDialog({
      title: `強制登出「${targetUser.name}」`,
      message: '確定要撤銷此帳號在所有裝置上的登入憑證嗎？對方下次操作時必須重新輸入帳號密碼登入。',
      confirmLabel: '強制登出',
      danger: true,
      onConfirm: async () => {
        setConfirmDialog(null);
        try {
          const res = await apiFetch('saveUser', {
            userId: targetUser.userId,
            actionType: 'REVOKE_TOKENS'
          });
          if (res.success) {
            notify(`已撤銷「${targetUser.name}」的所有有效登入憑證`, 'success');
          } else {
            notify(res.error || '強制登出失敗', 'error');
          }
        } catch {
          notify('通訊異常，未能執行強制登出', 'error');
        }
      }
    });
  };

  const handleDeleteUser = (targetUser: ManagedUser) => {
    if (targetUser.source === 'ACCOUNTS') {
      notify('舊版 ACCOUNTS 帳號請直接於試算表停用或移除', 'info');
      return;
    }
    if (targetUser.userId === currentUser?.userId) {
      notify('不可刪除自己目前登入的帳號', 'error');
      return;
    }
    setConfirmDialog({
      title: `刪除帳號「${targetUser.name}」`,
      message: `確定要移除工號 ${targetUser.userId} (@${targetUser.username}) 嗎？系統會執行軟刪除、解除 LINE 綁定並立即使所有舊登入憑證失效。`,
      confirmLabel: '確認刪除',
      danger: true,
      onConfirm: async () => {
        setConfirmDialog(null);
        try {
          const res = await apiFetch('saveUser', {
            userId: targetUser.userId,
            actionType: 'DELETE'
          });
          if (res.success) {
            setUsers(prev => prev.filter(u => u.userId !== targetUser.userId));
            notify(`已移除帳號「${targetUser.name}」並寫入稽核日誌`, 'success');
          } else {
            notify(res.error || '刪除帳號失敗', 'error');
          }
        } catch {
          notify('通訊異常，未能刪除帳號', 'error');
        }
      }
    });
  };

  // 開啟 LINE 綁定管理
  const handleOpenLineBind = (targetUser: ManagedUser) => {
    if (targetUser.source === 'ACCOUNTS') {
      notify('舊版 ACCOUNTS 帳號不支援 LINE 綁定，請改建正式 Users 帳號', 'info');
      return;
    }
    setLineBindUser(targetUser);
    setLineUserIdInput(targetUser.line_user_id || '');
    setBindCodeInfo(null);
    setCopiedCode(false);
  };

  // 產生 10 分鐘一次性綁定碼
  const handleGenerateBindCode = async () => {
    if (!lineBindUser) return;
    setGeneratingBindCode(true);
    try {
      const res = await apiFetch('generateLineBindCode', { userId: lineBindUser.userId });
      const code = res.code || res.data?.code;
      const command = res.command || res.data?.command || `#綁定 ${lineBindUser.userId} ${code}`;
      if (res.success && code) {
        setBindCodeInfo({ code, command, expiresAt: Date.now() + 10 * 60 * 1000 });
        setCopiedCode(false);
        notify('已產生 10 分鐘一次性 LINE 綁定碼', 'success');
      } else {
        notify(res.error || '產生綁定碼失敗', 'error');
      }
    } catch {
      notify('連線失敗，無法產生綁定碼', 'error');
    } finally {
      setGeneratingBindCode(false);
    }
  };

  // 儲存 LINE User ID（支援明確傳入 overrideLineId 避免 setTimeout 舊狀態 bug）
  const handleSaveLineId = async (overrideLineId?: string) => {
    if (!lineBindUser) return;
    setSavingLine(true);
    const trimmed = (overrideLineId !== undefined ? overrideLineId : lineUserIdInput).trim();
    try {
      const res = await apiFetch('saveUser', {
        userId: lineBindUser.userId,
        line_user_id: trimmed,
        actionType: 'UPDATE_LINE_ID'
      });

      if (res.success) {
        setUsers(prev => prev.map(u => u.userId === lineBindUser.userId ? { ...u, line_user_id: trimmed } : u));
        notify(`已成功${trimmed ? '綁定' : '解除'}「${lineBindUser.name}」的 LINE 帳號`, 'success');
        setLineBindUser(null);
      } else {
        notify(res.error || '儲存 LINE 綁定失敗', 'error');
      }
    } catch {
      notify('連線失敗，無法更新 LINE 綁定', 'error');
    } finally {
      setSavingLine(false);
    }
  };

  const handleTestLine = async () => {
    const trimmed = lineUserIdInput.trim();
    if (!trimmed) {
      notify('請先輸入欲測試的 LINE User ID', 'error');
      return;
    }
    setTestingLine(true);
    try {
      const res = await apiFetch('testLineMessage', { lineUserId: trimmed });
      if (res.success) {
        notify(res.message || '測試訊息已成功推播至該 LINE 用戶', 'success');
      } else {
        notify(res.error || '發送測試訊息失敗，請確認 Token 與 User ID', 'error');
      }
    } catch (e: any) {
      notify(e?.message || '測試訊息發送失敗', 'error');
    } finally {
      setTestingLine(false);
    }
  };

  const handleCopyBindCommand = (command: string) => {
    navigator.clipboard.writeText(command).then(() => {
      setCopiedCode(true);
      notify(`已複製指令「${command}」（10 分鐘內有效）`, 'info');
      setTimeout(() => setCopiedCode(false), 2500);
    }).catch(() => {
      notify('複製失敗，請手動選取複製', 'error');
    });
  };

  const filteredUsers = useMemo(() => {
    const q = searchKeyword.toLowerCase();
    return users.filter(u =>
      u.name.toLowerCase().includes(q) ||
      u.username.toLowerCase().includes(q) ||
      u.userId.toLowerCase().includes(q)
    );
  }, [users, searchKeyword]);

  if (!isAdmin) {
    return (
      <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-[120] flex items-center justify-center p-4">
        <motion.div initial={{ scale: 0.95 }} animate={{ scale: 1 }} className="bg-white rounded-2xl max-w-sm w-full p-6 text-center space-y-4 shadow-xl">
          <div className="w-12 h-12 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h3 className="font-bold text-slate-800 text-lg">無存取權限</h3>
          <p className="text-xs text-slate-500 leading-relaxed">
            職位與權限設定面板僅限 <strong className="text-slate-800">最高管理員 (admin)</strong> 身分開啟。您目前的角色為：<span className="font-bold uppercase text-indigo-600">{currentRole}</span>。
          </p>
          <button onClick={onClose} className="w-full py-2.5 text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl transition-all cursor-pointer">
            返回
          </button>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-[120] flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 15 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 15 }}
        className="relative bg-white rounded-2xl max-w-5xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden"
      >
        {/* 內建即時通知條 */}
        <AnimatePresence>
          {inlineNotice && (
            <motion.div
              initial={{ opacity: 0, y: -12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              className={`absolute top-3 left-1/2 -translate-x-1/2 z-[150] px-4 py-2 rounded-xl shadow-lg border text-xs font-bold flex items-center gap-2 max-w-[90%] ${
                inlineNotice.type === 'success'
                  ? 'bg-emerald-600 text-white border-emerald-700'
                  : inlineNotice.type === 'error'
                  ? 'bg-rose-600 text-white border-rose-700'
                  : 'bg-slate-800 text-white border-slate-900'
              }`}
            >
              <span>{inlineNotice.msg}</span>
              <button onClick={() => setInlineNotice(null)} className="opacity-75 hover:opacity-100 cursor-pointer">
                <X className="w-3.5 h-3.5" />
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Header */}
        <div className="p-5 border-b border-slate-100 bg-slate-50/70 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-xs">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-800 flex items-center gap-2">
                <span>RBAC 職位權限與使用者管理</span>
                <span className="text-[10px] bg-indigo-100 text-indigo-700 font-bold px-2 py-0.5 rounded-full">管理員專用</span>
              </h2>
              <p className="text-xs text-slate-500">後端即時驗證角色矩陣、帳號狀態與登入憑證版本</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 rounded-xl transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab 選單 */}
        <div className="px-6 border-b border-slate-200 bg-white flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-4">
            <button
              onClick={() => setActiveTab('users')}
              className={`py-3.5 text-xs font-bold border-b-2 flex items-center gap-2 transition-all cursor-pointer ${
                activeTab === 'users'
                  ? 'border-indigo-600 text-indigo-600'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <Users className="w-4 h-4" />
              <span>人員帳號與角色 ({users.length})</span>
            </button>

            <button
              onClick={() => setActiveTab('matrix')}
              className={`py-3.5 text-xs font-bold border-b-2 flex items-center gap-2 transition-all cursor-pointer ${
                activeTab === 'matrix'
                  ? 'border-indigo-600 text-indigo-600'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <Sliders className="w-4 h-4" />
              <span>權限矩陣設定 ({Object.keys(PERMISSION_META).length})</span>
            </button>
          </div>

          {activeTab === 'matrix' && (
            <span className={`text-[10px] font-bold px-2.5 py-1 rounded-full ${
              matrixSynced === 'synced'
                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                : matrixSynced === 'loading'
                ? 'bg-slate-100 text-slate-500'
                : 'bg-amber-50 text-amber-700 border border-amber-200'
            }`}>
              {matrixSynced === 'synced' ? '已與雲端同步' : matrixSynced === 'loading' ? '同步中...' : '僅本地快取'}
            </span>
          )}
        </div>

        {/* 內容區塊 */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6">
          {activeTab === 'users' ? (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-3">
                <div className="relative flex-1 max-w-sm">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchKeyword}
                    onChange={(e) => setSearchKeyword(e.target.value)}
                    placeholder="搜尋同仁姓名、帳號或工號..."
                    className="w-full pl-9 pr-4 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  />
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={fetchUsers}
                    disabled={loading}
                    className="px-3 py-2 text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                    <span>整理</span>
                  </button>
                  <button
                    onClick={() => setShowAddModal(true)}
                    className="px-3.5 py-2 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl transition-all shadow-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>新增人員帳號</span>
                  </button>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto shadow-xs">
                <table className="w-full text-left border-collapse text-xs min-w-[760px]">
                  <thead>
                    <tr className="bg-slate-50/80 border-b border-slate-200 font-bold text-slate-500">
                      <th className="p-3.5">姓名 / 帳號</th>
                      <th className="p-3.5">工號 (ID)</th>
                      <th className="p-3.5">角色</th>
                      <th className="p-3.5">狀態</th>
                      <th className="p-3.5">最後登入</th>
                      <th className="p-3.5">LINE 綁定</th>
                      <th className="p-3.5 text-right">帳號操作</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {loading ? (
                      <tr>
                        <td colSpan={7} className="text-center p-8 text-slate-400">
                          <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-indigo-500" />
                          載入人員清單中...
                        </td>
                      </tr>
                    ) : filteredUsers.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="text-center p-8 text-slate-400">
                          查無符合條件的人員記錄
                        </td>
                      </tr>
                    ) : (
                      filteredUsers.map(u => {
                        const isLegacy = u.source === 'ACCOUNTS';
                        const isSelf = u.userId === currentUser?.userId;
                        return (
                          <tr key={`${u.source || 'USERS'}-${u.userId}`} className="hover:bg-slate-50/60 transition-colors">
                            <td className="p-3.5 font-bold text-slate-800">
                              <div className="flex items-center gap-2">
                                <div className="w-7 h-7 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center font-bold text-xs uppercase shrink-0">
                                  {u.name.substring(0, 1)}
                                </div>
                                <div>
                                  <div className="flex items-center gap-1.5">
                                    <span>{u.name}</span>
                                    {isSelf && <span className="text-[9px] bg-indigo-50 text-indigo-600 border border-indigo-200 px-1.5 py-0.5 rounded font-bold">本人</span>}
                                    {isLegacy && <span className="text-[9px] bg-amber-50 text-amber-700 border border-amber-200 px-1.5 py-0.5 rounded font-bold" title="來自舊版 ACCOUNTS 工作表，請直接於試算表調整">舊版表</span>}
                                  </div>
                                  <div className="text-[10px] text-slate-400 font-normal">@{u.username}</div>
                                </div>
                              </div>
                            </td>

                            <td className="p-3.5 font-mono text-slate-600">{u.userId}</td>

                            <td className="p-3.5">
                              <MorandiSelect
                                value={u.role}
                                disabled={isLegacy}
                                onChange={(val) => handleRoleChange(u, val as UserRole)}
                                searchable={false}
                                menuMinWidth={160}
                                sheetTitle="選擇職位角色"
                                ariaLabel={`${u.name} 的職位角色`}
                                options={[
                                  { value: 'admin', label: `${ROLE_LABELS.admin} (admin)`, dotClassName: 'bg-[#7A6A94]' },
                                  { value: 'manager', label: `${ROLE_LABELS.manager} (manager)`, dotClassName: 'bg-[#5D7586]' },
                                  { value: 'staff', label: `${ROLE_LABELS.staff} (staff)`, dotClassName: 'bg-[#4A6356]' }
                                ]}
                                triggerClassName={`font-bold text-[11px] px-2.5 py-1.5 rounded-lg border outline-none transition-all ${
                                  isLegacy ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer hover:brightness-95'
                                } ${
                                  u.role === 'admin'
                                    ? 'bg-[#F0ECF5] text-[#5B4D73] border-[#D9D0E5]'
                                    : u.role === 'manager'
                                    ? 'bg-[#EEF2F5] text-[#455B6B] border-[#CED8E0]'
                                    : 'bg-[#E3ECE6] text-[#4A6356] border-[#C5D8CC]'
                                }`}
                              />
                            </td>

                            <td className="p-3.5">
                              <button
                                onClick={() => handleToggleStatus(u)}
                                disabled={isLegacy}
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold border transition-all ${
                                  isLegacy ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
                                } ${
                                  u.status === 'ACTIVE'
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                                    : 'bg-rose-50 text-rose-600 border-rose-200 hover:bg-rose-100'
                                }`}
                                title={isLegacy ? '請直接於 ACCOUNTS 表調整' : '點擊切換帳號啟用/停用'}
                              >
                                {u.status === 'ACTIVE' ? <UserCheck className="w-3 h-3" /> : <UserX className="w-3 h-3" />}
                                <span>{u.status === 'ACTIVE' ? '啟用中' : '已停用'}</span>
                              </button>
                            </td>

                            <td className="p-3.5 text-[11px] text-slate-500 font-mono">
                              {u.lastActive ? (
                                <span className="inline-flex items-center gap-1">
                                  <Clock className="w-3 h-3 text-slate-400" />
                                  {u.lastActive}
                                </span>
                              ) : (
                                <span className="text-slate-300">尚無紀錄</span>
                              )}
                            </td>

                            <td className="p-3.5">
                              {isLegacy ? (
                                <span className="text-[10px] text-slate-400">不支援</span>
                              ) : u.line_user_id ? (
                                <button
                                  type="button"
                                  onClick={() => handleOpenLineBind(u)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-semibold bg-[#E3ECE6] text-[#4A6356] border border-[#CBDCD2] hover:opacity-90 cursor-pointer"
                                  title={`管理 LINE 綁定 (${u.line_user_id})`}
                                >
                                  <Check className="w-3 h-3 stroke-[2.5]" />
                                  <span>已綁定</span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handleOpenLineBind(u)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-medium bg-[#F2F0E9] text-[#7A756F] hover:bg-[#EAE6DF] hover:text-[#3E3C3A] border border-[#DDD8D0] transition-colors cursor-pointer"
                                >
                                  <Plus className="w-3 h-3" />
                                  <span>未綁定</span>
                                </button>
                              )}
                            </td>

                            <td className="p-3.5 text-right">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  onClick={() => handleOpenEditProfile(u)}
                                  disabled={isLegacy}
                                  className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition-colors disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                                  title="編輯姓名與帳號"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  onClick={() => setResetPwdUser(u)}
                                  disabled={isLegacy}
                                  className="p-1.5 text-slate-500 hover:text-indigo-700 hover:bg-indigo-50 rounded-lg transition-colors disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                                  title="重設密碼"
                                >
                                  <KeyRound className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  onClick={() => handleRevokeTokens(u)}
                                  disabled={isLegacy}
                                  className="p-1.5 text-slate-500 hover:text-amber-700 hover:bg-amber-50 rounded-lg transition-colors disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                                  title="強制登出（撤銷所有裝置 Token）"
                                >
                                  <LogOut className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  onClick={() => handleDeleteUser(u)}
                                  disabled={isLegacy || isSelf}
                                  className="p-1.5 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                                  title={isSelf ? '不可刪除目前登入帳號' : '軟刪除帳號'}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            /* TAB 2: 分類式角色權限矩陣編輯器 */
            <div className="space-y-5">
              <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-4 text-xs text-amber-900 flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="font-bold">雲端同步動態權限矩陣</p>
                    <p className="text-amber-800 leading-relaxed">
                      儲存後將寫入伺服器並由後端 API 實際強制攔截，所有裝置登入時自動同步。核心復原權限於管理員身上鎖定不可移除；密碼變更與帳號維護僅限 admin 執行。
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={fetchServerMatrix}
                  className="shrink-0 p-2 rounded-lg text-amber-700 hover:bg-amber-100 transition-colors cursor-pointer"
                  title="從伺服器重新載入矩陣"
                >
                  <RefreshCw className={`w-4 h-4 ${matrixSynced === 'loading' ? 'animate-spin' : ''}`} />
                </button>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto shadow-xs">
                <table className="w-full text-left border-collapse text-xs min-w-[680px]">
                  <thead>
                    <tr className="bg-slate-50/90 border-b border-slate-200">
                      <th className="p-4 w-2/5 font-bold text-slate-700">操作權限名稱與說明</th>
                      <th className="p-4 text-center font-bold text-purple-700 bg-purple-50/40 border-l border-slate-200">
                        {ROLE_LABELS.admin} (admin)
                      </th>
                      <th className="p-4 text-center font-bold text-blue-700 bg-blue-50/40 border-l border-slate-200">
                        {ROLE_LABELS.manager} (manager)
                      </th>
                      <th className="p-4 text-center font-bold text-emerald-700 bg-emerald-50/40 border-l border-slate-200">
                        {ROLE_LABELS.staff} (staff)
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {PERMISSION_CATEGORIES.map(category => {
                      const actions = (Object.keys(PERMISSION_META) as ActionType[]).filter(
                        k => PERMISSION_META[k].category === category.id
                      );
                      return (
                        <React.Fragment key={category.id}>
                          <tr className="bg-slate-100/70">
                            <td colSpan={4} className="px-4 py-2 text-[11px] font-bold text-slate-600">
                              <span>{category.label}</span>
                              <span className="ml-2 font-normal text-slate-400">{category.description}</span>
                            </td>
                          </tr>
                          {actions.map(actionKey => {
                            const cfg = PERMISSION_META[actionKey];
                            const isAdminLocked = (LOCKED_ADMIN_PERMISSIONS as readonly string[]).includes(actionKey);
                            return (
                              <tr key={actionKey} className="hover:bg-slate-50/60 transition-colors">
                                <td className="p-3.5 pl-5">
                                  <div className="font-bold text-slate-800 text-xs sm:text-sm flex items-center gap-2 flex-wrap">
                                    <span>{cfg.label}</span>
                                    <span className="font-mono text-[10px] text-slate-400 font-normal">({actionKey})</span>
                                    {cfg.risk === 'high' && (
                                      <span className="text-[10px] bg-rose-100 text-rose-700 font-bold px-1.5 py-0.5 rounded">
                                        高風險
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-slate-500 text-[11px] mt-0.5 leading-relaxed">{cfg.description}</p>
                                </td>

                                <td className="p-3.5 text-center border-l border-slate-100 bg-purple-50/10">
                                  {isAdminLocked ? (
                                    <span className="inline-flex items-center justify-center text-purple-600" title="系統核心權限，鎖定不可移除">
                                      <Lock className="w-4 h-4" />
                                    </span>
                                  ) : (
                                    <input
                                      type="checkbox"
                                      checked={matrix.admin.includes(actionKey)}
                                      onChange={() => handleTogglePermission('admin', actionKey)}
                                      className="w-4 h-4 text-purple-600 rounded cursor-pointer accent-purple-600"
                                    />
                                  )}
                                </td>

                                <td className="p-3.5 text-center border-l border-slate-100 bg-blue-50/10">
                                  <input
                                    type="checkbox"
                                    checked={matrix.manager.includes(actionKey)}
                                    onChange={() => handleTogglePermission('manager', actionKey)}
                                    className="w-4 h-4 text-blue-600 rounded cursor-pointer accent-blue-600"
                                  />
                                </td>

                                <td className="p-3.5 text-center border-l border-slate-100 bg-emerald-50/10">
                                  <input
                                    type="checkbox"
                                    checked={matrix.staff.includes(actionKey)}
                                    onChange={() => handleTogglePermission('staff', actionKey)}
                                    className="w-4 h-4 text-emerald-600 rounded cursor-pointer accent-emerald-600"
                                  />
                                </td>
                              </tr>
                            );
                          })}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-between pt-2 gap-3">
                <button
                  type="button"
                  onClick={handleResetMatrix}
                  disabled={saving}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>還原預設並同步</span>
                </button>

                <button
                  type="button"
                  onClick={handleSaveMatrix}
                  disabled={saving}
                  className="px-5 py-2.5 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl transition-all shadow-md flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  <span>儲存並同步至伺服器</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* 新增人員 Modal */}
        <AnimatePresence>
          {showAddModal && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs z-[130] flex items-center justify-center p-4">
              <motion.div initial={{ scale: 0.95, y: 15 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.95, y: 15 }} className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-100 space-y-4">
                <div className="flex justify-between items-center border-b border-slate-100 pb-3">
                  <h3 className="font-bold text-slate-800 text-sm">新增同仁帳號與職位</h3>
                  <button onClick={() => setShowAddModal(false)} className="text-slate-400 hover:text-slate-600 cursor-pointer"><X className="w-4 h-4" /></button>
                </div>

                <form onSubmit={handleCreateUser} className="space-y-3 text-xs">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">同仁姓名</label>
                    <input
                      type="text"
                      required
                      placeholder="例：張師傅"
                      value={newUserData.name}
                      onChange={(e) => setNewUserData({ ...newUserData, name: e.target.value })}
                      className="w-full p-2.5 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500/20"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">登入帳號 (Username)</label>
                    <input
                      type="text"
                      required
                      placeholder="例：staff2"
                      value={newUserData.username}
                      onChange={(e) => setNewUserData({ ...newUserData, username: e.target.value })}
                      className="w-full p-2.5 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500/20"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">工號或識別碼 (選填，預設同帳號)</label>
                    <input
                      type="text"
                      placeholder="例：EMP-003"
                      value={newUserData.userId}
                      onChange={(e) => setNewUserData({ ...newUserData, userId: e.target.value })}
                      className="w-full p-2.5 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500/20"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">初始登入密碼</label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      placeholder="至少 8 碼"
                      value={newUserData.password}
                      onChange={(e) => setNewUserData({ ...newUserData, password: e.target.value })}
                      className="w-full p-2.5 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500/20"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">預設職位角色</label>
                    <MorandiSelect
                      value={newUserData.role}
                      onChange={(val) => setNewUserData({ ...newUserData, role: val as UserRole })}
                      searchable={false}
                      sheetTitle="選擇預設職位角色"
                      options={[
                        { value: 'staff', label: `${ROLE_LABELS.staff} (staff)`, hint: '僅能看/改自己被指派的單', dotClassName: 'bg-[#4A6356]' },
                        { value: 'manager', label: `${ROLE_LABELS.manager} (manager)`, hint: '依矩陣開放營運權限', dotClassName: 'bg-[#5D7586]' },
                        { value: 'admin', label: `${ROLE_LABELS.admin} (admin)`, hint: '擁有全部功能', dotClassName: 'bg-[#7A6A94]' }
                      ]}
                      triggerClassName="w-full h-11 px-3 bg-[#FAF9F6] border border-[#E4E0D8] rounded-xl text-sm font-bold text-morandi-charcoal hover:border-[#CFCAC0] focus:border-morandi-blue focus:ring-2 focus:ring-morandi-blue/15 outline-none transition-all"
                    />
                  </div>
                  <div className="pt-3 flex gap-2">
                    <button type="button" onClick={() => setShowAddModal(false)} className="flex-1 py-2 font-bold bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl cursor-pointer">
                      取消
                    </button>
                    <button type="submit" className="flex-1 py-2 font-bold bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl shadow-xs cursor-pointer">
                      確認新增
                    </button>
                  </div>
                </form>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* 編輯基本資料 Modal */}
        <AnimatePresence>
          {editProfileUser && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs z-[130] flex items-center justify-center p-4">
              <motion.div initial={{ scale: 0.95, y: 15 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.95, y: 15 }} className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl border border-slate-100 space-y-4">
                <div className="flex justify-between items-center border-b border-slate-100 pb-3">
                  <h3 className="font-bold text-slate-800 text-sm">編輯「{editProfileUser.userId}」資料</h3>
                  <button onClick={() => setEditProfileUser(null)} className="text-slate-400 hover:text-slate-600 cursor-pointer"><X className="w-4 h-4" /></button>
                </div>
                <form onSubmit={handleSaveProfile} className="space-y-3 text-xs">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">顯示姓名</label>
                    <input
                      type="text"
                      required
                      value={editProfileForm.name}
                      onChange={(e) => setEditProfileForm({ ...editProfileForm, name: e.target.value })}
                      className="w-full p-2.5 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500/20"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">登入帳號 (Username)</label>
                    <input
                      type="text"
                      required
                      value={editProfileForm.username}
                      onChange={(e) => setEditProfileForm({ ...editProfileForm, username: e.target.value })}
                      className="w-full p-2.5 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500/20"
                    />
                  </div>
                  <div className="pt-2 flex gap-2">
                    <button type="button" onClick={() => setEditProfileUser(null)} className="flex-1 py-2 font-bold bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl cursor-pointer">
                      取消
                    </button>
                    <button type="submit" className="flex-1 py-2 font-bold bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl shadow-xs cursor-pointer">
                      儲存資料
                    </button>
                  </div>
                </form>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* 重設密碼 Modal */}
        <AnimatePresence>
          {resetPwdUser && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs z-[130] flex items-center justify-center p-4">
              <motion.div initial={{ scale: 0.95, y: 15 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.95, y: 15 }} className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl border border-slate-100 space-y-4">
                <div className="flex justify-between items-center border-b border-slate-100 pb-3">
                  <h3 className="font-bold text-slate-800 text-sm">重設「{resetPwdUser.name}」的密碼</h3>
                  <button onClick={() => setResetPwdUser(null)} className="text-slate-400 hover:text-slate-600 cursor-pointer"><X className="w-4 h-4" /></button>
                </div>

                <form onSubmit={handleResetPassword} className="space-y-3 text-xs">
                  <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-2.5">
                    更新密碼後，系統會自動遞增憑證版本，強制該帳號在所有裝置重新登入。
                  </p>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">新密碼</label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      placeholder="請輸入至少 8 碼新密碼"
                      value={newPasswordInput}
                      onChange={(e) => setNewPasswordInput(e.target.value)}
                      className="w-full p-2.5 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500/20"
                    />
                  </div>
                  <div className="pt-2 flex gap-2">
                    <button type="button" onClick={() => setResetPwdUser(null)} className="flex-1 py-2 font-bold bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl cursor-pointer">
                      取消
                    </button>
                    <button type="submit" className="flex-1 py-2 font-bold bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl shadow-xs cursor-pointer">
                      更新密碼
                    </button>
                  </div>
                </form>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* LINE 派工推播綁定 Modal */}
        <AnimatePresence>
          {lineBindUser && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-[#3E3C3A]/50 backdrop-blur-xs z-[130] flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
            >
              <motion.div
                initial={{ scale: 0.95, y: 15 }}
                animate={{ scale: 1, y: 0 }}
                exit={{ scale: 0.95, y: 15 }}
                className="bg-[#FFFFFF] rounded-2xl max-w-md w-full shadow-2xl border border-[#DDD8D0] overflow-hidden flex flex-col text-xs"
              >
                <div className="p-4 sm:p-5 bg-[#F2F0E9] border-b border-[#DDD8D0] flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-[#5D7586] text-white flex items-center justify-center shadow-xs">
                      <MessageCircle className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="font-bold text-[#3E3C3A] text-sm">LINE 派工推播綁定管理</h3>
                      <p className="text-[11px] text-[#8C8984]">採一次性驗證碼綁定，防止他人冒名劫持</p>
                    </div>
                  </div>
                  <button
                    onClick={() => setLineBindUser(null)}
                    className="p-1.5 text-[#8C8984] hover:text-[#3E3C3A] hover:bg-[#EAE6DF] rounded-lg transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
                  <div className="p-3 bg-[#F8F7F4] rounded-xl border border-[#E8E4DC] flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-full bg-[#EAE6DF] text-[#5D7586] font-bold flex items-center justify-center text-xs">
                        {lineBindUser.name.slice(0, 1)}
                      </div>
                      <div>
                        <div className="font-bold text-[#3E3C3A] text-xs">
                          {lineBindUser.name} <span className="font-normal text-[10px] text-[#8C8984]">(@{lineBindUser.username})</span>
                        </div>
                        <div className="text-[10px] text-[#8C8984] font-mono">
                          工號：{lineBindUser.userId} • 角色：{lineBindUser.role}
                        </div>
                      </div>
                    </div>
                    <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-semibold border ${
                      lineBindUser.line_user_id
                        ? 'bg-[#E3ECE6] text-[#4A6356] border-[#CBDCD2]'
                        : 'bg-[#F2F0E9] text-[#8C8984] border-[#DDD8D0]'
                    }`}>
                      {lineBindUser.line_user_id ? '已連線' : '未綁定'}
                    </span>
                  </div>

                  {/* 方案 A：一次性 6 碼安全綁定碼 */}
                  <div className="p-3.5 bg-[#FAF9F6] border border-[#E3DFD7] rounded-xl space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#3E3C3A] text-[11px] flex items-center gap-1.5">
                        <span className="w-4 h-4 rounded-full bg-[#5D7586] text-white flex items-center justify-center text-[9px] font-bold">1</span>
                        <span>發放一次性 LINE 綁定碼（10 分鐘有效）</span>
                      </span>
                    </div>

                    <p className="text-[11px] text-[#7A756F] leading-relaxed">
                      點擊產生驗證碼後，請同仁在官方帳號聊天室傳送整行指令完成安全綁定（未帶驗證碼將被後端攔截）。
                    </p>

                    {bindCodeInfo ? (
                      <div className="flex items-center gap-2 bg-[#FFFFFF] p-2 rounded-lg border border-[#DDD8D0]">
                        <code className="flex-1 font-mono font-bold text-xs text-[#3E3C3A] px-1 select-all">
                          {bindCodeInfo.command}
                        </code>
                        <button
                          type="button"
                          onClick={() => handleCopyBindCommand(bindCodeInfo.command)}
                          className={`px-2.5 py-1 text-[11px] font-bold rounded-lg transition-all flex items-center gap-1 cursor-pointer ${
                            copiedCode
                              ? 'bg-[#E3ECE6] text-[#4A6356] border border-[#CBDCD2]'
                              : 'bg-[#5D7586] text-white hover:bg-[#4E6372]'
                          }`}
                        >
                          {copiedCode ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                          <span>{copiedCode ? '已複製' : '複製'}</span>
                        </button>
                      </div>
                    ) : null}

                    <button
                      type="button"
                      onClick={handleGenerateBindCode}
                      disabled={generatingBindCode}
                      className="w-full py-2 px-3 bg-[#5D7586] hover:bg-[#4E6372] text-white rounded-xl font-bold text-[11px] transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
                    >
                      {generatingBindCode ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <KeyRound className="w-3.5 h-3.5" />}
                      <span>{bindCodeInfo ? '重新產生驗證碼' : '產生一次性綁定碼'}</span>
                    </button>
                  </div>

                  {/* 方案 B：管理員手動設定 */}
                  <div className="p-3.5 bg-[#FAF9F6] border border-[#E3DFD7] rounded-xl space-y-2.5">
                    <span className="font-bold text-[#3E3C3A] text-[11px] flex items-center gap-1.5">
                      <span className="w-4 h-4 rounded-full bg-[#8C8984] text-white flex items-center justify-center text-[9px] font-bold">2</span>
                      <span>管理員手動配置 LINE User ID</span>
                    </span>

                    <div>
                      <div className="flex justify-between items-center mb-1">
                        <label className="text-[11px] font-medium text-[#7A756F]">LINE User ID (U 開頭英數字串)</label>
                        {lineUserIdInput && (
                          <span className="text-[10px] text-[#8C8984]">長度：{lineUserIdInput.length}</span>
                        )}
                      </div>
                      <input
                        type="text"
                        placeholder="例：U1234567890abcdef1234567890abcdef"
                        value={lineUserIdInput}
                        onChange={(e) => setLineUserIdInput(e.target.value)}
                        className="w-full px-3 py-2 text-xs bg-white border border-[#DDD8D0] rounded-xl outline-none font-mono text-[#3E3C3A] focus:ring-2 focus:ring-[#5D7586]/20 focus:border-[#5D7586]"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={handleTestLine}
                      disabled={testingLine || !lineUserIdInput.trim()}
                      className="w-full py-2 px-3 bg-[#FFFFFF] hover:bg-[#F2F0E9] border border-[#DDD8D0] rounded-xl font-bold text-[11px] text-[#5D7586] transition-colors flex items-center justify-center gap-1.5 disabled:opacity-40 cursor-pointer"
                    >
                      {testingLine ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                      <span>{testingLine ? '發送測試中...' : '發送測試訊息驗證'}</span>
                    </button>
                  </div>
                </div>

                <div className="p-4 bg-[#F2F0E9] border-t border-[#DDD8D0] flex items-center justify-between gap-2">
                  <div>
                    {lineBindUser.line_user_id && (
                      <button
                        type="button"
                        onClick={() => handleSaveLineId('')}
                        disabled={savingLine}
                        className="px-3 py-2 text-[11px] font-bold text-[#935F57] bg-[#F4ECEB] hover:bg-[#EBDDD9] border border-[#E1CCC7] rounded-xl transition-colors cursor-pointer disabled:opacity-50"
                      >
                        解除綁定
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setLineBindUser(null)}
                      className="px-3.5 py-2 text-[11px] font-bold bg-[#FFFFFF] hover:bg-[#EAE6DF] text-[#7A756F] border border-[#DDD8D0] rounded-xl transition-colors cursor-pointer"
                    >
                      取消
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSaveLineId()}
                      disabled={savingLine}
                      className="px-4 py-2 text-[11px] font-bold bg-[#5D7586] hover:bg-[#4E6372] text-white rounded-xl transition-all shadow-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {savingLine && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>儲存綁定設定</span>
                    </button>
                  </div>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* 共用站內確認 Modal */}
        <AnimatePresence>
          {confirmDialog && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-[140] flex items-center justify-center p-4">
              <motion.div initial={{ scale: 0.95 }} animate={{ scale: 1 }} exit={{ scale: 0.95 }} className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl border border-slate-100 space-y-4">
                <h3 className="font-bold text-slate-800 text-sm">{confirmDialog.title}</h3>
                <p className="text-xs text-slate-600 leading-relaxed">{confirmDialog.message}</p>
                <div className="flex gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setConfirmDialog(null)}
                    className="flex-1 py-2 text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl cursor-pointer"
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    onClick={confirmDialog.onConfirm}
                    className={`flex-1 py-2 text-xs font-bold text-white rounded-xl cursor-pointer ${
                      confirmDialog.danger ? 'bg-rose-600 hover:bg-rose-700' : 'bg-indigo-600 hover:bg-indigo-700'
                    }`}
                  >
                    {confirmDialog.confirmLabel || '確認'}
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  );
};
