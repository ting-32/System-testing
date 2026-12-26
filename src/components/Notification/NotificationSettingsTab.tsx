import React from 'react';
import {
  MessageCircle,
  Plus,
  CheckCircle2,
  Edit3,
  Calendar,
  Trash2,
  AlertCircle
} from 'lucide-react';
import { showToast } from '../../utils/toast';

export interface NotificationSettingsTabProps {
  lineChannelToken: string;
  setLineChannelToken: (value: string) => void;
  lineUserId: string;
  setLineUserId: (value: string) => void;
  isSaving: boolean;
  handleSaveSettingsOnly: () => void;
  handleSaveAndTestToken: () => void;
  isDeployingRichMenu: boolean;
  handleDeployLineRichMenu: () => void;
  liffIdInput: string;
  setLiffIdInput: (value: string) => void;
  setLineLiffId: (value: string) => void;
  edgeConfigured: boolean;
  edgeSecretInput: string;
  setEdgeSecretInput: (value: string) => void;
  generateRandomEdgeSecret: () => void;
  firebaseDbAuthInput: string;
  setFirebaseDbAuthInput: (value: string) => void;
  isSyncingEdgeMirror: boolean;
  handleSyncEdgeMirrorNow: () => void;
  handleSaveEdgeConfig: () => void;
}

export const NotificationSettingsTab: React.FC<NotificationSettingsTabProps> = ({
  lineChannelToken,
  setLineChannelToken,
  lineUserId,
  setLineUserId,
  isSaving,
  handleSaveSettingsOnly,
  handleSaveAndTestToken,
  isDeployingRichMenu,
  handleDeployLineRichMenu,
  liffIdInput,
  setLiffIdInput,
  setLineLiffId,
  edgeConfigured,
  edgeSecretInput,
  setEdgeSecretInput,
  generateRandomEdgeSecret,
  firebaseDbAuthInput,
  setFirebaseDbAuthInput,
  isSyncingEdgeMirror,
  handleSyncEdgeMirrorNow,
  handleSaveEdgeConfig
}) => {
  return (
    <div className="space-y-6">
      <div className="bg-white p-5 rounded-2xl border border-emerald-100 shadow-sm relative overflow-hidden">
        <div className="absolute top-0 right-0 p-4 opacity-10">
          <MessageCircle className="w-24 h-24 text-emerald-600" />
        </div>
        <h3 className="font-bold text-slate-800 text-lg mb-2 relative z-10">LINE Messaging API 串接</h3>
        <p className="text-sm text-slate-500 mb-4 relative z-10 leading-relaxed">
          請前往 LINE Developers 建立官方帳號 (Messaging API)，並貼上對應的憑證與您想接收對象的 User ID。<br />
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
              <br />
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
  );
};
