import React, { useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence, Reorder } from 'framer-motion';
import { Product, ToastType } from '../types';
import { Package, Plus, Save, Loader2, X } from 'lucide-react';
import { PRODUCT_CATEGORIES } from '../constants';
import { SortableProductItem } from '../components/SortableProductItem';
import { buttonTap, buttonHover } from '../components/animations';

export interface ProductsPageProps {
  products: Product[];
  setProducts: React.Dispatch<React.SetStateAction<Product[]>>;
  apiEndpoint: string;
  isSaving: boolean;
  setIsSaving: React.Dispatch<React.SetStateAction<boolean>>;
  isWarmingUp: boolean;
  isRetrying: boolean;
  addToast: (msg: string, type: ToastType) => void;
  setConfirmConfig: React.Dispatch<React.SetStateAction<any>>;
  requireAuth: (action: () => void) => void;
  isEditingProduct: string | null;
  setIsEditingProduct: React.Dispatch<React.SetStateAction<string | null>>;
  onSaveProductCloud: (finalProduct: Product, isEditingProduct: string | null, originalLastUpdated: number | undefined, previousProducts: Product[]) => Promise<boolean>;
  onDeleteProductCloud: (productId: string, productBackup: Product) => Promise<void>;
  onSaveProductOrderCloud: (orderedIds: string[]) => Promise<boolean>;
}

