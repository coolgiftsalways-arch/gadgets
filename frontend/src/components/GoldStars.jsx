// Gold New Year decorations: folded stars, curled ribbons, sparkles and glowing dots.
// Fills its parent and is drawn behind the content.
import { useId } from "react";
import "../Style/GoldStars.css";

// A five-pointed star made of ten triangles, light on one side of each point and dark on the other.
const point = (radius, step) => {
  const angle = (step * Math.PI) / 5 - Math.PI / 2;
  return `${(50 + radius * Math.cos(angle)).toFixed(1)},${(50 + radius * Math.sin(angle)).toFixed(1)}`;
};
const FACETS = Array.from({ length: 5 }, (_, i) => ({
  light: `50,50 ${point(18, i * 2 - 1)} ${point(48, i * 2)}`,
  dark: `50,50 ${point(48, i * 2)} ${point(18, i * 2 + 1)}`,
}));

// left %, top %, size in px, tilt
// The left side is kept clear for the headline; "wide" ones are hidden on phones.
const STARS = [
  [0.5, 40, 50, -8],
  [42, 6, 72, 14],
  [91, 5, 78, 10],
  [38, 74, 48, -16, "wide"],
  [47, 42, 40, 20, "wide"],
  [95, 66, 60, -12],
  [25, 86, 38, 18, "wide"],
];
const RIBBONS = [
  [28, 2, 62, 20, "wide"],
  [97, 34, 92, -14],
  [54, 84, 58, 60, "wide"],
  [-2, 66, 74, 30],
];
const SPARKS = Array.from({ length: 34 }, (_, i) => ({
  left: (i * 37 + 9) % 100,
  top: (i * 53 + 5) % 92,
  size: i % 2 ? 6 : i % 10 === 0 ? 32 : 15,
  dot: i % 2 === 1,
  delay: -((i * 0.7) % 4),
}));

export default function GoldStars() {
  const id = useId();
  return (
    <div className="gold-stars" aria-hidden="true">
      {SPARKS.map(({ left, top, size, dot, delay }, i) => (
        <i
          key={i}
          className={dot ? "gold-dot" : "gold-spark"}
          style={{ left: `${left}%`, top: `${top}%`, width: size, height: size, animationDelay: `${delay}s` }}
        />
      ))}
      {STARS.map(([left, top, size, tilt, show = ""], i) => (
        <svg
          key={i}
          className={`gold-star ${show}`}
          viewBox="0 0 100 100"
          style={{ left: `${left}%`, top: `${top}%`, "--size": `${size}px`, "--tilt": `${tilt}deg`, animationDelay: `${-i * 1.3}s` }}
        >
          <defs>
            <linearGradient id={`${id}l${i}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#fff4cf" />
              <stop offset="1" stopColor="#e2a83f" />
            </linearGradient>
            <linearGradient id={`${id}d${i}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#c98a2b" />
              <stop offset="1" stopColor="#7a4b12" />
            </linearGradient>
          </defs>
          {FACETS.map(({ light, dark }) => (
            <g key={light}>
              <polygon points={light} fill={`url(#${id}l${i})`} />
              <polygon points={dark} fill={`url(#${id}d${i})`} />
            </g>
          ))}
        </svg>
      ))}
      {RIBBONS.map(([left, top, size, tilt, show = ""], i) => (
        <svg
          key={i}
          className={`gold-star ${show}`}
          viewBox="0 0 100 100"
          style={{ left: `${left}%`, top: `${top}%`, "--size": `${size}px`, "--tilt": `${tilt}deg`, animationDelay: `${-i * 1.9}s` }}
        >
          <defs>
            <linearGradient id={`${id}r${i}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#8a5717" />
              <stop offset=".45" stopColor="#fff0c2" />
              <stop offset="1" stopColor="#c98a2b" />
            </linearGradient>
          </defs>
          <path d="M22 46 C24 16 62 2 90 14 C64 14 46 28 44 50 Z" fill="#a96f20" />
          <path d="M22 46 C22 66 48 74 58 98 C70 74 46 66 44 50 C42 34 24 30 22 46 Z" fill={`url(#${id}r${i})`} />
        </svg>
      ))}
    </div>
  );
}
