import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  Plus,
  Search,
  X,
  Check,
  Calendar,
  Package,
  AlertTriangle,
  Store,
  Type,
  Eye
} from 'lucide-react';
import { Customer, DailyBriefingConfig } from '../../types';

interface Props {
  briefing: DailyBriefingConfig;
  onChange: (next: DailyBriefingConfig) => void;
  customers: Customer[];
  previewText: string;
  onBack: () => void;
}

type BlockKind = 'date' | 'customer' | 'totals' | 'missing' | 'text';

interface TemplateBlock {
  id: string;
  kind: BlockKind;
  enabled: boolean;
  customerId?: string;
  customerName?: string;
  text?: string;
}

const DATE_TOKEN = '{{今日日期}}';
const TOTALS_TOKEN = '{{總備貨小計}}';
const MISSING_TOKEN = '{{無單確認名單}}';
const CUSTOMER_TOKEN_REGEX = /^\{\{店家:([^|}]+)(?:\|([^}]+))?\}\}$/;
const INLINE_TOKEN_SPLIT = /(\{\{店家:[^}]+\}\}|\{\{今日日期\}\}|\{\{總備貨小計\}\}|\{\{無單確認名單\}\})/g;

export function makeCustomerToken(cust: Pick<Customer, 'id' | 'name'>): string {
  const safeName = String(cust.name || '未命名店家').replace(/[|{}]/g, '').trim();
  const safeId = String(cust.id || '').replace(/[|{}]/g, '').trim();
  return safeId ? `{{店家:${safeName}|${safeId}}}` : `{{店家:${safeName}}}`;
}

