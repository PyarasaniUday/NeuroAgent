import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useNeuro } from '../context/NeuroContext';
import { BeforeAfterCharts } from '../components/charts/BeforeAfterCharts';
import { FrequencyBandCards } from '../components/reconstruction/FrequencyBandCards';
import { ChannelActivityMap } from '../components/reconstruction/ChannelActivityMap';
import { FrequencyDistribution } from '../components/reconstruction/FrequencyDistribution';
import { BandPowerComparison } from '../components/reconstruction/BandPowerComparison';
import { fetchFrequencyIntelligence } from '../api/reconstructionApi';
import { FrequencyBandId, FrequencyIntelligenceData } from '../types';
import {
  RefreshCw,
  Play,
  CheckCircle2,
  Trash2,
  Activity,
  AlertCircle,
  Loader2,
  Layers,
  Radio,
} from 'lucide-react';

export const Reconstruction: React.FC = () => {
  const {
    components,
    runPipelineStage,
    isProcessing,
    subject,
    recording,
    selectedChannel,
    setSelectedChannel,
    session,
  } = useNeuro();

  const [freqData, setFreqData] = useState<FrequencyIntelligenceData | null>(null);
  const [freqLoading, setFreqLoading] = useState<boolean>(true);
  const [freqError, setFreqError] = useState<string | null>(null);

  const [selectedBand, setSelectedBand] = useState<FrequencyBandId>('alpha');
  const [psdMode, setPsdMode] = useState<'raw' | 'cleaned'>('cleaned');
  const [scope, setScope] = useState<'recording' | 'channel'>('recording');

  const cacheRef = useRef<Map<string, FrequencyIntelligenceData>>(new Map());

  const removedComponents = components.filter(c => c.decision === 'REMOVE');

  const loadFrequencyData = useCallback(
    async (forceRefresh = false) => {
      const cacheKey = `${subject}_${recording}_${selectedChannel}`;
      if (!forceRefresh && cacheRef.current.has(cacheKey)) {
        const cached = cacheRef.current.get(cacheKey)!;
        setFreqData(cached);
        setFreqError(null);
        setFreqLoading(false);
        return;
      }

      setFreqLoading(true);
      setFreqError(null);
      const res = await fetchFrequencyIntelligence(subject, recording, selectedChannel);

      if (res && res.available) {
        cacheRef.current.set(cacheKey, res);
        setFreqData(res);
        if (!res.has_reconstructed) {
          setPsdMode('raw');
        }
        setFreqError(null);
      } else {
        setFreqData(null);
        setFreqError(res?.error || `Unable to compute Welch frequency intelligence for ${subject}${recording}.`);
      }
      setFreqLoading(false);
    },
    [subject, recording, selectedChannel]
  );

  useEffect(() => {
    loadFrequencyData(false);
  }, [loadFrequencyData]);

  const handleReconstruct = async () => {
    await runPipelineStage('EEG SIGNAL RECONSTRUCTION (Zeroing artifact mixing vectors)');
    cacheRef.current.clear();
    await loadFrequencyData(true);
  };

  // Resolve active metrics consistently for Recording Mean vs Selected Channel
  const activeBeforeMetrics = useMemo(() => {
    if (!freqData) return null;
    return scope === 'channel' ? freqData.channel_summary?.before : freqData.recording_summary?.before;
  }, [freqData, scope]);

  const activeAfterMetrics = useMemo(() => {
    if (!freqData) return null;
    return scope === 'channel' ? freqData.channel_summary?.after : freqData.recording_summary?.after;
  }, [freqData, scope]);

  const hasReconstructed = freqData?.has_reconstructed ?? true;
  const effectiveSignalState: 'before' | 'after' =
    psdMode === 'cleaned' && hasReconstructed ? 'after' : 'before';

  const cardActiveMetrics =
    effectiveSignalState === 'after' ? activeAfterMetrics : activeBeforeMetrics;

  const activeScopeLabel =
    scope === 'channel'
      ? `Channel ${freqData?.channel_summary?.channel || selectedChannel}`
      : `Recording Mean (${freqData?.valid_channels || session?.channels || 64} Ch)`;

  const activeSignalLabel =
    effectiveSignalState === 'after' ? 'After Cleaning' : 'Before Cleaning';

  const psdRawArr = useMemo(() => {
    if (!freqData?.psd_spectrum) return [];
    return scope === 'channel'
      ? freqData.psd_spectrum.channel_raw
      : freqData.psd_spectrum.mean_raw;
  }, [freqData, scope]);

  const psdCleanArr = useMemo(() => {
    if (!freqData?.psd_spectrum) return [];
    return scope === 'channel'
      ? freqData.psd_spectrum.channel_clean
      : freqData.psd_spectrum.mean_clean;
  }, [freqData, scope]);

  return (
    <div className="flex-1 overflow-y-auto p-4 lg:p-5 space-y-4 select-none">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-cyan-500/20 pb-3.5">
        <div>
          <h1 className="text-xl font-bold font-mono tracking-wide text-white flex items-center gap-2.5">
            <RefreshCw className="w-5 h-5 text-cyan-400" />
            <span>Clean EEG Signal Reconstruction</span>
          </h1>
          <p className="text-xs text-gray-400 mt-1">
            Back-projects clean ICA sources into scalp sensor space:{' '}
            <span className="font-mono text-cyan-300">X_clean = A_kept · S_kept</span>.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-black/40 border border-cyan-500/20 text-[11px] font-mono text-gray-300">
            <Radio className="w-3.5 h-3.5 text-emerald-400" />
            <span>
              {subject}
              {recording} · {freqData?.sfreq || session?.sampling_rate || 160} Hz ·{' '}
              {freqData?.n_channels || session?.channels || 64} Ch
            </span>
          </div>

          <button
            onClick={handleReconstruct}
            disabled={isProcessing}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-60 text-black font-mono font-bold text-xs shadow-glow-cyan transition-all cursor-pointer"
          >
            {isProcessing ? (
              <RefreshCw className="w-4 h-4 animate-spin" />
            ) : (
              <Play className="w-4 h-4 fill-current" />
            )}
            <span>Reconstruct EEG</span>
          </button>
        </div>
      </div>

      {/* Components Zeroed Out in Reconstruction */}
      <div className="px-4 py-3 rounded-2xl glass-panel border border-cyan-500/20 shadow-panel space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold font-mono uppercase text-red-400 flex items-center gap-2">
            <Trash2 className="w-4 h-4 text-red-400" />
            <span>Components Scheduled for Removal ({removedComponents.length})</span>
          </span>
          <span className="text-[11px] font-mono text-gray-400">
            Spatial mixing weights set to zero
          </span>
        </div>

        <div className="flex flex-wrap gap-2">
          {removedComponents.map(c => (
            <div
              key={c.component}
              className="px-2.5 py-1 rounded-xl bg-red-950/40 border border-red-500/40 text-red-300 font-mono text-xs flex items-center gap-2"
            >
              <span className="font-bold">{c.component}</span>
              <span className="text-[10px] text-gray-400">({c.iclabel_label})</span>
              <span className="w-1.5 h-1.5 rounded-full bg-red-400" />
            </div>
          ))}

          {removedComponents.length === 0 && (
            <div className="text-xs text-gray-400 font-mono italic">
              No components marked for removal. All {session?.ica_components || 63} components currently retained.
            </div>
          )}
        </div>
      </div>

      {/* ROW 1: Existing Before Cleaning | After Cleaning | Power Spectral Density */}
      <div className="space-y-2">
        <h2 className="text-xs font-bold font-mono text-cyan-300 uppercase tracking-wider">
          Electrophysiological Before & After Cleaning Comparison
        </h2>
        <BeforeAfterCharts />
      </div>

      {/* ROW 2: EEG FREQUENCY INTELLIGENCE */}
      <section className="space-y-3 pt-1">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-cyan-500/20 pb-2.5">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-xl bg-cyan-500/15 border border-cyan-400/35 flex items-center justify-center shadow-glow-cyan-sm">
              <Activity className="w-4 h-4 text-cyan-300" />
            </div>
            <div>
              <h2 className="text-sm font-bold font-mono tracking-widest text-white uppercase">
                EEG FREQUENCY INTELLIGENCE
              </h2>
              <p className="text-[11px] font-mono text-gray-400">
                Welch PSD spectral decomposition ({freqData?.analyzed_range?.[0] ?? 0.5}–
                {freqData?.analyzed_range?.[1] ?? 45} Hz · Δf ={' '}
                {freqData?.freq_resolution ? `${freqData.freq_resolution} Hz` : '0.25 Hz'} ·{' '}
                {activeScopeLabel})
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {freqLoading && (
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-cyan-950/50 border border-cyan-500/30 text-[11px] font-mono text-cyan-300">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Computing Welch PSD...</span>
              </div>
            )}

            {/* Scope Toggle: Recording Mean vs Selected Channel */}
            <div className="flex items-center rounded-xl bg-black/50 p-0.5 border border-cyan-500/25 text-[11px] font-mono">
              <button
                type="button"
                onClick={() => setScope('recording')}
                className={`px-2.5 py-1 rounded-lg flex items-center gap-1.5 transition-all cursor-pointer ${
                  scope === 'recording'
                    ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/40 font-semibold'
                    : 'text-gray-400 hover:text-white border border-transparent'
                }`}
              >
                <Layers className="w-3 h-3" />
                <span>All Channels</span>
              </button>
              <button
                type="button"
                onClick={() => setScope('channel')}
                className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                  scope === 'channel'
                    ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/40 font-semibold'
                    : 'text-gray-400 hover:text-white border border-transparent'
                }`}
              >
                Channel: {selectedChannel}
              </button>
            </div>
          </div>
        </div>

        {/* Graceful API Error Banner */}
        {freqError && (
          <div className="p-3.5 rounded-2xl bg-red-950/30 border border-red-500/40 flex items-center justify-between gap-3 text-xs font-mono text-red-200">
            <div className="flex items-center gap-2.5">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
              <span>{freqError}</span>
            </div>
            <button
              type="button"
              onClick={() => loadFrequencyData(true)}
              className="px-3 py-1 rounded-lg bg-red-500/20 hover:bg-red-500/30 border border-red-400/40 text-red-200 cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {/* 5 Frequency Band Analysis Cards */}
        <FrequencyBandCards
          bandMetrics={cardActiveMetrics}
          beforeMetrics={activeBeforeMetrics}
          selectedBand={selectedBand}
          onSelectBand={setSelectedBand}
          signalLabel={activeSignalLabel}
          isLoading={freqLoading}
        />

        {/* ROW 3: Channel-wise Brain Activity | Frequency Distribution | Band Power Comparison */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 pt-1">
          <div className="xl:col-span-4">
            <ChannelActivityMap
              channels={freqData?.channels || []}
              selectedChannel={selectedChannel}
              onSelectChannel={setSelectedChannel}
              selectedBand={selectedBand}
              onSelectBand={setSelectedBand}
              signalMode={effectiveSignalState}
              isLoading={freqLoading}
            />
          </div>

          <div className="xl:col-span-4">
            <FrequencyDistribution
              freqs={freqData?.psd_spectrum?.freqs || []}
              rawPsd={psdRawArr}
              cleanPsd={psdCleanArr}
              psdFmax={freqData?.psd_fmax || 50}
              signalLabel={activeScopeLabel}
              mode={psdMode}
              onModeChange={setPsdMode}
              hasReconstructed={hasReconstructed}
              isLoading={freqLoading}
            />
          </div>

          <div className="xl:col-span-4">
            <BandPowerComparison
              beforeMetrics={activeBeforeMetrics}
              afterMetrics={activeAfterMetrics}
              signalLabel={activeScopeLabel}
              hasReconstructed={hasReconstructed}
              isLoading={freqLoading}
            />
          </div>
        </div>
      </section>

      {/* ROW 4: Output FIF Artifact Confirmation */}
      <div className="p-4 rounded-2xl glass-panel border border-emerald-500/30 shadow-panel flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
          <div className="text-xs font-mono">
            <div className="font-bold text-white">Reconstructed Raw FIF Artifact Ready</div>
            <div className="text-gray-400 text-[11px]">
              Saved as:{' '}
              <code className="text-cyan-300">
                backend/data/processed/{subject}/{subject}
                {recording}_reconstructed_raw.fif
              </code>
            </div>
          </div>
        </div>

        <div className="text-xs font-mono text-emerald-400 font-bold">
          Status: {hasReconstructed ? 'Synchronized' : 'Preprocessed Only'}
        </div>
      </div>
    </div>
  );
};
