import React from 'react';

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'xl';
  showWordmark?: boolean;
  showTagline?: boolean;
  centered?: boolean;
}

const LOGO_SRC = '/assets/aistudio/SMS_Finance_Wallet_Logo_1f22a09b.png';

export const BrandLogo: React.FC<BrandLogoProps> = ({
  size = 'md',
  showWordmark = true,
  showTagline = false,
  centered = false,
}) => {
  const iconDims =
    size === 'xl'
      ? 'h-40 w-40 rounded-[22%] shadow-md sm:h-44 sm:w-44'
      : size === 'md'
        ? centered
          ? 'h-28 w-28 rounded-[22%] shadow-sm sm:h-32 sm:w-32'
          : 'h-10 w-10 rounded-[22%] shadow-xs'
        : 'h-9 w-9 rounded-[22%] shadow-xs';

  const shouldRenderSideWordmark = showWordmark && !centered;

  return (
    <div
      className={`flex ${
        centered ? 'flex-col items-center text-center' : 'items-center'
      } ${size === 'xl' ? 'gap-5' : 'gap-2.5'}`}
    >
      <div
        className={`shrink-0 overflow-hidden bg-white ring-1 ring-[#E2E8F0] dark:ring-[#26364D] ${iconDims}`}
      >
        <img
          src={LOGO_SRC}
          alt="SMS Finance Wallet — Smarter Money. Better Decisions."
          className="h-full w-full scale-[1.03] object-cover select-none"
        />
      </div>

      {shouldRenderSideWordmark && (
        <div>
          <div
            className={`font-display font-semibold tracking-tight text-[#172033] dark:text-[#F3F6FC] ${
              size === 'md' ? 'text-lg' : 'text-sm whitespace-nowrap'
            }`}
          >
            SMS Finance Wallet
          </div>
          {showTagline && (
            <p className="text-xs text-[#64748B] dark:text-[#A4B1C4]">
              Smarter Money. Better Decisions.
            </p>
          )}
        </div>
      )}
    </div>
  );
};
