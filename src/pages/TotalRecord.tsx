import React, { useRef, useEffect, useState, useCallback, useMemo } from "react";
import { useNeuro } from "../context/NeuroContext";
import { fetchMultichannelEEG, MultichannelEEGData } from "../api/totalRecordApi";
import {
  Activity,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Link,
  Link2Off,
  AlertCircle,
  Loader2,
  CheckCircle2,
} from "lucide-react";

// ─── constants ────────────────────────────────────────────────────────────────
const DISPLAY_SAMPLES = 600;
const ORIG_STROKE     = "#FF4D61";
const CLEAN_STROKE    = "#00D9A0";
const GRID_COLOR      = "rgba(0,213,242,0.08)";
const LABEL_COLOR     = "#8DA5BD";
const TICK_COLOR      = "#4A6180";

interface ViewWindow {
  start: number;
  end: number;
}

// ─── canvas drawing ───────────────────────────────────────────────────────────
function drawMultichannelCanvas(
  canvas: HTMLCanvasElement,
  eegData: MultichannelEEGData,
  strokeColor: string,
  viewStart: number,
  viewEnd: number,
  gainScale: number,
  channelHeight: number,
  channelOffset: number,
  maxVisibleCh: number,
  selectedChannel: string,
  removeDcOffset: boolean
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const dpr = window.devicePixelRatio || 1;
  const W = canvas.width / dpr;
  const H = canvas.height / dpr;
  ctx.clearRect(0, 0, W * dpr, H * dpr);
  ctx.save();
  ctx.scale(dpr, dpr);

  const PAD_LEFT   = 56;
  const PAD_RIGHT  = 14;
  const PAD_TOP    = 4;
  const PAD_BOTTOM = 32;

  const plotW = W - PAD_LEFT - PAD_RIGHT;
  const plotH = H - PAD_TOP - PAD_BOTTOM;

  ctx.beginPath();
  ctx.rect(PAD_LEFT, PAD_TOP, plotW, plotH);
  ctx.clip();

  const totalSamples = eegData.times.length;
  if (totalSamples < 2 || eegData.channels.length === 0) {
    ctx.restore();
    return;
  }

  const iStart = Math.max(0, Math.floor(viewStart * totalSamples));
  const iEnd   = Math.min(Math.ceil(viewEnd * totalSamples), totalSamples);
  const viewSamples = iEnd - iStart;
  if (viewSamples < 2) {
    ctx.restore();
    return;
  }

  const timeSpan = Math.max(0.01, eegData.times[iEnd - 1] - eegData.times[iStart]);

  const visibleChs  = eegData.channels.slice(channelOffset, channelOffset + maxVisibleCh);
  const visibleData = eegData.data.slice(channelOffset, channelOffset + maxVisibleCh);
  const selectedUpper = selectedChannel.toUpperCase();

  visibleChs.forEach((chName, ci) => {
    const chData = visibleData[ci];
    if (!chData || chData.length === 0) return;

    const centerY = PAD_TOP + (ci + 0.5) * channelHeight;
    const isSelected = chName.toUpperCase() === selectedUpper;

    if (isSelected) {
      ctx.fillStyle = "rgba(0, 212, 255, 0.10)";
      ctx.fillRect(PAD_LEFT, centerY - channelHeight * 0.48, plotW, channelHeight * 0.96);
    }

    // baseline grid line
    ctx.strokeStyle = isSelected ? "rgba(0, 212, 255, 0.35)" : GRID_COLOR;
    ctx.lineWidth = isSelected ? 0.9 : 0.5;
    ctx.beginPath();
    ctx.moveTo(PAD_LEFT, centerY);
    ctx.lineTo(PAD_LEFT + plotW, centerY);
    ctx.stroke();

    // channel label
    ctx.fillStyle = isSelected ? "#22d3ee" : LABEL_COLOR;
    ctx.font      = isSelected ? "bold 10px 'JetBrains Mono', monospace" : "10px 'JetBrains Mono', monospace";
    ctx.textAlign = "right";
    ctx.fillText(chName, PAD_LEFT - 4, centerY + 3.5);

    // optional DC mean removal for clean baseline alignment across channels
    let dcMean = 0;
    if (removeDcOffset) {
      let sum = 0;
      for (let k = 0; k < chData.length; k++) sum += chData[k] ?? 0;
      dcMean = sum / chData.length;
    }

    // waveform
    ctx.strokeStyle = isSelected ? "#38bdf8" : strokeColor;
    ctx.lineWidth   = isSelected ? 1.4 : 1.1;
    ctx.shadowColor = isSelected ? "#38bdf8" : strokeColor;
    ctx.shadowBlur  = isSelected ? 3 : 2;

    ctx.beginPath();
    let first = true;
    for (let si = iStart; si < iEnd; si++) {
      const x = PAD_LEFT + ((si - iStart) / (viewSamples - 1)) * plotW;
      const rawVal = (chData[si] ?? 0) - dcMean;
      const clamp  = Math.max(-150, Math.min(150, rawVal * gainScale));
      const y      = centerY - (clamp / 150) * (channelHeight * 0.45);
      if (first) { ctx.moveTo(x, y); first = false; }
      else         { ctx.lineTo(x, y); }
    }
    ctx.stroke();
    ctx.shadowBlur = 0;
  });

  ctx.restore();
  ctx.save();
  ctx.scale(dpr, dpr);

  // X axis ticks + time labels
  const tStart = eegData.times[iStart];
  const tEnd   = eegData.times[iEnd - 1];
  const tickStep = timeSpan <= 5 ? 1 : timeSpan <= 20 ? 2 : timeSpan <= 60 ? 5 : 10;

  ctx.strokeStyle = TICK_COLOR;
  ctx.fillStyle   = LABEL_COLOR;
  ctx.font        = "9px 'JetBrains Mono', monospace";
  ctx.textAlign   = "center";
  ctx.lineWidth   = 0.5;

  const t0 = Math.ceil(tStart / tickStep) * tickStep;
  for (let t = t0; t <= tEnd + 0.001; t += tickStep) {
    const frac = (t - tStart) / Math.max(0.001, tEnd - tStart);
    const x    = PAD_LEFT + frac * plotW;
    ctx.beginPath();
    ctx.moveTo(x, H - PAD_BOTTOM + 2);
    ctx.lineTo(x, H - PAD_BOTTOM + 6);
    ctx.stroke();
    ctx.fillText(t.toFixed(1), x, H - PAD_BOTTOM + 16);
  }

  ctx.fillStyle = "#4A6180";
  ctx.font      = "9px Inter, sans-serif";
  ctx.fillText("Time (s)", PAD_LEFT + plotW / 2, H - 4);

  // amplitude scale bar
  const scaleUV   = 50;
  const scalePx   = (scaleUV * gainScale / 150) * (channelHeight * 0.45);
  const sbX       = W - PAD_RIGHT - 6;
  const sbYcenter = H - PAD_BOTTOM - 10;
  ctx.strokeStyle = "#4A6180";
  ctx.lineWidth   = 1;
  ctx.beginPath();
  ctx.moveTo(sbX, sbYcenter - scalePx);
  ctx.lineTo(sbX, sbYcenter + scalePx);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(sbX - 3, sbYcenter - scalePx);
  ctx.lineTo(sbX + 3, sbYcenter - scalePx);
  ctx.moveTo(sbX - 3, sbYcenter + scalePx);
  ctx.lineTo(sbX + 3, sbYcenter + scalePx);
  ctx.stroke();
  ctx.fillStyle = "#4A6180";
  ctx.font      = "8px Inter, sans-serif";
  ctx.textAlign = "right";
  ctx.fillText(`${scaleUV} µV`, sbX - 5, sbYcenter + 3);

  ctx.restore();
}