function makeUid(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function parseTemplateToState(
  briefing: DailyBriefingConfig,
  customers: Customer[]
): { headerText: string; footerText: string; blocks: TemplateBlock[] } {
  const customerById = new Map(customers.map((c) => [c.id, c]));
  const customerByName = new Map(customers.map((c) => [c.name, c]));
  const rawLines = (briefing.customTemplate || '').replace(/\r\n/g, '\n').split('\n');

  let headerText = '';
  const bodyBlocks: TemplateBlock[] = [];
  let hasDate = false;
  let hasTotals = false;
  let hasMissing = false;
  const seenCustomerIds = new Set<string>();

  const pushTokenBlock = (token: string) => {
    if (token === DATE_TOKEN) {
      if (!hasDate) {
        hasDate = true;
        bodyBlocks.push({ id: 'sys_date', kind: 'date', enabled: true });
      }
      return;
    }
    if (token === TOTALS_TOKEN) {
      if (!hasTotals) {
        hasTotals = true;
        bodyBlocks.push({ id: 'sys_totals', kind: 'totals', enabled: true });
      }
      return;
    }
    if (token === MISSING_TOKEN) {
      if (!hasMissing) {
        hasMissing = true;
        bodyBlocks.push({ id: 'sys_missing', kind: 'missing', enabled: true });
      }
      return;
    }
    const m = token.match(CUSTOMER_TOKEN_REGEX);
    if (m) {
      const rawName = m[1];
      const rawId = m[2];
      const matched = (rawId && customerById.get(rawId)) || customerByName.get(rawName);
      const cid = matched?.id || rawId || rawName;
      if (!seenCustomerIds.has(cid)) {
        seenCustomerIds.add(cid);
        bodyBlocks.push({
          id: `cust_${cid}`,
          kind: 'customer',
          enabled: true,
          customerId: matched?.id || rawId || '',
          customerName: matched?.name || rawName
        });
      }
    }
  };

  rawLines.forEach((line, lineIdx) => {
    const trimmed = line.trim();
    if (!trimmed) return;

    // Extract inline header prefix before {{今日日期}} on the first non-empty line
    if (!headerText && lineIdx === 0 && trimmed.includes(DATE_TOKEN) && !trimmed.startsWith(DATE_TOKEN)) {
      const idx = trimmed.indexOf(DATE_TOKEN);
      headerText = trimmed.slice(0, idx).trim();
      const rest = trimmed.slice(idx).trim();
      rest.split(INLINE_TOKEN_SPLIT).forEach((part) => {
        const p = part.trim();
        if (!p) return;
        if (p.startsWith('{{') && p.endsWith('}}')) {
          pushTokenBlock(p);
        } else {
          bodyBlocks.push({ id: makeUid('txt'), kind: 'text', enabled: true, text: p });
        }
      });
      return;
    }

    const parts = trimmed.split(INLINE_TOKEN_SPLIT).filter((p) => p.trim().length > 0);
    const hasToken = parts.some((p) => p.startsWith('{{') && p.endsWith('}}'));

    if (!hasToken) {
      bodyBlocks.push({ id: makeUid('txt'), kind: 'text', enabled: true, text: trimmed });
      return;
    }

    parts.forEach((part) => {
      const p = part.trim();
      if (!p) return;
      if (p.startsWith('{{') && p.endsWith('}}')) {
        pushTokenBlock(p);
      } else {
        bodyBlocks.push({ id: makeUid('txt'), kind: 'text', enabled: true, text: p });
      }
    });
  });

  // Promote first pure-text block to headerText if header is still empty
  if (!headerText && bodyBlocks.length > 0 && bodyBlocks[0].kind === 'text') {
    headerText = bodyBlocks.shift()!.text || '';
  }

  // Promote last pure-text block to footerText if there's at least one non-text block before it
  let footerText = '';
  if (
    bodyBlocks.length >= 2 &&
    bodyBlocks[bodyBlocks.length - 1].kind === 'text' &&
    bodyBlocks.slice(0, -1).some((b) => b.kind !== 'text')
  ) {
    footerText = bodyBlocks.pop()!.text || '';
  }

  // Include any customer IDs stored in includedCustomerIds that weren't in customTemplate yet
  (briefing.includedCustomerIds || []).forEach((cid) => {
    if (!seenCustomerIds.has(cid)) {
      const found = customerById.get(cid);
      if (found) {
        seenCustomerIds.add(cid);
        bodyBlocks.push({
          id: `cust_${found.id}`,
          kind: 'customer',
          enabled: true,
          customerId: found.id,
          customerName: found.name
        });
      }
    }
  });

  // Ensure all 3 system blocks exist in the checklist so users can toggle & reorder them
  if (!hasDate) {
    bodyBlocks.unshift({ id: 'sys_date', kind: 'date', enabled: false });
  }
  if (!hasTotals) {
    bodyBlocks.push({
      id: 'sys_totals',
      kind: 'totals',
      enabled: briefing.customIncludeItemTotals === true
    });
  }
  if (!hasMissing) {
    bodyBlocks.push({ id: 'sys_missing', kind: 'missing', enabled: false });
  }

  return { headerText, footerText, blocks: bodyBlocks };
}

function serializeStateToBriefing(
  briefing: DailyBriefingConfig,
  headerText: string,
  footerText: string,
  blocks: TemplateBlock[],
  customers: Customer[]
): DailyBriefingConfig {
  const customerById = new Map(customers.map((c) => [c.id, c]));
  const enabledBlocks = blocks.filter((b) => b.enabled);
  const lines: string[] = [];
  const trimmedHeader = headerText.trim();
  let startIdx = 0;

  if (trimmedHeader) {
    if (enabledBlocks[0]?.kind === 'date') {
      lines.push(`${trimmedHeader} ${DATE_TOKEN}`);
      startIdx = 1;
    } else {
      lines.push(trimmedHeader);
    }
  }

  const nextIncludedIds: string[] = [];
  let hasEnabledTotals = false;

  for (let i = startIdx; i < enabledBlocks.length; i++) {
    const b = enabledBlocks[i];
    if (b.kind === 'date') {
      lines.push(DATE_TOKEN);
    } else if (b.kind === 'totals') {
      hasEnabledTotals = true;
      lines.push(TOTALS_TOKEN);
    } else if (b.kind === 'missing') {
      lines.push(MISSING_TOKEN);
    } else if (b.kind === 'text') {
      const t = (b.text || '').trim();
      if (t) lines.push(t);
    } else if (b.kind === 'customer') {
      const found = b.customerId ? customerById.get(b.customerId) : undefined;
      const cid = found?.id || b.customerId || '';
      const cname = found?.name || b.customerName || '未命名店家';
      if (cid) nextIncludedIds.push(cid);
      lines.push(makeCustomerToken({ id: cid, name: cname }));
    }
  }

  const trimmedFooter = footerText.trim();
  if (trimmedFooter) {
    lines.push(trimmedFooter);
  }

  return {
    ...briefing,
    customTemplate: lines.join('\n'),
    includedCustomerIds: Array.from(new Set(nextIncludedIds)),
    customIncludeItemTotals: hasEnabledTotals
  };
}

export const BriefingTemplateEditor: React.FC<Props> = ({
  briefing,
  onChange,
  customers,
  previewText,
  onBack
}) => {
  const initial = useMemo(
    () => parseTemplateToState(briefing, customers),
    // Initialize once when entering the layout sub-page for this briefing ID
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [briefing.id]
  );

  const [headerText, setHeaderText] = useState(initial.headerText);
  const [footerText, setFooterText] = useState(initial.footerText);
  const [blocks, setBlocks] = useState<TemplateBlock[]>(initial.blocks);
  const [showPicker, setShowPicker] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterWatchlistOnly, setFilterWatchlistOnly] = useState(false);

  const customerById = useMemo(
    () => new Map(customers.map((c) => [c.id, c])),
    [customers]
  );

  const activeCustomers = useMemo(
    () => customers.filter((c) => !c.isArchived),
    [customers]
  );

  const commit = (nextHeader: string, nextFooter: string, nextBlocks: TemplateBlock[]) => {
    setHeaderText(nextHeader);
    setFooterText(nextFooter);
    setBlocks(nextBlocks);
    onChange(serializeStateToBriefing(briefing, nextHeader, nextFooter, nextBlocks, customers));
  };

  const moveBlock = (idx: number, direction: -1 | 1) => {
    const target = idx + direction;
    if (target < 0 || target >= blocks.length) return;
    const next = [...blocks];
    [next[idx], next[target]] = [next[target], next[idx]];
    commit(headerText, footerText, next);
  };

  const toggleBlock = (idx: number) => {
    const next = blocks.map((b, i) => (i === idx ? { ...b, enabled: !b.enabled } : b));
    commit(headerText, footerText, next);
  };

  const removeBlock = (idx: number) => {
    const next = blocks.filter((_, i) => i !== idx);
    commit(headerText, footerText, next);
  };

  const updateDividerText = (idx: number, val: string) => {
    const next = blocks.map((b, i) => (i === idx ? { ...b, text: val } : b));
    commit(headerText, footerText, next);
  };

  const addDividerBlock = () => {
    const newBlock: TemplateBlock = {
      id: makeUid('txt'),
      kind: 'text',
      enabled: true,
      text: '──────────'
    };
    const insertIdx = blocks.findIndex((b) => b.kind === 'totals' || b.kind === 'missing');
    const next = [...blocks];
    if (insertIdx >= 0) {
      next.splice(insertIdx, 0, newBlock);
    } else {
      next.push(newBlock);
    }
    commit(headerText, footerText, next);
  };

  const toggleCustomerInList = (cust: Customer) => {
    const existingIdx = blocks.findIndex(
      (b) => b.kind === 'customer' && (b.customerId === cust.id || (!b.customerId && b.customerName === cust.name))
    );
    if (existingIdx >= 0) {
      const next = blocks.filter((_, i) => i !== existingIdx);
      commit(headerText, footerText, next);
      return;
    }
    const newBlock: TemplateBlock = {
      id: `cust_${cust.id}`,
      kind: 'customer',
      enabled: true,
      customerId: cust.id,
      customerName: cust.name
    };
    // Insert before trailing totals/missing blocks for a natural default order
    const insertIdx = blocks.findIndex((b) => b.kind === 'totals' || b.kind === 'missing');
    const next = [...blocks];
    if (insertIdx >= 0) {
      next.splice(insertIdx, 0, newBlock);
    } else {
      next.push(newBlock);
    }
    commit(headerText, footerText, next);
  };

  const selectedCustomerIds = useMemo(
    () => new Set(blocks.filter((b) => b.kind === 'customer' && b.customerId).map((b) => b.customerId!)),
    [blocks]
  );

  const enabledCustomerCount = useMemo(
    () => blocks.filter((b) => b.kind === 'customer' && b.enabled).length,
    [blocks]
  );

  const filteredCustomers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return activeCustomers.filter((c) => {
      if (filterWatchlistOnly && !c.isWatchlist) return false;
      if (!q) return true;
      return String(c.name || '').toLowerCase().includes(q);
    });
  }, [activeCustomers, searchTerm, filterWatchlistOnly]);

  const addAllWatchlist = () => {
    const watchlist = activeCustomers.filter((c) => c.isWatchlist && !selectedCustomerIds.has(c.id));
    if (watchlist.length === 0) return;
    const newBlocks: TemplateBlock[] = watchlist.map((c) => ({
      id: `cust_${c.id}`,
      kind: 'customer',
      enabled: true,
      customerId: c.id,
      customerName: c.name
    }));
    const insertIdx = blocks.findIndex((b) => b.kind === 'totals' || b.kind === 'missing');
    const next = [...blocks];
    if (insertIdx >= 0) {
      next.splice(insertIdx, 0, ...newBlocks);
    } else {
      next.push(...newBlocks);
    }
    commit(headerText, footerText, next);
  };

  const watchlistUnpickedCount = activeCustomers.filter(
    (c) => c.isWatchlist && !selectedCustomerIds.has(c.id)
  ).length;

  return (
    <div className="space-y-4 pb-16">
      {/* 頂部返回列 */}
      <div className="flex items-center justify-between gap-2 bg-white px-3.5 py-2.5 rounded-2xl border border-slate-200">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[40px] flex items-center gap-1.5 text-sm font-bold text-slate-700 hover:text-slate-900 px-2 rounded-xl hover:bg-slate-100 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          返回簡報設定
        </button>
        <span className="text-xs font-bold text-rose-600 tabular-nums">
          已啟用 {enabledCustomerCount} 家
        </span>
      </div>

      {/* 開頭一句話 */}
      <section className="bg-white rounded-2xl p-4 border border-slate-200 space-y-2">
        <label className="block text-xs font-bold text-slate-600">開頭一句話（選填）</label>
        <input
          type="text"
          value={headerText}
          onChange={(e) => commit(e.target.value, footerText, blocks)}
          placeholder="例如：🚚【今日重點出車】"
          className="w-full min-h-[44px] px-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium text-slate-900 outline-none focus:border-slate-400"
        />
      </section>

      {/* 內容積木與排序清單 */}
      <section className="bg-white rounded-2xl p-4 border border-slate-200 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900">訊息內容與順序</h3>
            <p className="text-xs text-slate-500 mt-0.5">勾選要不要顯示，點上下箭頭調整順序</p>
          </div>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setShowPicker((v) => !v)}
            className="flex-1 min-h-[44px] px-3 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            挑選店家
          </button>
          <button
            type="button"
            onClick={addDividerBlock}
            className="min-h-[44px] px-3 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Type className="w-4 h-4" />
            分隔文字
          </button>
        </div>

        {/* 挑選店家面板 */}
        {showPicker && (
          <div className="bg-slate-50 rounded-xl p-3 border border-slate-200 space-y-2.5">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="搜尋店家名稱..."
                  className="w-full min-h-[40px] pl-9 pr-3 bg-white border border-slate-200 rounded-lg text-sm outline-none focus:border-slate-400"
                />
              </div>
              <button
                type="button"
                onClick={() => setShowPicker(false)}
                className="min-h-[40px] px-3 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-600 cursor-pointer"
              >
                收合
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => setFilterWatchlistOnly(false)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                    !filterWatchlistOnly ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 border border-slate-200'
                  }`}
                >
                  全部 ({activeCustomers.length})
                </button>
                <button
                  type="button"
                  onClick={() => setFilterWatchlistOnly(true)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                    filterWatchlistOnly ? 'bg-rose-600 text-white' : 'bg-white text-slate-600 border border-slate-200'
                  }`}
                >
                  易漏盯哨
                </button>
              </div>
              {watchlistUnpickedCount > 0 && (
                <button
                  type="button"
                  onClick={addAllWatchlist}
                  className="text-xs font-bold text-rose-700 hover:underline cursor-pointer"
                >
                  ＋ 一鍵加入易漏店家 ({watchlistUnpickedCount})
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-1.5 max-h-56 overflow-y-auto pr-0.5">
              {filteredCustomers.length === 0 ? (
                <p className="col-span-2 text-xs text-slate-400 text-center py-4">找不到符合的店家</p>
              ) : (
                filteredCustomers.map((c) => {
                  const picked = selectedCustomerIds.has(c.id);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => toggleCustomerInList(c)}
                      className={`min-h-[42px] px-2.5 py-2 rounded-lg text-left text-xs border flex items-center gap-1.5 transition-colors cursor-pointer ${
                        picked
                          ? 'bg-rose-50 border-rose-400 text-rose-900 font-bold'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <span
                        className={`w-4 h-4 rounded shrink-0 flex items-center justify-center border ${
                          picked ? 'bg-rose-600 border-rose-600 text-white' : 'border-slate-300 bg-white'
                        }`}
                      >
                        {picked && <Check className="w-3 h-3" />}
                      </span>
                      <span className="truncate">{c.isWatchlist ? `• ${c.name}` : c.name}</span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* 積木清單 */}
        <div className="space-y-2">
          {blocks.map((block, idx) => {
            const cust = block.customerId ? customerById.get(block.customerId) : undefined;
            const isRemovable = block.kind === 'customer' || block.kind === 'text';

            return (
              <div
                key={block.id}
                className={`flex items-center gap-2 p-2.5 rounded-xl border transition-colors ${
                  block.enabled
                    ? 'bg-white border-slate-200'
                    : 'bg-slate-50 border-slate-200/70 opacity-65'
                }`}
              >
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={block.enabled}
                  onClick={() => toggleBlock(idx)}
                  className={`w-6 h-6 rounded-lg shrink-0 flex items-center justify-center border transition-colors cursor-pointer ${
                    block.enabled
                      ? 'bg-slate-900 border-slate-900 text-white'
                      : 'bg-white border-slate-300 text-transparent'
                  }`}
                >
                  <Check className="w-3.5 h-3.5" />
                </button>

                <div className="flex-1 min-w-0 flex items-center gap-2">
                  {block.kind === 'date' && (
                    <>
                      <Calendar className="w-4 h-4 text-sky-600 shrink-0" />
                      <span className="text-sm font-bold text-slate-800 truncate">今日日期</span>
                    </>
                  )}
                  {block.kind === 'totals' && (
                    <>
                      <Package className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span className="text-sm font-bold text-slate-800 truncate">總備貨小計</span>
                    </>
                  )}
                  {block.kind === 'missing' && (
                    <>
                      <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                      <span className="text-sm font-bold text-slate-800 truncate">無單確認名單</span>
                    </>
                  )}
                  {block.kind === 'customer' && (
                    <>
                      <Store className={`w-4 h-4 shrink-0 ${cust?.isWatchlist ? 'text-rose-600' : 'text-amber-600'}`} />
                      <span className="text-sm font-bold text-slate-800 truncate">
                        {cust?.name || block.customerName || '未命名店家'}
                      </span>
                      {cust?.isWatchlist && (
                        <span className="text-[11px] font-bold text-rose-600 shrink-0">盯哨</span>
                      )}
                    </>
                  )}
                  {block.kind === 'text' && (
                    <input
                      type="text"
                      value={block.text || ''}
                      onChange={(e) => updateDividerText(idx, e.target.value)}
                      placeholder="輸入分隔文字，例如：--- 中午再送 ---"
                      className="w-full min-h-[36px] px-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 outline-none focus:border-slate-400"
                    />
                  )}
                </div>

                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    aria-label="上移"
                    disabled={idx === 0}
                    onClick={() => moveBlock(idx, -1)}
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 disabled:opacity-25 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <ArrowUp className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="下移"
                    disabled={idx === blocks.length - 1}
                    onClick={() => moveBlock(idx, 1)}
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 disabled:opacity-25 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <ArrowDown className="w-4 h-4" />
                  </button>
                  {isRemovable && (
                    <button
                      type="button"
                      aria-label="移除"
                      onClick={() => removeBlock(idx)}
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* 無單店家顯示方式 */}
        <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
          <span className="text-xs font-medium text-slate-600">店家今日沒下單時</span>
          <div className="grid grid-cols-2 gap-1 bg-slate-100 p-1 rounded-xl shrink-0">
            <button
              type="button"
              onClick={() => onChange({ ...briefing, emptyStoreBehavior: 'HIDE_LINE' })}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer ${
                (briefing.emptyStoreBehavior || 'HIDE_LINE') === 'HIDE_LINE'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-500'
              }`}
            >
              自動隱藏
            </button>
            <button
              type="button"
              onClick={() => onChange({ ...briefing, emptyStoreBehavior: 'SHOW_NO_ORDER' })}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer ${
                briefing.emptyStoreBehavior === 'SHOW_NO_ORDER'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-500'
              }`}
            >
              顯示無單
            </button>
          </div>
        </div>
      </section>

      {/* 結尾一句話 */}
      <section className="bg-white rounded-2xl p-4 border border-slate-200 space-y-2">
        <label className="block text-xs font-bold text-slate-600">結尾一句話（選填）</label>
        <input
          type="text"
          value={footerText}
          onChange={(e) => commit(headerText, e.target.value, blocks)}
          placeholder="例如：請確認重點店家是否上車"
          className="w-full min-h-[44px] px-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium text-slate-900 outline-none focus:border-slate-400"
        />
      </section>

      {/* 即時預覽 */}
      <section className="bg-white rounded-2xl p-4 border border-slate-200 space-y-2">
        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-600">
          <Eye className="w-3.5 h-3.5" />
          LINE 預覽（範例貨量）
        </div>
        <pre className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap font-sans bg-slate-50 p-3 rounded-xl max-h-52 overflow-y-auto">
          {previewText}
        </pre>
      </section>

      {/* 完成按鈕 */}
      <button
        type="button"
        onClick={onBack}
        className="w-full min-h-[48px] bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-bold text-sm cursor-pointer"
      >
        完成版面設定
      </button>
    </div>
  );
};
