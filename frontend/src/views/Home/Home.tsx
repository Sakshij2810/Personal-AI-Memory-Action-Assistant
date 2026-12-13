import { useEffect, useRef, useState } from "react";
import { motion, useScroll, useTransform } from "motion/react";
import {
  FiImage,
  FiCalendar,
  FiFileText,
  FiVideo,
  FiMic,
  FiArrowUpRight,
  FiArrowRight,
  FiMenu,
  FiX,
  FiUsers,
  FiMessageSquare,
} from "react-icons/fi";

import LoginModel from "./components/LoginModel";
import dashboardImg from "../../assets/image.png";
import logo from "../../assets/logo.png";

/* =====================================================
   ANIMATED PARTICLE SPHERE
===================================================== */

const ParticleSphere = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let animationFrame = 0;
    let width = 0;
    let height = 0;
    let rotation = 0;

    const particles: { x: number; y: number; z: number }[] = [];

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      width = rect.width;
      height = rect.height;

      canvas.width = width * dpr;
      canvas.height = height * dpr;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const count = 2400;
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));

    for (let i = 0; i < count; i++) {
      const y = 1 - (i / (count - 1)) * 2;
      const radius = Math.sqrt(1 - y * y);
      const theta = goldenAngle * i;

      particles.push({
        x: Math.cos(theta) * radius,
        y,
        z: Math.sin(theta) * radius,
      });
    }

    const render = () => {
      ctx.clearRect(0, 0, width, height);

      const radius = Math.min(width * 0.46, height * 0.78);
      const centerX = width / 2;
      const centerY = height * 0.52;

      rotation += 0.0018;

      const projected: {
        x: number;
        y: number;
        z: number;
        size: number;
        alpha: number;
      }[] = [];

      particles.forEach((p) => {
        const x = p.x * Math.cos(rotation) - p.z * Math.sin(rotation);
        const z = p.x * Math.sin(rotation) + p.z * Math.cos(rotation);

        const perspective = 1.5 / (1.5 - z * 0.35);

        const px = centerX + x * radius * perspective;
        const py = centerY + p.y * radius * perspective;

        projected.push({
          x: px,
          y: py,
          z,
          size: Math.max(0.35, (z + 1.5) * 0.65),
          alpha: Math.max(0.12, (z + 1.2) * 0.42),
        });
      });

      projected.sort((a, b) => a.z - b.z);

      projected.forEach((p) => {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255,255,255,${p.alpha})`;
        ctx.fill();
      });

      // Subtle atmospheric glow
      const gradient = ctx.createRadialGradient(
        centerX,
        centerY,
        radius * 0.15,
        centerX,
        centerY,
        radius * 1.1,
      );

      gradient.addColorStop(0, "rgba(255,255,255,0.015)");
      gradient.addColorStop(0.7, "rgba(255,255,255,0.035)");
      gradient.addColorStop(1, "rgba(255,255,255,0)");

      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, width, height);

      animationFrame = requestAnimationFrame(render);
    };

    resize();
    render();

    window.addEventListener("resize", resize);

    return () => {
      cancelAnimationFrame(animationFrame);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return (
    <canvas ref={canvasRef} className="ms-particle-canvas" aria-hidden="true" />
  );
};

/* =====================================================
   SCROLL REVEAL
===================================================== */

const Reveal = ({
  children,
  className = "",
  delay = 0,
}: {
  children: React.ReactNode;
  className?: string;
  delay?: number;
}) => (
  <motion.div
    initial={{ opacity: 0, y: 45 }}
    whileInView={{ opacity: 1, y: 0 }}
    viewport={{ once: true, amount: 0.15 }}
    transition={{
      duration: 0.85,
      delay,
      ease: [0.22, 1, 0.36, 1],
    }}
    className={className}
  >
    {children}
  </motion.div>
);

/* =====================================================
   MAIN HOMEPAGE
===================================================== */

const Home = () => {
  const [showLogin, setShowLogin] = useState(false);
  const [mobileMenu, setMobileMenu] = useState(false);

  const heroRef = useRef<HTMLElement>(null);

  const { scrollYProgress } = useScroll({
    target: heroRef,
    offset: ["start start", "end start"],
  });

  const heroY = useTransform(scrollYProgress, [0, 1], [0, 130]);
  const heroOpacity = useTransform(scrollYProgress, [0, 0.85], [1, 0]);

  const memoryTypes = [
    { icon: <FiImage />, title: "PHOTOS" },
    { icon: <FiVideo />, title: "VIDEOS" },
    { icon: <FiFileText />, title: "DOCUMENTS" },
    { icon: <FiMic />, title: "AUDIO" },
    { icon: <FiUsers />, title: "PEOPLE" },
  ];

  const openLogin = () => {
    setMobileMenu(false);
    setShowLogin(true);
  };

  return (
    <div className="ms-home">
      <style>
        {`
     
@import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Manrope:wght@300;400;500;600;700;800&display=swap');

/* =========================================
   MEMOSPHERE AI — MONOCHROME DESIGN SYSTEM
========================================= */

.ms-home {
  --ms-bg: #050505;
  --ms-panel: #101010;
  --ms-white: #f5f5f5;
  --ms-muted: #929292;
  --ms-border: rgba(255,255,255,.13);

  position: relative;
  isolation: isolate;
  width: 100%;
  max-width: 100%;
  min-height: 100vh;
  overflow-x: clip;

  background: var(--ms-bg);
  color: var(--ms-white);
  font-family: 'DM Sans', sans-serif;
}

.ms-home *,
.ms-home *::before,
.ms-home *::after {
  box-sizing: border-box;
}

.ms-home button,
.ms-home a {
  -webkit-tap-highlight-color: transparent;
}

.ms-home a {
  color: inherit;
  text-decoration: none;
}

.ms-home button {
  font-family: inherit;
  cursor: pointer;
}

.ms-display,
.ms-heading {
  font-family: 'Manrope', sans-serif;
}

.ms-container {
  width: min(1320px, calc(100% - 80px));
  margin-inline: auto;
}

.ms-section {
  position: relative;
  padding: 115px 0;
}

.ms-label {
  color: #999;
  font-size: 10px;
  letter-spacing: .22em;
  text-transform: uppercase;
}

.ms-heading {
  margin: 0;
  font-size: clamp(35px, 5vw, 65px);
  line-height: 1.08;
  font-weight: 500;
  letter-spacing: -.055em;
}

.ms-description {
  color: #929292;
  font-size: 14px;
  line-height: 1.9;
}

.ms-gradient-text {
  color: #fff;
  background: none;
  -webkit-text-fill-color: #fff;
}

/* =========================================
   BUTTONS
========================================= */

.ms-button {
  min-height: 50px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 0 24px;

  border-radius: 8px;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: .025em;

  transition: background .3s ease, color .3s ease,
    border-color .3s ease, transform .3s ease;
}

.ms-button-light,
.ms-nav-cta {
  background: #f5f5f5;
  color: #050505;
  border: 1px solid #f5f5f5;
  box-shadow: none;
}

.ms-button-light:hover,
.ms-nav-cta:hover {
  background: #dcdcdc;
  color: #050505;
  transform: translateY(-2px);
}

.ms-button-dark {
  color: #fff;
  background: rgba(255,255,255,.035);
  border: 1px solid rgba(255,255,255,.28);
}

.ms-button-dark:hover {
  background: rgba(255,255,255,.12);
  border-color: #fff;
  transform: translateY(-2px);
}

/* =========================================
   NAVIGATION
========================================= */

.ms-nav {
  position: fixed;
  top: 18px;
  left: 50%;
  width: min(1380px, calc(100% - 64px));
  height: 68px;
  padding: 0 28px;
  transform: translateX(-50%);

  z-index: 9999;

  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;


  background: rgba(8,8,8,.2);
  backdrop-filter: blur(24px);
  -webkit-backdrop-filter: blur(24px);

  box-shadow: 0 12px 45px rgba(0,0,0,.4);
}

.ms-logo {
  display: flex;
  align-items: center;


  font-size: 15px;
  font-weight: 700;
  letter-spacing: -.04em;
  white-space: nowrap;
}

.ms-logo-mark {
  width: 34px;
  height: 34px;

  display: grid;
  place-items: center;

  border: 1px solid #444;
  border-radius: 10px;

  background: #171717;
  color: #fff;
}

.ms-nav-links {
  display: flex;
  align-items: center;
  gap: clamp(16px, 2.5vw, 34px);

  color: #aaa;
  font-size: 12px;
}

.ms-nav-links a,
.ms-footer-nav a,
.ms-footer-nav button {
  transition: color .25s ease;
}

.ms-nav-links a:hover,
.ms-footer-nav a:hover,
.ms-footer-nav button:hover {
  color: #fff;
}

.ms-nav-actions {
  display: flex;
  align-items: center;
  gap: 20px;
}

.ms-nav-login {
  padding: 8px 0;
  border: 0;
  background: transparent;
  color: #ccc;
  font-size: 12px;
}

.ms-nav-cta {
  padding: 11px 17px;
  border-radius: 7px;
  font-size: 11px;
  font-weight: 700;
}

.ms-mobile-toggle {
  display: none;
  padding: 8px;
  border: 0;
  background: transparent;
  color: #fff;
  font-size: 21px;
}

.ms-mobile-menu {
  display: none;
}


/* =================================
   HERO — SPHERE BACKGROUND
================================= */

.ms-hero {
  position: relative;
  isolation: isolate;
  width: 100%;
  min-height: 100vh;
  min-height: 100svh;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  background: #050505;
  padding: 140px 24px 100px;
}

/* Sphere fills the hero background */
.ms-hero-sphere {
  position: absolute;
  inset: 0;
  z-index: -1;
  width: 100%;
  height: 100%;
  pointer-events: none;
  overflow: hidden;
}

/* Particle canvas */
.ms-hero-sphere canvas,
.ms-particle-canvas {
  position: absolute;
  inset: 0;
  width: 100% !important;
  height: 100% !important;
  display: block;
  opacity: 0.8;
}

/* Dark overlay to blend sphere into background */
.ms-sphere-overlay {
  position: absolute;
  inset: 0;
  background:
    radial-gradient(
      ellipse at 50% 45%,
      transparent 10%,
      rgba(5, 5, 5, 0.12) 45%,
      #050505 100%
    ),
    linear-gradient(
      to bottom,
      #050505 0%,
      transparent 25%,
      transparent 75%,
      #050505 100%
    );
  pointer-events: none;
}

/* Foreground text */
.ms-hero-content {
  position: relative;
  z-index: 2;
  width: 100%;
  max-width: 1100px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
}

/* Heading */
.ms-hero-title {
  position: relative;
  z-index: 3;
  max-width: 1000px;
  margin: 0;
  color: #fff;
  font-size: clamp(3.5rem, 8vw, 7.5rem);
  line-height: 0.98;
  letter-spacing: -0.075em;
  font-weight: 600;
}

/* Strict monochrome text */
.ms-gradient-text {
  color: #fff;
  background: none;
  -webkit-text-fill-color: #fff;
}

/* Description */
.ms-hero-description {
  max-width: 620px;
  margin: 30px auto 0;
  color: rgba(255, 255, 255, 0.65);
  font-size: 17px;
  line-height: 1.8;
  font-weight: 400;
}

/* Buttons */
.ms-hero-buttons {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 14px;
  margin-top: 34px;
}

.ms-hero-buttons .ms-button {
  min-height: 52px;
  padding: 0 25px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  border-radius: 999px;
  text-decoration: none;
  font-size: 14px;
  font-weight: 600;
  transition: background 0.25s ease, transform 0.25s ease;
}

.ms-hero-buttons .ms-button:hover {
  transform: translateY(-3px);
}

/* Caption */
.ms-hero-caption {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 14px;
  margin-top: 75px;
  color: rgba(255, 255, 255, 0.45);
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.22em;
}

.ms-caption-line {
  width: 35px;
  height: 1px;
  background: rgba(255, 255, 255, 0.25);
}

/* Mobile */
@media (max-width: 760px) {
  .ms-hero {
    min-height: 90svh;
    padding: 130px 20px 80px;
  }

  .ms-hero-title {
    font-size: clamp(3rem, 12vw, 5rem);
  }

  .ms-hero-description {
    max-width: 450px;
    font-size: 15px;
    margin-top: 24px;
  }

  .ms-hero-buttons {
    flex-wrap: wrap;
    margin-top: 28px;
  }

  .ms-hero-caption {
    margin-top: 55px;
    font-size: 9px;
  }

  .ms-hero-sphere canvas,
  .ms-particle-canvas {
    opacity: 0.55;
  }
}

@media (max-width: 420px) {
  .ms-hero-buttons {
    width: 100%;
    flex-direction: column;
  }

  .ms-hero-buttons .ms-button {
    width: 100%;
  }
}


/* =========================================
   MEMORY STRIP
========================================= */

.ms-strip {
  position: relative;
  z-index: 4;

  display: grid;
  grid-template-columns: repeat(5, 1fr);

  overflow: hidden;

  border: 1px solid #292929;
  background: #0b0b0b;
}

.ms-strip-item {
  min-height: 75px;
  padding: 18px 10px;

  display: flex;
  align-items: center;
  justify-content: center;
  gap: 9px;

  border-right: 1px solid rgba(255,255,255,.09);

  color: #ccc;
  font-size: 11px;
  text-align: center;
}

.ms-strip-item:last-child {
  border-right: 0;
}

.ms-strip-item svg {
  color: #fff;
  font-size: 17px;
}

/* =========================================
   CONNECTED MEMORY
========================================= */

.ms-connected {
  background: #090909;
}

.ms-connected-grid {
  display: grid;
  grid-template-columns: 1.15fr .85fr;
  align-items: end;
  gap: 70px;
}

.ms-connected-copy {
  max-width: 470px;
  margin: 0 0 20px;
}

.ms-inline-link {
  display: inline-flex;
  align-items: center;
  gap: 10px;

  color: #fff;
  font-size: 13px;
}

.ms-connected-cards {
  display: grid;
  grid-template-columns: 1.15fr 1fr 1fr;
  align-items: stretch;
  gap: 18px;
  margin-top: 58px;
}

.ms-connected-cards > div {
  height: 100%;
}

/* =========================================
   GLASS CARDS
========================================= */

.ms-glass-card {
  position: relative;
  isolation: isolate;
  overflow: hidden;

  min-width: 0;
  min-height: 290px;
  height: 100%;
  padding: 28px;

  border: 1px solid rgba(255,255,255,.15);
  border-radius: 18px;

  background: linear-gradient(
    145deg,
    rgba(255,255,255,.085),
    rgba(255,255,255,.018)
  );

  backdrop-filter: blur(20px);
  -webkit-backdrop-filter: blur(20px);

  box-shadow:
    inset 0 1px rgba(255,255,255,.08),
    0 20px 65px rgba(0,0,0,.35);

  transition: transform .4s ease, border-color .4s ease;
}

.ms-glass-card:hover {
  transform: translateY(-7px);
  border-color: rgba(255,255,255,.5);
}

.ms-glass-card-large {
  min-height: 330px;
}

.ms-card-index {
  color: #aaa;
  font-size: 10px;
  letter-spacing: .16em;
}

.ms-card-icon {
  width: 52px;
  height: 52px;
  margin: 36px 0 20px;

  display: grid;
  place-items: center;

  border: 1px solid #444;
  border-radius: 14px;

  background: #191919;
  color: #fff;
  font-size: 22px;
}

.ms-glass-card h3 {
  position: relative;
  z-index: 1;

  margin: 0 0 10px;

  font: 600 clamp(19px, 2vw, 25px)/1.2 'Manrope', sans-serif;
  letter-spacing: -.04em;
}

.ms-glass-card p {
  position: relative;
  z-index: 1;

  max-width: 330px;
  margin: 0;

  color: #aaa;
  font-size: 13px;
  line-height: 1.8;
}

.ms-card-orb {
  position: absolute;
  z-index: -1;

  width: 180px;
  height: 180px;
  right: -65px;
  bottom: -90px;

  border-radius: 50%;
  opacity: .25;
  filter: grayscale(1);

  background: radial-gradient(
    circle,
    rgba(255,255,255,.5),
    transparent 70%
  );
}

/* =========================================
   PROBLEM SECTION
========================================= */

.ms-problem {
  overflow: hidden;
  background: #080808;
}

.ms-center-heading {
  max-width: 850px;
  margin: auto;
  text-align: center;
}

.ms-center-heading .ms-description {
  max-width: 620px;
  margin: 22px auto 0;
}

.ms-floating-space {
  position: relative;

  width: min(1000px, 100%);
  height: 350px;

  margin: 60px auto 35px;
}

.ms-float-item {
  position: absolute;

  display: flex;
  align-items: center;
  gap: 10px;

  padding: 15px 19px;

  border: 1px solid rgba(255,255,255,.2);
  border-radius: 12px;

  background: rgba(20,20,20,.85);
  backdrop-filter: blur(12px);

  color: #eee;
  font-size: 12px;
}

.ms-float-item svg {
  color: #fff;
  font-size: 18px;
}

.ms-float-item:nth-child(1) {
  left: 10%;
  top: 13%;
}

.ms-float-item:nth-child(2) {
  right: 13%;
  top: 4%;
}

.ms-float-item:nth-child(3) {
  left: 28%;
  top: 43%;
}

.ms-float-item:nth-child(4) {
  right: 25%;
  top: 48%;
}

.ms-float-item:nth-child(5) {
  left: 5%;
  bottom: 10%;
}

.ms-float-item:nth-child(6) {
  right: 7%;
  bottom: 12%;
}

.ms-orbit-dot {
  position: absolute;

  width: 4px;
  height: 4px;

  border-radius: 50%;
  background: white;
  box-shadow: 0 0 10px rgba(255,255,255,.5);
}

/* =========================================
   PRODUCT PREVIEW
========================================= */

.ms-preview-frame {
  margin-top: 60px;
  padding: 14px;

  overflow: hidden;

  border: 1px solid #333;
  border-radius: 18px;

  background: #0b0b0b;
  box-shadow: 0 30px 100px rgba(0,0,0,.42);
}

.ms-preview-frame img {
  display: block;
  width: 100%;
  height: auto;
  filter: grayscale(1);
}

.ms-preview-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 8px 16px;
}

.ms-preview-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #666;
}

