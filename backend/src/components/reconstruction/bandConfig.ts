import { FrequencyBandId } from '../../types';

export interface BandVisualConfig {
  id: FrequencyBandId;
  name: string;
  shortName: string;
  symbol: string;
  range: string;
  fmin: number;
  fmax: number;
  color: string;
  secondaryColor: string;
  glowRgba: string;
  fillRgba: string;
  borderClass: string;
  activeBorderClass: string;
  textClass: string;
  badgeBgClass: string;
  barGradientClass: string;
  description: string;
}

export const FREQUENCY_BAND_CONFIGS: BandVisualConfig[] = [
  {
    id: 'delta',
    name: 'DELTA',
    shortName: 'Delta',
    symbol: 'δ',
    range: '0.5–4 Hz',
    fmin: 0.5,
    fmax: 4.0,
    color: '#a855f7',
    secondaryColor: '#c084fc',
    glowRgba: 'rgba(168, 85, 247, 0.35)',
    fillRgba: 'rgba(168, 85, 247, 0.14)',
    borderClass: 'border-violet-500/30',
    activeBorderClass: 'border-violet-400 shadow-[0_0_20px_-4px_rgba(168,85,247,0.55)]',
    textClass: 'text-violet-400',
    badgeBgClass: 'bg-violet-500/15 border-violet-500/30 text-violet-300',
    barGradientClass: 'from-violet-600 via-violet-500 to-purple-300',
    description: 'Slow-wave / Ocular band',
  },
  {
    id: 'theta',
    name: 'THETA',
    shortName: 'Theta',
    symbol: 'θ',
    range: '4–8 Hz',
    fmin: 4.0,
    fmax: 8.0,
    color: '#22d3ee',
    secondaryColor: '#67e8f9',
    glowRgba: 'rgba(34, 211, 238, 0.35)',
    fillRgba: 'rgba(34, 211, 238, 0.14)',
    borderClass: 'border-cyan-500/30',
    activeBorderClass: 'border-cyan-400 shadow-[0_0_20px_-4px_rgba(34,211,238,0.55)]',
    textClass: 'text-cyan-400',
    badgeBgClass: 'bg-cyan-500/15 border-cyan-500/30 text-cyan-300',
    barGradientClass: 'from-cyan-600 via-cyan-400 to-sky-300',
    description: 'Drowsiness / Hippocampal',
  },
  {
    id: 'alpha',
    name: 'ALPHA',
    shortName: 'Alpha',
    symbol: 'α',
    range: '8–13 Hz',
    fmin: 8.0,
    fmax: 13.0,
    color: '#10b981',
    secondaryColor: '#34d399',
    glowRgba: 'rgba(16, 185, 129, 0.35)',
    fillRgba: 'rgba(16, 185, 129, 0.14)',
    borderClass: 'border-emerald-500/30',
    activeBorderClass: 'border-emerald-400 shadow-[0_0_20px_-4px_rgba(16,185,129,0.55)]',
    textClass: 'text-emerald-400',
    badgeBgClass: 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300',
    barGradientClass: 'from-emerald-600 via-emerald-400 to-teal-300',
    description: 'Relaxed cortical rhythm',
  },
  {
    id: 'beta',
    name: 'BETA',
    shortName: 'Beta',
    symbol: 'β',
    range: '13–30 Hz',
    fmin: 13.0,
    fmax: 30.0,
    color: '#f59e0b',
    secondaryColor: '#fbbf24',
    glowRgba: 'rgba(245, 158, 11, 0.35)',
    fillRgba: 'rgba(245, 158, 11, 0.14)',
    borderClass: 'border-amber-500/30',
    activeBorderClass: 'border-amber-400 shadow-[0_0_20px_-4px_rgba(245,158,11,0.55)]',
    textClass: 'text-amber-400',
    badgeBgClass: 'bg-amber-500/15 border-amber-500/30 text-amber-300',
    barGradientClass: 'from-amber-600 via-amber-400 to-yellow-300',
    description: 'Active sensorimotor',
  },
  {
    id: 'gamma',
    name: 'GAMMA',
    shortName: 'Gamma',
    symbol: 'γ',
    range: '30–45 Hz',
    fmin: 30.0,
    fmax: 45.0,
    color: '#ec4899',
    secondaryColor: '#f472b6',
    glowRgba: 'rgba(236, 72, 153, 0.35)',
    fillRgba: 'rgba(236, 72, 153, 0.14)',
    borderClass: 'border-pink-500/30',
    activeBorderClass: 'border-pink-400 shadow-[0_0_20px_-4px_rgba(236,72,153,0.55)]',
    textClass: 'text-pink-400',
    badgeBgClass: 'bg-pink-500/15 border-pink-500/30 text-pink-300',
    barGradientClass: 'from-pink-600 via-fuchsia-500 to-pink-300',
    description: 'High-freq cognitive binding',
  },
];

export const BAND_CONFIG_MAP: Record<FrequencyBandId, BandVisualConfig> = FREQUENCY_BAND_CONFIGS.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<FrequencyBandId, BandVisualConfig>
);

export function getBandForFrequency(freq: number): BandVisualConfig | null {
  if (freq >= 0.5 && freq < 4.0) return BAND_CONFIG_MAP.delta;
  if (freq >= 4.0 && freq < 8.0) return BAND_CONFIG_MAP.theta;
  if (freq >= 8.0 && freq < 13.0) return BAND_CONFIG_MAP.alpha;
  if (freq >= 13.0 && freq < 30.0) return BAND_CONFIG_MAP.beta;
  if (freq >= 30.0 && freq <= 45.0) return BAND_CONFIG_MAP.gamma;
  return null;
}
