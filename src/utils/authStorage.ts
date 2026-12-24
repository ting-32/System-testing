import { GAS_URL } from '../constants';

const GAS_URL_KEY = 'nm_gas_url';
const LEGACY_GAS_URL_KEYS = ['nm_gas_api_url', 'APP_GAS_API_URL'] as const;

export const getAuthToken = (): string | null => {
  if (typeof window === 'undefined') return null;
  try {
    return localStorage.getItem('APP_TOKEN') || localStorage.getItem('APP_SESSION_TOKEN') || null;
  } catch {
    return null;
  }
};

export const setAuthToken = (token: string): void => {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem('APP_TOKEN', token);
    localStorage.setItem('APP_SESSION_TOKEN', token);
  } catch {
    // ignore storage errors
  }
};

export const clearAuthToken = (): void => {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem('APP_TOKEN');
    localStorage.removeItem('APP_SESSION_TOKEN');
  } catch {
    // ignore storage errors
  }
};

export const clearAuthCredentials = (): void => {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem('APP_USER');
    localStorage.removeItem('APP_TOKEN');
    localStorage.removeItem('APP_USER_ROLE');
    localStorage.removeItem('APP_USER_ID');
    localStorage.removeItem('APP_USER_NAME');
    localStorage.removeItem('APP_SESSION_TOKEN');
    localStorage.removeItem('nm_auth_status');
    sessionStorage.removeItem('temp_unlock_key');
  } catch {
    // ignore storage errors
  }
};

export const getResolvedGasUrl = (): string => {
  if (typeof window === 'undefined') {
    return GAS_URL || 'https://mock-api.local';
  }
  const candidates = [
    localStorage.getItem(GAS_URL_KEY),
    ...LEGACY_GAS_URL_KEYS.map((k) => localStorage.getItem(k)),
    (import.meta as any).env?.VITE_GAS_API_URL,
    (import.meta as any).env?.VITE_API_URL
  ];

  const custom = (candidates.find((v) => typeof v === 'string' && v.trim() !== '') || '').trim();
  if (!custom || custom.includes('placeholder') || custom === 'undefined' || custom === 'null') {
    return GAS_URL || 'https://mock-api.local';
  }
  return custom;
};

export const setResolvedGasUrl = (url: string): void => {
  if (typeof window === 'undefined') return;
  try {
    const trimmed = url.trim();
    if (trimmed) {
      localStorage.setItem(GAS_URL_KEY, trimmed);
    } else {
      localStorage.removeItem(GAS_URL_KEY);
    }
  } catch {
    // ignore storage errors
  }
};
