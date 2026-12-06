import React, { useState } from 'react';
import { BandStateMetrics, FrequencyBandId } from '../../types';
import { FREQUENCY_BAND_CONFIGS } from './bandConfig';
import { ArrowLeftRight } from 'lucide-react';

interface BandPowerComparisonProps {
  beforeMetrics: BandStateMetrics | null;
  afterMetrics: BandStateMetrics | null;
  signalLabel: string;
  hasReconstructed: boolean;
  isLoading: boolean;
}

export const BandPowerComparison: React.FC<BandPowerComparisonProps> = ({
  beforeMetrics,
  afterMetrics,
  signalLabel,
  hasReconstructed,
  isLoading,
}) => {
  const [hoveredBand, setHoveredBand] = useState<FrequencyBandId | null>(null);

  const chartData = FREQUENCY_BAND_CONFIGS.map(band => {
    const beforeVal = beforeMetrics?.bands?.[band.id]?.rel_power ?? 0;
    const afterVal = hasReconstructed ? (afterMetrics?.bands?.[band.id]?.rel_power ?? 0) : 0;
    const beforeAbs = beforeMetrics?.bands?.[band.id]?.abs_power ?? 0;
    const afterAbs = hasReconstructed ? (afterMetrics?.bands?.[band.id]?.abs_power ?? 0) : 0;
    const diffPp = Number((afterVal - beforeVal).toFixed(2));
    return {
      ...band,
      beforeVal,
      afterVal,
      beforeAbs,
      afterAbs,
      diffPp,
    };
  });

  const maxPct = Math.max(
    40,
    ...chartData.map(d => Math.max(d.beforeVal, d.afterVal))
  );
  const yCeiling = Math.min(100, Math.ceil((maxPct * 1.15) / 10) * 10);

  const svgW = 460;
  const svgH = 248;
  const pLeft = 38;
  const pRight = 14;
  const pTop = 24;
  const pBottom = 42;
  const plotW = svgW - pLeft - pRight;
  const plotH = svgH - pTop - pBottom;
  const groupW = plotW / chartData.length;
  const barW = 22;
  const barGap = 6;

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map(frac => Math.round(yCeiling * frac));

  const hoveredItem = hoveredBand ? chartData.find(d => d.id === hoveredBand) : null;

  return (
    <div className="p-4 rounded-2xl glass-panel border border-cyan-500/20 shadow-panel flex flex-col justify-between gap-3 h-full">
      {/* Header + Legend */}
      <div className="flex items-center justify-between gap-2 border-b border-cyan-500/15 pb-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-6 h-6 rounded-lg bg-cyan-500/15 border border-cyan-400/30 flex items-center justify-center shrink-0">
            <ArrowLeftRight className="w-3.5 h-3.5 text-cyan-300" />
          </div>
          <div className="min-w-0">
            <h3 className="text-xs font-bold font-mono tracking-wider text-white uppercase truncate">
              Band Power Comparison
            </h3>
            <div className="text-[10px] font-mono text-gray-400 truncate">
              Before vs After Cleaning · {signalLabel}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3 text-[10px] font-mono shrink-0">
          <div className="flex items-center gap-1.5 text-gray-300">
            <span className="w-2.5 h-2.5 rounded-sm bg-violet-500/80 border border-violet-300/60" />
            <span>Before</span>
          </div>
          <div className="flex items-center gap-1.5 text-gray-300">
            <span className="w-2.5 h-2.5 rounded-sm bg-emerald-400 border border-emerald-200/70" />
            <span>After</span>
          </div>
        </div>
      </div>

      {/* Grouped Bar Chart SVG */}
      <div className="relative w-full flex-1 min-h-[235px] flex items-center">
        {isLoading && !beforeMetrics ? (
          <div className="w-full h-[230px] rounded-xl bg-black/40 border border-white/5 animate-pulse flex items-center justify-center text-xs font-mono text-gray-400">
            Comparing band powers...
          </div>
        ) : (
          <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full h-full overflow-visible">
            <defs>
              <linearGradient id="beforeBarGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#a855f7" stopOpacity="0.95" />
                <stop offset="100%" stopColor="#6d28d9" stopOpacity="0.55" />
              </linearGradient>
              <linearGradient id="afterBarGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#00f5a0" stopOpacity="0.95" />
                <stop offset="100%" stopColor="#0891b2" stopOpacity="0.6" />
              </linearGradient>
            </defs>

            {/* Y Gridlines & Ticks */}
            {yTicks.map(tick => {
              const y = pTop + (1 - tick / yCeiling) * plotH;
              return (
                <g key={tick}>
                  <line
                    x1={pLeft}
                    y1={y}
                    x2={svgW - pRight}
                    y2={y}
                    stroke={tick === 0 ? 'rgba(0, 212, 255, 0.28)' : 'rgba(0, 212, 255, 0.08)'}
                    strokeWidth={1}
                  />
                  <text
                    x={pLeft - 6}
                    y={y + 3}
                    textAnchor="end"
                    fontSize="9.5"
                    fontFamily="JetBrains Mono, monospace"
                    fill="#64748b"
                  >
                    {tick}%
                  </text>
                </g>
              );
            })}

            {/* Grouped Bars per Frequency Band */}
            {chartData.map((d, i) => {
              const groupCenter = pLeft + groupW * (i + 0.5);
              const beforeX = groupCenter - barW - barGap / 2;
              const afterX = groupCenter + barGap / 2;

              const beforeH = Math.max(2, (d.beforeVal / yCeiling) * plotH);
              const afterH = hasReconstructed ? Math.max(2, (d.afterVal / yCeiling) * plotH) : 0;

              const beforeY = pTop + plotH - beforeH;
              const afterY = pTop + plotH - afterH;
              const isHover = hoveredBand === d.id;

              return (
                <g
                  key={d.id}
                  onMouseEnter={() => setHoveredBand(d.id)}
                  onMouseLeave={() => setHoveredBand(prev => (prev === d.id ? null : prev))}
                  className="cursor-pointer"
                >
                  {/* Hover column highlight */}
                  {isHover && (
                    <rect
                      x={groupCenter - groupW * 0.46}
                      y={pTop - 4}
                      width={groupW * 0.92}
                      height={plotH + 8}
                      rx={8}
                      fill="rgba(0, 212, 255, 0.06)"
                      stroke="rgba(0, 212, 255, 0.2)"
                      strokeWidth={1}
                    />
                  )}

                  {/* Before Cleaning Bar */}
                  <rect
                    x={beforeX}
                    y={beforeY}
                    width={barW}
                    height={beforeH}
                    rx={4}
                    fill="url(#beforeBarGrad)"
                    stroke="#c084fc"
                    strokeOpacity={isHover ? 0.95 : 0.45}
                    strokeWidth={1}
                  />

                  {/* Percentage label above Before bar */}
                  <text
                    x={beforeX + barW / 2}
                    y={beforeY - 5}
                    textAnchor="middle"
                    fontSize="8.5"
                    fontWeight="700"
                    fontFamily="JetBrains Mono, monospace"
                    fill="#d8b4fe"
                  >
                    {d.beforeVal.toFixed(1)}%
                  </text>

                  {/* After Cleaning Bar */}
                  {hasReconstructed && (
                    <>
                      <rect
                        x={afterX}
                        y={afterY}
                        width={barW}
                        height={afterH}
                        rx={4}
                        fill="url(#afterBarGrad)"
                        stroke="#6ee7b7"
                        strokeOpacity={isHover ? 0.95 : 0.5}
                        strokeWidth={1}
                      />

                      {/* Percentage label above After bar */}
                      <text
                        x={afterX + barW / 2}
                        y={afterY - 5}
                        textAnchor="middle"
                        fontSize="8.5"
                        fontWeight="700"
                        fontFamily="JetBrains Mono, monospace"
                        fill="#6ee7b7"
                      >
                        {d.afterVal.toFixed(1)}%
                      </text>
                    </>
                  )}

                  {/* X-axis Band Label & Range */}
                  <text
                    x={groupCenter}
                    y={pTop + plotH + 16}
                    textAnchor="middle"
                    fontSize="10"
                    fontWeight="700"
                    fontFamily="JetBrains Mono, monospace"
                    fill={d.secondaryColor}
                  >
                    {d.shortName}
                  </text>
                  <text
                    x={groupCenter}
                    y={pTop + plotH + 29}
                    textAnchor="middle"
                    fontSize="8"
                    fontFamily="JetBrains Mono, monospace"
                    fill="#64748b"
                  >
                    {d.range}
                  </text>
                </g>
              );
            })}
          </svg>
        )}

        {/* Hover Summary Pill */}
        {hoveredItem && (
          <div className="pointer-events-none absolute top-1 right-1 z-20 px-2.5 py-1.5 rounded-lg bg-[#050a14]/95 border border-cyan-400/40 text-[10px] font-mono shadow-xl space-y-0.5">
            <div className="font-bold" style={{ color: hoveredItem.secondaryColor }}>
              {hoveredItem.name} ({hoveredItem.range})
            </div>
            <div className="text-violet-300">
              Before: <strong>{hoveredItem.beforeVal.toFixed(2)}%</strong> ({hoveredItem.beforeAbs.toFixed(2)} µV²)
            </div>
            {hasReconstructed && (
              <>
                <div className="text-emerald-300">
                  After: <strong>{hoveredItem.afterVal.toFixed(2)}%</strong> ({hoveredItem.afterAbs.toFixed(2)} µV²)
                </div>
                <div className="text-cyan-300">
                  Shift: <strong>{hoveredItem.diffPp > 0 ? `+${hoveredItem.diffPp}` : hoveredItem.diffPp} pp</strong>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* Compact Footer Insight Row */}
      <div className="grid grid-cols-5 gap-1.5 pt-1 border-t border-white/5 text-center font-mono">
        {chartData.map(d => (
          <div key={d.id} className="px-1 py-1 rounded-lg bg-black/35 border border-white/5">
            <div className="text-[8px] text-gray-400 uppercase">{d.symbol} Δ</div>
            <div
              className={`text-[10px] font-bold ${
                !hasReconstructed
                  ? 'text-gray-500'
                  : d.diffPp > 0
                  ? 'text-emerald-400'
                  : d.diffPp < 0
                  ? 'text-violet-300'
                  : 'text-gray-300'
              }`}
            >
              {hasReconstructed ? `${d.diffPp > 0 ? '+' : ''}${d.diffPp.toFixed(1)}` : 'N/A'}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
