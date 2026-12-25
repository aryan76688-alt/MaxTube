"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { subscribeFrameLoop } from "@/components/LiquidGlassCanvas";
import { createSpring, isSpringSettled, stepSpring } from "@/lib/spring";

export interface GlassCardProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
  interactive?: boolean;
}

export function GlassCard({
  children,
  className = "",
  interactive = false,
  ...rest
}: GlassCardProps) {
  return (
    <div
      data-glass=""
      className={`rounded-2xl transition-colors ${
        interactive ? "cursor-pointer hover:border-orange-500/40" : ""
      } ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
}

export interface JellyButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "glass" | "ghost" | "danger";
  size?: "sm" | "md" | "lg";
  children: React.ReactNode;
}

export function JellyButton({
  variant = "glass",
  size = "md",
  className = "",
  children,
  disabled,
  onPointerDown,
  onPointerUp,
  onPointerLeave,
  onPointerEnter,
  ...rest
}: JellyButtonProps) {
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const scaleXSpring = useRef(createSpring(1));
  const scaleYSpring = useRef(createSpring(1));
  const targetRef = useRef<{ sx: number; sy: number }>({ sx: 1, sy: 1 });
  const hoveredRef = useRef(false);

  useEffect(() => {
    const unsubscribe = subscribeFrameLoop((dt) => {
      const el = btnRef.current;
      if (!el) return;
      const target = targetRef.current;

      if (
        isSpringSettled(scaleXSpring.current, target.sx) &&
        isSpringSettled(scaleYSpring.current, target.sy)
      ) {
        return;
      }

      stepSpring(scaleXSpring.current, target.sx, dt, 220, 22);
      stepSpring(scaleYSpring.current, target.sy, dt, 220, 22);

      el.style.transform = `scale3d(${scaleXSpring.current.x.toFixed(
        4
      )}, ${scaleYSpring.current.x.toFixed(4)}, 1)`;
    });

    return unsubscribe;
  }, []);

  const sizeClass =
    size === "sm"
      ? "px-3 py-1.5 text-xs rounded-xl gap-1.5"
      : size === "lg"
      ? "px-6 py-3.5 text-base rounded-2xl gap-2.5"
      : "px-4 py-2.5 text-sm rounded-xl gap-2";

  const variantClass =
    variant === "primary"
      ? "maxtube-gradient-bg text-white font-semibold shadow-lg shadow-orange-500/25 border-orange-400/50"
      : variant === "danger"
      ? "bg-red-500/15 text-red-400 border-red-500/35 hover:bg-red-500/25 font-medium"
      : variant === "ghost"
      ? "border-transparent bg-transparent hover:bg-white/5 text-current font-medium"
      : "text-current font-medium hover:border-orange-500/40";

  return (
    <button
      ref={btnRef}
      data-glass={variant === "ghost" ? undefined : ""}
      disabled={disabled}
      onPointerEnter={(e) => {
        hoveredRef.current = true;
        if (!disabled) {
          targetRef.current = { sx: 1.025, sy: 1.025 };
        }
        onPointerEnter?.(e);
      }}
      onPointerLeave={(e) => {
        hoveredRef.current = false;
        targetRef.current = { sx: 1, sy: 1 };
        onPointerLeave?.(e);
      }}
      onPointerDown={(e) => {
        if (!disabled) {
          targetRef.current = { sx: 1.06, sy: 0.92 };
        }
        onPointerDown?.(e);
      }}
      onPointerUp={(e) => {
        if (!disabled) {
          targetRef.current = hoveredRef.current
            ? { sx: 1.025, sy: 1.025 }
            : { sx: 1, sy: 1 };
        }
        onPointerUp?.(e);
      }}
      className={`inline-flex items-center justify-center select-none will-change-transform transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${sizeClass} ${variantClass} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

export interface StretchingSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  disabled?: boolean;
  className?: string;
}

export function StretchingSwitch({
  checked,
  onChange,
  label,
  disabled = false,
  className = "",
}: StretchingSwitchProps) {
  const thumbRef = useRef<HTMLSpanElement | null>(null);
  const posSpring = useRef(createSpring(checked ? 1 : 0));
  const targetRef = useRef(checked ? 1 : 0);

  useEffect(() => {
    targetRef.current = checked ? 1 : 0;
  }, [checked]);

  useEffect(() => {
    const unsubscribe = subscribeFrameLoop((dt) => {
      const el = thumbRef.current;
      if (!el) return;
      if (isSpringSettled(posSpring.current, targetRef.current)) return;

      stepSpring(posSpring.current, targetRef.current, dt, 220, 22);
      const progress = Math.max(-0.15, Math.min(1.15, posSpring.current.x));
      const stretch = 1 + Math.min(0.45, Math.abs(posSpring.current.v) * 0.08);
      const translateX = progress * 22;
      el.style.transform = `translate3d(${translateX.toFixed(
        2
      )}px, 0, 0) scaleX(${stretch.toFixed(3)})`;
    });

    return unsubscribe;
  }, []);

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label || "Toggle"}
      disabled={disabled}
      onClick={() => !disabled && onChange(!checked)}
      data-glass=""
      className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-full p-1 cursor-pointer transition-colors disabled:opacity-50 ${
        checked
          ? "bg-orange-500/35 border-orange-400/60"
          : "border-white/15"
      } ${className}`}
    >
      <span
        ref={thumbRef}
        data-glass=""
        className={`block h-6 w-6 rounded-full will-change-transform ${
          checked ? "maxtube-gradient-bg" : "bg-white/80 dark:bg-zinc-200"
        }`}
        style={{
          transform: `translate3d(${checked ? 22 : 0}px, 0, 0)`,
        }}
      />
    </button>
  );
}

export interface MagnifyingSliderProps {
  value: number;
  min?: number;
  max?: number;
  step?: number;
  onChange: (value: number) => void;
  label?: string;
  formatValue?: (value: number) => string;
  className?: string;
}

export function MagnifyingSlider({
  value,
  min = 0,
  max = 100,
  step = 1,
  onChange,
  label,
  formatValue,
  className = "",
}: MagnifyingSliderProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const thumbRef = useRef<HTMLDivElement | null>(null);
  const scaleSpring = useRef(createSpring(1));
  const targetScaleRef = useRef(1);
  const [dragging, setDragging] = useState(false);

  const ratio =
    max > min ? Math.max(0, Math.min(1, (value - min) / (max - min))) : 0;

  useEffect(() => {
    const unsubscribe = subscribeFrameLoop((dt) => {
      const el = thumbRef.current;
      if (!el) return;
      if (isSpringSettled(scaleSpring.current, targetScaleRef.current)) return;

      stepSpring(scaleSpring.current, targetScaleRef.current, dt, 220, 22);
      el.style.transform = `translate(-50%, -50%) scale(${scaleSpring.current.x.toFixed(
        3
      )})`;
    });

    return unsubscribe;
  }, []);

  const updateFromClientX = useCallback(
    (clientX: number) => {
      const track = trackRef.current;
      if (!track) return;
      const rect = track.getBoundingClientRect();
      if (rect.width <= 0) return;
      const pct = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const raw = min + pct * (max - min);
      const stepped = Math.round(raw / step) * step;
      const clamped = Math.max(min, Math.min(max, Number(stepped.toFixed(4))));
      onChange(clamped);
    },
    [min, max, step, onChange]
  );

  useEffect(() => {
    if (!dragging) return;
    const onMove = (e: PointerEvent) => updateFromClientX(e.clientX);
    const onUp = () => {
      setDragging(false);
      targetScaleRef.current = 1;
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, [dragging, updateFromClientX]);

  return (
    <div className={`w-full select-none ${className}`}>
      {(label || formatValue) && (
        <div className="mb-2 flex items-center justify-between text-xs text-[var(--text-secondary)]">
          <span>{label}</span>
          <span className="tabular-nums font-medium text-[var(--text-primary)]">
            {formatValue ? formatValue(value) : value}
          </span>
        </div>
      )}
      <div
        ref={trackRef}
        role="slider"
        tabIndex={0}
        aria-label={label || "Slider"}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight" || e.key === "ArrowUp") {
            e.preventDefault();
            onChange(Math.min(max, value + step));
          } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
            e.preventDefault();
            onChange(Math.max(min, value - step));
          }
        }}
        onPointerEnter={() => {
          targetScaleRef.current = 1.22;
        }}
        onPointerLeave={() => {
          if (!dragging) targetScaleRef.current = 1;
        }}
        onPointerDown={(e) => {
          setDragging(true);
          targetScaleRef.current = 1.38;
          updateFromClientX(e.clientX);
        }}
        data-glass=""
        className="relative h-3 w-full cursor-pointer rounded-full"
      >
        <div
          className="absolute inset-y-0 left-0 rounded-full maxtube-gradient-bg"
          style={{ width: `${ratio * 100}%` }}
        />
        <div
          ref={thumbRef}
          data-glass=""
          className="absolute top-1/2 h-5 w-5 rounded-full border-2 border-orange-400 shadow-md will-change-transform"
          style={{
            left: `${ratio * 100}%`,
            transform: "translate(-50%, -50%) scale(1)",
          }}
        />
      </div>
    </div>
  );
}

export interface LiquidProgressPillProps {
  progress: number; // 0..100 or 0..1
  label?: string;
  showPercentage?: boolean;
  className?: string;
}

export function LiquidProgressPill({
  progress,
  label,
  showPercentage = true,
  className = "",
}: LiquidProgressPillProps) {
  const pillRef = useRef<HTMLDivElement | null>(null);
  const normalized = progress > 1 ? progress / 100 : progress;
  const clampedTarget = Math.max(0, Math.min(1, normalized));
  const fillSpring = useRef(createSpring(clampedTarget));
  const targetRef = useRef(clampedTarget);

  useEffect(() => {
    targetRef.current = clampedTarget;
  }, [clampedTarget]);

  useEffect(() => {
    const unsubscribe = subscribeFrameLoop((dt) => {
      const el = pillRef.current;
      if (!el) return;
      if (!isSpringSettled(fillSpring.current, targetRef.current, 0.001)) {
        stepSpring(fillSpring.current, targetRef.current, dt, 220, 22);
      }
      const val = Math.max(0, Math.min(1, fillSpring.current.x));
      el.setAttribute("data-glass-fill", val.toFixed(4));
    });
    return unsubscribe;
  }, []);

  const pct = Math.round(clampedTarget * 100);

  return (
    <div
      ref={pillRef}
      data-glass=""
      data-glass-fill={clampedTarget.toFixed(4)}
      className={`relative flex h-9 w-full items-center justify-between overflow-hidden rounded-full px-4 text-xs font-semibold ${className}`}
    >
      <span className="relative z-10 truncate text-[var(--text-primary)]">
        {label || "Processing"}
      </span>
      {showPercentage && (
        <span className="relative z-10 tabular-nums text-[var(--text-primary)]">
          {pct}%
        </span>
      )}
    </div>
  );
}

export interface MercuryLoaderProps {
  label?: string;
  className?: string;
}

export function MercuryLoader({ label, className = "" }: MercuryLoaderProps) {
  return (
    <div className={`inline-flex flex-col items-center gap-2 ${className}`}>
      <div
        data-glass=""
        data-glass-loader="metaball"
        role="status"
        aria-label={label || "Loading"}
        className="h-16 w-44 rounded-full"
      />
      {label && (
        <span className="text-xs font-medium text-[var(--text-secondary)]">
          {label}
        </span>
      )}
    </div>
  );
}
