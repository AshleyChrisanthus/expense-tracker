import React, { useEffect, useState } from 'react';
import { SKY_PALETTES } from './atmosphereService';
import { useResponsiveUi } from './ResponsiveUiContext';

const STAR_PARTICLES = Array.from({ length: 32 }, (_, i) => ({
  key: i,
  top: `${(i * 19 + 7) % 72}%`,
  left: `${(i * 31 + 11) % 94}%`,
  width: `${(i % 2) + 1.5}px`,
  height: `${(i % 2) + 1.5}px`,
  animationDelay: `${(i % 7) * 0.6}s`,
}));

const RAIN_PARTICLES = Array.from({ length: 24 }, (_, i) => ({
  key: i,
  left: `${(i * 4.3) % 100}%`,
  animationDuration: `${0.95 + (i % 4) * 0.15}s`,
  animationDelay: `${(i % 9) * 0.12}s`,
}));

const SNOW_PARTICLES = Array.from({ length: 20 }, (_, i) => ({
  key: i,
  left: `${(i * 5.2) % 100}%`,
  width: `${(i % 3) + 2.5}px`,
  height: `${(i % 3) + 2.5}px`,
  animationDuration: `${6 + (i % 4)}s`,
  animationDelay: `${(i % 6) * 0.8}s`,
}));

export const ResponsiveAtmosphere: React.FC = React.memo(() => {
  const { isActive, isReducedMotion, timeOfDay, weather, config } = useResponsiveUi();
  const [isPaused, setIsPaused] = useState<boolean>(
    () => typeof document !== 'undefined' && Boolean(document.hidden)
  );

  useEffect(() => {
    if (!isActive || typeof document === 'undefined') return;
    const handleVisibility = () => setIsPaused(Boolean(document.hidden));
    handleVisibility();
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [isActive]);

  if (!isActive) return null;

  const palette = SKY_PALETTES[timeOfDay] || SKY_PALETTES.dusk;
  const code = weather.conditionCode;
  const isOvercast = code === 3 || code === 45 || code === 48;
  const isRain = (code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95;
  const isSnow = (code >= 71 && code <= 77) || code === 85 || code === 86;
  const isStorm = code >= 95;
  const fxEnabled = config.weatherEffects && !isReducedMotion;

  return (
    <div
      className="rui-atmosphere fixed inset-0 pointer-events-none -z-10 overflow-hidden select-none"
      data-paused={isPaused ? 'true' : undefined}
      aria-hidden="true"
    >
      {/* Base painterly sky gradient */}
      <div
        className="absolute inset-0 transition-all duration-1000 ease-out"
        style={{ background: palette.baseGradient }}
      />

      {/* Horizon bloom */}
      <div
        className="absolute inset-0 transition-all duration-1000"
        style={{ background: palette.horizonGlow }}
      />

      {/* Soft ambient sun/moon glow */}
      <div
        className="absolute w-[560px] h-[560px] rounded-full blur-[130px] transition-all duration-1000"
        style={{
          top: palette.sunPosition.top,
          right: palette.sunPosition.right,
          background: palette.sunGlow,
        }}
      />

      {/* Volumetric drifting cloud puffs */}
      <div
        className={`absolute -top-24 -left-24 w-[70vw] h-[48vh] rounded-full blur-[110px] ${
          fxEnabled ? 'rui-animate-cloud-drift' : ''
        }`}
        style={{ background: palette.cloudTint }}
      />
      <div
        className={`absolute top-[22%] -right-24 w-[60vw] h-[44vh] rounded-full blur-[120px] ${
          fxEnabled ? 'rui-animate-cloud-drift' : ''
        }`}
        style={{ background: palette.cloudTint, animationDelay: '-12s' }}
      />

      {/* Overcast / rain veil */}
      {(isOvercast || isRain) && (
        <div
          className="absolute inset-0 transition-opacity duration-700"
          style={{
            backgroundColor:
              timeOfDay === 'night' ? 'rgba(2, 6, 23, 0.30)' : 'rgba(100, 116, 139, 0.18)',
          }}
        />
      )}

      {/* Night stars (only when clear or partly cloudy) */}
      {fxEnabled && timeOfDay === 'night' && !isRain && !isOvercast && (
        <div className="absolute inset-0">
          {STAR_PARTICLES.map((p) => (
            <div
              key={p.key}
              className="absolute rounded-full bg-white rui-animate-star"
              style={{
                top: p.top,
                left: p.left,
                width: p.width,
                height: p.height,
                animationDelay: p.animationDelay,
              }}
            />
          ))}
        </div>
      )}

      {/* Subtle angled rain streaks */}
      {fxEnabled && isRain && (
        <div className="absolute inset-0 opacity-45">
          {RAIN_PARTICLES.map((p) => (
            <div
              key={p.key}
              className="absolute w-[1px] h-14 rounded-full bg-white/60 rui-animate-rain"
              style={{
                left: p.left,
                animationDuration: p.animationDuration,
                animationDelay: p.animationDelay,
              }}
            />
          ))}
        </div>
      )}

      {/* Soft snow drift */}
      {fxEnabled && isSnow && (
        <div className="absolute inset-0 opacity-70">
          {SNOW_PARTICLES.map((p) => (
            <div
              key={p.key}
              className="absolute rounded-full bg-white/85 blur-[0.5px] rui-animate-snow"
              style={{
                left: p.left,
                width: p.width,
                height: p.height,
                animationDuration: p.animationDuration,
                animationDelay: p.animationDelay,
              }}
            />
          ))}
        </div>
      )}

      {/* Storm ambient tint */}
      {fxEnabled && isStorm && (
        <div
          className="absolute inset-0 mix-blend-multiply"
          style={{ backgroundColor: 'rgba(30, 27, 75, 0.22)' }}
        />
      )}

      {/* Subtle fractalNoise film grain to prevent gradient banding */}
      <svg className="absolute inset-0 w-full h-full opacity-[0.03] mix-blend-overlay">
        <filter id="rui-sky-grain">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.8"
            numOctaves="3"
            stitchTiles="stitch"
          />
        </filter>
        <rect width="100%" height="100%" filter="url(#rui-sky-grain)" />
      </svg>
    </div>
  );
});

ResponsiveAtmosphere.displayName = 'ResponsiveAtmosphere';
