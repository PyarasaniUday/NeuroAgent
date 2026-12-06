"""
api_helper.py — NeuroAgent EEG Data API Helper
===============================================
READ-ONLY adapter. Reads existing processed FIF files
and outputs JSON to stdout for the frontend server.

Does NOT modify any existing backend files or data.

Usage (called by server.js):
  python api_helper.py --file preprocessed --samples 800 --channels 0,1,2,3,4,5,6,7
  python api_helper.py --file ica --component IC9 --samples 800
  python api_helper.py --subject S002 --recording R01 --file preprocessed
"""

import sys
import json
import argparse
import re
import numpy as np
from pathlib import Path

# ── Paths (read-only) ─────────────────────────────────────
BASE_DIR      = Path(__file__).resolve().parent / 'backend'
RAW_DIR       = BASE_DIR / 'data' / 'raw'
PROCESSED_DIR = BASE_DIR / 'data' / 'processed'
METADATA_DIR  = BASE_DIR / 'data' / 'metadata'


def resolve_edf_file(subject='S002', recording='R01'):
    """
    Resolve the original EDF file path for a given subject and recording.
    Searches raw/{subject}/, raw/EEGc/{subject}/, raw/uploads/, raw/,
    dataset_manifest.csv, and finally recursive fallback under data/raw/.
    """
    subj = str(subject or '').strip().upper()
    rec = str(recording or '').strip().upper()
    if not subj or not rec:
        return None

    prefix = f"{subj}{rec}"
    candidates = [
        RAW_DIR / subj / f"{prefix}.edf",
        RAW_DIR / 'EEGc' / subj / f"{prefix}.edf",
        RAW_DIR / 'uploads' / f"{prefix}.edf",
        RAW_DIR / f"{prefix}.edf",
    ]
    for cand in candidates:
        if cand.exists() and cand.is_file():
            return cand

    manifest_fp = METADATA_DIR / 'dataset_manifest.csv'
    if manifest_fp.exists():
        try:
            import csv
            with open(manifest_fp, 'r', encoding='utf-8', newline='') as f:
                for row in csv.DictReader(f):
                    if (
                        str(row.get('subject_id', '')).strip().upper() == subj
                        and str(row.get('recording_id', '')).strip().upper() == rec
                    ):
                        fp = Path(row.get('file_path', ''))
                        if fp.exists() and fp.is_file():
                            return fp
        except Exception:
            pass

    target_lower = f"{prefix}.edf".lower()
    if RAW_DIR.exists():
        for p in RAW_DIR.rglob('*'):
            if p.is_file() and p.name.lower() == target_lower:
                return p

    return None


def resolve_fif_files(subject='S002', recording='R01'):
    """
    Resolve FIF file paths for a given subject and recording.
    Checks data/processed/{subject}/ first, with fallback to legacy flat files.
    """
    prefix = f"{subject}{recording}"
    subj_dir = PROCESSED_DIR / subject
    paths = {}

    for ft, suffix in [
        ('preprocessed', '_preprocessed_raw.fif'),
        ('reconstructed', '_reconstructed_raw.fif'),
        ('ica', '_ica.fif'),
    ]:
        candidate = subj_dir / f"{prefix}{suffix}"
        if not candidate.exists():
            candidate = PROCESSED_DIR / f"{prefix}{suffix}"
        paths[ft] = candidate

    return paths


def _parse_channel_indices(channels_arg, total_channels):
    """Resolve channel indices from 'all' or comma-separated list."""
    if total_channels <= 0:
        return []
    raw_arg = str(channels_arg or '').strip().lower()
    if not raw_arg or raw_arg == 'all':
        return list(range(total_channels))
    parsed = []
    for tok in raw_arg.split(','):
        tok = tok.strip()
        if tok.isdigit():
            idx = int(tok)
            if 0 <= idx < total_channels:
                parsed.append(idx)
    return parsed if parsed else list(range(total_channels))