.ms-preview-label {
  margin-left: 12px;
  color: #777;
  font-size: 10px;
  letter-spacing: .15em;
}

/* =========================================
   PRODUCT MOCKUP
========================================= */

.ms-product-mock {
  display: grid;
  grid-template-columns: 220px 1fr;

  min-height: 470px;
  overflow: hidden;

  border: 1px solid rgba(255,255,255,.1);
  border-radius: 13px;

  background: #101010;
  color: #f4f4f4;
}

.ms-mock-sidebar {
  display: flex;
  flex-direction: column;
  gap: 20px;

  padding: 26px 18px;

  border-right: 1px solid rgba(255,255,255,.08);
  background: #0c0c0c;

  color: #999;
  font-size: 12px;
}

.ms-mock-brand {
  display: flex;
  align-items: center;
  gap: 9px;
  margin-bottom: 25px;

  color: #fff;
  font-size: 14px;
  font-weight: 700;
}

.ms-mock-brand svg,
.ms-mock-search svg {
  color: #fff;
}

.ms-mock-active {
  padding: 11px;
  border-radius: 8px;
  background: #242424;
  color: white;
}

.ms-mock-main {
  min-width: 0;
  padding: 30px;
}

.ms-mock-top,
.ms-mock-bottom {
  display: flex;
  align-items: center;
  justify-content: space-between;

  color: #929292;
  font-size: 10px;
  letter-spacing: .12em;
}

