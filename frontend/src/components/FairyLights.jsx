// A string of warm fairy lights along the top of its parent.
import "../Style/FairyLights.css";

// One hanging stretch of wire is 240 wide; bulbs sit on the curve.
const BULBS = [20, 60, 100, 140, 180, 220].map((x) => {
  const t = x / 240;
  return { x, y: 4 + 2 * t * (1 - t) * 60 };
});
const STRETCHES = 11; // enough for a 2,600px wide screen

export default function FairyLights() {
  return (
    <div className="fairy-lights" aria-hidden="true">
      {Array.from({ length: STRETCHES }, (_, s) => (
        <svg key={s} viewBox="0 0 240 70" width="240" height="70">
          <path d="M0 4 Q120 64 240 4" fill="none" stroke="#5b68ad" strokeWidth="1.5" />
          {BULBS.map(({ x, y }, i) => (
            <g key={x} className="fairy-bulb" style={{ animationDelay: `${-((s * 6 + i) * 1.7) % 4}s` }}>
              <circle cx={x} cy={y + 7} r="17" fill="url(#fairy-glow)" />
              <ellipse cx={x} cy={y + 7} rx="4" ry="5.5" fill="#fff1c4" />
            </g>
          ))}
        </svg>
      ))}
      <svg width="0" height="0">
        <defs>
          <radialGradient id="fairy-glow">
            <stop offset="0" stopColor="#ffcf6b" stopOpacity=".75" />
            <stop offset=".45" stopColor="#ffb84a" stopOpacity=".25" />
            <stop offset="1" stopColor="#ffb84a" stopOpacity="0" />
          </radialGradient>
        </defs>
      </svg>
    </div>
  );
}
