import { useState, useEffect } from 'react';

export type LayoutMode = 'auto' | 'standard' | 'compact';

export const useCompactMode = () => {
  const [layoutMode, setLayoutMode] = useState<LayoutMode>(() => {
    return (localStorage.getItem('nm_layout_mode') as LayoutMode) || 'auto';
  });

  useEffect(() => {
    localStorage.setItem('nm_layout_mode', layoutMode);

    // 移除舊版暴力注入的全域 !important 樣式標籤（避免誤壓縮 h-12/h-16 與輸入框寬度）
    const legacyStyleTag = document.getElementById('compact-mode-styles');
    if (legacyStyleTag) {
      legacyStyleTag.remove();
    }

    let isCompact = false;
    if (layoutMode === 'compact') {
      isCompact = true;
    } else if (layoutMode === 'auto') {
      const rootFontSize = parseFloat(window.getComputedStyle(document.documentElement).fontSize);
      if (rootFontSize > 16) {
        isCompact = true;
      }
    }

    if (isCompact) {
      document.documentElement.setAttribute('data-layout', 'compact');
    } else {
      document.documentElement.removeAttribute('data-layout');
    }
  }, [layoutMode]);

  return { layoutMode, setLayoutMode };
};
