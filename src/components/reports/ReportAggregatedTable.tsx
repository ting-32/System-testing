import React from 'react';

interface AggregatedItem {
  productName: string;
  totalQuantity: number;
  unit: string;
  unitPrice: number;
  totalAmount: number;
}

interface ReportAggregatedTableProps {
  items: AggregatedItem[];
}

export const ReportAggregatedTable: React.FC<ReportAggregatedTableProps> = ({ items }) => {
  if (items.length === 0) return null;

  return (
    <div className="mb-6 sm:mb-8 print:break-inside-avoid">
      <h3 className="text-sm font-extrabold text-morandi-charcoal tracking-wide mb-3 sm:mb-4 flex items-center gap-2">
        <span className="w-2 h-2 bg-morandi-blue rounded-full" />
        本期採購品項總結
      </h3>

      {/* 手機版：雙行精簡列表，避免數字與單位斷行 */}
      <div className="sm:hidden print:hidden bg-white border border-[#E8E4DC] rounded-2xl overflow-hidden divide-y divide-[#F2F0E9]">
        {items.map((item, idx) => (
          <div
            key={idx}
            className="px-4 py-3 flex items-center justify-between gap-3"
          >
            <div className="min-w-0 flex-1">
              <div className="text-sm font-bold text-morandi-charcoal truncate">
                {item.productName}
              </div>
              <div className="text-xs font-medium text-morandi-pebble mt-0.5 tabular-nums">
                {item.unit === '元'
                  ? `金額指定 $${item.totalQuantity.toLocaleString()}`
                  : `${item.totalQuantity.toLocaleString()} ${item.unit} × $${item.unitPrice}`}
              </div>
            </div>
            <div className="text-base font-black text-morandi-charcoal tabular-nums shrink-0">
              ${item.totalAmount.toLocaleString()}
            </div>
          </div>
        ))}
      </div>

      {/* 桌機與列印版：完整四欄表格 */}
      <div className="hidden sm:block print:block bg-white border border-slate-100 rounded-2xl overflow-hidden shadow-sm">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-100">
              <th className="py-3 px-4 font-bold text-slate-500 text-sm">品項</th>
              <th className="py-3 px-4 font-bold text-slate-500 text-sm text-right">當月總數</th>
              <th className="py-3 px-4 font-bold text-slate-500 text-sm text-right">單價</th>
              <th className="py-3 px-4 font-bold text-slate-500 text-sm text-right">小計金額</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-50">
            {items.map((item, idx) => (
              <tr key={idx} className="hover:bg-slate-50/50 transition-colors">
                <td className="py-3 px-4 font-bold text-slate-700">{item.productName}</td>
                <td className="py-3 px-4 text-right text-slate-600 font-bold tabular-nums whitespace-nowrap">
                  {item.totalQuantity.toLocaleString()}{' '}
                  <span className="text-xs text-slate-400 font-normal">
                    {item.unit === '元' ? '' : item.unit}
                  </span>
                </td>
                <td className="py-3 px-4 text-right text-slate-500 tabular-nums whitespace-nowrap">
                  {item.unit === '元' ? '-' : `$${item.unitPrice}`}
                </td>
                <td className="py-3 px-4 text-right font-black text-slate-800 tabular-nums whitespace-nowrap">
                  ${item.totalAmount.toLocaleString()}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
