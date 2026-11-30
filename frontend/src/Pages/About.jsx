import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import {
  ArrowUpRight,
  Play,
  Target,
  Eye,
  Gem,
  Camera,
  X,
  Volume2,
  VolumeX,
} from "lucide-react";

import "../Style/About.css";

gsap.registerPlugin(ScrollTrigger);

const reels = [
  {
    id: "01",
    title: "THE GADGETÉ EXPERIENCE",
    category: "BRAND STORY",
    video: "/reels/reel-01.mp4",
  },
  {
    id: "02",
    title: "TECH MEETS DESIGN",
    category: "PRODUCTS",
    video: "/reels/reel-02.mp4",
  },
  {
    id: "03",
    title: "A CLOSER LOOK",
    category: "LIFESTYLE",
    video: "/reels/reel-03.mp4",
  },
  {
    id: "04",
    title: "EVERYDAY INNOVATION",
    category: "TECHNOLOGY",
    video: "/reels/reel-04.mp4",
  },
  {
    id: "05",
    title: "MADE FOR EVERYDAY",
    category: "GADGETS",
    video: "/reels/reel-05.mp4",
  },
  {
    id: "06",
    title: "DISCOVER SOMETHING NEW",
    category: "INNOVATION",
    video: "/reels/reel-06.mp4",
  },
  {
    id: "07",
    title: "THE DETAILS MATTER",
    category: "DESIGN",
    video: "/reels/reel-07.mp4",
  },
  {
    id: "08",
    title: "SMARTER LIVING",
    category: "LIFESTYLE",
    video: "/reels/reels-08.mp4",
  },
  {
    id: "09",
    title: "TECH THAT INSPIRES",
    category: "COLLECTION",
    video: "/reels/reel-09.mp4",
  },
  {
    id: "10",
    title: "YOUR NEXT FAVOURITE",
    category: "GADGETÉ PICKS",
    video: "/reels/reel-10.mp4",
  },
];

const values = [
  {
    number: "01",
    title: "OUR MISSION",
    description:
      "Making quality technology accessible, useful and exciting for everyday life.",
    Icon: Target,
  },
  {
    number: "02",
    title: "OUR VISION",
    description:
      "Building a trusted destination for modern technology and lifestyle essentials.",
    Icon: Eye,
  },
  {
    number: "03",
    title: "OUR VALUES",
    description:
      "Quality, innovation, reliability and putting our customers first.",
    Icon: Gem,
  },
];

const stats = [
  { number: "01", suffix: "+", label: "A PASSION FOR TECH" },
  { number: "04", suffix: "", label: "CORE VALUES" },
  { number: "24", suffix: "/7", label: "ONLINE ACCESS" },
  { number: "100", suffix: "%", label: "CUSTOMER FOCUSED" },
];