.ms-mock-avatar {
  width: 34px;
  height: 34px;

  display: grid;
  place-items: center;

  border-radius: 50%;
  background: #333;
  color: white;
}

.ms-mock-main h3 {
  margin: 30px 0 20px;
  font: 600 clamp(21px, 2.5vw, 30px)/1.2 'Manrope', sans-serif;
  letter-spacing: -.04em;
}

.ms-mock-main h3 span {
  display: block;
  margin-top: 8px;

  color: #929292;
  font: 400 14px 'DM Sans', sans-serif;
  letter-spacing: 0;
}

.ms-mock-search {
  display: flex;
  align-items: center;
  gap: 12px;

  padding: 17px;

  border: 1px solid #444;
  border-radius: 10px;
  background: rgba(255,255,255,.04);

  color: #aaa;
  font-size: 12px;
}

.ms-mock-stats {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 12px;
  margin: 24px 0 34px;
}

.ms-mock-stats div {
  padding: 17px;

  border: 1px solid rgba(255,255,255,.09);
  border-radius: 10px;

  background: rgba(255,255,255,.035);
}

.ms-mock-stats small,
.ms-mock-stats strong,
.ms-mock-stats em {
  display: block;
}

.ms-mock-stats small {
  color: #aaa;
  font-size: 10px;
  letter-spacing: .12em;
}