// ─── EEG Panel ────────────────────────────────────────────────────────────────
interface EEGPanelProps {
  title: string;
  subtitle: string;
  eegData: MultichannelEEGData | null;
  loading: boolean;
  error: string | null;
  strokeColor: string;
  viewStart: number;
  viewEnd: number;
  gain: number;
  chOffset: number;
  selectedChannel: string;
  removeDcOffset: boolean;
  onSelectChannel?: (chName: string) => void;
  onMaxVisChange?: (maxVis: number) => void;
  onViewChange?: (start: number, end: number) => void;
  synced: boolean;
  showArtifactBadge: boolean;
}

const EEGPanel: React.FC<EEGPanelProps> = ({
  title, subtitle, eegData, loading, error,
  strokeColor, viewStart, viewEnd, gain, chOffset,
  selectedChannel, removeDcOffset, onSelectChannel, onMaxVisChange,
  onViewChange, synced, showArtifactBadge,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [panelW, setPanelW] = useState(0);
  const [panelH, setPanelH] = useState(0);

  const CHANNEL_HEIGHT = 28;
  const MAX_VIS = Math.max(1, Math.floor((panelH - 40) / CHANNEL_HEIGHT));

  useEffect(() => {
    if (onMaxVisChange && panelH > 0) {
      onMaxVisChange(MAX_VIS);
    }
  }, [MAX_VIS, panelH, onMaxVisChange]);

  useEffect(() => {
    if (!containerRef.current) return;
    const ro = new ResizeObserver(entries => {
      for (const e of entries) {
        setPanelW(Math.floor(e.contentRect.width));
        setPanelH(Math.floor(e.contentRect.height));
      }
    });
    ro.observe(containerRef.current);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !eegData || panelW === 0 || panelH === 0) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width  = panelW * dpr;
    canvas.height = panelH * dpr;
    canvas.style.width  = `${panelW}px`;
    canvas.style.height = `${panelH}px`;

    drawMultichannelCanvas(
      canvas, eegData, strokeColor,
      viewStart, viewEnd, gain,
      CHANNEL_HEIGHT, chOffset, MAX_VIS,
      selectedChannel, removeDcOffset
    );
  }, [eegData, strokeColor, viewStart, viewEnd, gain, chOffset, panelW, panelH, MAX_VIS, selectedChannel, removeDcOffset]);

  const dragRef = useRef<{ startX: number; startVS: number; startVE: number; moved: boolean } | null>(null);

  const onMouseDown = useCallback((e: React.MouseEvent) => {
    if (!eegData || !onViewChange) return;
    dragRef.current = { startX: e.clientX, startVS: viewStart, startVE: viewEnd, moved: false };
  }, [eegData, onViewChange, viewStart, viewEnd]);

  const onMouseMove = useCallback((e: MouseEvent) => {
    if (!dragRef.current || !eegData || !onViewChange || !canvasRef.current) return;
    const deltaPx = dragRef.current.startX - e.clientX;
    if (Math.abs(deltaPx) > 3) dragRef.current.moved = true;
    const dx = deltaPx / Math.max(100, canvasRef.current.clientWidth - 70);
    const span = dragRef.current.startVE - dragRef.current.startVS;
    const ns = Math.max(0, Math.min(1 - span, dragRef.current.startVS + dx));
    onViewChange(ns, ns + span);
  }, [eegData, onViewChange]);

  const onMouseUp = useCallback((e: MouseEvent) => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag || drag.moved || !eegData || !onSelectChannel || !containerRef.current) return;

    const rect = containerRef.current.getBoundingClientRect();
    const relY = e.clientY - rect.top - 4;
    if (relY < 0) return;
    const rowIdx = Math.floor(relY / CHANNEL_HEIGHT);
    const ch = eegData.channels[chOffset + rowIdx];
    if (ch) onSelectChannel(ch);
  }, [eegData, chOffset, onSelectChannel]);

  useEffect(() => {
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
    return () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };
  }, [onMouseMove, onMouseUp]);

  const chCount = eegData?.channels.length ?? 0;
  const visChCount = Math.min(MAX_VIS, Math.max(0, chCount - chOffset));

  return (
    <div className="flex flex-col h-full rounded-xl border border-[#123447] bg-[#0A1423]/80 backdrop-blur overflow-hidden">
      {/* Panel header */}
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-[#123447] bg-[#08111F]/80 gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Activity className="w-3.5 h-3.5 shrink-0" style={{ color: strokeColor }} />
          <div className="min-w-0">
            <span className="text-[11px] font-bold font-mono tracking-wider text-white uppercase block truncate">
              {title}
            </span>
            <div className="text-[9px] text-[#8DA5BD] font-mono truncate">
              {eegData?.source_file ? `${subtitle} · ${eegData.source_file}` : subtitle}
            </div>
          </div>
          {showArtifactBadge && eegData && (
            <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-red-500/20 border border-red-500/40 text-red-400 shrink-0">
              Raw EDF
            </span>
          )}
          {!showArtifactBadge && eegData && (
            <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 shrink-0">
              Reconstructed EEG
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5 text-[9px] font-mono text-[#8DA5BD] shrink-0">
          {eegData && (
            <span>
              showing {visChCount}/{chCount} ch
            </span>
          )}
          {synced && (
            <span className="px-1.5 py-0.5 rounded bg-cyan-500/10 border border-cyan-500/30 text-cyan-400">
              SYNCED
            </span>
          )}
        </div>
      </div>

      {/* Canvas area */}
      <div
        ref={containerRef}
        className="flex-1 relative cursor-ew-resize select-none"
        onMouseDown={onMouseDown}
      >
        {loading && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#050912]/80 z-10">
            <Loader2 className="w-6 h-6 text-cyan-400 animate-spin" />
            <span className="text-xs text-[#8DA5BD] font-mono">Loading EEG data…</span>
          </div>
        )}

        {!loading && error && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 z-10">
            <AlertCircle className="w-6 h-6 text-amber-400" />
            <span className="text-xs text-amber-300 font-mono text-center max-w-sm leading-relaxed">
              {error}
            </span>
          </div>
        )}

        {!loading && !error && !eegData && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 z-10">
            <Activity className="w-6 h-6 text-[#4A6180]" />
            <span className="text-xs text-[#4A6180] font-mono">Select an EEG recording to begin.</span>
          </div>
        )}

        <canvas
          ref={canvasRef}
          className="absolute inset-0 w-full h-full"
          style={{ display: eegData && !loading ? "block" : "none" }}
        />
      </div>
    </div>
  );
};

