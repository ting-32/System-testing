import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { UserRole } from '../types';
import {
  getAuthToken,
  setAuthToken,
  clearAuthCredentials,
  getResolvedGasUrl
} from '../utils/authStorage';

export { getResolvedGasUrl };

export type { UserRole };

export interface User {
  userId: string;
  username: string;
  name: string;
  role: UserRole;
}

export interface AuthContextType {
  user: User | null;
  token: string | null;
  role: UserRole;
  isAuthenticated: boolean;
  login: (username: string, password: string) => Promise<{ success: boolean; error?: string; user?: User; token?: string }>;
  logout: () => void;
  apiFetch: <T = any>(action: string, payload?: Record<string, any>) => Promise<{ success: boolean; data?: T; error?: string; [key: string]: any }>;
}

export const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // 1. 初始化使用者與 Token 狀態（整合新舊 localStorage 鍵值）
  const [user, setUser] = useState<User | null>(() => {
    try {
      const savedUser = localStorage.getItem('APP_USER');
      if (savedUser) return JSON.parse(savedUser);
      
      // 相容舊版個別 key（安全預設為最低權限 staff，絕不預設為 admin）
      const rawLegacyRole = localStorage.getItem('APP_USER_ROLE') || 'staff';
      const legacyRole = (['admin', 'manager', 'staff'].includes(rawLegacyRole) ? rawLegacyRole : 'staff') as UserRole;
      const legacyId = localStorage.getItem('APP_USER_ID') || '';
      const legacyName = localStorage.getItem('APP_USER_NAME') || '系統使用者';
      if (localStorage.getItem('APP_USER_ROLE') && getAuthToken()) {
        return {
          userId: legacyId || 'staff',
          username: legacyId || 'staff',
          name: legacyName,
          role: legacyRole
        };
      }
    } catch (e) {
      console.warn('Failed to parse user from localStorage', e);
    }
    return null;
  });

  const [token, setToken] = useState<string | null>(() => getAuthToken());

  // 2. 清理本地登入狀態（不重複派發事件，避免監聽器互相觸發造成無窮迴圈）
  const clearSession = useCallback(() => {
    setUser(null);
    setToken(null);
    clearAuthCredentials();
  }, []);

  // 主動登出（清理並廣播全域事件）
  const logout = useCallback(() => {
    clearSession();
    window.dispatchEvent(new Event('app-unauthorized'));
  }, [clearSession]);

  // 3. 監聽全域登入與 Token 失效事件，保持 AuthContext 與 useDataSync / LIFF 同步
  useEffect(() => {
    const handleUnauthorized = () => {
      clearSession();
    };
    const handleAuthChanged = () => {
      try {
        const nextToken = getAuthToken();
        const savedUser = localStorage.getItem('APP_USER');
        const nextUser = savedUser ? JSON.parse(savedUser) : null;
        setToken(nextToken);
        setUser(nextUser);
      } catch (e) {
        console.warn('Failed to sync auth state:', e);
      }
    };
    window.addEventListener('app-unauthorized', handleUnauthorized);
    window.addEventListener('app-auth-changed', handleAuthChanged);
    return () => {
      window.removeEventListener('app-unauthorized', handleUnauthorized);
      window.removeEventListener('app-auth-changed', handleAuthChanged);
    };
  }, [clearSession]);

  // 4. 統一 API 呼叫器：以 POST + text/plain 避免 CORS Preflight (OPTIONS) 阻斷，並自動注入 Token
  const apiFetch = useCallback(
    async <T = any>(action: string, payload: Record<string, any> = {}): Promise<{ success: boolean; data?: T; error?: string; [key: string]: any }> => {
      const apiUrl = getResolvedGasUrl();
      const currentToken = token || getAuthToken();

      const bodyData = {
        action,
        token: currentToken,
        ...payload
      };

      try {
        const res = await fetch(apiUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'text/plain;charset=utf-8'
          },
          body: JSON.stringify(bodyData)
        });

        if (!res.ok) {
          throw new Error(`HTTP Error ${res.status}`);
        }

        const json = await res.json();

        // 偵測 Token 是否過期或未授權，自動觸發登出
        const errorMsg = json?.error || (json?.data && json.data.error) || '';
        const isAuthError = 
          (json?.success === false || (json?.data && json.data.success === false)) &&
          (errorMsg.includes('未授權') ||
           errorMsg.includes('憑證已過期') ||
           errorMsg.includes('TOKEN_EXPIRED') ||
           errorMsg.includes('UNAUTHORIZED_OR_EXPIRED') ||
           errorMsg.includes('帳號已被停用'));

        if (isAuthError) {
          logout();
        }

        // 核心解構：平滑相容 GAS 的 { success: true, data: { success: true, users: [...] } } 與直接回傳
        let normalized: any = { ...json };
        if (json.data && typeof json.data === 'object' && !Array.isArray(json.data)) {
          normalized = {
            ...json.data,
            ...json,
            success: json.data.success !== undefined ? json.data.success : json.success,
            data: json.data
          };
        }

        return normalized;
      } catch (err: any) {
        console.warn(`[AuthContext] apiFetch failed for action "${action}":`, err?.message || err);

        // 容錯降級機制：當遠端 GAS 無法連線（如離線、CORS 或伺服器啟動中），自動嘗試本地 mock 服務獲取資料
        if (apiUrl !== 'https://mock-api.local') {
          try {
            const fallbackRes = await fetch('https://mock-api.local', {
              method: 'POST',
              headers: {
                'Content-Type': 'text/plain;charset=utf-8'
              },
              body: JSON.stringify(bodyData)
            });
            if (fallbackRes.ok) {
              const fallbackJson = await fallbackRes.json();
              let normalized: any = { ...fallbackJson };
              if (fallbackJson.data && typeof fallbackJson.data === 'object' && !Array.isArray(fallbackJson.data)) {
                normalized = {
                  ...fallbackJson.data,
                  ...fallbackJson,
                  success: fallbackJson.data.success !== undefined ? fallbackJson.data.success : fallbackJson.success,
                  data: fallbackJson.data
                };
              }
              return {
                ...normalized,
                _isOfflineFallback: true
              };
            }
          } catch {
            // 忽略 mock 降級錯誤，回傳原始失敗
          }
        }

        return {
          success: false,
          error: err?.message || '網路通訊失敗，請檢查網路連線'
        };
      }
    },
    [token, logout]
  );

  // 5. 登入函式（支援標準 RBAC 帳密驗證，同時寫入雙版本 LocalStorage）
  const login = useCallback(
    async (username: string, password: string): Promise<{ success: boolean; error?: string; user?: User; token?: string }> => {
      const res = await apiFetch('login', { username, password });
      
      if (res.success && res.token && res.user) {
        const loggedUser: User = {
          userId: String(res.user.userId || res.user.id || username),
          username: String(res.user.username || username),
          name: String(res.user.name || res.user.username || username),
          role: (res.user.role as UserRole) || 'staff'
        };

        setUser(loggedUser);
        setToken(res.token);

        // 寫入新規格與相容舊規格 Token
        localStorage.setItem('APP_USER', JSON.stringify(loggedUser));
        setAuthToken(res.token);
        localStorage.setItem('APP_USER_ROLE', loggedUser.role);
        localStorage.setItem('APP_USER_ID', loggedUser.userId);
        localStorage.setItem('APP_USER_NAME', loggedUser.name);
        localStorage.setItem('nm_auth_status', 'unlocked');

        // 同步伺服器權限矩陣至本地，避免多裝置設定脫鉤
        if (res.permissionMatrix && typeof res.permissionMatrix === 'object') {
          localStorage.setItem('APP_ROLE_PERMISSIONS', JSON.stringify(res.permissionMatrix));
          window.dispatchEvent(new Event('app-permissions-updated'));
        }

        // 廣播登入變更事件
        window.dispatchEvent(new Event('app-auth-changed'));

        return { success: true, user: loggedUser, token: res.token };
      }

      return {
        success: false,
        error: res.error || '登入失敗，請確認帳號密碼'
      };
    },
    [apiFetch]
  );

  // 6. 啟動或切換帳號時自動從伺服器同步最新權限矩陣
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    apiFetch('getPermissionMatrix').then((res) => {
      if (cancelled) return;
      const serverMatrix = res?.matrix || res?.data?.matrix;
      if (res?.success && serverMatrix && typeof serverMatrix === 'object') {
        localStorage.setItem('APP_ROLE_PERMISSIONS', JSON.stringify(serverMatrix));
        window.dispatchEvent(new Event('app-permissions-updated'));
      }
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [token, apiFetch]);

  const value: AuthContextType = {
    user,
    token,
    role: user?.role || 'staff',
    isAuthenticated: !!user && !!token,
    login,
    logout,
    apiFetch
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

/**
 * Custom Hook: 取得 Auth 狀態與 API 發送工具
 */
export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
