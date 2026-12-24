import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Unlock, Lock, BellRing, Settings, RefreshCw, CloudCheck, CloudAlert } from 'lucide-react';
import { buttonTap } from '../animations';
import { useUIStore } from '../../store/useUIStore';
import { useLogStore } from '../../store/useLogStore';
import { usePermission } from '../../hooks/usePermission';

interface HeaderProps {
  isBackgroundSyncing: boolean;
  lastSilentSyncAt?: number;
  isInitialLoading: boolean;
  isUnlocked: boolean;
  setIsUnlocked: (val: boolean) => void;
  isOnline: boolean;
  syncQueue?: any[];
  isSyncingQueue?: boolean;
}

export function Header({
  isBackgroundSyncing,
  lastSilentSyncAt = 0,
  isInitialLoading,
  isUnlocked,
  setIsUnlocked,
  isOnline,
  syncQueue = [],
  isSyncingQueue = false
}: HeaderProps) {
  const [showJustUpdated, setShowJustUpdated] = useState(false);

  useEffect(() => {
    if (!lastSilentSyncAt) return;
    setShowJustUpdated(true);
    const timer = window.setTimeout(() => setShowJustUpdated(false), 2200);
    return () => window.clearTimeout(timer);
  }, [lastSilentSyncAt]);
  const ui = useUIStore();
  const { hasUnreadLogs } = useLogStore();
  const { userName, can } = usePermission();

  return (
    <header className="px-4 py-2.5 bg-white border-b border-gray-100 flex justify-between items-center gap-3 sticky top-0 z-40">
      <div className="min-w-0">
        <h1 className="text-lg sm:text-xl font-extrabold text-morandi-charcoal tracking-tight leading-tight whitespace-nowrap">
          麵廠職人
        </h1>
        <div className="flex items-center gap-1.5 mt-0.5 text-[11px] font-bold leading-none whitespace-nowrap">
          {userName && (
            <span className="text-slate-500 truncate max-w-[100px] sm:max-w-[160px]">
              {userName}
            </span>
          )}
          {userName && !isInitialLoading && (
            <span className="text-slate-300 shrink-0">·</span>
          )}
          <AnimatePresence mode="wait">
            {!isInitialLoading && (
              <motion.span
                key={
                  !isOnline
                    ? 'offline'
                    : syncQueue.length > 0 || isSyncingQueue || isBackgroundSyncing
                    ? 'syncing'
                    : showJustUpdated
                    ? 'updated'
                    : 'synced'
                }
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18 }}
                className={`inline-flex items-center gap-1 shrink-0 transition-colors ${
                  !isOnline
                    ? 'text-rose-500'
                    : syncQueue.length > 0 || isSyncingQueue || isBackgroundSyncing
                    ? 'text-amber-600'
                    : showJustUpdated
                    ? 'text-emerald-600'
                    : 'text-emerald-600/75'
                }`}
              >
                {!isOnline ? (
                  <>
                    <CloudAlert className="w-3.5 h-3.5 shrink-0" />
                    <span>離線模式</span>
                  </>
                ) : syncQueue.length > 0 || isSyncingQueue || isBackgroundSyncing ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 shrink-0 animate-spin" />
                    <span>正在儲存{syncQueue.length > 0 ? ` (${syncQueue.length})` : ''}</span>
                  </>
                ) : showJustUpdated ? (
                  <>
                    <CloudCheck className="w-3.5 h-3.5 shrink-0" />
                    <span className="px-1.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200/80">
                      已更新
                    </span>
                  </>
                ) : (
                  <>
                    <CloudCheck className="w-3.5 h-3.5 shrink-0" />
                    <span>已儲存至雲端</span>
                  </>
                )}
              </motion.span>
            )}
          </AnimatePresence>
        </div>
      </div>

      <div className="flex gap-2 items-center shrink-0">
        <button
          onClick={() => (isUnlocked ? setIsUnlocked(false) : ui.openUnlockModal())}
          aria-label={isUnlocked ? '編輯中，點擊鎖定' : '僅檢視，點擊解鎖編輯'}
          className={`flex items-center justify-center gap-1.5 h-10 px-2.5 sm:px-3 rounded-2xl sm:rounded-full text-xs font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
            isUnlocked
              ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200'
              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
          }`}
        >
          {isUnlocked ? (
            <>
              <Unlock className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">編輯中</span>
            </>
          ) : (
            <>
              <Lock className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">僅檢視</span>
            </>
          )}
        </button>

        {can('manage_notifications') && (
          <motion.button
            whileTap={buttonTap}
            onClick={() => ui.openNotificationCenter()}
            className="w-10 h-10 shrink-0 rounded-2xl bg-amber-50 flex items-center justify-center border border-amber-100 text-amber-500 hover:bg-amber-100 transition-colors active:scale-95 relative cursor-pointer"
          >
            <BellRing className="w-5 h-5" />
            <AnimatePresence>
              {hasUnreadLogs && (
                <motion.span
                  initial={{ scale: 0 }}
                  animate={{ scale: 1 }}
                  exit={{ scale: 0 }}
                  className="absolute top-1 right-1 flex h-2.5 w-2.5"
                >
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-red-500 border border-white"></span>
                </motion.span>
              )}
            </AnimatePresence>
          </motion.button>
        )}

        <motion.button
          whileTap={buttonTap}
          onClick={() => ui.openSettings()}
          className="w-10 h-10 shrink-0 rounded-2xl bg-gray-50 flex items-center justify-center border border-slate-100 text-morandi-pebble hover:text-slate-600 transition-colors active:scale-95 cursor-pointer"
        >
          <Settings className="w-5 h-5" />
        </motion.button>
      </div>
    </header>
  );
}
