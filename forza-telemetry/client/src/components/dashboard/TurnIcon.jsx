// 路书统一从底部进弯，右弯由左弯图形镜像得到。
const paths = {
  1: 'M18 22V9a6 6 0 0 0-12 0v8 M2.5 13.5 6 17l3.5-3.5',
  2: 'M18 22V12q0-4-4-4H4 M8 4 4 8l4 4',
  3: 'M18 22v-4q0-7-6-10L5 5 M10.5 3 5 5l2 5.5',
  4: 'M17 22v-5q0-5-4-9L8 3 M13.5 3 8 3v5.5',
  5: 'M16 22v-5q0-5-3-10l-2-4 M16 5l-5-2-2 5',
  6: 'M14 22v-6q0-5-1-9l-1-4 M16.5 6 12 3 9 7.5',
};

export function TurnIcon({ direction, severity, turnType, size = 18 }) {
  const level = turnType === 'hairpin' ? 1 : Number(severity);
  const color = level <= 2 ? '#f85149' : level <= 4 ? '#f0883e' : '#3fb950';
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none"
      stroke={color} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
      <path d={paths[level] || paths[3]} transform={direction === 'right' ? 'translate(24 0) scale(-1 1)' : undefined} />
    </svg>
  );
}
