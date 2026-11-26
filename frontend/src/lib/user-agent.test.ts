import { describe, expect, it } from 'vitest';
import { describeUserAgent } from '@/lib/user-agent';

describe('describeUserAgent', () => {
  it('describe Chrome en Windows de escritorio', () => {
    const ua =
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';
    expect(describeUserAgent(ua)).toBe('Chrome · Windows · Escritorio');
  });

  it('describe Edge en Android móvil', () => {
    const ua =
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36 Edg/120.0';
    expect(describeUserAgent(ua)).toBe('Edge · Android · Móvil');
  });

  it('describe Safari en iPad como tablet', () => {
    const ua =
      'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15';
    expect(describeUserAgent(ua)).toBe('Safari · iOS · Tablet');
  });

  it('maneja valores ausentes', () => {
    expect(describeUserAgent(null)).toBe('Dispositivo desconocido');
    expect(describeUserAgent('')).toBe('Dispositivo desconocido');
  });
});