def extract_original_edf_samples(subject, recording, n_samples, channel_indices_arg):
    """Load and downsample actual EEG waveforms from the original EDF recording."""
    import mne

    edf_fp = resolve_edf_file(subject, recording)
    if not edf_fp or not edf_fp.exists():
        return {
            'file_type': 'original',
            'available': False,
            'error_code': 'EDF_NOT_FOUND',
            'error': f'Original EDF file not found for {subject}{recording}.',
        }

    try:
        raw = mne.io.read_raw_edf(str(edf_fp), preload=True, verbose=False)
    except Exception as exc:
        return {
            'file_type': 'original',
            'available': False,
            'error_code': 'CORRUPTED_EDF',
            'error': f'Corrupted or unreadable EDF file ({edf_fp.name}): {exc}',
        }

    picks = mne.pick_types(raw.info, eeg=True, exclude=[])
    if len(picks) == 0:
        picks = np.arange(len(raw.ch_names))

    if len(picks) == 0 or raw.n_times < 2:
        return {
            'file_type': 'original',
            'available': False,
            'error_code': 'EMPTY_SIGNAL',
            'error': f'Original EDF file {edf_fp.name} contains no valid EEG samples.',
        }

    sfreq = float(raw.info['sfreq'])
    if sfreq <= 0:
        return {
            'file_type': 'original',
            'available': False,
            'error_code': 'INVALID_SFREQ',
            'error': f'Invalid sampling frequency ({sfreq} Hz) in {edf_fp.name}.',
        }

    data = raw.get_data(picks=picks)
    data = np.nan_to_num(data, nan=0.0, posinf=0.0, neginf=0.0)
    times = raw.times
    cleaned_ch_names = [raw.ch_names[i].rstrip('.').upper() for i in picks]

    total = data.shape[1]
    n_samples = max(2, int(n_samples))
    step = max(1, total // n_samples)
    idx = np.arange(0, total, step)[:n_samples]

    ch_idx = _parse_channel_indices(channel_indices_arg, data.shape[0])
    sampled = (data[ch_idx][:, idx] * 1e6).tolist()

    try:
        rel_source = str(edf_fp.relative_to(BASE_DIR.parent)).replace('\\', '/')
    except Exception:
        rel_source = str(edf_fp)

    return {
        'file_type':   'original',
        'source_file': rel_source,
        'sfreq':       sfreq,
        'n_channels':  int(data.shape[0]),
        'n_samples':   int(len(idx)),
        'duration':    float(times[-1]),
        'times':       times[idx].tolist(),
        'channels':    [cleaned_ch_names[i] for i in ch_idx],
        'data':        sampled,
        'unit':        'µV',
        'available':   True,
    }


def extract_raw_samples(file_type, n_samples, channel_indices_arg, fif_files, subject='S002', recording='R01'):
    """Extract downsampled EEG samples from a raw FIF file."""
    import mne

    fp = fif_files.get(file_type)
    if not fp or not fp.exists():
        if file_type == 'reconstructed':
            return {
                'file_type':  file_type,
                'available':  False,
                'error_code': 'RECONSTRUCTION_NOT_FOUND',
                'error':      'Reconstruction not available. Please run EEG reconstruction first.',
                'path':       str(fp),
            }
        return {
            'file_type':  file_type,
            'available':  False,
            'error_code': 'FIF_NOT_FOUND',
            'error':      f'{file_type.capitalize()} EEG file not found for {subject}{recording}.',
            'path':       str(fp),
        }

    try:
        raw = mne.io.read_raw_fif(str(fp), preload=True, verbose=False)
    except Exception as exc:
        return {
            'file_type':  file_type,
            'available':  False,
            'error_code': 'CORRUPTED_FIF',
            'error':      f'Corrupted or unreadable {file_type} FIF file ({fp.name}): {exc}',
        }

    picks = mne.pick_types(raw.info, eeg=True, exclude=[])
    if len(picks) == 0:
        picks = np.arange(len(raw.ch_names))

    if len(picks) == 0 or raw.n_times < 2:
        return {
            'file_type':  file_type,
            'available':  False,
            'error_code': 'EMPTY_SIGNAL',
            'error':      f'Empty EEG signal in {fp.name}.',
        }

    data = raw.get_data(picks=picks)
    data = np.nan_to_num(data, nan=0.0, posinf=0.0, neginf=0.0)
    times = raw.times
    sfreq = float(raw.info['sfreq'])
    ch_names = [raw.ch_names[i].rstrip('.').upper() for i in picks]

    total = data.shape[1]
    n_samples = max(2, int(n_samples))
    step  = max(1, total // n_samples)
    idx   = np.arange(0, total, step)[:n_samples]

    ch_idx = _parse_channel_indices(channel_indices_arg, data.shape[0])

    # Convert V → µV
    sampled = (data[ch_idx][:, idx] * 1e6).tolist()

    try:
        rel_source = str(fp.relative_to(BASE_DIR.parent)).replace('\\', '/')
    except Exception:
        rel_source = str(fp)

    return {
        'file_type':   file_type,
        'source_file': rel_source,
        'sfreq':       sfreq,
        'n_channels':  int(data.shape[0]),
        'n_samples':   int(len(idx)),
        'duration':    float(times[-1]),
        'times':       times[idx].tolist(),
        'channels':    [ch_names[i] for i in ch_idx],
        'data':        sampled,
        'unit':        'µV',
        'available':   True,
    }


def extract_ica_component(component, n_samples, fif_files):
    """Extract a single ICA source time series."""
    import mne

    ica_fp = fif_files['ica']
    raw_fp = fif_files['preprocessed']

    for fp, label in [(ica_fp, 'ICA FIF'), (raw_fp, 'Preprocessed FIF')]:
        if not fp.exists():
            return {'error': f'{label} not found: {fp}'}

    ica = mne.preprocessing.read_ica(str(ica_fp), verbose=False)
    raw = mne.io.read_raw_fif(str(raw_fp), preload=True, verbose=False)
    sources = ica.get_sources(raw)

    comp_idx = int(component.replace('IC', '')) - 1
    src_data = sources.get_data()

    if comp_idx >= src_data.shape[0]:
        return {'error': f'{component} index out of range (max IC{src_data.shape[0]})'}

    ts    = src_data[comp_idx]
    times = sources.times

    step  = max(1, len(ts) // n_samples)
    idx   = np.arange(0, len(ts), step)[:n_samples]

    return {
        'component': component,
        'times':     times[idx].tolist(),
        'amplitude': ts[idx].tolist(),
        'n_samples': int(len(idx)),
        'sfreq':     float(sources.info['sfreq']),
        'duration':  float(times[-1]),
        'unit':      'AU',
        'available': True,
    }


def extract_topomap(component, fif_files):
    """Extract spatial topography weights and electrode coordinates for an ICA component."""
    import mne
    ica_fp = fif_files.get('ica')
    raw_fp = fif_files.get('preprocessed')
    for fp, label in [(ica_fp, 'ICA FIF'), (raw_fp, 'Preprocessed FIF')]:
        if not fp or not fp.exists():
            return {'error': f'{label} not found: {fp}', 'available': False}

    ica = mne.preprocessing.read_ica(str(ica_fp), verbose=False)
    raw = mne.io.read_raw_fif(str(raw_fp), preload=False, verbose=False)

    montage = raw.get_montage()
    ch_pos = montage.get_positions()['ch_pos'] if montage else {}

    comp_idx = int(component.replace('IC', '')) - 1
    components = ica.get_components()

    if comp_idx >= components.shape[1]:
        return {'error': f'{component} out of range', 'available': False}

    weights = components[:, comp_idx]
    max_abs = float(np.max(np.abs(weights))) or 1.0
    norm_weights = (weights / max_abs * 100.0).tolist()

    coords = []
    for i, ch in enumerate(raw.ch_names):
        pos = ch_pos.get(ch, [0.0, 0.0, 0.0])
        coords.append({
            'channel': ch,
            'index': i + 1,
            'weight': round(float(norm_weights[i]), 2),
            'raw_weight': round(float(weights[i]), 5),
            'x': round(float(pos[0]) * 10.0, 4),
            'y': round(float(pos[1]) * 10.0, 4),
            'z': round(float(pos[2]) * 10.0, 4),
        })

    return {
        'component': component,
        'available': True,
        'channels': coords,
        'min_weight': round(float(np.min(norm_weights)), 2),
        'max_weight': round(float(np.max(norm_weights)), 2),
    }


def extract_channel_comparison(channel_name_or_idx, n_samples, fif_files):
    """Extract before and after cleaning signal + real PSD comparison for a channel."""
    import mne
    import scipy.signal

    raw_fp = fif_files.get('preprocessed')
    recon_fp = fif_files.get('reconstructed')

    for fp, label in [(raw_fp, 'Preprocessed FIF'), (recon_fp, 'Reconstructed FIF')]:
        if not fp or not fp.exists():
            return {'error': f'{label} not found: {fp}', 'available': False}

    raw = mne.io.read_raw_fif(str(raw_fp), preload=True, verbose=False)
    recon = mne.io.read_raw_fif(str(recon_fp), preload=True, verbose=False)

    ch_name = str(channel_name_or_idx).upper()
    if ch_name.isdigit():
        idx = int(ch_name)
        ch_name = raw.ch_names[idx] if idx < len(raw.ch_names) else 'F7'
    elif ch_name not in raw.ch_names:
        ch_name = 'F7' if 'F7' in raw.ch_names else raw.ch_names[0]

    ch_idx = raw.ch_names.index(ch_name)

    raw_sig = raw.get_data()[ch_idx] * 1e6
    clean_sig = recon.get_data()[ch_idx] * 1e6
    times = raw.times
    sfreq = float(raw.info['sfreq'])

    total = len(times)
    step = max(1, total // n_samples)
    idx = np.arange(0, total, step)[:n_samples]

    nperseg = min(len(raw_sig), int(sfreq * 2))
    f_raw, p_raw = scipy.signal.welch(raw_sig, fs=sfreq, nperseg=nperseg)
    f_clean, p_clean = scipy.signal.welch(clean_sig, fs=sfreq, nperseg=nperseg)

    freq_mask = (f_raw >= 0.5) & (f_raw <= 50.0)
    freqs = f_raw[freq_mask].tolist()
    psd_raw = p_raw[freq_mask].tolist()
    psd_clean = p_clean[freq_mask].tolist()

    raw_var = float(np.var(raw_sig))
    clean_var = float(np.var(clean_sig))
    reduction_pct = max(0.0, round((1.0 - (clean_var / (raw_var or 1.0))) * 100.0, 1))

    return {
        'channel': ch_name,
        'channel_index': ch_idx,
        'sfreq': sfreq,
        'duration': float(times[-1]),
        'times': times[idx].tolist(),
        'before_eeg': raw_sig[idx].tolist(),
        'after_eeg': clean_sig[idx].tolist(),
        'unit': 'µV',
        'raw_std': round(float(np.std(raw_sig)), 2),
        'clean_std': round(float(np.std(clean_sig)), 2),
        'reduction_pct': reduction_pct,
        'psd_freqs': freqs,
        'psd_raw': psd_raw,
        'psd_clean': psd_clean,
        'available': True,
    }


def extract_channel_list(fif_files):
    """Extract all 64 channels with montage positions and artifact classification status."""
    import mne
    raw_fp = fif_files.get('preprocessed')
    if not raw_fp or not raw_fp.exists():
        return {'error': 'Preprocessed FIF not found', 'available': False}

    raw = mne.io.read_raw_fif(str(raw_fp), preload=False, verbose=False)
    montage = raw.get_montage()
    ch_pos = montage.get_positions()['ch_pos'] if montage else {}

    channels = []
    # Identify channels that commonly pick up ocular/frontal or temporal artifacts
    artifact_channels = {'FP1', 'FPZ', 'FP2', 'AF7', 'AF3', 'AFZ', 'AF4', 'AF8', 'F7', 'F8', 'T7', 'T8'}
    review_channels = {'FT7', 'FT8', 'TP7', 'TP8', 'F5', 'F6'}

    for i, ch in enumerate(raw.ch_names):
        pos = ch_pos.get(ch, [0.0, 0.0, 0.0])
        status = 'artifact' if ch in artifact_channels else ('review' if ch in review_channels else 'clean')
        channels.append({
            'index': i + 1,
            'name': ch,
            'status': status,
            'x': round(float(pos[0]) * 10.0, 4),
            'y': round(float(pos[1]) * 10.0, 4),
            'z': round(float(pos[2]) * 10.0, 4),
        })

    return {
        'total': len(channels),
        'channels': channels,
        'available': True,
    }


def extract_session_info(subject, recording, fif_files):
    """Extract real metadata (sampling rate, duration, channels, ICA component count) from processed or raw EDF files."""
    import mne
    import pandas as pd
    prefix = f"{subject}{recording}"
    prep_fp = fif_files.get('preprocessed')
    recon_fp = fif_files.get('reconstructed')
    edf_fp = resolve_edf_file(subject, recording)

    sfreq = 160.0
    duration = 60.99
    channels = 64
    ica_components = 63

    if prep_fp and prep_fp.exists():
        try:
            raw = mne.io.read_raw_fif(str(prep_fp), preload=False, verbose=False)
            sfreq = float(raw.info['sfreq'])
            duration = round(float(raw.times[-1]), 2)
            channels = len(raw.ch_names)
        except Exception:
            pass
    elif edf_fp and edf_fp.exists():
        try:
            raw = mne.io.read_raw_edf(str(edf_fp), preload=False, verbose=False)
            sfreq = float(raw.info['sfreq'])
            duration = round(float(raw.times[-1]), 2)
            channels = len(raw.ch_names)
            ica_components = 0
        except Exception:
            pass

    csv_candidates = [
        PROCESSED_DIR / subject / f"{prefix}_neuroagent.csv",
        PROCESSED_DIR / f"{prefix}_neuroagent.csv",
        PROCESSED_DIR / subject / f"{prefix}_iclabel.csv",
        PROCESSED_DIR / f"{prefix}_iclabel.csv",
    ]
    for c in csv_candidates:
        if c.exists():
            try:
                df = pd.read_csv(c)
                ica_components = len(df)
                break
            except Exception:
                pass

    return {
        'session_id': prefix,
        'subject': subject,
        'recording': edf_fp.name if edf_fp else f"{prefix}.edf",
        'channels': channels,
        'sampling_rate': sfreq,
        'duration': duration,
        'ica_components': ica_components,
        'has_edf': bool(edf_fp and edf_fp.exists()),
        'has_preprocessed': bool(prep_fp and prep_fp.exists()),
        'has_reconstructed': bool(recon_fp and recon_fp.exists()),
        'available': True,
    }


BAND_DEFINITIONS = [
    {'id': 'delta', 'name': 'DELTA', 'fmin': 0.5, 'fmax': 4.0},
    {'id': 'theta', 'name': 'THETA', 'fmin': 4.0, 'fmax': 8.0},
    {'id': 'alpha', 'name': 'ALPHA', 'fmin': 8.0, 'fmax': 13.0},
    {'id': 'beta',  'name': 'BETA',  'fmin': 13.0, 'fmax': 30.0},
    {'id': 'gamma', 'name': 'GAMMA', 'fmin': 30.0, 'fmax': 45.0},
]


def _sanitize_signal_matrix(data_uv, ch_names, bad_set):
    """Sanitize NaN/Inf values safely and track valid vs bad channels."""
    n_ch, n_t = data_uv.shape
    cleaned = np.zeros_like(data_uv, dtype=np.float64)
    valid_mask = np.ones(n_ch, dtype=bool)
    nan_channels = []

    for i in range(n_ch):
        sig = data_uv[i]
        finite = np.isfinite(sig)
        if not np.all(finite):
            nan_channels.append(ch_names[i])
            finite_count = int(np.sum(finite))
            if finite_count < max(16, n_t // 2):
                valid_mask[i] = False
                continue
            idx = np.arange(n_t)
            sig = np.interp(idx, idx[finite], sig[finite])
        if np.std(sig) == 0.0:
            valid_mask[i] = False
        if ch_names[i] in bad_set:
            valid_mask[i] = False
        cleaned[i] = sig

    return cleaned, valid_mask, nan_channels


def _integrate_band(freqs, psd_1d, lo, hi):
    """Integrate PSD over [lo, hi] using linear interpolation at band edges."""
    if hi <= lo or len(freqs) < 2:
        return 0.0
    lo_c = max(float(freqs[0]), float(lo))
    hi_c = min(float(freqs[-1]), float(hi))
    if hi_c <= lo_c:
        return 0.0

    mask = (freqs > lo_c) & (freqs < hi_c)
    f_pts = np.concatenate(([lo_c], freqs[mask], [hi_c]))
    p_lo = float(np.interp(lo_c, freqs, psd_1d))
    p_hi = float(np.interp(hi_c, freqs, psd_1d))
    p_pts = np.concatenate(([p_lo], psd_1d[mask], [p_hi]))
    return float(max(0.0, np.trapezoid(p_pts, f_pts)))


def _compute_band_metrics(freqs, psd_1d, nyquist, include_distribution=False):
    """Compute absolute power, relative power (%), and dominant frequency per band."""
    analysis_fmin = 0.5
    analysis_fmax = min(45.0, nyquist)
    total_power = _integrate_band(freqs, psd_1d, analysis_fmin, analysis_fmax)

    bands_out = {}
    for band in BAND_DEFINITIONS:
        bid = band['id']
        lo = band['fmin']
        hi = band['fmax']
        if lo >= nyquist:
            bands_out[bid] = {
                'abs_power': 0.0,
                'rel_power': 0.0,
                'dominant_freq': 0.0,
                'valid': False,
                'effective_fmax': round(lo, 2),
                **({'distribution': []} if include_distribution else {}),
            }
            continue

        eff_hi = min(hi, nyquist)
        abs_pow = _integrate_band(freqs, psd_1d, lo, eff_hi)
        rel_pow = (abs_pow / total_power * 100.0) if total_power > 0.0 else 0.0

        bmask = (freqs >= lo) & (freqs <= eff_hi)
        if np.any(bmask):
            bf = freqs[bmask]
            bp = psd_1d[bmask]
            dom_freq = float(bf[int(np.argmax(bp))])
        else:
            nearest = int(np.argmin(np.abs(freqs - (lo + eff_hi) / 2.0)))
            bf = freqs[nearest:nearest + 1]
            bp = psd_1d[nearest:nearest + 1]
            dom_freq = float(bf[0])

        entry = {
            'abs_power': round(abs_pow, 4),
            'rel_power': round(rel_pow, 2),
            'dominant_freq': round(dom_freq, 2),
            'valid': True,
            'effective_fmax': round(eff_hi, 2),
        }
        if include_distribution:
            f_edge_mask = (freqs > lo) & (freqs < eff_hi)
            f_dist = np.concatenate(([lo], freqs[f_edge_mask], [eff_hi]))
            p_dist = np.concatenate((
                [float(np.interp(lo, freqs, psd_1d))],
                psd_1d[f_edge_mask],
                [float(np.interp(eff_hi, freqs, psd_1d))],
            ))
            entry['distribution'] = [
                {'freq': round(float(fv), 3), 'power': round(float(pv), 5)}
                for fv, pv in zip(f_dist, p_dist)
            ]
        bands_out[bid] = entry

    return {
        'total_power': round(total_power, 4),
        'bands': bands_out,
    }


def extract_frequency_intelligence(subject, recording, fif_files, target_channel='F7'):
    """Compute Welch PSD frequency intelligence across all channels (Before vs After)."""
    import mne
    import scipy.signal

    raw_fp = fif_files.get('preprocessed')
    recon_fp = fif_files.get('reconstructed')

    if not raw_fp or not raw_fp.exists():
        if recon_fp and recon_fp.exists():
            raw_fp = recon_fp
        else:
            return {
                'available': False,
                'error': f'Preprocessed FIF not found for {subject}{recording}',
            }

    raw = mne.io.read_raw_fif(str(raw_fp), preload=True, verbose=False)
    has_reconstructed = bool(recon_fp and recon_fp.exists() and recon_fp != raw_fp)
    recon = mne.io.read_raw_fif(str(recon_fp), preload=True, verbose=False) if has_reconstructed else raw

    sfreq = float(raw.info['sfreq'])
    if sfreq <= 0 or raw.n_times < 16:
        return {
            'available': False,
            'error': f'Insufficient signal length ({raw.n_times} samples at {sfreq} Hz) for Welch PSD.',
        }

    nyquist = sfreq / 2.0
    eeg_picks = mne.pick_types(raw.info, eeg=True, exclude=[])
    if len(eeg_picks) == 0:
        eeg_picks = np.arange(len(raw.ch_names))

    ch_names = [raw.ch_names[i] for i in eeg_picks]
    bad_set = set(raw.info.get('bads', [])) | set(recon.info.get('bads', []))

    raw_data_uv = raw.get_data(picks=eeg_picks) * 1e6
    # Align reconstructed channels safely by name
    recon_map = {name: idx for idx, name in enumerate(recon.ch_names)}
    recon_full = recon.get_data() * 1e6
    clean_data_uv = np.zeros_like(raw_data_uv, dtype=np.float64)
    for row_i, name in enumerate(ch_names):
        if name in recon_map:
            clean_data_uv[row_i] = recon_full[recon_map[name]][:raw_data_uv.shape[1]]
        else:
            clean_data_uv[row_i] = raw_data_uv[row_i]

    raw_clean_mat, raw_valid, raw_nan_chs = _sanitize_signal_matrix(raw_data_uv, ch_names, bad_set)
    recon_clean_mat, recon_valid, recon_nan_chs = _sanitize_signal_matrix(clean_data_uv, ch_names, bad_set)
    valid_mask = raw_valid & recon_valid
    if not np.any(valid_mask):
        valid_mask = np.ones(len(ch_names), dtype=bool)

    n_times = raw_clean_mat.shape[1]
    nperseg = min(n_times, max(32, int(round(sfreq * 4))))
    noverlap = nperseg // 2

    freqs, psd_raw_all = scipy.signal.welch(
        raw_clean_mat, fs=sfreq, window='hann', nperseg=nperseg, noverlap=noverlap, axis=1
    )
    _, psd_clean_all = scipy.signal.welch(
        recon_clean_mat, fs=sfreq, window='hann', nperseg=nperseg, noverlap=noverlap, axis=1
    )

    psd_raw_all = np.nan_to_num(psd_raw_all, nan=0.0, posinf=0.0, neginf=0.0)
    psd_clean_all = np.nan_to_num(psd_clean_all, nan=0.0, posinf=0.0, neginf=0.0)

    mean_psd_raw = np.mean(psd_raw_all[valid_mask], axis=0)
    mean_psd_clean = np.mean(psd_clean_all[valid_mask], axis=0)

    montage = raw.get_montage()
    ch_pos = montage.get_positions()['ch_pos'] if montage else {}
    artifact_channels = {'FP1', 'FPZ', 'FP2', 'AF7', 'AF3', 'AFZ', 'AF4', 'AF8', 'F7', 'F8', 'T7', 'T8'}
    review_channels = {'FT7', 'FT8', 'TP7', 'TP8', 'F5', 'F6'}

    # Resolve selected channel
    req_ch = str(target_channel or 'F7').strip().upper()
    ch_upper_list = [c.upper() for c in ch_names]
    if req_ch in ch_upper_list:
        sel_idx = ch_upper_list.index(req_ch)
    elif 'F7' in ch_upper_list:
        sel_idx = ch_upper_list.index('F7')
    else:
        sel_idx = 0
    sel_ch_name = ch_names[sel_idx]

    channels_out = []
    for i, ch in enumerate(ch_names):
        pos = ch_pos.get(ch, [0.0, 0.0, 0.0])
        ch_u = ch.upper()
        status = 'artifact' if ch_u in artifact_channels else ('review' if ch_u in review_channels else 'clean')
        is_bad = not bool(valid_mask[i])
        channels_out.append({
            'index': i + 1,
            'name': ch,
            'status': status,
            'is_bad': is_bad,
            'x': round(float(pos[0]) * 10.0, 4),
            'y': round(float(pos[1]) * 10.0, 4),
            'z': round(float(pos[2]) * 10.0, 4),
            'before': _compute_band_metrics(freqs, psd_raw_all[i], nyquist, include_distribution=False),
            'after': _compute_band_metrics(freqs, psd_clean_all[i], nyquist, include_distribution=False),
        })

    psd_fmax = min(50.0, nyquist)
    psd_mask = (freqs >= 0.0) & (freqs <= psd_fmax)

    return {
        'available': True,
        'is_simulated': False,
        'subject': subject,
        'recording': recording,
        'sfreq': sfreq,
        'nyquist': round(nyquist, 2),
        'duration': round(float(raw.times[-1]), 2),
        'n_channels': len(ch_names),
        'valid_channels': int(np.sum(valid_mask)),
        'bad_channels': sorted(list(bad_set)),
        'nan_channels': sorted(list(set(raw_nan_chs + recon_nan_chs))),
        'has_reconstructed': has_reconstructed,
        'nperseg': int(nperseg),
        'freq_resolution': round(float(freqs[1] - freqs[0]) if len(freqs) > 1 else 0.0, 4),
        'analyzed_range': [0.5, round(min(45.0, nyquist), 2)],
        'psd_fmax': round(psd_fmax, 2),
        'bands': [
            {
                **b,
                'effective_fmax': round(min(b['fmax'], nyquist), 2),
                'valid': b['fmin'] < nyquist,
            }
            for b in BAND_DEFINITIONS
        ],
        'recording_summary': {
            'before': _compute_band_metrics(freqs, mean_psd_raw, nyquist, include_distribution=True),
            'after': _compute_band_metrics(freqs, mean_psd_clean, nyquist, include_distribution=True),
        },
        'channel_summary': {
            'channel': sel_ch_name,
            'before': _compute_band_metrics(freqs, psd_raw_all[sel_idx], nyquist, include_distribution=True),
            'after': _compute_band_metrics(freqs, psd_clean_all[sel_idx], nyquist, include_distribution=True),
        },
        'psd_spectrum': {
            'freqs': [round(float(v), 3) for v in freqs[psd_mask]],
            'mean_raw': [round(float(v), 5) for v in mean_psd_raw[psd_mask]],
            'mean_clean': [round(float(v), 5) for v in mean_psd_clean[psd_mask]],
            'channel_raw': [round(float(v), 5) for v in psd_raw_all[sel_idx][psd_mask]],
            'channel_clean': [round(float(v), 5) for v in psd_clean_all[sel_idx][psd_mask]],
            'selected_channel': sel_ch_name,
        },
        'channels': channels_out,
    }


def main():
    parser = argparse.ArgumentParser(description='NeuroAgent EEG Data API Helper')
    parser.add_argument('--file',      default='preprocessed',
                        choices=['original', 'edf', 'preprocessed', 'reconstructed', 'ica', 'topomap', 'compare', 'channels', 'session', 'frequency'])
    parser.add_argument('--component', default='IC1')
    parser.add_argument('--channel',   default='F7')
    parser.add_argument('--samples',   type=int, default=800)
    parser.add_argument('--channels',  default='0,1,2,3,4,5,6,7')
    parser.add_argument('--subject',   default='S002')
    parser.add_argument('--recording', default='R01')
    parser.add_argument('--session',   default=None, help='e.g. S002R01')
    args = parser.parse_args()

    subject = args.subject.upper()
    recording = args.recording.upper()
    if args.session:
        m = re.match(r'^(S\d{3})(R\d{2})$', args.session.strip(), re.IGNORECASE)
        if m:
            subject = m.group(1).upper()
            recording = m.group(2).upper()

    fif_files = resolve_fif_files(subject, recording)

    try:
        if args.file == 'ica':
            result = extract_ica_component(args.component, args.samples, fif_files)
        elif args.file == 'topomap':
            result = extract_topomap(args.component, fif_files)
        elif args.file == 'compare':
            result = extract_channel_comparison(args.channel or args.channels, args.samples, fif_files)
        elif args.file == 'channels':
            result = extract_channel_list(fif_files)
        elif args.file == 'session':
            result = extract_session_info(subject, recording, fif_files)
        elif args.file == 'frequency':
            result = extract_frequency_intelligence(subject, recording, fif_files, args.channel or 'F7')
        elif args.file in ('original', 'edf'):
            result = extract_original_edf_samples(subject, recording, args.samples, args.channels)
        else:
            result = extract_raw_samples(args.file, args.samples, args.channels, fif_files, subject, recording)

        print(json.dumps(result))

    except Exception as e:
        print(json.dumps({'error': str(e), 'available': False}))
        sys.exit(1)


if __name__ == '__main__':
    main()

