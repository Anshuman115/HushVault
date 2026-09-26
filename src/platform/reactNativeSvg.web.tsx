import React from 'react';

type SvgProps = React.SVGAttributes<SVGElement> & {
  children?: React.ReactNode;
};

export default function Svg({
  children,
  accessibilityRole,
  accessibilityLabel,
  ...props
}: SvgProps & { accessibilityRole?: string; accessibilityLabel?: string }) {
  return React.createElement(
    'svg',
    {
      ...props,
      role: accessibilityRole === 'image' ? 'img' : accessibilityRole,
      'aria-label': accessibilityLabel,
    },
    children,
  );
}

export function Path(props: React.SVGAttributes<SVGPathElement>) {
  return React.createElement('path', props);
}

export function Line(props: React.SVGAttributes<SVGLineElement>) {
  return React.createElement('line', props);
}

export function Rect(props: React.SVGAttributes<SVGRectElement>) {
  return React.createElement('rect', props);
}

export function Circle(props: React.SVGAttributes<SVGCircleElement>) {
  return React.createElement('circle', props);
}
