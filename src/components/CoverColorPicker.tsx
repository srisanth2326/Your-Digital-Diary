import { useEffect, useRef, useState } from 'react';
import {
  hexToRgb,
  hslToHex,
  isValidHex,
  normalizeHex,
  PRESET_COVER_IDS,
  PRESET_COVERS,
  rgbToHsl,
} from '../colors';
import type { CoverChoice } from '../types';

interface CoverColorPickerProps {
  coverColor: CoverChoice;
  customHex: string;
  onChange: (choice: CoverChoice, customHex?: string) => void;
}

const WHEEL_SIZE = 148;
const WHEEL_RADIUS = WHEEL_SIZE / 2;

export function CoverColorPicker({ coverColor, customHex, onChange }: CoverColorPickerProps) {
  const [wheelOpen, setWheelOpen] = useState(coverColor === 'custom');
  const [hexDraft, setHexDraft] = useState(customHex);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const draggingRef = useRef(false);

  const hsl = rgbToHsl(hexToRgb(customHex));

  useEffect(() => {
    setHexDraft(customHex);
  }, [customHex]);

  useEffect(() => {
    if (coverColor === 'custom') {
      setWheelOpen(true);
    }
  }, [coverColor]);

  // Draw crisp hue/saturation wheel onto canvas at current lightness
  useEffect(() => {
    if (!wheelOpen) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const size = Math.round(WHEEL_SIZE * dpr);
    canvas.width = size;
    canvas.height = size;
    ctx.scale(dpr, dpr);

    ctx.clearRect(0, 0, WHEEL_SIZE, WHEEL_SIZE);

    // Draw radial conic wheel via pixel slices for smooth anti-aliased hue/sat gradient
    const light = Math.max(12, Math.min(92, hsl.l));
    for (let angle = 0; angle < 360; angle += 1) {
      const start = ((angle - 0.8) * Math.PI) / 180;
      const end = ((angle + 1.2) * Math.PI) / 180;
      const grad = ctx.createRadialGradient(
        WHEEL_RADIUS,
        WHEEL_RADIUS,
        0,
        WHEEL_RADIUS,
        WHEEL_RADIUS,
        WHEEL_RADIUS
      );
      grad.addColorStop(0, `hsl(${angle}, 0%, ${light}%)`);
      grad.addColorStop(1, `hsl(${angle}, 95%, ${light}%)`);
      ctx.beginPath();
      ctx.moveTo(WHEEL_RADIUS, WHEEL_RADIUS);
      ctx.arc(WHEEL_RADIUS, WHEEL_RADIUS, WHEEL_RADIUS, start, end);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();
    }
  }, [wheelOpen, hsl.l]);

  function pickFromPointer(clientX: number, clientY: number) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const dx = clientX - (rect.left + rect.width / 2);
    const dy = clientY - (rect.top + rect.height / 2);
    const radius = rect.width / 2;
    const dist = Math.min(radius, Math.hypot(dx, dy));
    let angle = (Math.atan2(dy, dx) * 180) / Math.PI;
    if (angle < 0) angle += 360;
    const saturation = Math.round((dist / radius) * 100);
    const nextHex = hslToHex({ h: angle, s: saturation, l: hsl.l });
    setHexDraft(nextHex);
    onChange('custom', nextHex);
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    draggingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    pickFromPointer(e.clientX, e.clientY);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!draggingRef.current) return;
    pickFromPointer(e.clientX, e.clientY);
  }

  function handlePointerUp(e: React.PointerEvent<HTMLDivElement>) {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    e.currentTarget.releasePointerCapture(e.pointerId);
  }

  // Thumb position inside wheel
  const rad = (hsl.h * Math.PI) / 180;
  const distPx = (hsl.s / 100) * (WHEEL_RADIUS - 6);
  const thumbLeft = WHEEL_RADIUS + Math.cos(rad) * distPx;
  const thumbTop = WHEEL_RADIUS + Math.sin(rad) * distPx;

  return (
    <div className="field-group">
      <span className="field-label" id="cover-colour-label">
        Cover colour
      </span>

      <div className="swatch-row" role="radiogroup" aria-labelledby="cover-colour-label">
        {PRESET_COVER_IDS.map((id) => {
          const preset = PRESET_COVERS[id];
          const active = coverColor === id;
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={active}
              className={`swatch-btn ${active ? 'is-active' : ''}`}
              onClick={() => {
                setWheelOpen(false);
                onChange(id);
              }}
            >
              <span
                className="swatch-dot"
                style={{ backgroundColor: preset.hex }}
                aria-hidden="true"
              />
              <span>{preset.label}</span>
            </button>
          );
        })}

        <button
          type="button"
          role="radio"
          aria-checked={coverColor === 'custom'}
          className={`swatch-btn ${coverColor === 'custom' ? 'is-active' : ''}`}
          onClick={() => {
            setWheelOpen((prev) => (coverColor === 'custom' ? !prev : true));
            onChange('custom', customHex);
          }}
        >
          <span
            className="swatch-dot swatch-dot-wheel"
            style={
              coverColor === 'custom'
                ? { background: customHex, boxShadow: 'inset 0 0 0 2px rgba(255,255,255,0.6)' }
                : undefined
            }
            aria-hidden="true"
          />
          <span>Custom</span>
        </button>
      </div>

      {wheelOpen && (
        <div className="wheel-panel" aria-label="Custom colour wheel picker">
          <div
            className="wheel-canvas-wrap"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            role="application"
            aria-label="Drag on the colour wheel to choose a cover shade"
          >
            <canvas ref={canvasRef} className="wheel-canvas" />
            <span
              className="wheel-thumb"
              style={{
                left: `${thumbLeft}px`,
                top: `${thumbTop}px`,
                backgroundColor: customHex,
              }}
              aria-hidden="true"
            />
          </div>

          <div className="wheel-controls">
            <div>
              <div className="wheel-slider-label">
                <label htmlFor="cover-lightness">Shade</label>
                <span>{hsl.l}%</span>
              </div>
              <input
                id="cover-lightness"
                type="range"
                min={12}
                max={88}
                value={hsl.l}
                className="wheel-range"
                style={{
                  background: `linear-gradient(90deg, hsl(${hsl.h}, ${hsl.s}%, 12%), hsl(${hsl.h}, ${hsl.s}%, 50%), hsl(${hsl.h}, ${hsl.s}%, 88%))`,
                }}
                onChange={(e) => {
                  const nextL = Number(e.target.value);
                  const nextHex = hslToHex({ h: hsl.h, s: hsl.s, l: nextL });
                  setHexDraft(nextHex);
                  onChange('custom', nextHex);
                }}
              />
            </div>

            <div className="wheel-hex-row">
              <label htmlFor="cover-hex-input" className="sr-only">
                Hex colour code
              </label>
              <input
                id="cover-hex-input"
                type="text"
                value={hexDraft}
                maxLength={7}
                className="wheel-hex-input"
                placeholder="#4a6274"
                onChange={(e) => {
                  const value = e.target.value;
                  setHexDraft(value);
                  if (isValidHex(value)) {
                    onChange('custom', normalizeHex(value));
                  }
                }}
                onBlur={() => {
                  setHexDraft(customHex);
                }}
              />
              <label className="sr-only" htmlFor="cover-native-picker">
                Open system colour picker
              </label>
              <input
                id="cover-native-picker"
                type="color"
                value={customHex}
                className="wheel-native-color"
                title="System colour picker"
                onChange={(e) => {
                  const next = normalizeHex(e.target.value);
                  setHexDraft(next);
                  onChange('custom', next);
                }}
              />
            </div>

            <span style={{ fontSize: '0.76rem', color: 'var(--ink-muted)' }}>
              Text contrast adjusts automatically for light or dark covers.
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
