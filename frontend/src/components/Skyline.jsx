import "../Style/Skyline.css";

// Dark buildings with lit windows along the bottom of a New Year section.
const BUILDINGS = Array.from({ length: 30 }, (_, i) => ({
  x: i * 50 - 10,
  width: 40 + ((i * 17) % 24),
  height: 55 + ((i * 53) % 125),
}));

export default function Skyline() {
  return (
    <svg
      className="ny-skyline"
      viewBox="0 0 1440 200"
      preserveAspectRatio="xMidYMax slice"
      aria-hidden="true"
    >
      {BUILDINGS.map(({ x, width, height }, i) => (
        <g key={x}>
          <rect x={x} y={200 - height} width={width} height={height} />
          {Array.from({ length: Math.floor(height / 16) * 3 }, (_, w) =>
            (w * 7 + i * 5) % 4 === 0 ? (
              <rect
                key={w}
                className="ny-window"
                x={x + 8 + (w % 3) * 11}
                y={200 - height + 9 + Math.floor(w / 3) * 16}
                width="4"
                height="6"
              />
            ) : null,
          )}
        </g>
      ))}
    </svg>
  );
}
