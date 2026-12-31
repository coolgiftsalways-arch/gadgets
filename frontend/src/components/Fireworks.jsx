// New Year fireworks drawn on a canvas that fills its parent.
// Stops while off screen or in a background tab; with "reduce motion" it shows one still frame.
import { useEffect, useRef } from "react";
import "../Style/Fireworks.css";

const COLORS = ["#ffd45e", "#eff04c", "#ff5f7e", "#6fd6ff", "#fff3d1", "#ff9d45"];
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const between = (min, max) => min + Math.random() * (max - min);

export default function Fireworks({ className = "" }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    let width = 0;
    let height = 0;
    let rockets = [];
    let sparks = [];
    let nextLaunch = 0;
    let frame = 0;
    let last = 0;
    let onScreen = true;

    const burst = (x, y, color) => {
      const size = Math.min(width, 900) / 900;
      const speed = between(4.6, 7.6) * (0.5 + size * 0.5);
      const second = pick(COLORS);
      const count = width < 700 ? 64 : 120;
      const ring = Math.random() < 0.3;
      for (let i = 0; i < count; i += 1) {
        const angle = (i / count) * Math.PI * 2;
        const force = speed * (ring ? 1 : Math.sqrt(between(0.08, 1)));
        sparks.push({
          x,
          y,
          px: x,
          py: y,
          vx: Math.cos(angle) * force,
          vy: Math.sin(angle) * force,
          life: 1,
          fade: between(0.009, 0.016),
          color: i % 3 ? color : second,
        });
      }
    };

    const launch = () => {
      // Mostly left and right of the middle, so the headline stays readable.
      const side = Math.random() < 0.5 ? between(0.06, 0.34) : between(0.66, 0.94);
      const x = width * side;
      rockets.push({
        x,
        y: height,
        target: Math.min(height, window.innerHeight) * between(0.08, width < 700 ? 0.34 : 0.45),
        speed: Math.max(7, height / 85),
        color: pick(COLORS),
      });
    };

    const step = (dt) => {
      // Fade what was drawn instead of clearing it: that leaves the trails.
      ctx.globalCompositeOperation = "destination-out";
      ctx.fillStyle = `rgba(0,0,0,${Math.min(1, 0.085 * dt)})`;
      ctx.fillRect(0, 0, width, height);
      ctx.globalCompositeOperation = "lighter";
      ctx.lineCap = "round";

      rockets = rockets.filter((r) => {
        const from = r.y;
        r.y -= r.speed * dt;
        ctx.globalAlpha = 0.8;
        ctx.strokeStyle = "#ffe9a8";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(r.x, from);
        ctx.lineTo(r.x, r.y);
        ctx.stroke();
        if (r.y > r.target) return true;
        burst(r.x, r.y, r.color);
        return false;
      });

      sparks = sparks.filter((s) => {
        s.px = s.x;
        s.py = s.y;
        s.vx *= 0.978 ** dt;
        s.vy = s.vy * 0.978 ** dt + 0.032 * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.life -= s.fade * dt;
        if (s.life <= 0) return false;
        ctx.globalAlpha = s.life < 0.35 && Math.random() < 0.4 ? 0.15 : s.life;
        ctx.strokeStyle = s.color;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(s.px, s.py);
        ctx.lineTo(s.x, s.y);
        ctx.stroke();
        return true;
      });
      ctx.globalAlpha = 1;
    };

    const tick = (now) => {
      const dt = Math.min((now - last) / 16.67, 2.5);
      last = now;
      if (now > nextLaunch) {
        launch();
        if (Math.random() < 0.5) launch();
        nextLaunch = now + between(350, 900);
      }
      step(dt);
      frame = requestAnimationFrame(tick);
    };

    const start = () => {
      cancelAnimationFrame(frame);
      if (still || !onScreen || document.hidden) return;
      last = performance.now();
      frame = requestAnimationFrame(tick);
    };

    const resize = () => {
      const box = canvas.getBoundingClientRect();
      if (Math.round(box.width) === width && Math.round(box.height) === height) return;
      width = Math.round(box.width);
      height = Math.round(box.height);
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (still && width) {
        sparks = [];
        burst(width * 0.16, height * 0.16, COLORS[0]);
        burst(width * 0.84, height * 0.22, COLORS[2]);
        for (let i = 0; i < 26; i += 1) step(1);
      }
    };

    const sizes = new ResizeObserver(resize);
    sizes.observe(canvas);
    const visible = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      start();
    });
    visible.observe(canvas);
    document.addEventListener("visibilitychange", start);
    resize();
    start();

    return () => {
      cancelAnimationFrame(frame);
      sizes.disconnect();
      visible.disconnect();
      document.removeEventListener("visibilitychange", start);
    };
  }, []);

  return <canvas ref={canvasRef} className={`fireworks ${className}`} aria-hidden="true" />;
}
