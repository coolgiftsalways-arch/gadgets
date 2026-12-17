import { forwardRef, useEffect, useRef, useState } from "react";

// A muted, looping product video that only downloads once it is near the
// screen and only plays while it is visible. Phones on mobile data no longer
// download every video on the page at once; until the video loads, the
// poster photo shows.
const LazyVideo = forwardRef(function LazyVideo(
  { src, poster, autoPlay = true, ...props },
  outerRef,
) {
  const ref = useRef(null);
  const visible = useRef(false);
  const [near, setNear] = useState(
    () => typeof window === "undefined" || !("IntersectionObserver" in window),
  );

  useEffect(() => {
    const element = ref.current;
    if (!element || !("IntersectionObserver" in window)) return undefined;

    // Start loading a little before the video scrolls into view.
    const loader = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setNear(true);
          loader.disconnect();
        }
      },
      { rootMargin: "300px 0px" },
    );
    // Play only while at least a quarter of it is on screen.
    const player = new IntersectionObserver(
      ([entry]) => {
        visible.current = entry.isIntersecting;
        if (!autoPlay) return;
        if (entry.isIntersecting) element.play().catch(() => {});
        else element.pause();
      },
      { threshold: 0.25 },
    );
    loader.observe(element);
    player.observe(element);
    return () => {
      loader.disconnect();
      player.disconnect();
    };
  }, [autoPlay, src]);

  // The source arrives after the first "visible" check; start it then.
  useEffect(() => {
    if (near && autoPlay && visible.current) ref.current?.play().catch(() => {});
  }, [near, autoPlay]);

  const setRefs = (node) => {
    ref.current = node;
    if (typeof outerRef === "function") outerRef(node);
    else if (outerRef) outerRef.current = node;
  };

  return (
    <video
      ref={setRefs}
      src={near ? src : undefined}
      poster={poster || undefined}
      muted
      loop
      playsInline
      preload={near ? "metadata" : "none"}
      {...props}
    />
  );
});

export default LazyVideo;
