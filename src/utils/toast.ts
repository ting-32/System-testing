import { ToastType } from '../types';

export const showToast = (message: string, type: ToastType = 'info'): void => {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent('app-network-toast', {
      detail: { message, type }
    })
  );
};
