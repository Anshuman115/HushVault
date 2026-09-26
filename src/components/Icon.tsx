import React from 'react';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';
import { colors } from '../theme';

export type IconName =
  | 'cabinet'
  | 'folder'
  | 'photo'
  | 'video'
  | 'lock'
  | 'unlock'
  | 'import'
  | 'settings'
  | 'back'
  | 'trash'
  | 'cloud'
  | 'sync'
  | 'fingerprint'
  | 'clock'
  | 'key'
  | 'shield'
  | 'eye'
  | 'eyeOff'
  | 'cloudOff'
  | 'check'
  | 'plus'
  | 'chevron'
  | 'sort';

type Props = {
  name: IconName;
  size?: number;
  color?: string;
  strokeWidth?: number;
};

export function Icon({
  name,
  size = 22,
  color = colors.text,
  strokeWidth = 1.7,
}: Props) {
  const common = {
    stroke: color,
    strokeWidth,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    fill: 'none',
  };
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      accessibilityRole="image"
    >
      {name === 'cabinet' ? (
        <>
          <Rect x="5" y="3" width="14" height="18" rx="1.5" {...common} />
          <Line x1="5" y1="12" x2="19" y2="12" {...common} />
          <Line x1="10" y1="8" x2="14" y2="8" {...common} />
          <Line x1="10" y1="16.5" x2="14" y2="16.5" {...common} />
        </>
      ) : null}
      {name === 'folder' ? (
        <Path
          d="M3 6.5A1.5 1.5 0 0 1 4.5 5h4l1.6 1.8h9A1.5 1.5 0 0 1 21 8.5v9A1.5 1.5 0 0 1 19.5 19h-15A1.5 1.5 0 0 1 3 17.5z"
          {...common}
        />
      ) : null}
      {name === 'photo' ? (
        <>
          <Rect x="3.5" y="5" width="17" height="14" rx="1.5" {...common} />
          <Circle cx="8.5" cy="9.5" r="1.6" {...common} />
          <Path d="m4.5 17 4.7-5 3.3 3.4 3-2.6 4 3.7" {...common} />
        </>
      ) : null}
      {name === 'video' ? (
        <>
          <Rect x="3" y="6" width="12.5" height="12" rx="1.5" {...common} />
          <Path d="m15.5 10.5 5.5-3v9l-5.5-3" {...common} />
        </>
      ) : null}
      {name === 'lock' ? (
        <>
          <Rect x="5" y="10.5" width="14" height="9.5" rx="1.5" {...common} />
          <Path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" {...common} />
          <Line x1="12" y1="14.5" x2="12" y2="16.5" {...common} />
        </>
      ) : null}
      {name === 'unlock' ? (
        <>
          <Rect x="5" y="10.5" width="14" height="9.5" rx="1.5" {...common} />
          <Path d="M8 10.5V8a4 4 0 0 1 7.6-1.7" {...common} />
          <Line x1="12" y1="14.5" x2="12" y2="16.5" {...common} />
        </>
      ) : null}
      {name === 'import' ? (
        <>
          <Path d="M12 3.5v11" {...common} />
          <Path d="m7.5 10 4.5 4.5L16.5 10" {...common} />
          <Path d="M4.5 18.5h15" {...common} />
        </>
      ) : null}
      {name === 'settings' ? (
        <>
          <Circle cx="12" cy="12" r="3" {...common} />
          <Path
            d="M12 3v2.2M12 18.8V21M3 12h2.2M18.8 12H21M5.6 5.6l1.6 1.6M16.8 16.8l1.6 1.6M18.4 5.6l-1.6 1.6M7.2 16.8l-1.6 1.6"
            {...common}
          />
        </>
      ) : null}
      {name === 'back' ? (
        <>
          <Path d="M19 12H5" {...common} />
          <Path d="m10.5 6.5-6 5.5 6 5.5" {...common} />
        </>
      ) : null}
      {name === 'trash' ? (
        <>
          <Path d="M4.5 6.5h15" {...common} />
          <Path
            d="M9 6.5V4.8A1.3 1.3 0 0 1 10.3 3.5h3.4A1.3 1.3 0 0 1 15 4.8v1.7"
            {...common}
          />
          <Path
            d="M6.5 6.5 7.4 19a1.5 1.5 0 0 0 1.5 1.4h6.2a1.5 1.5 0 0 0 1.5-1.4l.9-12.5"
            {...common}
          />
          <Line x1="10.3" y1="10" x2="10.3" y2="16.8" {...common} />
          <Line x1="13.7" y1="10" x2="13.7" y2="16.8" {...common} />
        </>
      ) : null}
      {name === 'cloud' ? (
        <Path
          d="M7 18.5a4 4 0 0 1-.4-8 5.2 5.2 0 0 1 10.1 1.2A3.5 3.5 0 0 1 16.8 18.5z"
          {...common}
        />
      ) : null}
      {name === 'sync' ? (
        <>
          <Path d="M20 11.5A8 8 0 0 0 6.2 6.3L4 8.4" {...common} />
          <Path d="M4 4.5v4h4" {...common} />
          <Path d="M4 12.5a8 8 0 0 0 13.8 5.2l2.2-2.1" {...common} />
          <Path d="M20 19.5v-4h-4" {...common} />
        </>
      ) : null}
      {name === 'fingerprint' ? (
        <>
          <Path d="M12 3.5a8.5 8.5 0 0 0-8.5 8.5" {...common} />
          <Path d="M20.5 12A8.5 8.5 0 0 0 12 3.5" {...common} />
          <Path d="M7 12a5 5 0 0 1 10 0v2" {...common} />
          <Path d="M9.8 12a2.2 2.2 0 0 1 4.4 0v4.5" {...common} />
          <Path d="M7 15.5v2.2M17 17.5V20" {...common} />
        </>
      ) : null}
      {name === 'clock' ? (
        <>
          <Circle cx="12" cy="12" r="8.5" {...common} />
          <Path d="M12 7v5.3l3.4 2" {...common} />
        </>
      ) : null}
      {name === 'key' ? (
        <>
          <Circle cx="8" cy="8" r="4" {...common} />
          <Path d="m11 11 8 8" {...common} />
          <Path d="m15.5 15.5-2 2 2 2 2-2" {...common} />
        </>
      ) : null}
      {name === 'shield' ? (
        <>
          <Path
            d="M12 3.5 19 6v6c0 4.3-3 7.3-7 8.5-4-1.2-7-4.2-7-8.5V6z"
            {...common}
          />
          <Path d="m9 12 2.2 2.2L15.5 10" {...common} />
        </>
      ) : null}
      {name === 'eye' ? (
        <>
          <Path
            d="M2.8 12S6 5.8 12 5.8 21.2 12 21.2 12 18 18.2 12 18.2 2.8 12 2.8 12z"
            {...common}
          />
          <Circle cx="12" cy="12" r="2.6" {...common} />
        </>
      ) : null}
      {name === 'eyeOff' ? (
        <>
          <Path d="M3 3 21 21" {...common} />
          <Path
            d="M10.6 6.1A10.5 10.5 0 0 1 12 6c6 0 9.2 6 9.2 6a16 16 0 0 1-3 3.7"
            {...common}
          />
          <Path
            d="M6.2 6.8C3.9 8.5 2.8 12 2.8 12s3.2 6.2 9.2 6.2c1.2 0 2.3-.2 3.3-.6"
            {...common}
          />
        </>
      ) : null}
      {name === 'cloudOff' ? (
        <>
          <Path d="M3 3 21 21" {...common} />
          <Path d="M7 18.5a4 4 0 0 1-.4-8 5.1 5.1 0 0 1 2.2-4.1" {...common} />
          <Path
            d="M13 6a5.2 5.2 0 0 1 3.7 5.7 3.5 3.5 0 0 1 .1 6.8"
            {...common}
          />
        </>
      ) : null}
      {name === 'check' ? <Path d="m5 12.5 4.3 4.3L19 7" {...common} /> : null}
      {name === 'plus' ? (
        <>
          <Line x1="12" y1="5" x2="12" y2="19" {...common} />
          <Line x1="5" y1="12" x2="19" y2="12" {...common} />
        </>
      ) : null}
      {name === 'chevron' ? <Path d="m9.5 6 6 6-6 6" {...common} /> : null}
      {name === 'sort' ? (
        <>
          <Path
            d="M7 5v14M4.5 7.5 7 5l2.5 2.5M17 19V5m-2.5 11.5L17 19l2.5-2.5"
            {...common}
          />
        </>
      ) : null}
    </Svg>
  );
}
