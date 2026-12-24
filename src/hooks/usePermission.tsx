import React, { useContext } from 'react';
import { AuthContext, UserRole } from '../context/AuthContext';

export type ActionType =
  // 訂單管理
  | 'view_all_orders'
  | 'create_order'
  | 'edit_order'
  | 'assign_order'
  | 'update_any_status'
  | 'update_own_status'
  | 'delete_order'
  // 主檔資料
  | 'manage_customers'
  | 'delete_customer'
  | 'manage_products'
  | 'delete_product'
  | 'manage_trips'
  // 財務與營運
  | 'view_finance'
  | 'batch_payment_status'
  | 'manage_notifications'
  // 系統管理
  | 'view_system_logs'
  | 'manage_settings'
  | 'manage_users';

export type PermissionCategory = 'orders' | 'master' | 'operations' | 'system';

export const PERMISSION_CATEGORIES: { id: PermissionCategory; label: string; description: string }[] = [
  { id: 'orders', label: '訂單管理', description: '訂單檢視、建立、編輯、指派、狀態回報與刪除' },
  { id: 'master', label: '主檔資料', description: '客戶、商品與車趟等基礎設定維護' },
  { id: 'operations', label: '財務與營運', description: '帳款報表、批次收款與通知排程' },
  { id: 'system', label: '系統管理', description: '稽核日誌、系統參數與使用者帳號權限' }
];

export const PERMISSION_ALIASES: Record<string, ActionType> = {
  canViewAllOrders: 'view_all_orders',
  canCreateOrders: 'create_order',
  canEditOrderContent: 'edit_order',
  canAssignOrders: 'assign_order',
  canUpdateAnyOrderStatus: 'update_any_status',
  canUpdateOwnOrderStatus: 'update_own_status',
  canDeleteOrders: 'delete_order'
};

export const LOCKED_ADMIN_PERMISSIONS: readonly ActionType[] = [
  'view_all_orders',
  'assign_order',
  'edit_order',
  'manage_settings',
  'manage_users'
];

export const ALL_PERMISSIONS: readonly ActionType[] = [
  'view_all_orders',
  'create_order',
  'edit_order',
  'assign_order',
  'update_any_status',
  'update_own_status',
  'delete_order',
  'manage_customers',
  'delete_customer',
  'manage_products',
  'delete_product',
  'manage_trips',
  'view_finance',
  'batch_payment_status',
  'manage_notifications',
  'view_system_logs',
  'manage_settings',
  'manage_users'
];

export const PERMISSION_META: Record<
  ActionType,
  { label: string; description: string; risk: 'low' | 'medium' | 'high'; category: PermissionCategory }
> = {
  // 訂單管理
  view_all_orders: {
    label: '檢視全部訂單',
    description: '可瀏覽全廠所有客戶之訂單；關閉則僅能看到指派給自己的單據',
    risk: 'medium',
    category: 'orders'
  },
  create_order: {
    label: '建立新訂單',
    description: '可手動新增訂單並同步至雲端試算表',
    risk: 'medium',
    category: 'orders'
  },
  edit_order: {
    label: '編輯訂單品項與內容',
    description: '修改訂單之客戶名稱、送達時間、數量與備註',
    risk: 'medium',
    category: 'orders'
  },
  assign_order: {
    label: '訂單派工指派',
    description: '可指派訂單責任人並轉發工作給產線或司機同仁',
    risk: 'medium',
    category: 'orders'
  },
  update_any_status: {
    label: '變更任意訂單狀態',
    description: '可修改任何訂單的進度（待製作、製作中、已出貨等）',
    risk: 'medium',
    category: 'orders'
  },
  update_own_status: {
    label: '變更個人訂單狀態',
    description: '作業同仁回報自身負責單據之進度',
    risk: 'low',
    category: 'orders'
  },
  delete_order: {
    label: '刪除 / 批次刪除訂單',
    description: '移除單筆或批次清理訂單記錄，高風險操作',
    risk: 'high',
    category: 'orders'
  },

  // 主檔資料
  manage_customers: {
    label: '新增與編輯客戶',
    description: '維護客戶資料、配送資訊與個別單價設定',
    risk: 'medium',
    category: 'master'
  },
  delete_customer: {
    label: '刪除客戶',
    description: '自客戶主檔永久移除店家資料',
    risk: 'high',
    category: 'master'
  },
  manage_products: {
    label: '新增、編輯與排序商品',
    description: '維護商品清單、預設售價、單位與顯示順序',
    risk: 'medium',
    category: 'master'
  },
  delete_product: {
    label: '刪除商品',
    description: '自商品主檔移除品項資料',
    risk: 'high',
    category: 'master'
  },
  manage_trips: {
    label: '維護車趟清單',
    description: '新增或調整配送車趟與順序',
    risk: 'low',
    category: 'master'
  },

  // 財務與營運
  view_finance: {
    label: '檢視財務與帳款報表',
    description: '瀏覽營收統計、應收帳款與對帳明細',
    risk: 'medium',
    category: 'operations'
  },
  batch_payment_status: {
    label: '批次變更結帳狀態',
    description: '批次將訂單標記為已付款、未付款或結案',
    risk: 'high',
    category: 'operations'
  },
  manage_notifications: {
    label: '通知規則與出車簡報',
    description: '設定提醒規則、出車簡報模板、預覽及發送 LINE 測試通知',
    risk: 'medium',
    category: 'operations'
  },

  // 系統管理
  view_system_logs: {
    label: '查閱系統操作日誌',
    description: '查看登入紀錄、資料異動與越權阻擋稽核軌跡',
    risk: 'medium',
    category: 'system'
  },
  manage_settings: {
    label: '系統參數與排程設定',
    description: '修改雲端設定、LINE 圖文選單、Edge 備援與自動建單/補價排程',
    risk: 'high',
    category: 'system'
  },
  manage_users: {
    label: '管理帳號與權限矩陣',
    description: '維護同仁帳號、LINE 綁定與動態角色權限（後端同時強制驗證 admin 身分）',
    risk: 'high',
    category: 'system'
  }
};