export default function About() {
  const pageRef = useRef(null);
  const modalVideoRef = useRef(null);
  const [activeReel, setActiveReel] = useState(null);
  const [muted, setMuted] = useState(true);

  useEffect(() => {
    const ctx = gsap.context(() => {
      const intro = gsap.timeline({ defaults: { ease: "power4.out" } });

      intro
        .from(".about-eyebrow", { y: 20, opacity: 0, duration: 0.6 })
        .from(
          ".about-title-line",
          { yPercent: 110, duration: 0.8, stagger: 0.12 },
          "-=0.25",
        )
        .from(
          ".about-hero-description",
          { y: 20, opacity: 0, duration: 0.6 },
          "-=0.35",
        )
        .from(
          ".about-product-visual",
          { scale: 0.86, opacity: 0, rotate: 4, duration: 0.85 },
          "-=0.35",
        );

      gsap.utils.toArray(".about-reveal").forEach((element) => {
        gsap.from(element, {
          y: 30,
          opacity: 0,
          duration: 0.7,
          ease: "power3.out",
          scrollTrigger: { trigger: element, start: "top 90%", once: true },
        });
      });

      gsap.from(".about-reel-card", {
        y: 25,
        opacity: 0,
        stagger: 0.06,
        duration: 0.55,
        ease: "power3.out",
        scrollTrigger: {
          trigger: ".about-reels-grid",
          start: "top 90%",
          once: true,
        },
      });

      gsap.from(".about-value-card", {
        y: 25,
        opacity: 0,
        stagger: 0.12,
        duration: 0.65,
        ease: "power3.out",
        scrollTrigger: {
          trigger: ".about-values-grid",
          start: "top 90%",
          once: true,
        },
      });

      gsap.to(".about-hero-orbit", {
        rotate: 360,
        duration: 38,
        repeat: -1,
        ease: "none",
      });
    }, pageRef);

    return () => ctx.revert();
  }, []);

  useEffect(() => {
    if (!activeReel) return undefined;

    document.body.style.overflow = "hidden";
    const handleKey = (event) => {
      if (event.key === "Escape") setActiveReel(null);
    };
    window.addEventListener("keydown", handleKey);

    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", handleKey);
    };
  }, [activeReel]);

  useEffect(() => {
    if (modalVideoRef.current && activeReel) {
      modalVideoRef.current.muted = muted;
      modalVideoRef.current.play().catch(() => {});
    }
  }, [activeReel, muted]);

  const openReel = (reel) => {
    setMuted(true);
    setActiveReel(reel);
  };

  return (
    <main className="about-page" ref={pageRef}>
      <section className="about-hero">
        <div className="about-hero-inner">
          <div className="about-hero-content">
            <div className="about-eyebrow">
              <span className="about-eyebrow-mark">✳</span>
              <span>GET TO KNOW US</span>
              <i />
            </div>

            <h1 className="about-heading">
              <span className="about-heading-mask">
                <span className="about-title-line">ABOUT</span>
              </span>
              <span className="about-heading-mask">
                <span className="about-title-line about-title-blue">
                  GADGETÉ<span className="about-title-dot">.</span>
                </span>
              </span>
            </h1>

            <div className="about-hero-description">
              <strong>TECH THAT FITS YOUR LIFESTYLE.</strong>
              <p>
                We're here for people who love technology. Discover thoughtfully
                selected gadgets that make everyday life smarter, simpler and
                better.
              </p>
              <a href="/shop" className="about-story-button">
                DISCOVER OUR COLLECTION <ArrowUpRight size={18} />
              </a>
            </div>
          </div>

          <div className="about-hero-visual">
            <div className="about-hero-yellow" />
            <div className="about-hero-orbit" />
            <div className="about-product-visual">
              <img
                src="/images/about-product.png"
                alt="Featured GADGETÉ product"
                onError={(event) => {
                  event.currentTarget.style.display = "none";
                }}
              />
              <div className="about-product-fallback">
                <span>GADGETÉ</span>
              </div>
            </div>
            <span className="about-star">✳</span>
            <div className="about-visual-label">
              <span>DESIGN. TECH. LIFESTYLE.</span>
              <small>01 / 10</small>
            </div>
          </div>

          <div className="about-pillars">
            {values.map(({ number, title, description, Icon }) => (
              <article className="about-pillar" key={number}>
                <span className="about-pillar-icon">
                  <Icon size={22} />
                </span>
                <div>
                  <span className="about-pillar-number">
                    {number} / BRAND PILLAR
                  </span>
                  <h2>{title}</h2>
                  <p>{description}</p>
                </div>
              </article>
            ))}
          </div>
        </div>

        <div className="about-hero-footer">
          <span>GADGETÉ — MORE THAN JUST GADGETS</span>
          <a href="#about-reels">EXPLORE OUR REELS ↓</a>
        </div>
      </section>

      <section className="about-story-section" id="our-story">
        <div className="about-story-left about-reveal">
          <span className="about-section-label">01 / OUR STORY</span>
          <h2>
            A LITTLE
            <br />
            ABOUT
            <br />
            <span>WHO WE ARE.</span>
          </h2>
          <p>
            GADGETÉ is built around a simple idea: technology should feel
            exciting, accessible and useful.
          </p>
          <p>
            From everyday essentials to modern tech accessories, our goal is to
            bring together products that combine thoughtful design with everyday
            functionality.
          </p>
          <a href="/shop" className="about-shop-link">
            EXPLORE OUR COLLECTION <ArrowUpRight size={18} />
          </a>
          <span className="about-story-decoration" aria-hidden="true">
            G.
          </span>
        </div>

        <div className="about-reels-area">
          <div className="about-reels-heading">
            <div className="about-reels-heading-main">
              <span className="about-reel-heading-icon">
                <Camera size={22} />
              </span>
              <div>
                <span className="about-section-label">
                  02 / BEHIND THE SCENES
                </span>
                <h3>
                  THE GADGETÉ REELS<span>.</span>
                </h3>
              </div>
            </div>
            <span className="about-reels-count">
              <Play size={12} fill="currentColor" /> 10 VIDEOS
            </span>
          </div>

          <div className="about-reels-grid" id="about-reels">
            {reels.map((reel) => (
              <article className="about-reel-card" key={reel.id}>
                <button
                  type="button"
                  className="about-reel-button"
                  onClick={() => openReel(reel)}
                  aria-label={`Play ${reel.title}`}
                >
                  <div className="about-reel-image">
                    <video
                      src={reel.video}
                      autoPlay
                      loop
                      muted
                      playsInline
                      preload="auto"
                      className="about-reel-preview"
                      onError={(event) => {
                        event.currentTarget.parentElement.classList.add(
                          "video-unavailable",
                        );
                      }}
                    />
                    <span className="about-reel-number">{reel.id}</span>
                    <span className="about-reel-play">
                      <Play size={17} fill="currentColor" />
                    </span>
                  </div>
                  <div className="about-reel-caption">
                    <span>{reel.category}</span>
                    <h4>{reel.title}</h4>
                  </div>
                </button>
              </article>
            ))}
          </div>

          <div className="about-reels-bottom">
            <span>SMALL DETAILS. BIG EXPERIENCES.</span>
            <span>10 STORIES · ONE GADGETÉ</span>
          </div>
        </div>
      </section>

      <section className="about-values-section">
        <div className="about-values-heading about-reveal">
          <span className="about-section-label">03 / WHAT DRIVES US</span>
          <h2>
            BUILT ON <span>GOOD VALUES.</span>
          </h2>
        </div>

        <div className="about-values-grid">
          {values.map(({ number, title, description, Icon }) => (
            <article className="about-value-card" key={number}>
              <div className="about-value-top">
                <span>{number} / 03</span>
                <Icon size={34} strokeWidth={1.5} />
              </div>
              <div>
                <h3>{title}</h3>
                <p>{description}</p>
              </div>
              <span className="about-value-arrow">↗</span>
            </article>
          ))}
        </div>
      </section>

      <section className="about-stats-section">
        <div className="about-stats-heading about-reveal">
          <span className="about-section-label">04 / THE GADGETÉ WAY</span>
          <h2>SMALL BRAND. BIG ENERGY.</h2>
        </div>
        <div className="about-stats-grid">
          {stats.map((stat) => (
            <div className="about-stat" key={stat.label}>
              <h3>
                {stat.number}
                <span>{stat.suffix}</span>
              </h3>
              <p>{stat.label}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="about-cta-section">
        <div className="about-cta-content">
          <span>READY TO EXPLORE?</span>
          <h2>
            FIND YOUR
            <br />
            NEXT FAVOURITE
            <br />
            <em>GADGET.</em>
          </h2>
          <a href="/shop" className="about-cta-button">
            SHOP THE COLLECTION <ArrowUpRight size={19} />
          </a>
        </div>
        <div className="about-cta-decoration" aria-hidden="true">
          G.
        </div>
        <div className="about-cta-footer">
          <span>GADGETÉ © {new Date().getFullYear()}</span>
          <span>MADE FOR YOUR EVERYDAY.</span>
        </div>
      </section>

      {activeReel && (
        <div
          className="about-video-modal"
          role="dialog"
          aria-modal="true"
          aria-label={activeReel.title}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setActiveReel(null);
          }}
        >
          <button
            type="button"
            className="about-video-close"
            onClick={() => setActiveReel(null)}
            aria-label="Close video"
          >
            <X size={25} />
          </button>

          <div className="about-video-container">
            <div className="about-video-header">
              <div>
                <span>GADGETÉ ORIGINALS / {activeReel.id}</span>
                <h3>{activeReel.title}</h3>
              </div>
              <button
                type="button"
                className="about-video-mute"
                onClick={() => setMuted((current) => !current)}
                aria-label={muted ? "Unmute video" : "Mute video"}
              >
                {muted ? <VolumeX size={19} /> : <Volume2 size={19} />}
              </button>
            </div>

            <video
              ref={modalVideoRef}
              key={activeReel.id}
              src={activeReel.video}
              controls
              autoPlay
              playsInline
              muted={muted}
              className="about-fullscreen-video"
            />

            <div className="about-video-footer">
              <span>{activeReel.category}</span>
              <span>{activeReel.id} / 10</span>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
