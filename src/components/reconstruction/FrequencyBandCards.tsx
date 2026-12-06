import React from 'react';
import { BandDistributionPoint, BandStateMetrics, FrequencyBandId } from '../../types';
import { FREQUENCY_BAND_CONFIGS, BandVisualConfig } from './bandConfig';
import { Activity } from 'lucide-react';

interface FrequencyBandCardsProps {
  bandMetrics: BandStateMetrics | null;
  beforeMetrics?: BandStateMetrics | null;
  selectedBand: FrequencyBandId;
  onSelectBand: (band: FrequencyBandId) => void;
  signalLabel: string;
  isLoading: boolean;
}

const MiniBandSparkline: React.FC<{
  points: BandDistributionPoint[];
  dominantFreq: number;
  band: BandVisualConfig;
}> = ({ points, dominantFreq, band }) => {
  const width = 180;
  const height = 42;
  const padX = 4;
  const padTop = 5;
  const padBottom = 4;

  if (!points || points.length < 2) {
    return (
      <div className="w-full h-[42px] rounded-lg bg-black/30 border border-white/5 flex items-center justify-center text-[10px] font-mono text-gray-500">
        No spectral bins
      </div>
    );
  }

  const minF = points[0].freq;
  const maxF = points[points.length - 1].freq;
  const spanF = Math.max(0.01, maxF - minF);

  const powers = points.map(p => p.power);
  const minP = Math.min(...powers);
  const maxP = Math.max(...powers);
  const spanP = Math.max(1e-9, maxP - minP);

  const coords = points.map(p => {
    const x = padX + ((p.freq - minF) / spanF) * (width - padX * 2);
    const y = padTop + (1 - (p.power - minP) / spanP) * (height - padTop - padBottom);
    return { x, y, freq: p.freq, power: p.power };
  });

  const linePath = coords
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)},${pt.y.toFixed(1)}`)
    .join(' ');

  const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)},${height - padBottom} L ${coords[0].x.toFixed(1)},${height - padBottom} Z`;

  const domX = padX + ((Math.min(maxF, Math.max(minF, dominantFreq)) - minF) / spanF) * (width - padX * 2);
  let domPt = coords[0];
  let bestDist = Infinity;
  for (const pt of coords) {
    const d = Math.abs(pt.freq - dominantFreq);
    if (d < bestDist) {
      bestDist = d;
      domPt = pt;
    }
  }

  const gradId = `band-grad-${band.id}`;

  return (
    <div className="w-full h-[44px] rounded-lg bg-[#040914]/80 border border-white/5 px-1 py-0.5 relative overflow-hidden">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-full overflow-visible" preserveAspectRatio="none">
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={band.color} stopOpacity="0.45" />
            <stop offset="100%" stopColor={band.color} stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {/* Baseline */}
        <line
          x1={padX}
          y1={height - padBottom}
          x2={width - padX}
          y2={height - padBottom}
          stroke="rgba(148, 163, 184, 0.16)"
          strokeWidth="0.75"
        />

        {/* Area */}
        <path d={areaPath} fill={`url(#${gradId})`} />

        {/* Spectral curve */}
        <path
          d={linePath}
          fill="none"
          stroke={band.color}
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Dominant frequency vertical guide + peak marker */}
        <line
          x1={domX}
          y1={padTop}
          x2={domX}
          y2={height - padBottom}
          stroke={band.secondaryColor}
          strokeWidth="0.9"
          strokeDasharray="2 2"
          opacity="0.75"
        />
        <circle
          cx={domPt.x}
          cy={domPt.y}
          r="2.6"
          fill="#050811"
          stroke={band.secondaryColor}
          strokeWidth="1.5"
        />
      </svg>
    </div>
  );
};

