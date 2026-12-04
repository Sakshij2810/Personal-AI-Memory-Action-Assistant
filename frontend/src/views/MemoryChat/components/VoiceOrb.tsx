import { useEffect, useRef } from "react";
import type { VoiceStatus } from "../../../services/voice/gemini-live.client";
import { useTheme } from "../../../contexts/ThemeContext";

interface VoiceOrbProps {
  status: VoiceStatus;
}

interface Particle {
  angle: number;
  radius: number;
  size: number;
  alpha: number;
  speed: number;
}

export default function VoiceOrb({ status }: VoiceOrbProps) {
  const { theme } = useTheme();
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;

    let frame = 0;
    let width = 0;
    let height = 0;
    let time = 0;
    const isDark = theme === "dark";
    const particleColor = isDark ? "255,255,255" : "25,25,25";
    const lineColor = isDark ? "255,255,255" : "35,35,35";

    const active = ["listening", "processing", "speaking"].includes(status);
    const speaking = status === "speaking";
    const energy = speaking ? 1.35 : status === "listening" ? 1.12 :
      status === "processing" ? 0.78 : 0.38;

    const particles: Particle[] = Array.from({ length: 300 }, () => ({
      angle: Math.random() * Math.PI * 2,
      radius: 0.2 + Math.random() * 0.76,
      size: 0.4 + Math.random() * 1.3,
      alpha: 0.16 + Math.random() * 0.52,
      speed: 0.15 + Math.random() * 0.75,
    }));

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = rect.width;
      height = rect.height;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const draw = () => {
      if (!width || !height) return;

      time += active ? 0.018 : 0.007;
      context.clearRect(0, 0, width, height);

      const cx = width / 2;
      const cy = height / 2;
      const radius = Math.min(width, height) * 0.345;
      const motion = active ? 1 : 0.42;

      // Soft grey atmosphere.
      const atmosphere = context.createRadialGradient(
        cx, cy, radius * 0.1, cx, cy, radius * 1.65,
      );
      atmosphere.addColorStop(0, isDark ? "rgba(255,255,255,0.075)" : "rgba(40,40,40,0.075)");
      atmosphere.addColorStop(0.55, isDark ? "rgba(255,255,255,0.035)" : "rgba(80,80,80,0.035)");
      atmosphere.addColorStop(1, "rgba(0,0,0,0)");
      context.fillStyle = atmosphere;
      context.fillRect(0, 0, width, height);

      // Transparent glass-like sphere.
      const sphere = context.createRadialGradient(
        cx - radius * 0.35, cy - radius * 0.42, radius * 0.04,
        cx, cy, radius,
      );
      sphere.addColorStop(0, isDark ? "rgba(255,255,255,0.22)" : "rgba(255,255,255,0.18)");
      sphere.addColorStop(0.55, isDark ? "rgba(255,255,255,0.075)" : "rgba(120,120,120,0.045)");
      sphere.addColorStop(0.9, isDark ? "rgba(255,255,255,0.035)" : "rgba(60,60,60,0.025)");
      sphere.addColorStop(1, isDark ? "rgba(255,255,255,0.10)" : "rgba(30,30,30,0.10)");

      context.beginPath();
      context.arc(cx, cy, radius, 0, Math.PI * 2);
      context.fillStyle = sphere;
      context.fill();

      // Visible outer rim with a subtle highlight.
      context.beginPath();
      context.arc(cx, cy, radius, 0, Math.PI * 2);
      context.strokeStyle = isDark ? "rgba(255,255,255,0.38)" : "rgba(25,25,25,0.38)";
      context.lineWidth = 1.15;
      context.stroke();

      context.beginPath();
      context.arc(cx, cy, radius - 2, -Math.PI * 0.85, -Math.PI * 0.12);
      context.strokeStyle = isDark ? "rgba(255,255,255,0.95)" : "rgba(255,255,255,0.85)";
      context.lineWidth = 1;
      context.stroke();

      // Elliptical contour inside the sphere.
      context.beginPath();
      context.ellipse(cx, cy, radius * 0.98, radius * 0.34, -0.16, 0, Math.PI * 2);
      context.strokeStyle = isDark ? "rgba(255,255,255,0.16)" : "rgba(40,40,40,0.16)";
      context.lineWidth = 0.8;
      context.stroke();

      // Floating particles inside the orb.
      for (const particle of particles) {
        const angle = particle.angle + time * particle.speed * motion;
        const x = cx + Math.cos(angle) * radius * particle.radius;
        const y = cy + Math.sin(angle) * radius * particle.radius * 0.92;
        const twinkle = 0.65 + Math.sin(time * 2 + particle.angle) * 0.35;

        context.beginPath();
        context.arc(x, y, particle.size, 0, Math.PI * 2);
        context.fillStyle = `rgba(${particleColor},${particle.alpha * twinkle})`;
        context.fill();
      }

      // Flowing particle wave, extending beyond both sides of the sphere.
      const layers = [
        { amplitude: 0.23, frequency: 2.1, phase: 0, opacity: 0.72, size: 0.95 },
        { amplitude: 0.15, frequency: 2.8, phase: 1.4, opacity: 0.48, size: 0.8 },
        { amplitude: 0.31, frequency: 1.55, phase: 2.5, opacity: 0.38, size: 0.7 },
        { amplitude: 0.10, frequency: 4.2, phase: 0.8, opacity: 0.48, size: 0.65 },
      ];

      const waveWidth = width * 1.02;

      layers.forEach((layer, layerIndex) => {
        for (let i = 0; i < 310; i++) {
          const progress = i / 309;
          const x = cx - waveWidth / 2 + progress * waveWidth;
          const normalizedX = (x - cx) / (waveWidth / 2);
          const envelope = Math.exp(-normalizedX * normalizedX * 2.1);

          const primary = Math.sin(
            progress * Math.PI * 2 * layer.frequency +
            time * (speaking ? 3.2 : 1.65) + layer.phase,
          );
          const secondary = Math.sin(
            progress * Math.PI * 5.5 - time * 1.4 + layer.phase,
          ) * 0.22;
          const turbulence = Math.sin(
            progress * 31 + time * 2.2 + layerIndex,
          ) * 0.035;

          const y = cy + (primary + secondary) *
            radius * layer.amplitude * energy * envelope +
            turbulence * radius;

          const spread = (1 - envelope) * radius * 0.075;
          const offset = Math.sin(i * 12.9898 + time * 2) * spread;
          const alpha = Math.max(
            0.035,
            layer.opacity * envelope *
              (0.55 + 0.45 * Math.sin(i * 0.19 + time * 3)),
          );
          const size = layer.size *
            (0.55 + 0.65 * Math.abs(Math.sin(i * 0.11 + time)));

          context.beginPath();
          context.arc(x, y + offset, size, 0, Math.PI * 2);
          context.fillStyle = `rgba(${particleColor},${alpha})`;
          context.fill();
        }
      });

      // Fine continuous strands add depth to the particle waveform.
      context.save();
      context.globalCompositeOperation = "source-over";
      context.lineWidth = 0.8;

      for (let strand = 0; strand < 7; strand++) {
        context.beginPath();

        for (let i = 0; i <= 180; i++) {
          const progress = i / 180;
          const x = cx - waveWidth / 2 + progress * waveWidth;
          const normalizedX = (x - cx) / (waveWidth / 2);
          const envelope = Math.exp(-normalizedX * normalizedX * 2);
          const wave = Math.sin(
            progress * Math.PI * (3.5 + strand * 0.19) +
            time * (speaking ? 3 : 1.4) + strand * 0.65,
          );
          const y = cy + wave * radius * 0.17 * energy * envelope +
            (strand - 3) * radius * 0.025 * envelope;

          if (i === 0) context.moveTo(x, y);
          else context.lineTo(x, y);
        }

        context.strokeStyle = `rgba(${lineColor},${isDark ? 0.20 + strand * 0.018 : 0.10 + strand * 0.014})`;
        context.stroke();
      }

      context.restore();

      // Soft central grey depth.
      const core = context.createRadialGradient(
        cx, cy, 0, cx, cy, radius * 0.55,
      );
      core.addColorStop(0, isDark ? "rgba(255,255,255,0.10)" : "rgba(70,70,70,0.09)");
      core.addColorStop(0.4, isDark ? "rgba(255,255,255,0.045)" : "rgba(90,90,90,0.035)");
      core.addColorStop(1, "rgba(255,255,255,0)");
      context.fillStyle = core;
      context.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);

      frame = requestAnimationFrame(draw);
    };

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    frame = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [status, theme]);

  return (
    <div className="relative h-[320px] w-[320px] sm:h-[360px] sm:w-[360px]">
      <canvas
        ref={canvasRef}
        aria-label="Animated monochrome voice assistant orb"
        role="img"
        className="h-full w-full"
      />
    </div>
  );
}