.ms-mock-stats strong {
  margin: 14px 0 5px;
  font-size: 14px;
}

.ms-mock-stats em {
  color: #858585;
  font-size: 11px;
  font-style: normal;
}

.ms-mock-bottom {
  margin-bottom: 14px;
}

.ms-mock-tiles {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 12px;
}

.ms-mock-tiles i {
  display: block;
  height: 90px;

  border: 1px solid rgba(255,255,255,.08);
  border-radius: 9px;

  background: linear-gradient(145deg, #292929, #111);
}

/* =========================================
   CTA
========================================= */

.ms-cta {
  position: relative;
  overflow: hidden;

  padding: 145px 20px;
  border-top: 1px solid rgba(255,255,255,.08);

  background: #080808;
  text-align: center;
}

.ms-cta-content {
  position: relative;
  z-index: 2;
}

.ms-cta-grid {
  position: absolute;
  inset: 0;
  opacity: .12;

  background-image:
    linear-gradient(rgba(255,255,255,.07) 1px, transparent 1px),
    linear-gradient(90deg,rgba(255,255,255,.07) 1px, transparent 1px);

  background-size: 55px 55px;
  mask-image: radial-gradient(ellipse at center, #000, transparent 70%);
}

.ms-cta-orbit {
  position: absolute;
  left: 50%;
  top: 5%;

  border: 1px solid rgba(255,255,255,.13);
  border-radius: 50%;
  transform: translateX(-50%);
  pointer-events: none;
}

.ms-cta-orbit-one {
  width: 650px;
  height: 360px;
  animation: ms-orbit 24s linear infinite;
}

.ms-cta-orbit-two {
  width: 850px;
  height: 460px;
  top: -2%;
  animation: ms-orbit 32s linear infinite reverse;
}

@keyframes ms-orbit {
  to {
    transform: translateX(-50%) rotate(360deg);
  }
}

.ms-cta-title {
  margin: 30px auto 0;

  font: 500 clamp(38px, 6vw, 82px)/1.04 'Manrope', sans-serif;
  letter-spacing: -.065em;
}

.ms-cta-description {
  max-width: 560px;
  margin: 25px auto 30px;
}

.ms-cta-button {
  min-width: 190px;
}

/* =========================================
   FOOTER
========================================= */

.ms-footer {
  padding: 55px 0 25px;
  border-top: 1px solid rgba(255,255,255,.1);
  background: #070707;
}

.ms-footer-main {
  display: grid;
  grid-template-columns: 1.5fr 1fr 1fr;
  gap: 50px;
  padding-bottom: 55px;
}

.ms-footer-brand p {
  margin-top: 18px;
  color: #858585;
  font-size: 13px;
}

.ms-footer-nav {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 15px;

  color: #aaa;
  font-size: 13px;
}

.ms-footer-nav > span {
  margin-bottom: 6px;
  color: #858585;
  font-size: 10px;
  letter-spacing: .17em;
}

.ms-footer-nav button {
  display: flex;
  align-items: center;
  gap: 8px;

  padding: 0;
  border: 0;

  background: transparent;
  color: inherit;
  font: inherit;
}

.ms-footer-bottom {
  display: flex;
  justify-content: space-between;
  gap: 20px;

  padding-top: 22px;
  border-top: 1px solid rgba(255,255,255,.08);

  color: #777;
  font-size: 11px;
}

.ms-footer-bottom a {
  color: #aaa;
  letter-spacing: .12em;
}

/* =========================================
   TABLET AND MOBILE
========================================= */

@media (max-width: 900px) {
  .ms-nav-links {
    gap: 14px;
    font-size: 11px;
  }

  .ms-nav {
    padding-inline: 18px;
  }

  .ms-connected-cards {
    grid-template-columns: 1fr 1fr;
  }

  .ms-glass-card-large {
    grid-column: 1 / -1;
  }
}

@media (max-width: 760px) {
  .ms-container {
    width: calc(100% - 36px);
  }

  .ms-section {
    padding: 80px 0;
  }

  .ms-nav {
    top: 10px;
    width: calc(100% - 24px);
    height: 60px;
    padding: 0 15px;
  }

  .ms-nav-links,
  .ms-nav-actions {
    display: none;
  }

  .ms-mobile-toggle {
    display: block;
  }

  .ms-mobile-menu {
    position: absolute;
    top: calc(100% + 8px);
    left: 0;
    right: 0;

    display: flex;
    flex-direction: column;
    gap: 20px;

    padding: 22px;

    border: 1px solid #333;
    border-radius: 12px;

    background: rgba(12,12,12,.97);
    backdrop-filter: blur(20px);

    color: #ccc;
    font-size: 13px;
  }

  .ms-mobile-menu .ms-button {
    width: 100%;
  }

  .ms-hero {
    padding-top: 135px;
  }

  .ms-hero-title {
    font-size: clamp(42px, 9vw, 65px);
  }

  .ms-hero-description {
    font-size: 14px;
  }

  .ms-sphere-area {
    height: 360px;
  }

  .ms-memory-console {
    width: calc(100% - 32px);
    padding: 17px;
  }

  .ms-console-top {
    font-size: 11px;
  }

  .ms-console-bottom {
    gap: 12px;
    margin-top: 18px;
    font-size: 9px;
  }

  .ms-strip {
    grid-template-columns: repeat(3, 1fr);
  }

  .ms-strip-item {
    min-height: 60px;
    padding: 14px 5px;
    font-size: 9px;
  }

  .ms-strip-item:nth-child(3) {
    border-right: 0;
  }

  .ms-strip-item:nth-child(n+4) {
    border-top: 1px solid rgba(255,255,255,.09);
  }

  .ms-connected-grid {
    grid-template-columns: 1fr;
    gap: 24px;
  }

  .ms-connected-cards {
    grid-template-columns: 1fr;
    gap: 14px;
  }

  .ms-glass-card,
  .ms-glass-card-large {
    min-height: 260px;
    grid-column: auto;
  }

  .ms-floating-space {
    height: 310px;
  }

  .ms-float-item {
    padding: 10px 12px;
    font-size: 10px;
  }

  .ms-product-mock {
    grid-template-columns: 1fr;
  }

  .ms-mock-sidebar {
    display: none;
  }

  .ms-mock-main {
    padding: 20px;
  }

  .ms-mock-stats {
    grid-template-columns: 1fr;
  }

  .ms-mock-tiles {
    grid-template-columns: repeat(2, 1fr);
  }

  .ms-footer-main {
    grid-template-columns: 1fr 1fr;
    gap: 32px 20px;
  }

  .ms-footer-brand {
    grid-column: 1 / -1;
  }

  .ms-footer-bottom {
    flex-direction: column;
  }

  .ms-cta {
    padding: 110px 18px;
  }

  .ms-cta-title {
    font-size: clamp(36px, 9vw, 55px);
  }
}

@media (max-width: 420px) {
  .ms-hero-title {
    font-size: 43px;
  }

  .ms-hero-buttons {
    flex-direction: column;
    align-items: stretch;
    padding-inline: 18px;
  }

  .ms-sphere-area {
    height: 320px;
  }

  .ms-console-bottom {
    gap: 10px;
  }

  .ms-strip {
    grid-template-columns: repeat(2, 1fr);
  }

  .ms-strip-item:nth-child(3) {
    border-right: 1px solid rgba(255,255,255,.09);
  }

  .ms-strip-item:nth-child(n+3) {
    border-top: 1px solid rgba(255,255,255,.09);
  }
}

/* =========================================
   ACCESSIBILITY
========================================= */

@media (prefers-reduced-motion: reduce) {
  .ms-home *,
  .ms-home *::before,
  .ms-home *::after {
    animation-duration: .01ms !important;
    animation-iteration-count: 1 !important;
    scroll-behavior: auto !important;
    transition-duration: .01ms !important;
  }
}

      `}
      </style>

      {/* NAVIGATION */}
      <nav className="ms-nav">
        <a href="#home" className="ms-logo">
          <img src={logo} width={60} height={60} />

          <span>
            memosphere<span style={{ color: "#888" }}>ai</span>
          </span>
        </a>

        <div className="ms-nav-links">
          <a href="#home">Home</a>
          <a href="#features">Features</a>
          <a href="#features">What it remembers</a>
          <a href="#preview">Experience</a>
        </div>

        <div className="ms-nav-actions">
          <button className="ms-nav-login" onClick={openLogin}>
            Log in
          </button>
          <button className="ms-nav-cta" onClick={openLogin}>
            Get Started ↗
          </button>
        </div>

        <button
          className="ms-mobile-toggle"
          onClick={() => setMobileMenu(!mobileMenu)}
          aria-label="Toggle navigation"
        >
          {mobileMenu ? <FiX /> : <FiMenu />}
        </button>

        {mobileMenu && (
          <div className="ms-mobile-menu">
            <a href="#home" onClick={() => setMobileMenu(false)}>
              Home
            </a>
            <a href="#features" onClick={() => setMobileMenu(false)}>
              Features
            </a>
            <a href="#features" onClick={() => setMobileMenu(false)}>
              What it remembers
            </a>
            <a href="#preview" onClick={() => setMobileMenu(false)}>
              Experience
            </a>
            <button className="ms-button ms-button-light" onClick={openLogin}>
              Get Started <FiArrowRight />
            </button>
          </div>
        )}
      </nav>

      {/* HERO */}
      <section id="home" ref={heroRef} className="ms-hero">
        {/* BACKGROUND SPHERE */}
        <div className="ms-hero-sphere" aria-hidden="true">
          <ParticleSphere />
          <div className="ms-sphere-overlay" />
        </div>

        {/* HERO CONTENT */}
        <motion.div
          className="ms-hero-content ms-container"
          style={{ y: heroY, opacity: heroOpacity }}
        >
          <motion.h1
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.35, duration: 1 }}
            className="ms-display ms-hero-title"
          >
            Your life has a
            <br />
            <span className="ms-gradient-text">memory layer.</span>
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.5, duration: 0.8 }}
            className="ms-hero-description"
          >
            Meet the personal AI that connects your photos, videos, documents
            and conversations — so the things that matter are always within
            reach.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.65, duration: 0.8 }}
            className="ms-hero-buttons"
          >
            <button className="ms-button ms-button-light" onClick={openLogin}>
              Get Started <FiArrowRight />
            </button>

            <a href="#preview" className="ms-button ms-button-dark">
              See the experience <FiArrowUpRight />
            </a>
          </motion.div>

          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 1.1, duration: 1 }}
            className="ms-hero-caption"
          >
            <span className="ms-caption-line" />
            YOUR PERSONAL INTELLIGENCE SPACE
            <span className="ms-caption-line" />
          </motion.div>
        </motion.div>
      </section>

      {/* MEMORY STRIP */}
      <section id="features" className="ms-container">
        <div className="ms-strip">
          {memoryTypes.map((item) => (
            <div className="ms-strip-item" key={item.title}>
              {item.icon} {item.title}
            </div>
          ))}
        </div>
      </section>

      {/* CONNECTED MEMORY */}
      <section className="ms-section ms-connected">
        <div className="ms-container ms-connected-grid">
          <Reveal>
            <p className="ms-label">/ EVERYTHING, IN CONTEXT</p>
            <h2 className="ms-display ms-heading" style={{ marginTop: 18 }}>
              Not another folder.
              <br />
              <span className="ms-gradient-text">
                A memory that understands.
              </span>
            </h2>
          </Reveal>
          <Reveal delay={0.16}>
            <p className="ms-description ms-connected-copy">
              MemoSphereAI brings scattered personal information into one
              connected space. Search naturally, recognize people and retrieve
              details with context — not endless scrolling.
            </p>
            <a href="#preview" className="ms-inline-link">
              Explore your memory space <FiArrowUpRight />
            </a>
          </Reveal>
        </div>
        <div className="ms-container ms-connected-cards">
          <Reveal>
            <div className="ms-glass-card ms-glass-card-large">
              <span className="ms-card-index">01 / REMEMBER</span>
              <div className="ms-card-icon">
                <FiImage />
              </div>
              <h3>Every format. One home.</h3>
              <p>
                Photos, videos, documents and audio come together in your
                personal memory space.
              </p>
              <div className="ms-card-orb ms-card-orb-one" />
            </div>
          </Reveal>
          <Reveal delay={0.1}>
            <div className="ms-glass-card">
              <span className="ms-card-index">02 / RECOGNIZE</span>
              <div className="ms-card-icon">
                <FiUsers />
              </div>
              <h3>People, not just files.</h3>
              <p>
                Find moments through the people and faces connected to them.
              </p>
              <div className="ms-card-orb ms-card-orb-two" />
            </div>
          </Reveal>
          <Reveal delay={0.2}>
            <div className="ms-glass-card">
              <span className="ms-card-index">03 / RETRIEVE</span>
              <div className="ms-card-icon">
                <FiMessageSquare />
              </div>
              <h3>Ask. Find. Understand.</h3>
              <p>
                Use natural language to bring the right memory back into focus.
              </p>
              <div className="ms-card-orb ms-card-orb-three" />
            </div>
          </Reveal>
        </div>
      </section>

      {/* PROBLEM */}
      <section className="ms-section ms-problem">
        <div className="ms-container">
          <Reveal className="ms-center-heading">
            <p className="ms-label">/ THE PROBLEM</p>
            <h2 className="ms-display ms-heading" style={{ marginTop: 18 }}>
              Your memories are
              <br />
              <span className="ms-gradient-text">
                everywhere. Your AI isn't.
              </span>
            </h2>
            <p className="ms-description">
              Photos in one place. Documents in another. Important details
              scattered across your digital life. Your memories deserve a
              connected home.
            </p>
          </Reveal>

          <div className="ms-floating-space">
            {[
              { icon: <FiImage />, title: "Photos & Albums" },
              { icon: <FiFileText />, title: "Documents & Files" },
              { icon: <FiVideo />, title: "Videos & Moments" },
              { icon: <FiUsers />, title: "People & Faces" },
              { icon: <FiCalendar />, title: "Dates & Events" },
              { icon: <FiMessageSquare />, title: "Conversations" },
            ].map((item, i) => (
              <motion.div
                key={item.title}
                className="ms-float-item"
                animate={{
                  y: [0, i % 2 === 0 ? -12 : 12, 0],
                  rotate: [0, i % 2 === 0 ? 2 : -2, 0],
                }}
                transition={{
                  duration: 5 + i,
                  repeat: Infinity,
                  ease: "easeInOut",
                }}
              >
                {item.icon} {item.title}
              </motion.div>
            ))}

            {[15, 34, 52, 69, 84].map((left, i) => (
              <motion.span
                key={left}
                className="ms-orbit-dot"
                style={{ left: `${left}%`, top: `${15 + (i % 3) * 29}%` }}
                animate={{ opacity: [0.2, 1, 0.2], scale: [0.8, 1.6, 0.8] }}
                transition={{ duration: 3 + i, repeat: Infinity }}
              />
            ))}
          </div>
        </div>
      </section>

      {/* PRODUCT PREVIEW */}
      <section id="preview" className="ms-section">
        <div className="ms-container">
          <Reveal className="ms-center-heading">
            <p className="ms-label">/ THE EXPERIENCE</p>
            <h2 className="ms-display ms-heading" style={{ marginTop: 18 }}>
              Meet Your Memory Space.
            </h2>
            <p className="ms-description">
              A simple interface for a more intelligent way to explore your
              personal digital world.
            </p>
          </Reveal>

          <Reveal>
            <motion.div
              className="ms-preview-frame"
              whileHover={{ y: -5 }}
              transition={{ duration: 0.4 }}
            >
              <img src={dashboardImg} />
            </motion.div>
          </Reveal>
        </div>
      </section>

      {/* CTA */}
      <section className="ms-cta">
        <div className="ms-cta-grid" aria-hidden="true" />
        <div className="ms-cta-orbit ms-cta-orbit-one" />
        <div className="ms-cta-orbit ms-cta-orbit-two" />
        <div className="ms-cta-content ms-container">
          <Reveal>
            <h2 className="ms-display ms-cta-title">
              Your life is full of moments.
              <br />
              <span className="ms-gradient-text">Make every one findable.</span>
            </h2>
            <p className="ms-description ms-cta-description">
              Start building a more connected relationship with your memories.
              Everything important, a little closer.
            </p>
            <button
              className="ms-button ms-button-light ms-cta-button"
              onClick={openLogin}
            >
              Enter MemoSphereAI <FiArrowUpRight />
            </button>
          </Reveal>
        </div>
      </section>

      {/* FOOTER */}
      <footer className="ms-footer">
        <div className="ms-container">
          <div className="ms-footer-main">
            <div className="ms-footer-brand">
              <a href="#home" className="ms-logo">
                <img src={logo} width={60} height={60} />
                <span>
                  memosphere<span style={{ color: "#aaa" }}>ai</span>
                </span>
              </a>
              <p>Your personal memory, connected.</p>
            </div>
            <div className="ms-footer-nav">
              <span>EXPLORE</span>
              <a href="#home">Home</a>
              <a href="#features">Memory types</a>
              <a href="#preview">Product experience</a>
            </div>
            <div className="ms-footer-nav">
              <span>GET STARTED</span>
              <button onClick={openLogin}>
                Log in <FiArrowUpRight />
              </button>
              <button onClick={openLogin}>
                Create your space <FiArrowUpRight />
              </button>
            </div>
          </div>
          <div className="ms-footer-bottom">
            <span>
              © {new Date().getFullYear()} MemoSphereAI. All rights reserved.
            </span>
            <a href="#home">BACK TO TOP ↑</a>
          </div>
        </div>
      </footer>

      {/* EXISTING LOGIN MODAL */}
      {showLogin && <LoginModel onClose={() => setShowLogin(false)} />}
    </div>
  );
};

export default Home;
