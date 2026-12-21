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
          <div className="energy-loading-track flex-1 h-9 sm:h-10 rounded-xl border-2 border-black bg-slate-100 p-1 relative overflow-hidden shadow-[0_4px_14px_rgba(0,0,0,0.12),inset_0_2px_4px_rgba(0,0,0,0.12)]">
            <div className="energy-loading-fill h-full rounded-lg relative overflow-hidden">
              <div className="energy-loading-shine absolute inset-0" />

              {/* Subtle continuous electric wave inside the green charge fill */}
              <div
                aria-hidden="true"
                className="energy-electric-stream pointer-events-none absolute inset-y-0 left-0 w-[200%] flex items-center opacity-45"
              >
                <svg
                  viewBox="0 0 400 24"
                  preserveAspectRatio="none"
                  className="energy-loading-bolt w-full h-full"
                >
                  <path
                    d="M0,12 L18,12 L26,5 L34,19 L44,8 L52,15 L62,12 L95,12 L103,6 L111,18 L120,7 L128,16 L138,12 L200,12 L218,12 L226,5 L234,19 L244,8 L252,15 L262,12 L295,12 L303,6 L311,18 L320,7 L328,16 L338,12 L400,12"
                    fill="none"
                    stroke="rgba(254, 240, 138, 0.5)"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
            </div>

            {/* Subtle segmented energy bars overlay behind the lightning word */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-1 grid grid-cols-8 gap-1"
            >
              {Array.from({ length: 8 }).map((_, i) => (
                <div
                  key={i}
                  className="h-full border-r border-white/25 last:border-r-0"
                />
              ))}
            </div>

            {/* Lightning bolt forming the word ESCOLA centered inside the energy bar */}
            <div
              aria-hidden="true"
              className="energy-loading-word pointer-events-none absolute inset-1 z-10 flex items-center justify-center"
            >
              <svg
                viewBox="0 0 320 36"
                preserveAspectRatio="xMidYMid meet"
                className="energy-loading-bolt w-full h-full overflow-visible"
              >

                {/* Subtle etched silhouette so ESCOLA stays readable at all charge stages */}
                <g
                  fill="none"
                  stroke="rgba(15, 23, 42, 0.24)"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M89,7 L69,7 L64,29 L86,29 M66.5,18 L84,18" />
                  <path d="M123,8 L104,8 L99,17 L121,19 L116,29 L97,29" />
                  <path d="M157,8 L139,8 L134,18 L136,29 L154,29" />
                  <path d="M174,8 L188,8 L191,18 L186,29 L171,29 L168,18 Z" />
                  <path d="M207,8 L202,29 L222,29" />
                  <path d="M232,29 L246,7 L256,29 M237,21 L252,21" />
                </g>

                {/* Connecting lightning-bolt filaments entering, bridging, and exiting ESCOLA */}
                <g
                  fill="none"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path
                    d="M4,18 L18,18 L24,10 L30,26 L38,11 L45,23 L53,13 L64,18"
                    pathLength={100}
                    className="energy-word-bolt-halo"
                    style={{ animationDelay: '0s' }}
                  />
                  <path
                    d="M4,18 L18,18 L24,10 L30,26 L38,11 L45,23 L53,13 L64,18"
                    pathLength={100}
                    className="energy-word-bolt-gold"
                    style={{ animationDelay: '0s' }}
                  />
                  <path
                    d="M4,18 L18,18 L24,10 L30,26 L38,11 L45,23 L53,13 L64,18"
                    pathLength={100}
                    className="energy-word-bolt-core"
                    style={{ animationDelay: '0s' }}
                  />

                  {/* Inter-letter electric arcs forming the continuous bolt */}
                  {[
                    { d: 'M84,18 L90,14 L94,21 L99,17', delay: '0.2s' },
                    { d: 'M121,19 L126,15 L130,21 L134,18', delay: '0.32s' },
                    { d: 'M154,29 L161,25 L166,30 L171,29', delay: '0.44s' },
                    { d: 'M191,18 L196,14 L200,21 L205,18', delay: '0.56s' },
                    { d: 'M222,29 L226,25 L229,30 L232,29', delay: '0.68s' },
                  ].map((arc, idx) => (
                    <React.Fragment key={idx}>
                      <path
                        d={arc.d}
                        pathLength={100}
                        className="energy-word-arc-gold"
                        style={{ animationDelay: arc.delay }}
                      />
                      <path
                        d={arc.d}
                        pathLength={100}
                        className="energy-word-arc-core"
                        style={{ animationDelay: arc.delay }}
                      />
                    </React.Fragment>
                  ))}
                </g>

                {/* Word ESCOLA formed directly by bright lightning strokes */}
                <g
                  fill="none"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="energy-word-bolt-group"
                >
                  {[
                    { d: 'M89,7 L69,7 L64,29 L86,29', delay: '0.12s' },
                    { d: 'M66.5,18 L84,18', delay: '0.16s' },
                    { d: 'M123,8 L104,8 L99,17 L121,19 L116,29 L97,29', delay: '0.24s' },
                    { d: 'M157,8 L139,8 L134,18 L136,29 L154,29', delay: '0.36s' },
                    { d: 'M174,8 L188,8 L191,18 L186,29 L171,29 L168,18 Z', delay: '0.48s' },
                    { d: 'M207,8 L202,29 L222,29', delay: '0.60s' },
                    { d: 'M232,29 L246,7 L256,29', delay: '0.72s' },
                    { d: 'M237,21 L252,21', delay: '0.78s' },
                    { d: 'M254,18 L266,14 L273,24 L281,11 L289,25 L296,15 L302,18 L316,18', delay: '0.84s' },
                  ].map((seg, idx) => (
                    <React.Fragment key={idx}>
                      <path
                        d={seg.d}
                        pathLength={100}
                        className="energy-word-bolt-halo"
                        style={{ animationDelay: seg.delay }}
                      />
                      <path
                        d={seg.d}
                        pathLength={100}
                        className="energy-word-bolt-gold"
                        style={{ animationDelay: seg.delay }}
                      />
                      <path
                        d={seg.d}
                        pathLength={100}
                        className="energy-word-bolt-core"
                        style={{ animationDelay: seg.delay }}
                      />
                    </React.Fragment>
                  ))}
                </g>

                {/* Small traveling lightning-bolt head sweeping across the bar */}
                <g className="energy-bolt-spark-runner">
                  <path
                    d="M12,9 L5,19 H11 L10,27 L18,16 H12 Z"
                    fill="#fef08a"
                    stroke="#064e3b"
                    strokeWidth="1.2"
                    strokeLinejoin="round"
                  />
                </g>
              </svg>
            </div>
          </div>
          <div
            aria-hidden="true"
            className="energy-loading-cap w-1.5 sm:w-2 h-4 sm:h-5 bg-black rounded-r-sm shrink-0"
          />
        </div>
      </div>
    </div>
  );
}
