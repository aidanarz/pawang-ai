import { describe, expect, it, vi } from 'vitest';
import type { GeoJSONGridFeature } from './types';
import { REPORT_CONDITIONS, featureCenter, submitReport, timeAgo, type LiveReport } from './reportConditions';
import { RISK_COLORS } from '@/utils/areaColors';

describe('report conditions', () => {
  it('use the same colours as the risk tiers, green to red', () => {
    expect(REPORT_CONDITIONS.map((c) => c.color)).toEqual([
      RISK_COLORS.Low,
      RISK_COLORS.Medium,
      RISK_COLORS['Medium-High'],
      RISK_COLORS.High,
    ]);
  });
});

describe('timeAgo', () => {
  const now = Date.parse('2026-11-18T12:00:00Z');
  it('says minutes, then hours', () => {
    expect(timeAgo('2026-11-18T11:59:50Z', now)).toBe('baru saja');
    expect(timeAgo('2026-11-18T11:30:00Z', now)).toBe('30 menit lalu');
    expect(timeAgo('2026-11-18T09:00:00Z', now)).toBe('3 jam lalu');
  });
});

describe('featureCenter', () => {
  it('returns [lat, lng] of the middle of the area', () => {
    const f = {
      geometry: { type: 'Polygon', coordinates: [[[106.8, -6.2], [106.84, -6.2], [106.84, -6.16], [106.8, -6.16]]] },
    } as unknown as GeoJSONGridFeature;
    const [lat, lng] = featureCenter(f);
    expect(lat).toBeCloseTo(-6.18);
    expect(lng).toBeCloseTo(106.82);
  });
});

describe('submitReport', () => {
  const saved: LiveReport = {
    id: 'abc123def456',
    lat: -6.2,
    lon: 106.84,
    condition: 'genangan_rendah',
    comment: 'Air semata kaki',
    area_name: 'Menteng',
    grid_id: 'menteng',
    created_at: '2026-11-29T15:00:00Z',
  };

  it('POSTs to /api/v1/reports and returns the backend report on 201', async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(saved), { status: 201, headers: { 'Content-Type': 'application/json' } }),
    );
    const onSent = vi.fn();

    const result = await submitReport(
      { lat: -6.2, lon: 106.84, condition: 'genangan_rendah', comment: '  Air semata kaki  ' },
      mockFetch as unknown as typeof fetch,
    );
    if (result.ok) onSent(result.report);

    expect(mockFetch).toHaveBeenCalledWith(
      '/api/v1/reports',
      expect.objectContaining({
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lat: -6.2, lon: 106.84, condition: 'genangan_rendah', comment: 'Air semata kaki' }),
      }),
    );
    expect(result).toEqual({ ok: true, report: saved });
    expect(onSent).toHaveBeenCalledWith(saved);
  });

  it('returns the backend detail message and does not call onSent on 503', async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ detail: 'Backend tidak tersedia, laporan belum terkirim.' }), {
        status: 503,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    const onSent = vi.fn();

    const result = await submitReport(
      { lat: -6.2, lon: 106.84, condition: 'banjir', comment: 'Tinggi' },
      mockFetch as unknown as typeof fetch,
    );
    if (result.ok) onSent(result.report);

    expect(result).toEqual({ ok: false, error: 'Backend tidak tersedia, laporan belum terkirim.' });
    expect(onSent).not.toHaveBeenCalled();
  });

  it('returns the backend detail message on 429 rate limit', async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ detail: 'Terlalu banyak laporan, coba lagi sebentar lagi.' }), {
        status: 429,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const result = await submitReport(
      { lat: -6.2, lon: 106.84, condition: 'basah', comment: '' },
      mockFetch as unknown as typeof fetch,
    );

    expect(result).toEqual({ ok: false, error: 'Terlalu banyak laporan, coba lagi sebentar lagi.' });
  });

  it('returns a fallback Indonesian message on network failure', async () => {
    const mockFetch = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));

    const result = await submitReport(
      { lat: -6.2, lon: 106.84, condition: 'aman', comment: '' },
      mockFetch as unknown as typeof fetch,
    );

    expect(result).toEqual({ ok: false, error: 'Laporan tidak bisa dikirim.' });
  });
});
