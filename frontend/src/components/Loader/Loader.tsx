import { useEffect, useState } from "react";

const Loader = () => {
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  useEffect(() => {
    const interval = window.setInterval(() => {
      setElapsedSeconds((seconds) => seconds + 1);
    }, 1000);

    return () => window.clearInterval(interval);
  }, []);

  const minutes = Math.floor(elapsedSeconds / 60)
    .toString()
    .padStart(2, "0");

  const seconds = (elapsedSeconds % 60).toString().padStart(2, "0");

  return (
    <main className="ms-loader">
      <div className="ms-universe">
        {/* Background */}
        <div className="ms-stars ms-stars-one" />
        <div className="ms-stars ms-stars-two" />
        <div className="ms-ambient-glow" />

        {/* Orbital system */}
        <div className="ms-orbit-system">
          <div className="ms-orbit ms-orbit-one" />
          <div className="ms-orbit ms-orbit-two" />
          <div className="ms-orbit ms-orbit-three" />
          <div className="ms-orbit ms-orbit-four" />

          <div className="ms-orbit-core">
            <span className="ms-core-letter">M</span>
          </div>

          <span className="ms-orbit-star ms-star-top">✦</span>
          <span className="ms-orbit-star ms-star-right">·</span>
          <span className="ms-orbit-star ms-star-left">·</span>
        </div>

        {/* Branding */}
        <div className="ms-loader-brand">
          <div className="ms-brand-symbol">M</div>
          <span>
            memosphere<span className="ms-brand-muted">ai</span>
          </span>
        </div>

        {/* Loading content */}
        <section className="ms-loader-content">
          <div className="ms-loader-eyebrow">
            <span className="ms-status-dot" />
            ESTABLISHING CONNECTION
          </div>

          <h1>
            Your space is
            <br />
            <span>awakening.</span>
          </h1>

          <p className="ms-loader-description">
            Connecting your intelligent memory space.
            <br />
            This may take a few moments.
          </p>

          {/* Elapsed time */}
          <div className="ms-elapsed">
            <span>TIME ELAPSED</span>
            <strong>
              {minutes}:{seconds}
            </strong>
          </div>

          {/* Indeterminate progress */}
          <div
            className="ms-progress-track"
            role="progressbar"
            aria-label="Connecting to MemoSphereAI"
            aria-valuetext="Connection in progress"
          >
            <div className="ms-progress-indicator" />
          </div>

          <p className="ms-loader-footer">
            Please keep this page open.
            <br />
            You'll enter automatically once we're ready.
          </p>
        </section>

        {/* Bottom branding */}
        <div className="ms-loader-bottom">
          <span>PERSONAL INTELLIGENCE</span>
          <span className="ms-bottom-divider" />
          <span>ONE INTELLIGENT SPACE</span>
        </div>
      </div>

      <style>{`
        .ms-loader {
          position: fixed;
          inset: 0;
          z-index: 99999;
          overflow: hidden;
          min-height: 100vh;
          background: #050505;
          color: #fff;
          font-family: inherit;
        }

        .ms-universe {
          position: relative;
          display: flex;
          align-items: center;
          justify-content: center;
          min-height: 100vh;
          width: 100%;
          overflow: hidden;
          isolation: isolate;
        }

        .ms-ambient-glow {
          position: absolute;
          width: min(75vw, 700px);
          height: min(75vw, 700px);
          border-radius: 50%;
          background: radial-gradient(
            circle,
            rgba(255,255,255,0.075),
            rgba(255,255,255,0.025) 35%,
            transparent 70%
          );
          filter: blur(35px);
          pointer-events: none;
        }

        .ms-stars {
          position: absolute;
          inset: 0;
          pointer-events: none;
          background-image:
            radial-gradient(1px 1px at 15% 25%, #ffffff90 99%, transparent),
            radial-gradient(1px 1px at 80% 20%, #ffffff70 99%, transparent),
            radial-gradient(1px 1px at 70% 75%, #ffffff60 99%, transparent),
            radial-gradient(1px 1px at 25% 80%, #ffffff80 99%, transparent),
            radial-gradient(1px 1px at 50% 12%, #ffffff70 99%, transparent),
            radial-gradient(1px 1px at 90% 55%, #ffffff60 99%, transparent),
            radial-gradient(1px 1px at 10% 60%, #ffffff60 99%, transparent);
        }

        .ms-stars-two {
          opacity: 0.35;
          transform: scale(1.2);
          animation: ms-twinkle 6s ease-in-out infinite alternate;
        }

        /* Orbital system */

        .ms-orbit-system {
          position: absolute;
          left: 50%;
          top: 42%;
          width: min(90vw, 540px);
          height: min(90vw, 540px);
          transform: translate(-50%, -50%);
          display: flex;
          align-items: center;
          justify-content: center;
          pointer-events: none;
        }

        .ms-orbit {
          position: absolute;
          width: 100%;
          height: 37%;
          border: 1px solid rgba(255,255,255,0.19);
          border-radius: 50%;
          box-shadow: 0 0 18px rgba(255,255,255,0.025);
        }

        .ms-orbit-one {
          transform: rotate(-12deg);
          animation: ms-orbit-spin 24s linear infinite;
        }

        .ms-orbit-two {
          width: 92%;
          height: 31%;
          transform: rotate(12deg);
          border-color: rgba(255,255,255,0.12);
          animation: ms-orbit-spin-reverse 30s linear infinite;
        }

        .ms-orbit-three {
          width: 75%;
          height: 25%;
          transform: rotate(-4deg);
          border-color: rgba(255,255,255,0.09);
        }

        .ms-orbit-four {
          width: 115%;
          height: 44%;
          transform: rotate(5deg);
          border-color: rgba(255,255,255,0.07);
          animation: ms-orbit-spin 38s linear infinite;
        }

        .ms-orbit-core {
          position: relative;
          z-index: 2;
          display: flex;
          align-items: center;
          justify-content: center;
          width: 118px;
          height: 118px;
          border: 1px solid rgba(255,255,255,0.22);
          border-radius: 50%;
          background: radial-gradient(
            circle,
            #242424,
            #101010 60%,
            #050505
          );
          box-shadow:
            0 0 35px rgba(255,255,255,0.09),
            inset 0 0 30px rgba(255,255,255,0.035);
        }

        .ms-core-letter {
          font-size: 53px;
          font-weight: 300;
          letter-spacing: -5px;
          color: #fff;
          text-shadow: 0 0 25px rgba(255,255,255,0.35);
        }

        .ms-orbit-star {
          position: absolute;
          color: #fff;
          text-shadow: 0 0 12px #fff;
        }

        .ms-star-top {
          top: 29%;
          left: 49%;
          font-size: 19px;
          animation: ms-twinkle 3s ease-in-out infinite alternate;
        }

        .ms-star-right {
          right: 5%;
          top: 49%;
          font-size: 30px;
        }

        .ms-star-left {
          left: 4%;
          top: 44%;
          font-size: 30px;
        }

        /* Branding */

        .ms-loader-brand {
          position: absolute;
          top: 42px;
          display: flex;
          align-items: center;
          gap: 11px;
          font-size: 19px;
          font-weight: 600;
          letter-spacing: -0.7px;
        }

        .ms-brand-symbol {
          width: 34px;
          height: 34px;
          display: grid;
          place-items: center;
          border: 1px solid rgba(255,255,255,0.3);
          border-radius: 9px;
          font-size: 19px;
          font-weight: 400;
        }

        .ms-brand-muted {
          color: #777;
        }

        /* Main content */

        .ms-loader-content {
          position: relative;
          z-index: 5;
          width: min(90%, 430px);
          margin-top: 270px;
          text-align: center;
        }

        .ms-loader-eyebrow {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 9px;
          margin-bottom: 23px;
          color: #929292;
          font-size: 9px;
          font-weight: 600;
          letter-spacing: 3px;
        }

        .ms-status-dot {
          width: 6px;
          height: 6px;
          border-radius: 50%;
          background: #eee;
          box-shadow: 0 0 10px #fff;
          animation: ms-pulse 2s ease-in-out infinite;
        }

        .ms-loader-content h1 {
          margin: 0;
          font-size: clamp(32px, 5vw, 45px);
          line-height: 1.13;
          font-weight: 400;
          letter-spacing: -2px;
          color: #fff;
        }

        .ms-loader-content h1 span {
          color: #777;
        }

        .ms-loader-description {
          margin: 17px 0 0;
          color: #999;
          font-size: 13px;
          line-height: 1.8;
        }

        /* Timer */

        .ms-elapsed {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 17px;
          margin-top: 30px;
        }

        .ms-elapsed span {
          color: #777;
          font-size: 9px;
          letter-spacing: 2px;
        }

        .ms-elapsed strong {
          color: #eee;
          font-family: monospace;
          font-size: 18px;
          font-weight: 400;
          letter-spacing: 2px;
          font-variant-numeric: tabular-nums;
        }

        /* Progress */

        .ms-progress-track {
          position: relative;
          width: 100%;
          height: 2px;
          margin-top: 25px;
          overflow: hidden;
          background: rgba(255,255,255,0.13);
        }

        .ms-progress-indicator {
          position: absolute;
          top: 0;
          left: 0;
          width: 30%;
          height: 100%;
          background: #fff;
          box-shadow: 0 0 12px rgba(255,255,255,0.7);
          animation: ms-progress 2s ease-in-out infinite;
        }

        .ms-loader-footer {
          margin-top: 21px;
          color: #686868;
          font-size: 11px;
          line-height: 1.9;
        }

        .ms-loader-bottom {
          position: absolute;
          bottom: 27px;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 12px;
          color: #555;
          font-size: 8px;
          letter-spacing: 2px;
        }

        .ms-bottom-divider {
          width: 22px;
          height: 1px;
          background: #555;
        }

        /* Animations */

        @keyframes ms-orbit-spin {
          from { rotate: 0deg; }
          to { rotate: 360deg; }
        }

        @keyframes ms-orbit-spin-reverse {
          from { rotate: 360deg; }
          to { rotate: 0deg; }
        }

        @keyframes ms-progress {
          0% { transform: translateX(-110%); }
          100% { transform: translateX(440%); }
        }

        @keyframes ms-pulse {
          0%, 100% { opacity: 0.45; }
          50% { opacity: 1; }
        }

        @keyframes ms-twinkle {
          from { opacity: 0.25; }
          to { opacity: 0.9; }
        }

        /* Mobile */

        @media (max-width: 600px) {
          .ms-orbit-system {
            top: 36%;
            width: 115vw;
            height: 115vw;
          }

          .ms-orbit-core {
            width: 94px;
            height: 94px;
          }

          .ms-core-letter {
            font-size: 43px;
          }

          .ms-loader-content {
            margin-top: 205px;
          }

          .ms-loader-brand {
            top: 28px;
          }

          .ms-loader-bottom {
            bottom: 18px;
            font-size: 7px;
            letter-spacing: 1.3px;
          }
        }

        @media (prefers-reduced-motion: reduce) {
          .ms-loader *,
          .ms-loader *::before,
          .ms-loader *::after {
            animation-duration: 0.01ms !important;
            animation-iteration-count: 1 !important;
          }
        }
      `}</style>
    </main>
  );
};

export default Loader;
