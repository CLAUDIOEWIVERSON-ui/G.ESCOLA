'use client';

import React from 'react';
import { Zap } from 'lucide-react';
import { cn } from '@/lib/utils';

interface EnergyLoadingBarProps {
  fullScreen?: boolean;
  className?: string;
}

export function EnergyLoadingBar({ fullScreen = false, className }: EnergyLoadingBarProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Aguarde......"
      className={cn(
        'w-full flex flex-col items-center justify-center bg-white text-black px-6 select-none',
        fullScreen ? 'min-h-screen' : 'min-h-[55vh] py-16',
        className
      )}
    >
      <div className="w-full max-w-xs sm:max-w-sm flex flex-col items-center gap-3">
        <div className="flex items-center justify-center gap-2 energy-loading-label">
          <Zap
            size={18}
            className="energy-loading-bolt text-emerald-600 fill-emerald-500 animate-pulse shrink-0"
          />
          <span className="text-base sm:text-lg font-black tracking-widest text-black">
            Aguarde......
          </span>
        </div>

        <div className="w-full flex items-center justify-center">
          <div className="energy-loading-track flex-1 h-6 sm:h-7 rounded-xl border-2 border-black bg-slate-100 p-1 relative overflow-hidden shadow-[0_4px_14px_rgba(0,0,0,0.12),inset_0_2px_4px_rgba(0,0,0,0.12)]">
            <div className="energy-loading-fill h-full rounded-lg relative overflow-hidden">
              <div className="energy-loading-shine absolute inset-0" />

              {/* Continuous circulating electric current arc inside the green bar */}
              <div
                aria-hidden="true"
                className="energy-electric-stream pointer-events-none absolute inset-y-0 left-0 w-[200%] flex items-center"
              >
                <svg
                  viewBox="0 0 400 24"
                  preserveAspectRatio="none"
                  className="energy-loading-bolt w-full h-full"
                >
                  <path
                    d="M0,12 L18,12 L26,5 L34,19 L44,8 L52,15 L62,12 L95,12 L103,6 L111,18 L120,7 L128,16 L138,12 L200,12 L218,12 L226,5 L234,19 L244,8 L252,15 L262,12 L295,12 L303,6 L311,18 L320,7 L328,16 L338,12 L400,12"
                    fill="none"
                    stroke="rgba(254, 240, 138, 0.72)"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M0,12 L18,12 L26,5 L34,19 L44,8 L52,15 L62,12 L95,12 L103,6 L111,18 L120,7 L128,16 L138,12 L200,12 L218,12 L226,5 L234,19 L244,8 L252,15 L262,12 L295,12 L303,6 L311,18 L320,7 L328,16 L338,12 L400,12"
                    fill="none"
                    stroke="rgba(255, 255, 255, 0.9)"
                    strokeWidth="0.9"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>

              {/* Circulating electric lightning bolt traveling inside the green bar */}
              <div
                aria-hidden="true"
                className="energy-bolt-runner pointer-events-none absolute inset-0 flex items-center"
              >
                <div className="relative flex items-center justify-center">
                  <span className="energy-bolt-aura absolute w-6 h-4 rounded-full" />
                  <svg
                    viewBox="0 0 24 24"
                    className="energy-loading-bolt energy-bolt-icon relative w-4 h-4 sm:w-[18px] sm:h-[18px]"
                  >
                    <path
                      d="M13 2L4.5 13.5H11.5L10.5 22L19.5 10.5H12.5L13 2Z"
                      fill="#fef08a"
                      stroke="#ffffff"
                      strokeWidth="1.5"
                      strokeLinejoin="round"
                    />
                  </svg>
                </div>
              </div>
            </div>

            {/* Subtle segmented energy bars overlay */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-1 grid grid-cols-8 gap-1"
            >
              {Array.from({ length: 8 }).map((_, i) => (
                <div
                  key={i}
                  className="h-full border-r border-white/35 last:border-r-0"
                />
              ))}
            </div>
          </div>
          <div
            aria-hidden="true"
            className="energy-loading-cap w-1.5 sm:w-2 h-3.5 bg-black rounded-r-sm shrink-0"
          />
        </div>
      </div>
    </div>
  );
}
