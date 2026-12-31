// A few small, soft stars that twinkle slowly behind the content.
import "../Style/GoldStars.css";

// left %, top %, size in px. "wide" ones are hidden on phones.
const STARS = [
  [1, 24, 14],
  [24, 8, 11, "wide"],
  [46, 16, 20, "wide"],
  [70, 7, 12],
  [94, 5, 16],
  [49, 62, 13, "wide"],
  [97, 58, 12],
  [2, 80, 12, "wide"],
  [34, 90, 15, "wide"],
  [78, 92, 11],
];

export default function GoldStars() {
  return (
    <div className="gold-stars" aria-hidden="true">
      {STARS.map(([left, top, size, show = ""], i) => (
        <svg
          key={i}
          className={show}
          viewBox="0 0 24 24"
          width={size}
          height={size}
          style={{ left: `${left}%`, top: `${top}%`, animationDelay: `${-i * 0.9}s` }}
        >
          {/* the thick round outline gives the star its soft corners */}
          <path
            d="M12 4.6l2.2 4.7 5.1.6-3.8 3.5 1 5.1-4.5-2.6-4.5 2.6 1-5.1-3.8-3.5 5.1-.6z"
            fill="currentColor"
            stroke="currentColor"
            strokeWidth="3.4"
            strokeLinejoin="round"
          />
        </svg>
      ))}
    </div>
  );
}
