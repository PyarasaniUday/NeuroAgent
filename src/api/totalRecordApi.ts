/**
 * totalRecordApi.ts — NeuroAgent Total Record Data Access
 * ========================================================
 * Fetches multichannel original EDF, preprocessed, and reconstructed
 * EEG waveforms from /api/multichannel.
 */

const BASE = '/api';

export type MultichannelFileType = 'original' | 'preprocessed' | 'reconstructed';

export interface MultichannelEEGData {
  file_type: string;
  source_file?: string;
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
  error_code?: string;
}

export async function fetchMultichannelEEG(
  fileType: MultichannelFileType,
  subject: string,
  recording: string,
  samples = 600,
  channels = 'all'
): Promise<MultichannelEEGData> {
  try {
    const url =
      `${BASE}/multichannel?file=${encodeURIComponent(fileType)}` +
      `&subject=${encodeURIComponent(subject)}` +
      `&recording=${encodeURIComponent(recording)}` +
      `&samples=${samples}&channels=${encodeURIComponent(channels)}`;

    const res = await fetch(url, { credentials: 'include' });
    const contentType = res.headers.get('content-type') || '';

    if (!contentType.includes('application/json')) {
      return {
        file_type: fileType,
        sfreq: 0,
        n_channels: 0,
        n_samples: 0,
        duration: 0,
        times: [],
        channels: [],
        data: [],
        unit: 'µV',
        available: false,
        error_code: 'INVALID_API_RESPONSE',
        error: `API /api/multichannel returned non-JSON response (HTTP ${res.status}). Ensure backend server is restarted.`,
      };
    }

    const data = await res.json();
    if (!res.ok || !data || data.available === false || data.error) {
      return {
        file_type: fileType,
        sfreq: data?.sfreq ?? 0,
        n_channels: data?.n_channels ?? 0,
        n_samples: data?.n_samples ?? 0,
        duration: data?.duration ?? 0,
        times: [],
        channels: [],
        data: [],
        unit: 'µV',
        available: false,
        error_code: data?.error_code || `HTTP_${res.status}`,
        error:
          data?.error ||
          (fileType === 'reconstructed'
            ? 'Reconstruction not available. Please run EEG reconstruction first.'
            : `Original EEG data is unavailable for ${subject}${recording}.`),
      };
    }

    return data as MultichannelEEGData;
  } catch (err) {
    console.warn(`fetchMultichannelEEG(${fileType}) error:`, err);
    return {
      file_type: fileType,
      sfreq: 0,
      n_channels: 0,
      n_samples: 0,
      duration: 0,
      times: [],
      channels: [],
      data: [],
      unit: 'µV',
      available: false,
      error_code: 'NETWORK_ERROR',
      error:
        err instanceof Error
          ? `Failed to reach EEG API: ${err.message}`
          : 'Network error while loading EEG waveform data.',
    };
  }
}
