import React from 'react';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';
import { useTheme } from './useTheme';
import { size as tokens } from '../theme';

export type IconName =
  | 'photo'
  | 'video'
  | 'document'
  | 'settings'
  | 'back'
  | 'trash'
  | 'eye'
  | 'eyeOff'
  | 'cloudOff'
  | 'check'
  | 'plus'
  | 'chevron'
  | 'sort'
  | 'close'
  | 'more'
  | 'info'
  | 'phone'
  | 'cloud'
  | 'cloudCheck'
  | 'upload'
  | 'export'
  | 'clock'
  | 'alert'
  | 'cloudUpload'
  | 'phoneOff'
  | 'drive'
  | 'bucket'
  | 'folder'
  | 'folderPlus'
  | 'folderMinus'
  | 'folderMove'
  | 'filter'
  | 'search'
  | 'heart'
  | 'heartFilled'
  | 'rotate'
  | 'volume'
  | 'volumeOff';

type Props = {
  name: IconName;
  size?: number;
  color?: string;
  strokeWidth?: number;
};

export function Icon({
  name,
  size = tokens.icon,
  color,
  strokeWidth = 1.7,
}: Props) {
  const { colors } = useTheme();
  const common = {
    stroke: color ?? colors.text,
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
      {name === 'photo' ? (
        <>
          <Rect x="3.5" y="5" width="17" height="14" rx="1.5" {...common} />
          <Circle cx="8.5" cy="9.5" r="1.6" {...common} />
          <Path d="m4.5 17 4.7-5 3.3 3.4 3-2.6 4 3.7" {...common} />
        </>
      ) : null}
      {name === 'document' ? (
        <>
          <Path d="M6.5 3.5h7l4 4v13h-11z" {...common} />
          <Path d="M13.5 3.5v4h4M9 12.5h6M9 16h6" {...common} />
        </>
      ) : null}
      {name === 'video' ? (
        <>
          <Rect x="3" y="6" width="12.5" height="12" rx="1.5" {...common} />
          <Path d="m15.5 10.5 5.5-3v9l-5.5-3" {...common} />
        </>
      ) : null}
      {name === 'settings' ? (
        <>
          <Circle cx="12" cy="12" r="3" {...common} />
          <Path
            d="M12.2 2.8h-.4a1.8 1.8 0 0 0-1.8 1.8v.2a1.8 1.8 0 0 1-.9 1.6l-.4.2a1.8 1.8 0 0 1-1.8 0l-.2-.1a1.8 1.8 0 0 0-2.4.7l-.2.3a1.8 1.8 0 0 0 .7 2.5l.1.1a1.8 1.8 0 0 1 .9 1.6v.5a1.8 1.8 0 0 1-.9 1.6l-.1.1a1.8 1.8 0 0 0-.7 2.5l.2.3a1.8 1.8 0 0 0 2.4.7l.2-.1a1.8 1.8 0 0 1 1.8 0l.4.2a1.8 1.8 0 0 1 .9 1.6v.2a1.8 1.8 0 0 0 1.8 1.8h.4a1.8 1.8 0 0 0 1.8-1.8v-.2a1.8 1.8 0 0 1 .9-1.6l.4-.2a1.8 1.8 0 0 1 1.8 0l.2.1a1.8 1.8 0 0 0 2.4-.7l.2-.3a1.8 1.8 0 0 0-.7-2.5l-.1-.1a1.8 1.8 0 0 1-.9-1.6v-.5a1.8 1.8 0 0 1 .9-1.6l.1-.1a1.8 1.8 0 0 0 .7-2.5l-.2-.3a1.8 1.8 0 0 0-2.4-.7l-.2.1a1.8 1.8 0 0 1-1.8 0l-.4-.2a1.8 1.8 0 0 1-.9-1.6v-.2a1.8 1.8 0 0 0-1.8-1.8z"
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
      {name === 'close' ? <Path d="M6 6l12 12M18 6 6 18" {...common} /> : null}
      {name === 'more' ? (
        <>
          <Circle cx="12" cy="5.5" r="1.4" {...common} fill={common.stroke} />
          <Circle cx="12" cy="12" r="1.4" {...common} fill={common.stroke} />
          <Circle cx="12" cy="18.5" r="1.4" {...common} fill={common.stroke} />
        </>
      ) : null}
      {name === 'info' ? (
        <>
          <Circle cx="12" cy="12" r="8.5" {...common} />
          <Path d="M12 11v5.5M12 7.8v.1" {...common} />
        </>
      ) : null}
      {name === 'phone' ? (
        <>
          <Rect x="7" y="3" width="10" height="18" rx="2" {...common} />
          <Line x1="10.5" y1="18" x2="13.5" y2="18" {...common} />
        </>
      ) : null}
      {name === 'cloud' || name === 'cloudCheck' ? (
        <Path
          d="M7.5 18.5a4.2 4.2 0 0 1-.6-8.4 5.6 5.6 0 0 1 10.7 1.3 3.6 3.6 0 0 1-.6 7.1z"
          {...common}
        />
      ) : null}
      {name === 'cloudCheck' ? (
        <Path d="m9.5 14 2 2 3.5-3.8" {...common} />
      ) : null}
      {name === 'upload' ? (
        <>
          <Path d="M12 15.5v-11" {...common} />
          <Path d="m7.5 9 4.5-4.5L16.5 9" {...common} />
          <Path d="M4.5 18.5h15" {...common} />
        </>
      ) : null}
      {name === 'export' ? (
        <>
          <Path d="M12 14.5v-10" {...common} />
          <Path d="m7.5 9 4.5-4.5L16.5 9" {...common} />
          <Path
            d="M5 13.5v4a1.5 1.5 0 0 0 1.5 1.5h11a1.5 1.5 0 0 0 1.5-1.5v-4"
            {...common}
          />
        </>
      ) : null}
      {name === 'clock' ? (
        <>
          <Circle cx="12" cy="12" r="8.5" {...common} />
          <Path d="M12 7.5V12l3 2" {...common} />
        </>
      ) : null}
      {name === 'alert' ? (
        <>
          <Circle cx="12" cy="12" r="8.5" {...common} />
          <Path d="M12 7.5v5.5M12 16.2v.1" {...common} />
        </>
      ) : null}
      {name === 'cloudUpload' ? (
        <>
          <Path
            d="M7.5 18.5a4.2 4.2 0 0 1-.6-8.4 5.6 5.6 0 0 1 10.7 1.3 3.6 3.6 0 0 1-.6 7.1"
            {...common}
          />
          <Path d="M12 18v-6.5" {...common} />
          <Path d="m9.2 14 2.8-2.8 2.8 2.8" {...common} />
        </>
      ) : null}
      {name === 'phoneOff' ? (
        <>
          <Rect x="7" y="3" width="10" height="18" rx="2" {...common} />
          <Line x1="10.5" y1="18" x2="13.5" y2="18" {...common} />
          <Path d="M3 3 21 21" {...common} />
        </>
      ) : null}
      {name === 'folder' ||
      name === 'folderPlus' ||
      name === 'folderMinus' ||
      name === 'folderMove' ? (
        <Path
          d="M3.5 7.5A1.5 1.5 0 0 1 5 6h4l2 2.5h8a1.5 1.5 0 0 1 1.5 1.5v8a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 18z"
          {...common}
        />
      ) : null}
      {name === 'folderPlus' ? (
        <Path d="M12 11.5v5M9.5 14h5" {...common} />
      ) : null}
      {name === 'folderMinus' ? <Path d="M9.5 14h5" {...common} /> : null}
      {name === 'folderMove' ? (
        <Path d="M9 14h6M12.5 11.5 15 14l-2.5 2.5" {...common} />
      ) : null}
      {name === 'heart' || name === 'heartFilled' ? (
        <Path
          d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.1a4.3 4.3 0 0 1 7.5 2.7C19.5 15.4 12 20 12 20z"
          {...common}
          fill={name === 'heartFilled' ? common.stroke : 'none'}
        />
      ) : null}
      {name === 'search' ? (
        <>
          <Circle cx="11" cy="11" r="6.5" {...common} />
          <Path d="m16 16 4.5 4.5" {...common} />
        </>
      ) : null}
      {name === 'rotate' ? (
        <>
          <Path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" {...common} />
          <Path d="M19.5 4.5v4h-4" {...common} />
        </>
      ) : null}
      {name === 'volume' || name === 'volumeOff' ? (
        <Path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z" {...common} />
      ) : null}
      {name === 'volume' ? (
        <Path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" {...common} />
      ) : null}
      {name === 'volumeOff' ? (
        <Path d="m15.5 9.5 5 5m0-5-5 5" {...common} />
      ) : null}
      {name === 'filter' ? (
        <Path d="M4 5.5h16l-6.2 7.2V18l-3.6 1.8v-7.1z" {...common} />
      ) : null}
      {name === 'bucket' ? (
        <>
          <Path
            d="M4.5 6.5 6.6 19a1.5 1.5 0 0 0 1.5 1.3h7.8a1.5 1.5 0 0 0 1.5-1.3l2.1-12.5"
            {...common}
          />
          <Path
            d="M4.5 6.5a7.5 2.5 0 0 0 15 0 7.5 2.5 0 0 0-15 0z"
            {...common}
          />
        </>
      ) : null}
      {name === 'drive' ? (
        <>
          <Path d="M9 4h6l6 10.5-3 5.5H6l-3-5.5z" {...common} />
          <Path d="M3 14.5h18M9 4l6 10.5" {...common} />
        </>
      ) : null}
    </Svg>
  );
}
