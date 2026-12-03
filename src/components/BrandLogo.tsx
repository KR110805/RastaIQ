import React from 'react';

interface BrandLogoProps {
  compact?: boolean;
  inverted?: boolean;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  compact = false,
  inverted = false,
}) => {
  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 select-none">
      <svg
        width="28"
        height="28"
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect
          width="32"
          height="32"
          rx="8"
          fill={inverted ? '#FFFFFF' : '#252C67'}
        />
        {/* Connected pedestrian path curve */}
        <path
          d="M8.5 23.5C8.5 18.8 11.8 17.5 15.8 17.5C19.8 17.5 22.5 15.6 22.5 11.5"
          stroke={inverted ? '#252C67' : '#FFFFFF'}
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        {/* Origin node */}
        <circle
          cx="8.5"
          cy="23.5"
          r="2.6"
          fill="#32B89A"
        />
        {/* Destination intelligence pin node */}
        <circle
          cx="22.5"
          cy="10.5"
          r="3.4"
          fill="#4778E8"
        />
        <circle
          cx="22.5"
          cy="10.5"
          r="1.3"
          fill="#FFFFFF"
        />
      </svg>
      {!compact && (
        <span
          className={`font-display text-lg font-bold tracking-tight ${
            inverted ? 'text-white' : 'text-[#171B2D]'
          }`}
        >
          Rast<span className={inverted ? 'text-[#32B89A]' : 'text-[#2E5EC9]'}>IQ</span>
        </span>
      )}
    </span>
  );
};
