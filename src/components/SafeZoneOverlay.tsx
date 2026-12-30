import type { CSSProperties } from 'react';
import { theme } from '../theme';
import { useT } from '../i18n/locale';
import type { PlatformPreset } from '../export/platformPresets';

const frame = (inset: string, opacity: number): CSSProperties => ({
  position: 'absolute',
  inset,
  boxSizing: 'border-box',
  border: `0.5px dashed rgba(255,255,255,${opacity})`,
  borderRadius: 2,
});

const centerLine: CSSProperties = {
  position: 'absolute',
  background: 'rgba(255,255,255,0.18)',
};

/** Fraction → CSS percent without float noise (0.18 → "18%", 0.185 → "18.5%"). */
const pct = (fraction: number): string => `${Number((fraction * 100).toFixed(2))}%`;

/** Translucent danger fill from the skin's danger token (no hard-coded hex). */
const dangerFill = `color-mix(in srgb, ${theme.danger} 18%, transparent)`;

/**
 * Editor-only title/action safety guides; never rendered into the export.
 * With a platform preset, also shades where that platform's own UI sits
 * (bottom caption/action band + right button rail) so captions and key
 * visuals stay out of the covered area. Physical left/right on purpose:
 * platform chrome does not mirror with the editor's RTL layout.
 */
export function SafeZoneOverlay({ platform = null }: { platform?: PlatformPreset | null }) {
  const t = useT();
  return (
    <div aria-hidden="true" style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
      <div style={frame('5%', 0.55)} />
      <div style={frame('10%', 0.35)} />
      <div style={{ ...centerLine, left: '50%', top: '46%', width: 1, height: '8%' }} />
      <div style={{ ...centerLine, top: '50%', left: '46%', height: 1, width: '8%' }} />
      {platform && (
        <>
          <div data-safezone-band="bottom" style={{
            position: 'absolute', left: 0, right: 0, bottom: 0,
            height: pct(platform.safeArea.bottom),
            background: dangerFill,
            borderTop: `0.5px dashed ${theme.danger}`,
            boxSizing: 'border-box',
          }} />
          <div data-safezone-band="right" style={{
            position: 'absolute', top: 0, bottom: 0, right: 0, // rtl-audit: physical - the platform's own edge, drawn on the video
            width: pct(platform.safeArea.right),
            background: dangerFill,
            borderLeft: `0.5px dashed ${theme.danger}`, // rtl-audit: physical - faces the platform's own edge
            boxSizing: 'border-box',
          }} />
          <div dir="ltr" style={{
            position: 'absolute', top: 6, left: 6, // rtl-audit: physical - the badge sits in the video's corner
            fontSize: 10, lineHeight: 1, padding: '3px 6px', borderRadius: 4,
            background: 'rgba(0,0,0,0.55)', color: 'rgba(255,255,255,0.92)',
            border: `0.5px solid ${theme.danger}`,
          }}>
            {t(platform.label)}
          </div>
        </>
      )}
    </div>
  );
}
