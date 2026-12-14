import React from 'react';
import Svg, { Path, Rect } from 'react-native-svg';

interface ArtDockLogoProps {
  /** Rendered width and height in dp. Defaults to `40`. */
  size?: number;
  /** Whether to frame with a subtle border when placed on dark panels. */
  tone?: 'light' | 'dark';
}

/**
 * Crisp vector monochrome ArtDock mark (`#111317` dark rounded container with
 * bright `#F4F5F7` dock cradle and 4-point sparkle accent).
 */
export function ArtDockLogo({ size = 40, tone = 'light' }: ArtDockLogoProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 512 512">
      <Rect
        x="8"
        y="8"
        width="496"
        height="496"
        rx="128"
        fill="#111317"
        stroke={tone === 'dark' ? 'rgba(255, 255, 255, 0.12)' : 'none'}
        strokeWidth={tone === 'dark' ? '12' : '0'}
      />

      {/* Minimal dock cradle */}
      <Path
        d="M 106 266 C 106 247 121 232 140 232 L 166 232 C 180 232 190 242 195 256 L 202 278 C 207 293 221 303 237 303 L 275 303 C 291 303 305 293 310 278 L 317 256 C 322 242 332 232 346 232 L 372 232 C 391 232 406 247 406 266 L 406 330 C 406 376 368 414 322 414 L 190 414 C 144 414 106 376 106 330 Z"
        fill="#F4F5F7"
      />

      {/* Dock slot */}
      <Rect x="210" y="352" width="92" height="14" rx="7" fill="#111317" />

      {/* Center docked app module */}
      <Rect x="208" y="182" width="96" height="96" rx="26" fill="#F4F5F7" />
      <Rect x="234" y="208" width="44" height="44" rx="12" fill="#111317" />

      {/* Crisp 4-point sparkle accent */}
      <Path
        d="M 256 68 C 261 100 275 114 307 119 C 275 124 261 138 256 170 C 251 138 237 124 205 119 C 237 114 251 100 256 68 Z"
        fill="#F4F5F7"
      />
    </Svg>
  );
}
