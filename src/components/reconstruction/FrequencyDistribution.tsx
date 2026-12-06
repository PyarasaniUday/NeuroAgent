import React, { useMemo, useRef, useEffect, useState } from 'react';
import { FREQUENCY_BAND_CONFIGS, getBandForFrequency } from './bandConfig';
import { BarChart3 } from 'lucide-react';

interface FrequencyDistributionProps {
  freqs: number[];
  rawPsd: number[];
  cleanPsd: number[];
  psdFmax: number;
  signalLabel: string;
  mode: 'raw' | 'cleaned';
  onModeChange: (mode: 'raw' | 'cleaned') => void;
  hasReconstructed: boolean;
  isLoading: boolean;
}

interface HoverPoint {
  freq: number;
  power: number;
  xRatio: number;
  yRatio: number;
  bandName: string;
  bandColor: string;
}

export const FrequencyDistribution: React.FC<FrequencyDistributionProps> = ({
  freqs,
  rawPsd,
  cleanPsd,
  psdFmax,
  signalLabel,
  mode,
  onModeChange,
  hasReconstructed,
  isLoading,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [yScale, setYScale] = useState<'log' | 'linear'>('log');
  const [hoverInfo, setHoverInfo] = useState<HoverPoint | null>(null);

  const activePsd = useMemo(() => {
    if (mode === 'cleaned' && hasReconstructed && cleanPsd.length === freqs.length) {
      return cleanPsd;
    }
    return rawPsd;
  }, [mode, hasReconstructed, cleanPsd, rawPsd, freqs.length]);

  const axisFmax = Math.min(50, Math.max(10, psdFmax || 50));

  const scaleBounds = useMemo(() => {
    if (!activePsd || activePsd.length === 0) {
      return { logMin: -2, logMax: 3, linMax: 50 };
    }
    const positives = activePsd.filter(v => v > 0);
    const minP = positives.length > 0 ? Math.min(...positives) : 0.01;
    const maxP = Math.max(...activePsd, 0.1);

    const logMin = Math.max(-3, Math.floor(Math.log10(Math.max(1e-3, minP))));
    const logMax = Math.min(4, Math.max(logMin + 2, Math.ceil(Math.log10(maxP))));
    const linMax = maxP * 1.12;
    return { logMin, logMax, linMax };
  }, [activePsd]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);

    const pLeft = 56;
    const pRight = 18;
    const pTop = 28;
    const pBottom = 38;
    const plotW = W - pLeft - pRight;
    const plotH = H - pTop - pBottom;

    // 1. Shaded frequency band regions + top marker bar
    FREQUENCY_BAND_CONFIGS.forEach(band => {
      const f0 = Math.max(0, band.fmin);
      const f1 = Math.min(axisFmax, band.fmax);
      if (f1 <= f0) return;

      const x0 = pLeft + (f0 / axisFmax) * plotW;
      const x1 = pLeft + (f1 / axisFmax) * plotW;

      // Subtle shaded background region
      ctx.fillStyle = band.fillRgba;
      ctx.fillRect(x0, pTop, x1 - x0, plotH);

      // Top colored bar
      ctx.fillStyle = band.color;
      ctx.fillRect(x0, pTop - 10, Math.max(2, x1 - x0 - 1), 4);

      // Region boundary hairline
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x1, pTop);
      ctx.lineTo(x1, pTop + plotH);
      ctx.stroke();

      // Band symbol label above region
      if (x1 - x0 > 22) {
        ctx.fillStyle = band.secondaryColor;
        ctx.font = 'bold 16px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`${band.symbol}`, (x0 + x1) / 2, pTop - 14);
      }
    });

    // 2. Gridlines & Y Axis ticks
    ctx.font = '15px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';

    const getY = (val: number) => {
      if (yScale === 'log') {
        const logV = Math.log10(Math.max(Math.pow(10, scaleBounds.logMin), val));
        const clamped = Math.max(scaleBounds.logMin, Math.min(scaleBounds.logMax, logV));
        return pTop + ((scaleBounds.logMax - clamped) / (scaleBounds.logMax - scaleBounds.logMin)) * plotH;
      }
      const clamped = Math.max(0, Math.min(scaleBounds.linMax, val));
      return pTop + (1 - clamped / scaleBounds.linMax) * plotH;
    };

    if (yScale === 'log') {
      for (let d = scaleBounds.logMin; d <= scaleBounds.logMax; d++) {
        const y = pTop + ((scaleBounds.logMax - d) / (scaleBounds.logMax - scaleBounds.logMin)) * plotH;
        ctx.strokeStyle = 'rgba(0, 212, 255, 0.1)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(pLeft, y);
        ctx.lineTo(W - pRight, y);
        ctx.stroke();

        ctx.fillStyle = '#94a3b8';
        const supMap: Record<number, string> = {
          [-3]: '⁻³',
          [-2]: '⁻²',
          [-1]: '⁻¹',
          0: '⁰',
          1: '¹',
          2: '²',
          3: '³',
          4: '⁴',
        };
        ctx.fillText(`10${supMap[d] ?? d}`, pLeft - 8, y + 5);
      }
    } else {
      const steps = 4;
      for (let s = 0; s <= steps; s++) {
        const val = (scaleBounds.linMax * s) / steps;
        const y = pTop + (1 - s / steps) * plotH;
        ctx.strokeStyle = 'rgba(0, 212, 255, 0.1)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(pLeft, y);
        ctx.lineTo(W - pRight, y);
        ctx.stroke();

        ctx.fillStyle = '#94a3b8';
        ctx.fillText(val >= 10 ? val.toFixed(0) : val.toFixed(1), pLeft - 8, y + 5);
      }
    }

    // 3. X Axis ticks: 0..50 Hz
    ctx.textAlign = 'center';
    ctx.fillStyle = '#94a3b8';
    const tickStep = axisFmax <= 25 ? 5 : 10;
    for (let f = 0; f <= axisFmax; f += tickStep) {
      const x = pLeft + (f / axisFmax) * plotW;
      ctx.fillText(`${f}`, x, H - 14);
    }

    // Axis Labels
    ctx.save();
    ctx.translate(15, pTop + plotH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 15px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('PSD (µV²/Hz)', 0, 0);
    ctx.restore();

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 15px Inter, sans-serif';
    ctx.fillText('Frequency (Hz)', pLeft + plotW / 2, H - 1);

    if (!freqs.length || !activePsd.length) return;

    // 4. Plot translucent fill under curve
    ctx.beginPath();
    for (let i = 0; i < freqs.length; i++) {
      const x = pLeft + (freqs[i] / axisFmax) * plotW;
      const y = getY(activePsd[i]);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.lineTo(pLeft + (freqs[freqs.length - 1] / axisFmax) * plotW, pTop + plotH);
    ctx.lineTo(pLeft + (freqs[0] / axisFmax) * plotW, pTop + plotH);
    ctx.closePath();
    ctx.fillStyle = mode === 'cleaned' ? 'rgba(0, 245, 160, 0.08)' : 'rgba(168, 85, 247, 0.08)';
    ctx.fill();

    // 5. Plot color-segmented Welch PSD line per band
    ctx.lineWidth = 2.8;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    for (let i = 0; i < freqs.length - 1; i++) {
      const fMid = (freqs[i] + freqs[i + 1]) / 2;
      const band = getBandForFrequency(fMid);
      const strokeColor = band ? band.color : '#64748b';

      const x1 = pLeft + (freqs[i] / axisFmax) * plotW;
      const y1 = getY(activePsd[i]);
      const x2 = pLeft + (freqs[i + 1] / axisFmax) * plotW;
      const y2 = getY(activePsd[i + 1]);

      ctx.strokeStyle = strokeColor;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }

    // 6. Hover Crosshair
    if (hoverInfo) {
      const hx = pLeft + (hoverInfo.freq / axisFmax) * plotW;
      const hy = getY(hoverInfo.power);

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(hx, pTop);
      ctx.lineTo(hx, pTop + plotH);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = '#050811';
      ctx.strokeStyle = hoverInfo.bandColor;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(hx, hy, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }, [freqs, activePsd, axisFmax, yScale, scaleBounds, mode, hoverInfo]);

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas || freqs.length === 0 || activePsd.length === 0) return;

    const rect = canvas.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / rect.width;
    const pLeftRatio = 56 / canvas.width;
    const pRightRatio = 18 / canvas.width;
    const plotRatio = (relX - pLeftRatio) / (1 - pLeftRatio - pRightRatio);

    if (plotRatio < 0 || plotRatio > 1) {
      setHoverInfo(null);
      return;
    }

    const targetF = plotRatio * axisFmax;
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < freqs.length; i++) {
      const d = Math.abs(freqs[i] - targetF);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }

    const fVal = freqs[bestIdx];
    const pVal = activePsd[bestIdx];
    const band = getBandForFrequency(fVal);

    setHoverInfo({
      freq: fVal,
      power: pVal,
      xRatio: relX,
      yRatio: (e.clientY - rect.top) / rect.height,
      bandName: band ? `${band.shortName} (${band.range})` : 'Out-of-band (>45 Hz)',
      bandColor: band ? band.color : '#94a3b8',
    });
  };

  return (
    <div className="p-4 rounded-2xl glass-panel border border-cyan-500/20 shadow-panel flex flex-col justify-between gap-3 h-full">
      {/* Header + Raw/Cleaned Toggle */}
      <div className="flex items-center justify-between gap-2 border-b border-cyan-500/15 pb-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-6 h-6 rounded-lg bg-cyan-500/15 border border-cyan-400/30 flex items-center justify-center shrink-0">
            <BarChart3 className="w-3.5 h-3.5 text-cyan-300" />
          </div>
          <div className="min-w-0">
            <h3 className="text-xs font-bold font-mono tracking-wider text-white uppercase truncate">
              Frequency Distribution
            </h3>
            <div className="text-[10px] font-mono text-gray-400 truncate">
              Welch PSD (0–{axisFmax} Hz) · {signalLabel}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <div className="flex rounded-lg bg-black/50 p-0.5 border border-cyan-500/25 text-[10px] font-mono">
            <button
              type="button"
              onClick={() => onModeChange('raw')}
              className={`px-2 py-1 rounded-md transition-all cursor-pointer ${
                mode === 'raw'
                  ? 'bg-violet-500 text-white font-bold shadow-[0_0_10px_rgba(168,85,247,0.45)]'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              Raw EEG
            </button>
            <button
              type="button"
              onClick={() => onModeChange('cleaned')}
              disabled={!hasReconstructed}
              className={`px-2 py-1 rounded-md transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                mode === 'cleaned'
                  ? 'bg-emerald-400 text-black font-bold shadow-[0_0_10px_rgba(0,245,160,0.45)]'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              Cleaned EEG
            </button>
          </div>

          <button
            type="button"
            onClick={() => setYScale(prev => (prev === 'log' ? 'linear' : 'log'))}
            className="px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[10px] font-mono text-cyan-300 cursor-pointer"
            title="Toggle Log / Linear PSD Scale"
          >
            {yScale === 'log' ? 'LOG' : 'LIN'}
          </button>
        </div>
      </div>

      {/* Main PSD Plot Canvas */}
      <div className="relative w-full h-[250px] flex-1 min-h-[230px]">
        {isLoading && freqs.length === 0 ? (
          <div className="w-full h-full rounded-xl bg-black/40 border border-white/5 animate-pulse flex items-center justify-center text-xs font-mono text-gray-400">
            Computing Welch PSD spectrum...
          </div>
        ) : (
          <>
            <canvas
              ref={canvasRef}
              width={720}
              height={460}
              onMouseMove={handleMouseMove}
              onMouseLeave={() => setHoverInfo(null)}
              className="w-full h-full cursor-crosshair"
            />

            {hoverInfo && (
              <div
                className="pointer-events-none absolute z-20 px-2.5 py-1.5 rounded-lg bg-[#050a14]/95 border border-cyan-400/40 text-[10px] font-mono shadow-xl space-y-0.5"
                style={{
                  left: hoverInfo.xRatio > 0.65 ? 'auto' : `${Math.min(72, hoverInfo.xRatio * 100 + 2)}%`,
                  right: hoverInfo.xRatio > 0.65 ? `${Math.max(4, (1 - hoverInfo.xRatio) * 100 + 2)}%` : 'auto',
                  top: '12px',
                }}
              >
                <div className="flex items-center gap-1.5 font-bold text-white">
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: hoverInfo.bandColor }}
                  />
                  <span>{hoverInfo.bandName}</span>
                </div>
                <div className="text-gray-300">
                  Freq: <strong className="text-cyan-300">{hoverInfo.freq.toFixed(2)} Hz</strong>
                </div>
                <div className="text-gray-300">
                  Power: <strong className="text-white">{hoverInfo.power.toFixed(4)}</strong> µV²/Hz
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Compact Color-coded Frequency Band Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/5 text-[10px] font-mono">
        {FREQUENCY_BAND_CONFIGS.map(b => (
          <div key={b.id} className="flex items-center gap-1.5 text-gray-300">
            <span className="w-2 h-2 rounded-sm" style={{ backgroundColor: b.color }} />
            <span>{b.shortName}</span>
            <span className="text-gray-500">{b.fmin}–{b.fmax}</span>
          </div>
        ))}
      </div>
    </div>
  );
};
