import React, { useMemo, useRef, useEffect, useState } from 'react';
import { ChannelFrequencyProfile, FrequencyBandId } from '../../types';
import { BAND_CONFIG_MAP, FREQUENCY_BAND_CONFIGS } from './bandConfig';
import { Brain, AlertTriangle } from 'lucide-react';

interface ChannelActivityMapProps {
  channels: ChannelFrequencyProfile[];
  selectedChannel: string;
  onSelectChannel: (chName: string) => void;
  selectedBand: FrequencyBandId;
  onSelectBand: (band: FrequencyBandId) => void;
  signalMode: 'before' | 'after';
  isLoading: boolean;
}

const COLORMAP_STOPS: [number, [number, number, number]][] = [
  [0.0, [7, 22, 51]],      // Deep Navy
  [0.25, [14, 116, 144]],  // Cyan-Teal
  [0.5, [16, 185, 129]],   // Emerald Green
  [0.75, [245, 158, 11]],  // Amber
  [1.0, [236, 72, 153]],   // Magenta
];

function interpolateColorRGB(t: number): [number, number, number] {
  const clamped = Math.max(0, Math.min(1, t));
  for (let i = 0; i < COLORMAP_STOPS.length - 1; i++) {
    const [t0, c0] = COLORMAP_STOPS[i];
    const [t1, c1] = COLORMAP_STOPS[i + 1];
    if (clamped >= t0 && clamped <= t1) {
      const u = (clamped - t0) / (t1 - t0);
      return [
        Math.round(c0[0] + (c1[0] - c0[0]) * u),
        Math.round(c0[1] + (c1[1] - c0[1]) * u),
        Math.round(c0[2] + (c1[2] - c0[2]) * u),
      ];
    }
  }
  return COLORMAP_STOPS[COLORMAP_STOPS.length - 1][1];
}

function interpolateColorCss(t: number): string {
  const [r, g, b] = interpolateColorRGB(t);
  return `rgb(${r}, ${g}, ${b})`;
}

