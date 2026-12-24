import { useState, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';
import { UserRole } from '../types';

export interface StaffUser {
  userId: string;
  username?: string;
  name: string;
  role: UserRole | string;
  lineUserId?: string;
  status?: string;
  source?: string;
  raw?: any;
}

const extractArray = (payload: any): any[] => {
  if (!payload) return [];
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload.users)) return payload.users;
  if (Array.isArray(payload.staff)) return payload.staff;
  if (Array.isArray(payload.list)) return payload.list;
  if (payload.data) return extractArray(payload.data);
  return [];
};

const normalizeStaffUser = (u: any): StaffUser => ({
  userId: String(u?.userId || u?.id || u?.user_id || u?.username || '').trim(),
  username: u?.username ? String(u.username) : undefined,
  name: String(u?.name || u?.displayName || u?.username || u?.userId || '').trim(),
  role: String(u?.role || 'staff').toLowerCase(),
  lineUserId: u?.lineUserId || u?.line_user_id ? String(u.lineUserId || u.line_user_id).trim() : undefined,
  status: u?.status ? String(u.status) : undefined,
  source: u?.source ? String(u.source) : undefined,
  raw: u
});

export function useStaffUsers() {
  const { apiFetch, role, isAuthenticated } = useAuth();
  const [staffUsers, setStaffUsers] = useState<StaffUser[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchStaffUsers = useCallback(
    async (options?: { preferFullList?: boolean }): Promise<StaffUser[]> => {
      if (!isAuthenticated) return [];
      setIsLoading(true);
      setError(null);
      try {
        const canQueryAll = options?.preferFullList !== false && (role === 'admin' || role === 'manager');
        const actions = canQueryAll ? ['getAllUsers', 'getStaffList'] : ['getStaffList'];

        for (const action of actions) {
          const res = await apiFetch(action);
          const list = extractArray(res);
          if (res?.success && list.length > 0) {
            const normalized = list
              .map(normalizeStaffUser)
              .filter((u) => u.userId || u.name);
            setStaffUsers(normalized);
            return normalized;
          }
          if (res?.success && action === 'getStaffList') {
            setStaffUsers([]);
            return [];
          }
        }

        setError('無法取得使用者清單，請確認帳號權限或後端連線');
        return [];
      } catch (e: any) {
        const msg = e?.message || '讀取人員清單失敗';
        setError(msg);
        return [];
      } finally {
        setIsLoading(false);
      }
    },
    [apiFetch, role, isAuthenticated]
  );

  return { staffUsers, setStaffUsers, isLoading, error, fetchStaffUsers };
}