// ─── STATUS BADGE ─────────────────────────────────────────────────────────────
function ReconstructionBadge({
  cleanLoading,
  cleanAvailable,
  cleanError,
}: {
  cleanLoading: boolean;
  cleanAvailable: boolean;
  cleanError: string | null;
}) {
  if (cleanLoading) {
    return (
      <span className="flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-bold font-mono bg-cyan-950/60 border border-cyan-500/40 text-cyan-300">
        <Loader2 className="w-3.5 h-3.5 animate-spin" />
        LOADING RECONSTRUCTION…
      </span>
    );
  }
  if (cleanAvailable) {
    return (
      <span className="flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-bold font-mono bg-emerald-950/70 border border-emerald-500 text-emerald-400">
        <CheckCircle2 className="w-3.5 h-3.5" />
        RECONSTRUCTION READY
      </span>
    );
  }
  return (
    <span className="flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-bold font-mono bg-amber-950/40 border border-amber-500/50 text-amber-400">
      <AlertCircle className="w-3.5 h-3.5" />
      {cleanError ? "RECONSTRUCTION UNAVAILABLE" : "QUALITY CHECK PENDING"}
    </span>
  );
}

// ─── CHANNEL ALIGNMENT HELPER ─────────────────────────────────────────────────
function alignCleanedChannels(
  orig: MultichannelEEGData | null,
  clean: MultichannelEEGData | null
): MultichannelEEGData | null {
  if (!clean || !orig) return clean;
  const cleanIdxByName = new Map<string, number>();
  clean.channels.forEach((ch, idx) => cleanIdxByName.set(ch.toUpperCase(), idx));

  const alignedData: number[][] = [];
  const alignedNames: string[] = [];

  for (const ch of orig.channels) {
    const matchIdx = cleanIdxByName.get(ch.toUpperCase());
    if (matchIdx !== undefined) {
      alignedNames.push(clean.channels[matchIdx]);
      alignedData.push(clean.data[matchIdx]);
    }
  }

  if (alignedNames.length === 0) return clean;
  return {
    ...clean,
    channels: alignedNames,
    data: alignedData,
    n_channels: alignedNames.length,
  };
}

