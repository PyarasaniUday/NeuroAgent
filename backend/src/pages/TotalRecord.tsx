import React, { useRef, useEffect, useState, useCallback } from "react";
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
const DISPLAY_SAMPLES = 600;          // samples requested from server
const ARTIFACT_COLOR  = "rgba(255, 77, 97, 0.15)";   // subtle red band
const ORIG_STROKE     = "#FF4D61";    // red for original
const CLEAN_STROKE    = "#00D9A0";    // teal/green for cleaned
const GRID_COLOR      = "rgba(0,213,242,0.08)";
const LABEL_COLOR     = "#8DA5BD";
const TICK_COLOR      = "#4A6180";

// ─── helpers ──────────────────────────────────────────────────────────────────
function formatMetaValue(val: number | string | undefined, fallback = "—") {
  if (val === undefined || val === null) return fallback;
  return String(val);
}

// ─── canvas drawing ───────────────────────────────────────────────────────────
function drawMultichannelCanvas(
  canvas: HTMLCanvasElement,
  eegData: MultichannelEEGData,
  strokeColor: string,
  viewStart: number,   // start fraction [0,1]
  viewEnd: number,     // end fraction [0,1]
  gainScale: number,
  channelHeight: number,
  channelOffset: number,   // index of first visible channel
  maxVisibleCh: number
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const dpr = window.devicePixelRatio || 1;
  const W = canvas.width  / dpr;
  const H = canvas.height / dpr;
  ctx.clearRect(0, 0, W * dpr, H * dpr);
  ctx.save();
  ctx.scale(dpr, dpr);

  const PAD_LEFT   = 56;
  const PAD_RIGHT  = 14;
  const PAD_TOP    = 4;
  const PAD_BOTTOM = 32;

  const plotW = W - PAD_LEFT - PAD_RIGHT;
  const plotH = H - PAD_TOP  - PAD_BOTTOM;

  // clip
  ctx.beginPath();
  ctx.rect(PAD_LEFT, PAD_TOP, plotW, plotH);
  ctx.clip();

  const totalSamples  = eegData.times.length;
  const iStart = Math.floor(viewStart * totalSamples);
  const iEnd   = Math.min(Math.ceil(viewEnd * totalSamples), totalSamples);
  const viewSamples = iEnd - iStart;
  if (viewSamples < 2) { ctx.restore(); return; }

  const timeSpan = eegData.times[iEnd - 1] - eegData.times[iStart];

  const visibleChs = eegData.channels.slice(channelOffset, channelOffset + maxVisibleCh);
  const visibleData = eegData.data.slice(channelOffset, channelOffset + maxVisibleCh);

  // draw per channel
  visibleChs.forEach((chName, ci) => {
    const chData = visibleData[ci];
    if (!chData) return;

    const centerY = PAD_TOP + (ci + 0.5) * channelHeight;

    // grid line
    ctx.strokeStyle = GRID_COLOR;
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.moveTo(PAD_LEFT, centerY);
    ctx.lineTo(PAD_LEFT + plotW, centerY);
    ctx.stroke();

    // channel label
    ctx.fillStyle = LABEL_COLOR;
    ctx.font      = "10px 'JetBrains Mono', monospace";
    ctx.textAlign = "right";
    ctx.fillText(chName, PAD_LEFT - 4, centerY + 3.5);

    // waveform
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth   = 1.1;
    ctx.shadowColor = strokeColor;
    ctx.shadowBlur  = 2;

    ctx.beginPath();
    let first = true;
    for (let si = iStart; si < iEnd; si++) {
      const x = PAD_LEFT + ((si - iStart) / (viewSamples - 1)) * plotW;
      const rawVal = chData[si] ?? 0;
      const clamp  = Math.max(-150, Math.min(150, rawVal * gainScale));
      const y      = centerY - (clamp / 150) * (channelHeight * 0.45);
      if (first) { ctx.moveTo(x, y); first = false; }
      else         ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.shadowBlur = 0;
  });

  // restore clip so we can draw axes outside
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

  let t0 = Math.ceil(tStart / tickStep) * tickStep;
  for (let t = t0; t <= tEnd + 0.001; t += tickStep) {
    const frac = (t - tStart) / (tEnd - tStart);
    const x    = PAD_LEFT + frac * plotW;
    ctx.beginPath();
    ctx.moveTo(x, H - PAD_BOTTOM + 2);
    ctx.lineTo(x, H - PAD_BOTTOM + 6);
    ctx.stroke();
    ctx.fillText(t.toFixed(1), x, H - PAD_BOTTOM + 16);
  }

  // X axis label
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
  onViewChange?: (start: number, end: number) => void;
  synced: boolean;
  showArtifactBadge: boolean;
}

const EEGPanel: React.FC<EEGPanelProps> = ({
  title, subtitle, eegData, loading, error,
  strokeColor, viewStart, viewEnd, gain, chOffset,
  onViewChange, synced, showArtifactBadge,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [panelW, setPanelW] = useState(0);
  const [panelH, setPanelH] = useState(0);

  const CHANNEL_HEIGHT = 28;
  const MAX_VIS = Math.max(1, Math.floor((panelH - 40) / CHANNEL_HEIGHT));

  // size observer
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

  // redraw on relevant changes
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
      CHANNEL_HEIGHT, chOffset, MAX_VIS
    );
  }, [eegData, strokeColor, viewStart, viewEnd, gain, chOffset, panelW, panelH, MAX_VIS]);

  // drag to pan
  const dragRef = useRef<{ startX: number; startVS: number; startVE: number } | null>(null);

  const onMouseDown = useCallback((e: React.MouseEvent) => {
    if (!eegData || !onViewChange) return;
    dragRef.current = { startX: e.clientX, startVS: viewStart, startVE: viewEnd };
  }, [eegData, onViewChange, viewStart, viewEnd]);

  const onMouseMove = useCallback((e: MouseEvent) => {
    if (!dragRef.current || !eegData || !onViewChange || !canvasRef.current) return;
    const dx = (dragRef.current.startX - e.clientX) / (canvasRef.current.clientWidth - 70);
    const span = dragRef.current.startVE - dragRef.current.startVS;
    let ns = Math.max(0, Math.min(1 - span, dragRef.current.startVS + dx));
    onViewChange(ns, ns + span);
  }, [eegData, onViewChange]);

  const onMouseUp = useCallback(() => { dragRef.current = null; }, []);

  useEffect(() => {
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
    return () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };
  }, [onMouseMove, onMouseUp]);

  const chCount = eegData?.channels.length ?? 0;
  const visChCount = Math.min(MAX_VIS, chCount);

  return (
    <div className="flex flex-col h-full rounded-xl border border-[#123447] bg-[#0A1423]/80 backdrop-blur overflow-hidden">
      {/* Panel header */}
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-[#123447] bg-[#08111F]/80">
        <div className="flex items-center gap-2">
          <Activity className="w-3.5 h-3.5" style={{ color: strokeColor }} />
          <div>
            <span className="text-[11px] font-bold font-mono tracking-wider text-white uppercase">
              {title}
            </span>
            <div className="text-[9px] text-[#8DA5BD] font-mono">{subtitle}</div>
          </div>
          {showArtifactBadge && (
            <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-red-500/20 border border-red-500/40 text-red-400">
              Artifact-detected
            </span>
          )}
          {!showArtifactBadge && eegData && (
            <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-emerald-500/20 border border-emerald-500/40 text-emerald-400">
              Reconstructed EEG
            </span>
          )}
        </div>
        <div className="flex items-center gap-1 text-[9px] font-mono text-[#8DA5BD]">
          {eegData && (
            <span>
              selected {Math.min(visChCount, chCount)}/{chCount} ch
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
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 z-10">
            <AlertCircle className="w-6 h-6 text-amber-400" />
            <span className="text-xs text-amber-300 font-mono text-center max-w-48">{error}</span>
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
function ReconstructionBadge({ quality }: { quality: any }) {
  if (!quality) return null;
  const q = (quality.overall_quality || "").toUpperCase();
  if (q === "GOOD" || q === "EXCELLENT") {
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
      QUALITY CHECK PENDING
    </span>
  );
}

// ─── MAIN PAGE ────────────────────────────────────────────────────────────────
export const TotalRecord: React.FC = () => {
  const { subject, recording, session, channels: ctxChannels, quality } = useNeuro();

  const [origData,  setOrigData]  = useState<MultichannelEEGData | null>(null);
  const [cleanData, setCleanData] = useState<MultichannelEEGData | null>(null);
  const [origLoading,  setOrigLoading]  = useState(false);
  const [cleanLoading, setCleanLoading] = useState(false);
  const [origError,  setOrigError]  = useState<string | null>(null);
  const [cleanError, setCleanError] = useState<string | null>(null);

  // view state
  const [viewStart, setViewStart]   = useState(0);
  const [viewEnd,   setViewEnd]     = useState(1);
  const [gain, setGain]             = useState(1.0);
  const [synced, setSynced]         = useState(true);
  const [chOffset, setChOffset]     = useState(0);

  // ── load data when subject / recording changes ──────────────────────────────
  useEffect(() => {
    if (!subject || !recording) return;

    setOrigData(null);
    setCleanData(null);
    setOrigError(null);
    setCleanError(null);
    setViewStart(0);
    setViewEnd(1);
    setGain(1.0);
    setChOffset(0);

    setOrigLoading(true);
    fetchMultichannelEEG("preprocessed", subject, recording, DISPLAY_SAMPLES)
      .then(d => {
        if (d) setOrigData(d);
        else    setOrigError("Original EEG data is unavailable for this recording.");
      })
      .catch(() => setOrigError("Failed to load original EEG."))
      .finally(() => setOrigLoading(false));

    setCleanLoading(true);
    fetchMultichannelEEG("reconstructed", subject, recording, DISPLAY_SAMPLES)
      .then(d => {
        if (d) setCleanData(d);
        else    setCleanError("Reconstructed EEG is not available for this recording.");
      })
      .catch(() => setCleanError("Failed to load reconstructed EEG."))
      .finally(() => setCleanLoading(false));
  }, [subject, recording]);

  // ── metadata ────────────────────────────────────────────────────────────────
  const sfreq    = origData?.sfreq    ?? session?.sampling_rate ?? 160;
  const duration = origData?.duration ?? session?.duration      ?? 0;
  const nCh      = origData?.n_channels ?? session?.channels     ?? ctxChannels.length;
  const filename = session?.recording ?? `${subject}${recording}.edf`;

  // ── controls ────────────────────────────────────────────────────────────────
  const zoomIn = () => {
    const mid = (viewStart + viewEnd) / 2;
    const half = (viewEnd - viewStart) / 2 * 0.6;
    setViewStart(Math.max(0, mid - half));
    setViewEnd(Math.min(1, mid + half));
  };
  const zoomOut = () => {
    const mid = (viewStart + viewEnd) / 2;
    const half = Math.min(0.5, (viewEnd - viewStart) / 2 * 1.7);
    setViewStart(Math.max(0, mid - half));
    setViewEnd(Math.min(1, mid + half));
  };
  const resetZoom = () => { setViewStart(0); setViewEnd(1); setGain(1.0); };

  const handleViewChange = useCallback((s: number, e: number) => {
    setViewStart(s);
    setViewEnd(e);
  }, []);

  // ── render ───────────────────────────────────────────────────────────────────
  const visTimeStart = origData ? (origData.times[Math.floor(viewStart * origData.times.length)] ?? 0) : 0;
  const visTimeEnd   = origData ? (origData.times[Math.min(origData.times.length - 1, Math.ceil(viewEnd * origData.times.length))] ?? 0) : 0;

  return (
    <div className="flex-1 flex flex-col overflow-hidden select-none bg-[#050912]">

      {/* ── PAGE HEADER ── */}
      <div className="shrink-0 px-5 py-3 border-b border-[#123447] bg-[#08111F]/90">
        <div className="flex items-center justify-between flex-wrap gap-3">
          {/* Title */}
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl border border-cyan-400/30 bg-cyan-950/60 flex items-center justify-center">
              <Activity className="w-5 h-5 text-cyan-300" />
            </div>
            <div>
              <h1 className="text-xl font-black font-mono tracking-widest text-white uppercase">
                Total Record
              </h1>
              <p className="text-[10px] text-[#8DA5BD] font-mono">
                Multichannel EEG • Before &amp; After Artifact Removal
              </p>
            </div>
          </div>

          {/* Reconstruction status */}
          <ReconstructionBadge quality={quality} />
        </div>

        {/* Metadata row */}
        <div className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1 text-[10px] font-mono text-[#8DA5BD]">
          {[
            ["Subject",       subject],
            ["Run",           recording],
            ["Recording File", filename],
            ["Channels",      `${nCh} channels`],
            ["Sampling Rate", `${sfreq.toFixed(0)} Hz`],
            ["Duration",      `${duration.toFixed(2)} s`],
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
        {/* Sync toggle */}
        <button
          onClick={() => setSynced(p => !p)}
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

        {/* Zoom controls */}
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

        {/* Gain */}
        <div className="flex items-center gap-2 text-[10px] font-mono text-[#8DA5BD]">
          <span>Gain:</span>
          <input
            type="range"
            min={0.1} max={5} step={0.1}
            value={gain}
            onChange={e => setGain(parseFloat(e.target.value))}
            className="w-24 accent-cyan-400"
          />
          <span className="text-[#E8F2FF]">{gain.toFixed(1)}×</span>
        </div>

        <div className="h-4 w-px bg-white/10" />

        {/* Time range indicator */}
        <span className="text-[10px] font-mono text-[#4A6180]">
          View: {visTimeStart.toFixed(2)}s – {visTimeEnd.toFixed(2)}s
        </span>

        {/* Channel offset scroll */}
        {origData && origData.channels.length > 16 && (
          <>
            <div className="h-4 w-px bg-white/10" />
            <div className="flex items-center gap-2 text-[10px] font-mono text-[#8DA5BD]">
              <span>Channels:</span>
              <input
                type="range"
                min={0}
                max={Math.max(0, (origData?.channels.length ?? 0) - 16)}
                step={1}
                value={chOffset}
                onChange={e => setChOffset(parseInt(e.target.value))}
                className="w-24 accent-cyan-400"
              />
              <span className="text-[#E8F2FF]">
                {chOffset + 1}–{Math.min(chOffset + 16, origData?.channels.length ?? 0)}
              </span>
            </div>
          </>
        )}
      </div>

      {/* ── DUAL PANEL ── */}
      <div className="flex-1 overflow-hidden p-4 gap-4 grid grid-cols-2 min-h-0">
        {/* LEFT — ORIGINAL */}
        <EEGPanel
          title="ORIGINAL EEG — WITH ARTIFACTS"
          subtitle="Before Artifact Removal"
          eegData={origData}
          loading={origLoading}
          error={origError}
          strokeColor={ORIG_STROKE}
          viewStart={viewStart}
          viewEnd={viewEnd}
          gain={gain}
          chOffset={chOffset}
          onViewChange={synced ? handleViewChange : handleViewChange}
          synced={synced}
          showArtifactBadge={true}
        />

        {/* RIGHT — CLEANED */}
        <EEGPanel
          title="CLEANED EEG — AFTER ARTIFACT REMOVAL"
          subtitle="Reconstructed EEG"
          eegData={cleanData}
          loading={cleanLoading}
          error={cleanError}
          strokeColor={CLEAN_STROKE}
          viewStart={viewStart}
          viewEnd={viewEnd}
          gain={gain}
          chOffset={chOffset}
          onViewChange={synced ? handleViewChange : handleViewChange}
          synced={synced}
          showArtifactBadge={false}
        />
      </div>

      {/* ── FOOTER NOTE ── */}
      <div className="shrink-0 px-5 py-1.5 border-t border-[#123447] text-center">
        <p className="text-[9px] font-mono text-[#4A6180]">
          ⓘ Signals loaded from the selected recording via api_helper.py — actual preprocessed and reconstructed FIF data.
        </p>
      </div>
    </div>
  );
};
