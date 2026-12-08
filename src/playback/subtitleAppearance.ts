import type { CSSProperties } from 'react';
import type { Preferences } from '../preferences';
import './subtitle-appearance.css';

export const subtitleFonts = [
  { value: 'sans', label: 'Sans serif', family: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif' },
  { value: 'serif', label: 'Serif', family: 'Georgia, "Times New Roman", serif' },
  { value: 'mono', label: 'Monospace', family: '"Cascadia Code", Consolas, monospace' },
];
export const subtitleOutlines = [
  { value: 'none', label: 'None', shadow: 'none' },
  { value: 'soft', label: 'Soft shadow', shadow: '0 2px 3px #000, 1px 0 2px #000, -1px 0 2px #000' },
  { value: 'strong', label: 'Strong outline', shadow: '-1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000, 0 2px 3px #000' },
];
export const subtitleWeights = [{ value: 400, label: 'Regular' }, { value: 500, label: 'Medium' }, { value: 700, label: 'Bold' }];

export function subtitleTextStyle(preferences: Pick<Preferences, 'subtitleSize' | 'subtitleBackground' | 'subtitleFont' | 'subtitleOutline' | 'subtitleWeight'>): CSSProperties {
  return {
    fontSize: `calc(clamp(18px, var(--subtitle-reference-size, 2.1vw), 32px) * ${preferences.subtitleSize / 100})`,
    fontFamily: (subtitleFonts.find(font => font.value === preferences.subtitleFont) || subtitleFonts[0]).family,
    fontWeight: preferences.subtitleWeight,
    color: '#ffffff',
    textShadow: (subtitleOutlines.find(outline => outline.value === preferences.subtitleOutline) || subtitleOutlines[1]).shadow,
    backgroundColor: `rgba(0,0,0,${preferences.subtitleBackground / 100})`,
  };
}
