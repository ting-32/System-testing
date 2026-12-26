import React from 'react';

interface ReportHeroSectionProps {
  totalAmount: number;
  totalTrips: number;
  totalQuantity: number;
  billingMonth: string; // EX: '2024-05'
  isSettled: boolean;
}

export const ReportHeroSection: React.FC<ReportHeroSectionProps> = ({
  totalAmount,
  totalTrips,
  totalQuantity,
  billingMonth,
  isSettled
}) => {
  return (
    <div className="flex flex-col items-center justify-center p-5 sm:p-8 bg-gradient-to-b from-[#EEF2F5]/70 to-white rounded-2xl sm:rounded-3xl border border-[#E8E4DC] mb-5 sm:mb-6 relative overflow-hidden">
      {/* 1. 狀態標籤區 (Status Badges) */}
      <div className="flex flex-wrap items-center justify-center gap-2 mb-3 sm:mb-4">
        {isSettled ? (
          <span className="px-3 py-1 text-xs font-extrabold text-morandi-green-text bg-morandi-green-bg rounded-full tracking-wide">
            已結清
          </span>
        ) : (
          <span className="px-3 py-1 text-xs font-extrabold text-[#9A5B52] bg-[#F7E8E6] rounded-full tracking-wide">
            未結清
          </span>
        )}
        <span className="px-3 py-1 text-xs font-bold text-morandi-pebble bg-[#F4F2EC] rounded-full tabular-nums">
          請款期間：{billingMonth}
        </span>
      </div>

      {/* 2. 絕對視覺焦點 (Hero Number) */}
      <p className="text-xs sm:text-sm font-bold text-morandi-pebble mb-1">總花費</p>
      <div className="text-4xl sm:text-6xl font-black text-morandi-charcoal tracking-tight tabular-nums leading-none">
        <span className="text-xl sm:text-3xl text-morandi-pebble mr-1">$</span>
        {totalAmount.toLocaleString()}
      </div>

      {/* 3. 次要資訊 (Secondary Meta Data) */}
      <div className="flex items-center gap-6 sm:gap-8 mt-5 sm:mt-8 pt-4 sm:pt-6 border-t border-[#ECE8E0] w-full justify-center">
        <div className="text-center min-w-0">
          <p className="text-[11px] sm:text-xs text-morandi-pebble font-bold tracking-wider mb-0.5 sm:mb-1">
            總出貨量
          </p>
          <p className="text-lg sm:text-xl font-extrabold text-morandi-charcoal tabular-nums">
            {totalQuantity.toLocaleString()}{' '}
            <span className="text-xs sm:text-sm font-medium text-morandi-pebble">斤</span>
          </p>
        </div>

        {/* 分隔線 */}
        <div className="w-px h-8 bg-[#E4E0D8]" />

        <div className="text-center min-w-0">
          <p className="text-[11px] sm:text-xs text-morandi-pebble font-bold tracking-wider mb-0.5 sm:mb-1">
            出貨總計
          </p>
          <p className="text-lg sm:text-xl font-extrabold text-morandi-charcoal tabular-nums">
            {totalTrips}{' '}
            <span className="text-xs sm:text-sm font-medium text-morandi-pebble">次</span>
          </p>
        </div>
      </div>
    </div>
  );
};