export const FrequencyBandCards: React.FC<FrequencyBandCardsProps> = ({
  bandMetrics,
  beforeMetrics,
  selectedBand,
  onSelectBand,
  signalLabel,
  isLoading,
}) => {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 w-full">
      {FREQUENCY_BAND_CONFIGS.map(band => {
        const metric = bandMetrics?.bands?.[band.id];
        const beforeMetric = beforeMetrics?.bands?.[band.id];
        const isSelected = selectedBand === band.id;

        const relPower = metric?.rel_power ?? 0;
        const domFreq = metric?.dominant_freq ?? 0;
        const absPower = metric?.abs_power ?? 0;
        const isValid = metric ? metric.valid : true;
        const distribution = metric?.distribution ?? [];

        const deltaRel =
          metric && beforeMetric && signalLabel === 'After Cleaning'
            ? Number((metric.rel_power - beforeMetric.rel_power).toFixed(1))
            : null;

        return (
          <button
            key={band.id}
            type="button"
            onClick={() => onSelectBand(band.id)}
            className={`text-left p-3.5 rounded-2xl glass-panel transition-all duration-200 cursor-pointer flex flex-col justify-between gap-2.5 border ${
              isSelected
                ? band.activeBorderClass
                : `${band.borderClass} hover:border-cyan-400/40`
            }`}
          >
            {/* Header: Band Name & Frequency Range */}
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{
                    backgroundColor: band.color,
                    boxShadow: `0 0 8px ${band.color}`,
                  }}
                />
                <div className="min-w-0">
                  <div className={`text-xs font-bold font-mono tracking-wider ${band.textClass}`}>
                    {band.name}
                  </div>
                  <div className="text-[10px] font-mono text-gray-400 truncate">
                    {band.range}
                  </div>
                </div>
              </div>

              <span className={`px-1.5 py-0.5 rounded-md border text-[9px] font-mono uppercase shrink-0 ${band.badgeBgClass}`}>
                {band.symbol}
              </span>
            </div>

            {/* Relative Band Power & Dominant Frequency */}
            {isLoading && !metric ? (
              <div className="space-y-2 py-2 animate-pulse">
                <div className="h-6 w-20 rounded bg-white/10" />
                <div className="h-3 w-28 rounded bg-white/5" />
              </div>
            ) : !isValid ? (
              <div className="py-2 text-[11px] font-mono text-amber-400">
                Above Nyquist limit
              </div>
            ) : (
              <div className="space-y-1.5">
                <div className="flex items-baseline justify-between gap-1">
                  <div>
                    <div className="text-[9px] font-mono uppercase tracking-wider text-gray-400">
                      Relative Power
                    </div>
                    <div className="text-2xl font-bold font-mono text-white tracking-tight leading-tight">
                      {relPower.toFixed(1)}
                      <span className={`text-xs ml-0.5 ${band.textClass}`}>%</span>
                    </div>
                  </div>

                  {deltaRel !== null && (
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold ${
                        deltaRel > 0
                          ? 'bg-emerald-950/60 text-emerald-300 border border-emerald-500/30'
                          : deltaRel < 0
                          ? 'bg-violet-950/60 text-violet-300 border border-violet-500/30'
                          : 'bg-white/5 text-gray-400 border border-white/10'
                      }`}
                      title="Relative share change vs Before Cleaning"
                    >
                      {deltaRel > 0 ? `+${deltaRel}` : deltaRel} pp
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between text-[10px] font-mono pt-0.5">
                  <span className="text-gray-400">
                    Dom: <strong className="text-gray-100">{domFreq.toFixed(2)} Hz</strong>
                  </span>
                  <span className="text-gray-400">
                    Abs: <strong className="text-gray-200">{absPower.toFixed(2)}</strong> µV²
                  </span>
                </div>
              </div>
            )}

            {/* Miniature Frequency Distribution Graph */}
            <MiniBandSparkline
              points={distribution}
              dominantFreq={domFreq}
              band={band}
            />

            {/* Visual Power Indicator / Progress Bar */}
            <div className="space-y-1">
              <div className="w-full h-1.5 rounded-full bg-black/60 border border-white/5 overflow-hidden">
                <div
                  className={`h-full rounded-full bg-gradient-to-r ${band.barGradientClass} transition-all duration-500`}
                  style={{
                    width: `${Math.max(2, Math.min(100, relPower))}%`,
                    boxShadow: `0 0 8px ${band.glowRgba}`,
                  }}
                />
              </div>
              <div className="flex items-center justify-between text-[9px] font-mono text-gray-500">
                <span className="flex items-center gap-1 truncate">
                  <Activity className="w-2.5 h-2.5" style={{ color: band.color }} />
                  {band.description}
                </span>
                <span className="text-gray-400">{signalLabel === 'Before Cleaning' ? 'RAW' : 'CLEAN'}</span>
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );
};
