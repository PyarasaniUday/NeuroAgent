/**
 * totalRecordApi.ts — NeuroAgent Total Record Data Access
 * ========================================================
 * Fetches multichannel preprocessed and reconstructed EEG samples
 * from the existing /api/multichannel endpoint (added to server.js).
 */

const BASE = '/api';

export interface MultichannelEEGData {
  file_type: string;
  sfreq: number;
  n_channels: number;
  n_samples: number;
  duration: number;
  times: number[];
  channels: string[];
  data: number[][];
  unit: string;
  available: boolean;
  error?: string;
}

export async function fetchMultichannelEEG(
  fileType: 'preprocessed' | 'reconstructed',
  subject: string,
  recording: string,
  samples = 600
): Promise<MultichannelEEGData | null> {
  try {
    const channelIndices = Array.from({ length: 64 }, (_, i) => i).join(',');
    const url =
      `${BASE}/multichannel?file=${fileType}&subject=${encodeURIComponent(subject)}` +
      `&recording=${encodeURIComponent(recording)}&samples=${samples}&channels=${channelIndices}`;

    const res = await fetch(url);
    if (!res.ok) return null;

    const data = await res.json();
    if (data.error || !data.available) return null;
    return data as MultichannelEEGData;
  } catch (err) {
    console.warn(`fetchMultichannelEEG(${fileType}) error:`, err);
    return null;
  }
}