export const ChannelActivityMap: React.FC<ChannelActivityMapProps> = ({
  channels,
  selectedChannel,
  onSelectChannel,
  selectedBand,
  onSelectBand,
  signalMode,
  isLoading,
}) => {
  const heatmapCanvasRef = useRef<HTMLCanvasElement>(null);
  const [hoveredCh, setHoveredCh] = useState<string | null>(null);

  const bandConfig = BAND_CONFIG_MAP[selectedBand];

  // Normalize 2D montage coordinates symmetrically inside unit head circle
  const projectedChannels = useMemo(() => {
    if (!channels || channels.length === 0) return [];

    // Compute centroid and max radius so all 64 electrodes sit accurately inside head disk
    let sumX = 0;
    let sumY = 0;
    let count = 0;
    for (const ch of channels) {
      if (ch.x !== 0 || ch.y !== 0) {
        sumX += ch.x;
        sumY += ch.y;
        count++;
      }
    }
    const meanX = count > 0 ? sumX / count : 0;
    const meanY = count > 0 ? sumY / count : 0;

    let maxR = 0.001;
    for (const ch of channels) {
      const dx = ch.x - meanX;
      const dy = ch.y - meanY;
      const r = Math.hypot(dx, dy);
      if (r > maxR) maxR = r;
    }

    const validValues = channels
      .filter(ch => !ch.is_bad)
      .map(ch => ch[signalMode]?.bands?.[selectedBand]?.rel_power ?? 0);

    const minVal = validValues.length > 0 ? Math.min(...validValues) : 0;
    const maxVal = validValues.length > 0 ? Math.max(...validValues) : 100;
    const span = Math.max(0.01, maxVal - minVal);

    return channels.map(ch => {
      const nx = ((ch.x - meanX) / maxR) * 0.86;
      const ny = ((ch.y - meanY) / maxR) * 0.86;
      const metrics = ch[signalMode]?.bands?.[selectedBand];
      const rel = metrics?.rel_power ?? 0;
      const abs = metrics?.abs_power ?? 0;
      const dom = metrics?.dominant_freq ?? 0;
      const norm = ch.is_bad ? 0 : Math.max(0, Math.min(1, (rel - minVal) / span));

      return {
        ...ch,
        nx,
        ny,
        rel_power: rel,
        abs_power: abs,
        dominant_freq: dom,
        norm,
        minScale: minVal,
        maxScale: maxVal,
      };
    });
  }, [channels, selectedBand, signalMode]);

  const scaleMin = projectedChannels[0]?.minScale ?? 0;
  const scaleMax = projectedChannels[0]?.maxScale ?? 100;

  const activeChannelData = useMemo(() => {
    const upper = selectedChannel.toUpperCase();
    return (
      projectedChannels.find(c => c.name.toUpperCase() === upper) ||
      projectedChannels[0] ||
      null
    );
  }, [projectedChannels, selectedChannel]);

  const hoveredChannelData = useMemo(() => {
    if (!hoveredCh) return null;
    return projectedChannels.find(c => c.name === hoveredCh) || null;
  }, [projectedChannels, hoveredCh]);

  // Render smooth IDW interpolated topographic scalp map on canvas
  useEffect(() => {
    const canvas = heatmapCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = canvas.width; // e.g., 240
    const cx = size / 2;
    const cy = size / 2;
    const radius = size * 0.43;

    ctx.clearRect(0, 0, size, size);

    const validElectrodes = projectedChannels.filter(ch => !ch.is_bad);
    if (validElectrodes.length === 0) return;

    // Compute IDW heatmap on a compact grid for crisp smooth interpolation
    const gridN = 96;
    const offscreen = document.createElement('canvas');
    offscreen.width = gridN;
    offscreen.height = gridN;
    const octx = offscreen.getContext('2d');
    if (!octx) return;

    const imgData = octx.createImageData(gridN, gridN);
    const buf = imgData.data;

    for (let py = 0; py < gridN; py++) {
      // Canvas Y is downward, scalp Y is upward
      const sy = -((py / (gridN - 1)) * 2 - 1);
      for (let px = 0; px < gridN; px++) {
        const sx = (px / (gridN - 1)) * 2 - 1;
        const r = Math.hypot(sx, sy);
        const idx = (py * gridN + px) * 4;

        if (r > 1.02) {
          buf[idx + 3] = 0;
          continue;
        }

        let wSum = 0;
        let vSum = 0;
        let exactHit = -1;

        for (let i = 0; i < validElectrodes.length; i++) {
          const el = validElectrodes[i];
          const dx = sx - el.nx;
          const dy = sy - el.ny;
          const d2 = dx * dx + dy * dy;
          if (d2 < 1e-5) {
            exactHit = el.norm;
            break;
          }
          const w = 1.0 / Math.pow(d2, 1.35);
          wSum += w;
          vSum += w * el.norm;
        }

        const val = exactHit >= 0 ? exactHit : wSum > 0 ? vSum / wSum : 0;
        const [cr, cg, cb] = interpolateColorRGB(val);
        buf[idx] = cr;
        buf[idx + 1] = cg;
        buf[idx + 2] = cb;
        buf[idx + 3] = 235;
      }
    }

    octx.putImageData(imgData, 0, 0);

    // Clip to head circle & draw smooth scaled image
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.clip();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(offscreen, cx - radius, cy - radius, radius * 2, radius * 2);

    // Subtle 10-20 concentric reference circles and crosshairs
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 0.8;
    [0.35, 0.68].forEach(frac => {
      ctx.beginPath();
      ctx.arc(cx, cy, radius * frac, 0, Math.PI * 2);
      ctx.stroke();
    });

    ctx.beginPath();
    ctx.moveTo(cx - radius, cy);
    ctx.lineTo(cx + radius, cy);
    ctx.moveTo(cx, cy - radius);
    ctx.lineTo(cx, cy + radius);
    ctx.stroke();
    ctx.restore();

    // Head outline, nose, and ears
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 2;
    ctx.shadowColor = 'rgba(34, 211, 238, 0.45)';
    ctx.shadowBlur = 8;

    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.stroke();

    // Nose
    ctx.beginPath();
    ctx.moveTo(cx - 10, cy - radius + 1);
    ctx.lineTo(cx, cy - radius - 14);
    ctx.lineTo(cx + 10, cy - radius + 1);
    ctx.stroke();

    // Ears
    ctx.beginPath();
    ctx.arc(cx - radius - 2, cy, 10, -Math.PI / 2, Math.PI / 2, true);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx + radius + 2, cy, 10, -Math.PI / 2, Math.PI / 2, false);
    ctx.stroke();
    ctx.shadowBlur = 0;
  }, [projectedChannels]);

  const svgSize = 240;
  const svgCenter = svgSize / 2;
  const svgRadius = svgSize * 0.43;

  return (
    <div className="p-4 rounded-2xl glass-panel border border-cyan-500/20 shadow-panel flex flex-col justify-between gap-3 h-full">
      {/* Header + Band Selector */}
      <div className="flex items-center justify-between gap-2 border-b border-cyan-500/15 pb-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-6 h-6 rounded-lg bg-cyan-500/15 border border-cyan-400/30 flex items-center justify-center shrink-0">
            <Brain className="w-3.5 h-3.5 text-cyan-300" />
          </div>
          <div className="min-w-0">
            <h3 className="text-xs font-bold font-mono tracking-wider text-white uppercase truncate">
              Channel-wise Brain Activity
            </h3>
            <div className="text-[10px] font-mono text-gray-400 truncate">
              64-Ch Scalp Montage · {signalMode === 'after' ? 'Cleaned EEG' : 'Raw EEG'}
            </div>
          </div>
        </div>

        <select
          aria-label="Select EEG Frequency Band"
          value={selectedBand}
          onChange={e => onSelectBand(e.target.value as FrequencyBandId)}
          className="h-8 px-2.5 rounded-lg bg-[#050a14] border border-cyan-500/30 text-[11px] font-mono font-semibold text-cyan-300 outline-none focus:border-cyan-400 cursor-pointer"
        >
          {FREQUENCY_BAND_CONFIGS.map(b => (
            <option key={b.id} value={b.id} className="bg-[#08101e] text-white">
              {b.shortName} ({b.range})
            </option>
          ))}
        </select>
      </div>

      {/* Interactive Scalp Map + Colorbar */}
      <div className="relative flex items-center justify-center gap-3 py-1">
        {isLoading && projectedChannels.length === 0 ? (
          <div className="w-[240px] h-[240px] rounded-full border border-cyan-500/20 bg-black/40 animate-pulse flex items-center justify-center text-xs font-mono text-gray-400">
            Computing scalp PSD...
          </div>
        ) : (
          <div className="relative w-[240px] h-[240px] shrink-0">
            <canvas
              ref={heatmapCanvasRef}
              width={240}
              height={240}
              className="w-full h-full block"
            />

            {/* Crisp Interactive Electrode Overlay */}
            <svg
              viewBox={`0 0 ${svgSize} ${svgSize}`}
              className="absolute inset-0 w-full h-full overflow-visible"
            >
              {projectedChannels.map(ch => {
                const ex = svgCenter + ch.nx * svgRadius;
                const ey = svgCenter - ch.ny * svgRadius;
                const isSelected = ch.name.toUpperCase() === selectedChannel.toUpperCase();
                const isHovered = hoveredCh === ch.name;

                return (
                  <g
                    key={ch.name}
                    onClick={() => onSelectChannel(ch.name)}
                    onMouseEnter={() => setHoveredCh(ch.name)}
                    onMouseLeave={() => setHoveredCh(prev => (prev === ch.name ? null : prev))}
                    className="cursor-pointer"
                  >
                    {/* Invisible larger hit target */}
                    <circle cx={ex} cy={ey} r={7} fill="transparent" />

                    {isSelected && (
                      <circle
                        cx={ex}
                        cy={ey}
                        r={6.5}
                        fill="none"
                        stroke="#ffffff"
                        strokeWidth={1.6}
                        opacity={0.95}
                      />
                    )}

                    <circle
                      cx={ex}
                      cy={ey}
                      r={isSelected ? 4.2 : isHovered ? 3.8 : 2.7}
                      fill={ch.is_bad ? '#475569' : interpolateColorCss(ch.norm)}
                      stroke={isSelected ? '#00f5a0' : isHovered ? '#ffffff' : 'rgba(255,255,255,0.65)'}
                      strokeWidth={isSelected ? 1.5 : 0.75}
                    />

                    {(isSelected || isHovered) && (
                      <text
                        x={ex}
                        y={ey - 7.5}
                        textAnchor="middle"
                        fontSize="8.5"
                        fontFamily="JetBrains Mono, monospace"
                        fontWeight="700"
                        fill="#ffffff"
                        stroke="#050811"
                        strokeWidth="2.5"
                        paintOrder="stroke"
                      >
                        {ch.name}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>

            {/* Hover Tooltip */}
            {hoveredChannelData && (
              <div className="pointer-events-none absolute top-1 left-1 z-20 px-2.5 py-1.5 rounded-lg bg-[#050a14]/95 border border-cyan-400/40 text-[10px] font-mono shadow-xl space-y-0.5">
                <div className="font-bold text-white flex items-center gap-1.5">
                  <span>{hoveredChannelData.name}</span>
                  <span className="text-gray-400">#{hoveredChannelData.index}</span>
                </div>
                <div className="text-cyan-300">
                  Rel: <strong>{hoveredChannelData.rel_power.toFixed(2)}%</strong>
                </div>
                <div className="text-gray-300">
                  Abs: <strong>{hoveredChannelData.abs_power.toFixed(2)}</strong> µV² · Dom:{' '}
                  <strong>{hoveredChannelData.dominant_freq.toFixed(2)}</strong> Hz
                </div>
              </div>
            )}
          </div>
        )}

        {/* Continuous Colorbar Scale */}
        <div className="flex flex-col items-center justify-between h-[188px] text-[9px] font-mono text-gray-400">
          <span className="text-pink-400 font-bold">{scaleMax.toFixed(1)}%</span>
          <div
            className="w-3 h-[140px] rounded-full border border-cyan-500/25 shadow-inner"
            style={{
              background:
                'linear-gradient(to bottom, #ec4899 0%, #f59e0b 25%, #10b981 50%, #0e7490 75%, #071633 100%)',
            }}
          />
          <span className="text-cyan-400 font-bold">{scaleMin.toFixed(1)}%</span>
        </div>
      </div>

      {/* Selected Electrode Detailed Readout */}
      <div className="p-3 rounded-xl bg-[#050a14]/80 border border-cyan-500/20 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: bandConfig.color, boxShadow: `0 0 8px ${bandConfig.color}` }}
            />
            <span className="text-[11px] font-mono text-gray-400 uppercase">Selected Channel</span>
            <select
              aria-label="Select EEG Channel"
              value={activeChannelData?.name || selectedChannel}
              onChange={e => onSelectChannel(e.target.value)}
              className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-400/40 text-xs font-mono font-bold text-cyan-200 outline-none cursor-pointer"
            >
              {projectedChannels.map(ch => (
                <option key={ch.name} value={ch.name} className="bg-[#08101e] text-white">
                  {ch.name} (#{ch.index})
                </option>
              ))}
            </select>
          </div>

          {activeChannelData?.is_bad ? (
            <span className="px-2 py-0.5 rounded bg-red-500/20 border border-red-500/40 text-[10px] font-mono text-red-300 flex items-center gap-1">
              <AlertTriangle className="w-3 h-3" /> BAD CH
            </span>
          ) : (
            <span className="text-[10px] font-mono text-gray-400 uppercase">
              {bandConfig.shortName} Band
            </span>
          )}
        </div>

        <div className="grid grid-cols-3 gap-2 font-mono">
          <div className="p-2 rounded-lg bg-black/40 border border-white/5">
            <div className="text-[9px] text-gray-400 uppercase">Absolute Power</div>
            <div className="text-xs font-bold text-white mt-0.5">
              {activeChannelData ? activeChannelData.abs_power.toFixed(2) : '0.00'}{' '}
              <span className="text-[10px] text-gray-400 font-normal">µV²</span>
            </div>
          </div>

          <div className="p-2 rounded-lg bg-black/40 border border-white/5">
            <div className="text-[9px] text-gray-400 uppercase">Relative Power</div>
            <div className="text-xs font-bold mt-0.5" style={{ color: bandConfig.secondaryColor }}>
              {activeChannelData ? activeChannelData.rel_power.toFixed(2) : '0.00'}%
            </div>
          </div>

          <div className="p-2 rounded-lg bg-black/40 border border-white/5">
            <div className="text-[9px] text-gray-400 uppercase">Dominant Freq</div>
            <div className="text-xs font-bold text-cyan-300 mt-0.5">
              {activeChannelData ? activeChannelData.dominant_freq.toFixed(2) : '0.00'}{' '}
              <span className="text-[10px] text-gray-400 font-normal">Hz</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