export const ProductsPage: React.FC<ProductsPageProps> = ({
  products,
  setProducts,
  apiEndpoint,
  isSaving,
  setIsSaving,
  isWarmingUp,
  isRetrying,
  addToast,
  setConfirmConfig,
  requireAuth,
  isEditingProduct,
  setIsEditingProduct,
  onSaveProductCloud,
  onDeleteProductCloud,
  onSaveProductOrderCloud
}) => {
  const [productForm, setProductForm] = useState<Partial<Product>>({});
  const [hasReorderedProducts, setHasReorderedProducts] = useState(false);
  const editingVersionRef = useRef<number | undefined>(undefined);

  const handleRetry = async (p: Product) => {
    if ((p as any).pendingAction === 'delete') {
      executeDeleteProduct(p.id);
      return;
    }
    
    setProducts((prev: Product[]) => prev.map(prod => prod.id === p.id ? { ...prod, _syncStatus: 'pending', lastUpdated: Date.now() } : prod));
    try {
      await onSaveProductCloud({ ...p, _syncStatus: undefined, _localUpdatedTs: Date.now(), lastUpdated: Date.now() }, p.id, String(p.lastUpdated), products);
    } catch (e) {
      console.error(e);
    }
  };

  const handleSaveProduct = async () => { 
    if (!productForm.name || isSaving) return; 
    
    // Validate uniqueness, but wait, usually uniqueness is good to have, though old logic didn't explicitly block it.
    
    const now = Date.now();
    const finalProduct: Product = { 
        id: isEditingProduct === 'new' ? 'p' + now + Math.random().toString(36).substring(2, 7) : (isEditingProduct as string), 
        name: productForm.name || '', 
        unit: productForm.unit || '斤', 
        price: Number(productForm.price) || 0, 
        category: productForm.category || 'other', 
        lastUpdated: now,
        _syncStatus: 'pending',
        _localUpdatedTs: now
    }; 
    
    const previousProducts = [...products];
    if (isEditingProduct === 'new') setProducts([...products, finalProduct]); 
    else setProducts(products.map(p => p.id === isEditingProduct ? finalProduct : p)); 
    
    const tempIsEditingProduct = isEditingProduct;
    const tempOriginalLastUpdated = editingVersionRef.current;
    
    setIsEditingProduct(null); 
    editingVersionRef.current = undefined;

    await onSaveProductCloud(finalProduct, tempIsEditingProduct, tempOriginalLastUpdated, previousProducts);
  };

  const executeDeleteProduct = async (productId: string) => { 
    setConfirmConfig((prev: any) => ({ ...prev, isOpen: false })); 
    const productBackup = products.find(p => p.id === productId); 
    if (!productBackup) return; 

    // Marking as pending deletion to avoid cache revert resurrection
    setProducts((prev: Product[]) => prev.map(p => p.id === productId ? { ...p, _syncStatus: 'pending', pendingAction: 'delete', _localUpdatedTs: Date.now() } : p)); 
    try {
        await onDeleteProductCloud(productId, productBackup);
        // After successful deletion loop, remove it locally.
        setProducts((prev: Product[]) => prev.filter(p => p.id !== productId));
    } catch (e) {
        // If error, mark error and keep
        console.error("刪除失敗:", e);
        setProducts((prev: Product[]) => prev.map(p => p.id === productId ? { ...p, _syncStatus: 'error', pendingAction: 'delete' } : p));
        addToast("刪除失敗，已標記為錯誤", 'error');
    }
  };

  const handleDeleteProduct = (productId: string) => { 
    setConfirmConfig({ 
        isOpen: true, 
        title: '刪除品項', 
        message: '確定要刪除此品項嗎？\\n請確認該品項已無生產需求。', 
        onConfirm: () => executeDeleteProduct(productId) 
    }); 
  };

  const handleSaveProductOrder = async () => {
      const orderedIds = products.map(p => p.id);
      const success = await onSaveProductOrderCloud(orderedIds);
      if (success) {
          setHasReorderedProducts(false);
          addToast("排序已更新！", 'success');
      }
  };

  return (
    <div className="space-y-6 relative pb-24">
         <div className="flex justify-between items-center px-1">
             <h2 className="text-xl font-extrabold text-morandi-charcoal flex items-center gap-2 tracking-tight">
                 <Package className="w-5 h-5 text-morandi-blue" /> 品項清單
             </h2>
             <div className="flex gap-2">
                 {hasReorderedProducts && (
                     <motion.button initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} whileTap={buttonTap} onClick={() => requireAuth(handleSaveProductOrder)} disabled={isSaving || isWarmingUp} className="p-3 rounded-2xl text-white shadow-lg bg-emerald-500 hover:bg-emerald-600 transition-colors flex items-center gap-2">
                         {isSaving || isWarmingUp || isRetrying ? <Loader2 className="w-6 h-6 animate-spin"/> : <Save className="w-6 h-6" />}
                         <span className="text-xs font-bold hidden sm:inline">{isRetrying ? '重試中...' : '儲存排序'}</span>
                     </motion.button>
                 )}
                 <motion.button whileTap={buttonTap} whileHover={buttonHover} onClick={() => requireAuth(() => { setProductForm({ name: '', unit: '斤', price: 0, category: 'other' }); setIsEditingProduct('new'); editingVersionRef.current = undefined; })} className="p-3 rounded-2xl text-white shadow-lg bg-morandi-blue hover:bg-slate-600 transition-colors">
                     <Plus className="w-6 h-6" />
                 </motion.button>
             </div>
         </div>
         <Reorder.Group axis="y" values={products} onReorder={(newOrder) => { setProducts(newOrder); setHasReorderedProducts(true); }} className="space-y-0">
           {products.map(p => (
               <SortableProductItem 
                   key={p.id} 
                   product={p} 
                   onEdit={(p) => requireAuth(() => { setProductForm(p); setIsEditingProduct(p.id); editingVersionRef.current = p.lastUpdated; })} 
                   onDelete={(id) => requireAuth(() => handleDeleteProduct(id))} 
                   onRetry={handleRetry}
               />
           ))}
         </Reorder.Group>

      {/* Product Form Modal: 桌機置中彈窗 / 手機底部滑出 Sheet */}
      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {isEditingProduct && (() => {
            const activeCategory =
              PRODUCT_CATEGORIES.find(c => c.id === (productForm.category || 'other')) ||
              PRODUCT_CATEGORIES[PRODUCT_CATEGORIES.length - 1];
            const categoryStyles: Record<string, { dot: string; active: string }> = {
              yellow: {
                dot: 'bg-amber-300 border-amber-400/70',
                active: 'bg-amber-50 border-amber-400 text-amber-950 ring-1 ring-amber-400/35'
              },
              white: {
                dot: 'bg-slate-100 border-slate-300',
                active: 'bg-slate-100 border-slate-500 text-slate-900 ring-1 ring-slate-400/35'
              },
              skin: {
                dot: 'bg-rose-200 border-rose-300',
                active: 'bg-rose-50 border-rose-400 text-rose-950 ring-1 ring-rose-400/35'
              },
              rice: {
                dot: 'bg-sky-200 border-sky-300',
                active: 'bg-sky-50 border-sky-400 text-sky-950 ring-1 ring-sky-400/35'
              },
              other: {
                dot: 'bg-stone-300 border-stone-400/70',
                active: 'bg-stone-100 border-stone-500 text-stone-900 ring-1 ring-stone-400/35'
              }
            };
            const activeStyle = categoryStyles[activeCategory.id] || categoryStyles.other;
            const unitLabel = productForm.unit?.trim() || '斤';
            const displayPrice = Number(productForm.price) || 0;
            const canSave = Boolean(productForm.name?.trim()) && !isSaving && !isWarmingUp;
            const saveLabel = isWarmingUp
              ? '連線中...'
              : isRetrying
              ? '↻ 正在重試...'
              : isSaving
              ? '儲存中...'
              : '完成儲存';

            return (
              <motion.div
                key="product-modal"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18 }}
                onClick={() => setIsEditingProduct(null)}
                className="fixed inset-0 z-[60] bg-morandi-charcoal/40 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
              >
                <motion.div
                  initial={{ opacity: 0, y: 40, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 40, scale: 0.98 }}
                  transition={{ type: 'spring', damping: 28, stiffness: 320 }}
                  onClick={(e) => e.stopPropagation()}
                  className="w-full sm:max-w-lg bg-white rounded-t-[28px] sm:rounded-[24px] shadow-2xl border border-black/[0.06] flex flex-col max-h-[92vh] overflow-hidden"
                >
                  {/* 手機版頂部拖曳條 */}
                  <div className="sm:hidden flex justify-center pt-2.5 pb-1 shrink-0">
                    <div className="w-10 h-1 rounded-full bg-[#DDD9D0]" />
                  </div>

                  {/* 標題列 */}
                  <div className="px-5 py-4 border-b border-[#F2F0E9] flex items-center justify-between gap-3 shrink-0">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-xl bg-[#EEF2F5] flex items-center justify-center text-morandi-blue shrink-0">
                        <Package className="w-4 h-4" />
                      </div>
                      <h2 className="text-base sm:text-lg font-extrabold text-morandi-charcoal tracking-tight truncate">
                        {isEditingProduct === 'new' ? '新增品項' : '編輯品項'}
                      </h2>
                    </div>
                    <motion.button
                      whileTap={buttonTap}
                      type="button"
                      aria-label="關閉"
                      onClick={() => setIsEditingProduct(null)}
                      className="w-9 h-9 rounded-xl bg-[#F4F2EC] hover:bg-[#EAE7DF] flex items-center justify-center text-morandi-pebble hover:text-morandi-charcoal transition-colors shrink-0"
                    >
                      <X className="w-5 h-5" />
                    </motion.button>
                  </div>

                  {/* 表單內容 */}
                  <div className="p-5 space-y-5 overflow-y-auto">
                    {/* 品項名稱 */}
                    <div>
                      <label className="block text-xs font-semibold text-morandi-pebble mb-1.5">
                        品項名稱
                      </label>
                      <input
                        type="text"
                        className="w-full h-12 sm:h-11 px-3.5 bg-[#FAF9F6] border border-[#E4E0D8] rounded-xl text-sm font-semibold text-morandi-charcoal placeholder:text-[#AEAAA2] outline-none focus:bg-white focus:border-morandi-blue focus:ring-2 focus:ring-morandi-blue/15 transition-all"
                        placeholder="例如：油麵 (小)"
                        value={productForm.name || ''}
                        onChange={(e) => setProductForm({ ...productForm, name: e.target.value })}
                      />
                    </div>

                    {/* 分類網格（移除外層雙重白框） */}
                    <div>
                      <label className="block text-xs font-semibold text-morandi-pebble mb-1.5">
                        分類
                      </label>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {PRODUCT_CATEGORIES.map(cat => {
                          const selected = (productForm.category || 'other') === cat.id;
                          const style = categoryStyles[cat.id] || categoryStyles.other;
                          return (
                            <button
                              key={cat.id}
                              type="button"
                              onClick={() => setProductForm({ ...productForm, category: cat.id })}
                              className={`last:col-span-2 sm:last:col-span-1 h-11 sm:h-10 px-3 rounded-xl border text-xs font-bold flex items-center gap-2 transition-all ${
                                selected
                                  ? `${style.active} shadow-sm`
                                  : 'bg-[#FAF9F6] border-[#E4E0D8] text-morandi-pebble hover:bg-[#F4F2EC] hover:text-morandi-charcoal'
                              }`}
                            >
                              <span className={`w-2.5 h-2.5 rounded-full border shrink-0 ${style.dot}`} />
                              <span className="truncate">{cat.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* 計算單位 + 預設單價並排 */}
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-morandi-pebble mb-1.5">
                          計算單位
                        </label>
                        <input
                          type="text"
                          className="w-full h-12 sm:h-11 px-3.5 bg-[#FAF9F6] border border-[#E4E0D8] rounded-xl text-sm font-semibold text-morandi-charcoal placeholder:text-[#AEAAA2] outline-none focus:bg-white focus:border-morandi-blue focus:ring-2 focus:ring-morandi-blue/15 transition-all"
                          placeholder="例如：斤"
                          value={productForm.unit || ''}
                          onChange={(e) => setProductForm({ ...productForm, unit: e.target.value })}
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-morandi-pebble mb-1.5">
                          預設單價
                        </label>
                        <div className="flex items-center h-12 sm:h-11 px-3 bg-[#FAF9F6] border border-[#E4E0D8] rounded-xl focus-within:bg-white focus-within:border-morandi-blue focus-within:ring-2 focus-within:ring-morandi-blue/15 transition-all">
                          <span className="text-sm font-bold text-morandi-amber-text mr-1 shrink-0">$</span>
                          <input
                            type="number"
                            min="0"
                            inputMode="decimal"
                            onKeyDown={(e) => ['e', 'E', '+', '-'].includes(e.key) && e.preventDefault()}
                            className="w-full min-w-0 bg-transparent text-sm font-bold text-morandi-charcoal tabular-nums placeholder:text-[#AEAAA2] outline-none"
                            placeholder="35"
                            value={productForm.price === 0 ? '' : productForm.price}
                            onChange={(e) => {
                              const val = parseFloat(e.target.value);
                              setProductForm({ ...productForm, price: isNaN(val) ? 0 : Math.max(0, val) });
                            }}
                          />
                          <span className="text-xs font-medium text-morandi-pebble ml-1.5 whitespace-nowrap shrink-0">
                            / {unitLabel}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* 即時預覽列 */}
                    <div className="pt-1">
                      <div className="text-[11px] font-semibold text-morandi-pebble mb-1.5">
                        列表顯示預覽
                      </div>
                      <div className="flex items-center justify-between gap-3 px-3.5 py-3 rounded-xl bg-[#FAF9F6] border border-[#EAE6DD]">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className={`w-3 h-3 rounded-full border shrink-0 ${activeStyle.dot}`} />
                          <div className="min-w-0">
                            <div
                              className={`text-sm font-bold truncate ${
                                productForm.name?.trim() ? 'text-morandi-charcoal' : 'text-[#AEAAA2]'
                              }`}
                            >
                              {productForm.name?.trim() || '油麵 (小)'}
                            </div>
                            <div className="text-[11px] font-medium text-morandi-pebble truncate">
                              {activeCategory.label}
                            </div>
                          </div>
                        </div>
                        <div className="text-sm font-extrabold text-morandi-charcoal tabular-nums whitespace-nowrap shrink-0">
                          <span className="text-xs font-bold text-morandi-amber-text mr-0.5">$</span>
                          {displayPrice}
                          <span className="text-xs font-medium text-morandi-pebble ml-1">/ {unitLabel}</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* 底部操作列：桌機右對齊雙鈕 / 手機滿版單手按鈕 */}
                  <div className="px-5 pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom))] sm:py-4 bg-white border-t border-[#F2F0E9] flex items-center justify-end gap-2.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setIsEditingProduct(null)}
                      className="hidden sm:inline-flex h-10 px-4 items-center justify-center rounded-xl bg-[#F4F2EC] hover:bg-[#EAE7DF] text-morandi-charcoal text-sm font-bold transition-colors"
                    >
                      取消
                    </button>
                    <motion.button
                      whileTap={buttonTap}
                      type="button"
                      onClick={() => requireAuth(handleSaveProduct)}
                      disabled={!canSave}
                      className="w-full sm:w-auto h-12 sm:h-10 px-5 rounded-xl bg-morandi-blue hover:bg-[#4B6070] text-white text-sm font-bold shadow-sm transition-colors disabled:opacity-40"
                    >
                      {saveLabel}
                    </motion.button>
                  </div>
                </motion.div>
              </motion.div>
            );
          })()}
        </AnimatePresence>,
        document.body
      )}
    </div>
  );
};