/**
 * 預設權限對照表 (Default Role-Based Permissions Matrix)
 * 與後端 gas_script.ts 保持 100% 一致
 */
export const ROLE_PERMISSIONS: Record<UserRole, readonly ActionType[]> = {
  admin: ALL_PERMISSIONS,
  manager: [
    'view_all_orders',
    'create_order',
    'edit_order',
    'assign_order',
    'update_any_status',
    'update_own_status',
    'manage_customers',
    'manage_products',
    'manage_trips',
    'view_finance',
    'batch_payment_status',
    'manage_notifications',
    'view_system_logs'
  ],
  staff: ['update_own_status']
} as const;

export const normalizePermissionMatrix = (raw: any): Record<UserRole, ActionType[]> => {
  const result: Record<UserRole, ActionType[]> = {
    admin: [...ROLE_PERMISSIONS.admin],
    manager: [...ROLE_PERMISSIONS.manager],
    staff: [...ROLE_PERMISSIONS.staff]
  };
  if (raw && typeof raw === 'object') {
    (['admin', 'manager', 'staff'] as UserRole[]).forEach((r) => {
      const incoming = raw[r];
      let list: ActionType[] = [];
      if (Array.isArray(incoming)) {
        list = incoming
          .map((k: string) => (PERMISSION_ALIASES[k] || k) as ActionType)
          .filter((k: ActionType) => (ALL_PERMISSIONS as readonly string[]).includes(k));
        result[r] = Array.from(new Set(list));
      } else if (incoming && typeof incoming === 'object') {
        list = Object.keys(incoming)
          .filter((k) => Boolean(incoming[k]))
          .map((k) => (PERMISSION_ALIASES[k] || k) as ActionType)
          .filter((k) => (ALL_PERMISSIONS as readonly string[]).includes(k));
        result[r] = Array.from(new Set(list));
      }
    });
  }
  LOCKED_ADMIN_PERMISSIONS.forEach((p) => {
    if (!result.admin.includes(p)) result.admin.push(p);
  });
  return result;
};

export const getActivePermissions = (): Record<UserRole, ActionType[]> => {
  try {
    const custom = localStorage.getItem('APP_ROLE_PERMISSIONS');
    if (custom) return normalizePermissionMatrix(JSON.parse(custom));
  } catch {}
  return normalizePermissionMatrix(null);
};

/**
 * usePermission Hook
 * 提供細粒度權限判定、階層判斷 (isAdmin/isManager/isStaff) 與身分資訊
 */
export function usePermission() {
  const authContext = useContext(AuthContext);
  const [, setTick] = React.useState(0);

  React.useEffect(() => {
    const handleUpdate = () => setTick(t => t + 1);
    window.addEventListener('app-permissions-updated', handleUpdate);
    window.addEventListener('app-auth-changed', handleUpdate);
    return () => {
      window.removeEventListener('app-permissions-updated', handleUpdate);
      window.removeEventListener('app-auth-changed', handleUpdate);
    };
  }, []);

  const user = authContext?.user || (() => {
    try {
      const saved = localStorage.getItem('APP_USER');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  })();

  const rawRole = user?.role || localStorage.getItem('APP_USER_ROLE') || 'staff';
  const role: UserRole = (['admin', 'manager', 'staff'].includes(rawRole) ? rawRole : 'staff') as UserRole;
  const userId: string = user?.userId || localStorage.getItem('APP_USER_ID') || '';
  const userName: string = user?.name || user?.username || localStorage.getItem('APP_USER_NAME') || '';

  const activePermissions = getActivePermissions();

  const can = (action: ActionType): boolean => {
    if (!role) return false;
    if (role === 'admin' && (LOCKED_ADMIN_PERMISSIONS as readonly string[]).includes(action)) {
      return true;
    }
    const permissions = activePermissions[role] || [];
    return permissions.includes(action);
  };

  const canAny = (actions: ActionType[]): boolean => actions.some(action => can(action));
  const canAll = (actions: ActionType[]): boolean => actions.every(action => can(action));

  return {
    can,
    canAny,
    canAll,
    role,
    userId,
    userName,
    user,
    isAdmin: role === 'admin',
    isManager: role === 'manager',
    isStaff: role === 'staff',
    isAtLeastManager: role === 'admin' || role === 'manager'
  };
}

export interface CanProps {
  do: ActionType | ActionType[];
  match?: 'all' | 'any';
  fallback?: React.ReactNode;
  children: React.ReactNode | ((authProps: { can: boolean; role: UserRole; userId: string }) => React.ReactNode);
}

/**
 * 宣告式權限守門組件 <Can />
 */
export const Can: React.FC<CanProps> = ({
  do: actionProp,
  match = 'all',
  fallback = null,
  children
}) => {
  const { can, canAny, canAll, role, userId } = usePermission();

  const isAllowed = Array.isArray(actionProp)
    ? match === 'any'
      ? canAny(actionProp)
      : canAll(actionProp)
    : can(actionProp);

  if (typeof children === 'function') {
    return <>{children({ can: isAllowed, role, userId })}</>;
  }

  return isAllowed ? <>{children}</> : <>{fallback}</>;
};