// ─── MAIN PAGE ────────────────────────────────────────────────────────────────
export const TotalRecord: React.FC = () => {
  const {
    subject,
    recording,
    session,
    channels: ctxChannels,
    selectedChannel,
    setSelectedChannel,
  } = useNeuro();

  const [origData, setOrigData]         = useState<MultichannelEEGData | null>(null);
  const [cleanDataRaw, setCleanDataRaw] = useState<MultichannelEEGData | null>(null);
  const [origLoading, setOrigLoading]   = useState(false);
  const [cleanLoading, setCleanLoading] = useState(false);
  const [origError, setOrigError]       = useState<string | null>(null);
  const [cleanError, setCleanError]     = useState<string | null>(null);

  // view state (supports synced or independent time windows)
  const [origView, setOrigView]   = useState<ViewWindow>({ start: 0, end: 1 });
  const [cleanView, setCleanView] = useState<ViewWindow>({ start: 0, end: 1 });
  const [gain, setGain]           = useState(1.0);
  const [synced, setSynced]       = useState(true);
  const [chOffset, setChOffset]   = useState(0);
  const [maxVis, setMaxVis]       = useState(16);
  const [removeDcOffset, setRemoveDcOffset] = useState(true);

  // ── load real Original EDF & Reconstructed FIF when subject / recording changes ──
  useEffect(() => {
    if (!subject || !recording) return;
    let isCurrent = true;

    setOrigData(null);
    setCleanDataRaw(null);
    setOrigError(null);
    setCleanError(null);
    setOrigView({ start: 0, end: 1 });
    setCleanView({ start: 0, end: 1 });
    setGain(1.0);
    setChOffset(0);

    setOrigLoading(true);
    fetchMultichannelEEG("original", subject, recording, DISPLAY_SAMPLES, "all")
      .then(res => {
        if (!isCurrent) return;
        if (res.available && res.data.length > 0 && res.times.length > 1) {
          setOrigData(res);
          setOrigError(null);
        } else {
          setOrigData(null);
          setOrigError(res.error || `Original EEG data is unavailable for ${subject}${recording}.`);
        }
      })
      .finally(() => {
        if (isCurrent) setOrigLoading(false);
      });

    setCleanLoading(true);
    fetchMultichannelEEG("reconstructed", subject, recording, DISPLAY_SAMPLES, "all")
      .then(res => {
        if (!isCurrent) return;
        if (res.available && res.data.length > 0 && res.times.length > 1) {
          setCleanDataRaw(res);
          setCleanError(null);
        } else {
          setCleanDataRaw(null);
          setCleanError(
            res.error || "Reconstruction not available. Please run EEG reconstruction first."
          );
        }
      })
      .finally(() => {
        if (isCurrent) setCleanLoading(false);
      });

    return () => {
      isCurrent = false;
    };
  }, [subject, recording]);

  const cleanData = useMemo(
    () => alignCleanedChannels(origData, cleanDataRaw),
    [origData, cleanDataRaw]
  );

  const activeChannels = useMemo(
    () => origData?.channels ?? cleanData?.channels ?? ctxChannels.map(c => c.name),
    [origData, cleanData, ctxChannels]
  );

  const handleSelectChannel = useCallback(
    (chName: string) => {
      setSelectedChannel(chName);
      const idx = activeChannels.findIndex(c => c.toUpperCase() === chName.toUpperCase());
      if (idx >= 0) {
        const maxOff = Math.max(0, activeChannels.length - maxVis);
        if (idx < chOffset || idx >= chOffset + maxVis) {
          setChOffset(Math.min(maxOff, Math.max(0, idx - Math.floor(maxVis / 2))));
        }
      }
    },
    [activeChannels, chOffset, maxVis, setSelectedChannel]
  );

  // ── metadata ────────────────────────────────────────────────────────────────
  const sfreq    = origData?.sfreq    ?? cleanData?.sfreq    ?? session?.sampling_rate ?? 160;
  const duration = origData?.duration ?? cleanData?.duration ?? session?.duration      ?? 0;
  const nCh      = origData?.n_channels ?? cleanData?.n_channels ?? session?.channels ?? ctxChannels.length;
  const filename = session?.recording ?? `${subject}${recording}.edf`;

  // ── controls ────────────────────────────────────────────────────────────────
  const zoomIn = () => {
    setOrigView(prev => {
      const mid = (prev.start + prev.end) / 2;
      const half = Math.max(0.015, ((prev.end - prev.start) / 2) * 0.6);
      const next = { start: Math.max(0, mid - half), end: Math.min(1, mid + half) };
      if (synced) setCleanView(next);
      return next;
    });
    if (!synced) {
      setCleanView(prev => {
        const mid = (prev.start + prev.end) / 2;
        const half = Math.max(0.015, ((prev.end - prev.start) / 2) * 0.6);
        return { start: Math.max(0, mid - half), end: Math.min(1, mid + half) };
      });
    }
  };

  const zoomOut = () => {
    setOrigView(prev => {
      const mid = (prev.start + prev.end) / 2;
      const half = Math.min(0.5, ((prev.end - prev.start) / 2) * 1.7);
      const next = { start: Math.max(0, mid - half), end: Math.min(1, mid + half) };
      if (synced) setCleanView(next);
      return next;
    });
    if (!synced) {
      setCleanView(prev => {
        const mid = (prev.start + prev.end) / 2;
        const half = Math.min(0.5, ((prev.end - prev.start) / 2) * 1.7);
        return { start: Math.max(0, mid - half), end: Math.min(1, mid + half) };
      });
    }
  };

  const resetZoom = () => {
    const full = { start: 0, end: 1 };
    setOrigView(full);
    setCleanView(full);
    setGain(1.0);
  };

  const toggleSync = () => {
    setSynced(prev => {
      const nextSynced = !prev;
      if (nextSynced) {
        setCleanView(origView);
      }
      return nextSynced;
    });
  };

  const handleOrigViewChange = useCallback(
    (s: number, e: number) => {
      const next = { start: s, end: e };
      setOrigView(next);
      if (synced) setCleanView(next);
    },
    [synced]
  );

  const handleCleanViewChange = useCallback(
    (s: number, e: number) => {
      const next = { start: s, end: e };
      setCleanView(next);
      if (synced) setOrigView(next);
    },
    [synced]
  );

  const timeRefData = origData ?? cleanData;
  const visTimeStart = timeRefData
    ? (timeRefData.times[Math.floor(origView.start * timeRefData.times.length)] ?? 0)
    : 0;
  const visTimeEnd = timeRefData
    ? (timeRefData.times[Math.min(timeRefData.times.length - 1, Math.ceil(origView.end * timeRefData.times.length))] ?? 0)
    : 0;

  const maxChannelOffset = Math.max(0, activeChannels.length - maxVis);

  return (
    <div className="flex-1 flex flex-col overflow-hidden select-none bg-[#050912]">
      {/* ── PAGE HEADER ── */}
      <div className="shrink-0 px-5 py-3 border-b border-[#123447] bg-[#08111F]/90">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl border border-cyan-400/30 bg-cyan-950/60 flex items-center justify-center">
              <Activity className="w-5 h-5 text-cyan-300" />
            </div>
            <div>
              <h1 className="text-xl font-black font-mono tracking-widest text-white uppercase">
                Total Record
              </h1>
              <p className="text-[10px] text-[#8DA5BD] font-mono">
                Multichannel EEG • Original EDF vs Reconstructed FIF
              </p>
            </div>
          </div>

          <ReconstructionBadge
            cleanLoading={cleanLoading}
            cleanAvailable={Boolean(cleanData?.available)}
            cleanError={cleanError}
          />
        </div>

        {/* Metadata row */}
        <div className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1 text-[10px] font-mono text-[#8DA5BD]">
          {[
            ["Subject", subject],
            ["Run", recording],
            ["Recording File", filename],
            ["Channels", `${nCh} channels`],
            ["Sampling Rate", `${sfreq.toFixed(0)} Hz`],
            ["Duration", `${duration.toFixed(2)} s`],
          ].map(([label, val]) => (
            <span key={label} className="flex items-center gap-1.5">
              <span className="text-[#4A6180] uppercase tracking-wider text-[9px]">{label}:</span>
              <span className="text-[#E8F2FF]">{val}</span>
            </span>
          ))}
        </div>
      </div>

      {/* ── CONTROLS TOOLBAR ── */}
      <div className="shrink-0 px-5 py-2 border-b border-[#123447] bg-[#06101c]/80 flex items-center gap-3 flex-wrap">
        <button
          onClick={toggleSync}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[10px] font-mono font-semibold border transition-all cursor-pointer ${
            synced
              ? "bg-cyan-500/20 border-cyan-500/60 text-cyan-300"
              : "bg-white/5 border-white/10 text-[#8DA5BD] hover:border-cyan-500/30"
          }`}
        >
          {synced ? <Link className="w-3 h-3" /> : <Link2Off className="w-3 h-3" />}
          Sync Time
        </button>

        <div className="h-4 w-px bg-white/10" />

        <button
          onClick={zoomIn}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[10px] font-mono font-medium border border-white/10 bg-white/5 text-[#8DA5BD] hover:bg-white/10 hover:text-white transition-all cursor-pointer"
        >
          <ZoomIn className="w-3 h-3" /> Zoom In
        </button>
        <button
          onClick={zoomOut}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[10px] font-mono font-medium border border-white/10 bg-white/5 text-[#8DA5BD] hover:bg-white/10 hover:text-white transition-all cursor-pointer"
        >
          <ZoomOut className="w-3 h-3" /> Zoom Out
        </button>
        <button
          onClick={resetZoom}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[10px] font-mono font-medium border border-white/10 bg-white/5 text-[#8DA5BD] hover:bg-white/10 hover:text-white transition-all cursor-pointer"
        >
          <RotateCcw className="w-3 h-3" /> Reset
        </button>

        <div className="h-4 w-px bg-white/10" />

        <div className="flex items-center gap-2 text-[10px] font-mono text-[#8DA5BD]">
          <span>Gain:</span>
          <input
            type="range"
            min={0.1}
            max={5}
            step={0.1}
            value={gain}
            onChange={e => setGain(parseFloat(e.target.value))}
            className="w-24 accent-cyan-400"
          />
          <span className="text-[#E8F2FF]">{gain.toFixed(1)}×</span>
        </div>

        <button
          type="button"
          onClick={() => setRemoveDcOffset(prev => !prev)}
          className={`px-2.5 py-1 rounded-lg text-[10px] font-mono border transition-all cursor-pointer ${
            removeDcOffset
              ? "bg-cyan-500/15 border-cyan-500/40 text-cyan-300"
              : "bg-white/5 border-white/10 text-[#8DA5BD]"
          }`}
          title="Center each channel around 0 µV baseline for multi-channel legibility"
        >
          DC Center: {removeDcOffset ? "ON" : "OFF"}
        </button>

        <div className="h-4 w-px bg-white/10" />

        {/* Matching Channel Selection */}
        <div className="flex items-center gap-1.5 text-[10px] font-mono text-[#8DA5BD]">
          <span>Channel:</span>
          <select
            aria-label="Select EEG channel"
            value={selectedChannel}
            onChange={e => handleSelectChannel(e.target.value)}
            className="h-7 px-2 rounded-lg bg-[#08111F] border border-cyan-500/30 text-[10px] font-mono text-cyan-300 outline-none focus:border-cyan-400 cursor-pointer"
          >
            {activeChannels.map((ch, idx) => (
              <option key={ch} value={ch} className="bg-[#08111F] text-white">
                #{idx + 1} {ch}
              </option>
            ))}
          </select>
        </div>

        <div className="h-4 w-px bg-white/10" />

        <span className="text-[10px] font-mono text-[#4A6180]">
          View: {visTimeStart.toFixed(2)}s – {visTimeEnd.toFixed(2)}s
        </span>

        {maxChannelOffset > 0 && (
          <>
            <div className="h-4 w-px bg-white/10" />
            <div className="flex items-center gap-2 text-[10px] font-mono text-[#8DA5BD]">
              <span>Rows:</span>
              <input
                type="range"
                min={0}
                max={maxChannelOffset}
                step={1}
                value={Math.min(chOffset, maxChannelOffset)}
                onChange={e => setChOffset(parseInt(e.target.value, 10))}
                className="w-24 accent-cyan-400"
              />
              <span className="text-[#E8F2FF]">
                {Math.min(chOffset, maxChannelOffset) + 1}–
                {Math.min(Math.min(chOffset, maxChannelOffset) + maxVis, activeChannels.length)}
              </span>
            </div>
          </>
        )}
      </div>

      {/* ── DUAL PANEL ── */}
      <div className="flex-1 overflow-hidden p-4 gap-4 grid grid-cols-1 lg:grid-cols-2 min-h-0">
        {/* LEFT — ORIGINAL EDF */}
        <EEGPanel
          title="ORIGINAL EEG — WITH ARTIFACTS"
          subtitle="Original EDF Recording"
          eegData={origData}
          loading={origLoading}
          error={origError}
          strokeColor={ORIG_STROKE}
          viewStart={origView.start}
          viewEnd={origView.end}
          gain={gain}
          chOffset={Math.min(chOffset, maxChannelOffset)}
          selectedChannel={selectedChannel}
          removeDcOffset={removeDcOffset}
          onSelectChannel={handleSelectChannel}
          onMaxVisChange={setMaxVis}
          onViewChange={handleOrigViewChange}
          synced={synced}
          showArtifactBadge={true}
        />

        {/* RIGHT — CLEANED RECONSTRUCTED FIF */}
        <EEGPanel
          title="CLEANED EEG — AFTER ARTIFACT REMOVAL"
          subtitle="Reconstructed Clean FIF"
          eegData={cleanData}
          loading={cleanLoading}
          error={cleanError}
          strokeColor={CLEAN_STROKE}
          viewStart={synced ? origView.start : cleanView.start}
          viewEnd={synced ? origView.end : cleanView.end}
          gain={gain}
          chOffset={Math.min(chOffset, maxChannelOffset)}
          selectedChannel={selectedChannel}
          removeDcOffset={removeDcOffset}
          onSelectChannel={handleSelectChannel}
          onViewChange={handleCleanViewChange}
          synced={synced}
          showArtifactBadge={false}
        />
      </div>

      {/* ── FOOTER NOTE ── */}
      <div className="shrink-0 px-5 py-1.5 border-t border-[#123447] text-center">
        <p className="text-[9px] font-mono text-[#4A6180]">
          ⓘ Signals loaded via /api/multichannel and api_helper.py — actual original EDF waveforms and ICA-reconstructed FIF signals. Click any channel row to highlight.
        </p>
      </div>
    </div>
  );
};
