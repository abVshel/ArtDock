import React, { useId } from 'react';
import Svg, {
  Circle,
  Defs,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';

interface ArtDockLogoProps {
  /** Rendered width and height in dp. Defaults to `40`. */
  size?: number;
  /** Whether to render the solid `#0B0F19` rounded backing badge. */
  showBackground?: boolean;
}

/**
 * Vector emblem for ArtDock featuring a cyan-blue-purple geometric dock tray,
 * docked module tile, and bright gold 4-point sparkle accent.
 */
export function ArtDockLogo({
  size = 40,
  showBackground = true,
}: ArtDockLogoProps) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const glowId = `artdockGlow${uid}`;
  const dockGradId = `artdockDock${uid}`;
  const tileGradId = `artdockTile${uid}`;
  const starGradId = `artdockStar${uid}`;

  return (
    <Svg width={size} height={size} viewBox="0 0 512 512">
      <Defs>
        <RadialGradient id={glowId} cx="50%" cy="52%" r="50%">
          <Stop offset="0%" stopColor="#3B82F6" stopOpacity="0.24" />
          <Stop offset="55%" stopColor="#8B5CF6" stopOpacity="0.08" />
          <Stop offset="100%" stopColor="#0B0F19" stopOpacity="0" />
        </RadialGradient>

        <LinearGradient id={dockGradId} x1="15%" y1="12%" x2="88%" y2="92%">
          <Stop offset="0%" stopColor="#06B6D4" />
          <Stop offset="50%" stopColor="#3B82F6" />
          <Stop offset="100%" stopColor="#8B5CF6" />
        </LinearGradient>

        <LinearGradient id={tileGradId} x1="18%" y1="10%" x2="85%" y2="95%">
          <Stop offset="0%" stopColor="#22D3EE" />
          <Stop offset="52%" stopColor="#38BDF8" />
          <Stop offset="100%" stopColor="#8B5CF6" />
        </LinearGradient>

        <LinearGradient id={starGradId} x1="25%" y1="15%" x2="80%" y2="85%">
          <Stop offset="0%" stopColor="#FEF08A" />
          <Stop offset="50%" stopColor="#FACC15" />
          <Stop offset="100%" stopColor="#EAB308" />
        </LinearGradient>
      </Defs>

      {showBackground ? (
        <Rect
          x="8"
          y="8"
          width="496"
          height="496"
          rx="116"
          fill="#0B0F19"
          stroke="#1E293B"
          strokeWidth="12"
        />
      ) : null}

      <Circle cx="256" cy="274" r="196" fill={`url(#${glowId})`} />

      <Path
        d="M 102 262 C 102 243 117 228 136 228 L 164 228 C 178 228 188 238 193 252 L 200 274 C 205 289 219 299 235 299 L 277 299 C 293 299 307 289 312 274 L 319 252 C 324 238 334 228 348 228 L 376 228 C 395 228 410 243 410 262 L 410 330 C 410 378 371 416 323 416 L 189 416 C 141 416 102 378 102 330 Z"
        fill={`url(#${dockGradId})`}
      />

      <Rect
        x="208"
        y="352"
        width="96"
        height="16"
        rx="8"
        fill="#0B0F19"
        fillOpacity={0.58}
      />

      <Rect
        x="206"
        y="180"
        width="100"
        height="100"
        rx="26"
        fill={`url(#${tileGradId})`}
      />
      <Rect
        x="232"
        y="206"
        width="48"
        height="48"
        rx="13"
        fill="#0B0F19"
        fillOpacity={0.24}
      />

      <Path
        d="M 256 62 C 262 96 276 110 310 116 C 276 122 262 136 256 170 C 250 136 236 122 202 116 C 236 110 250 96 256 62 Z"
        fill={`url(#${starGradId})`}
      />
    </Svg>
  );
}
