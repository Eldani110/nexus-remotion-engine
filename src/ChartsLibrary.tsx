import React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { AnimatedIconBadge } from "./IconLibrary";

export interface BarChartItem {
  label: string;
  value: number;
  displayValue?: string;
  color?: string;
  highlight?: boolean;
}

export const AnimatedBarChart: React.FC<{
  data: BarChartItem[];
  title?: string;
  width?: number;
  height?: number;
  accentColor?: string;
  textColor?: string;
  unit?: string;
  delayFrames?: number;
}> = ({
  data,
  title,
  width = 860,
  height = 420,
  accentColor = "#38bdf8",
  textColor = "#f8fafc",
  unit = "",
  delayFrames = 0,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const maxVal = Math.max(1, ...data.map((d) => Math.abs(d.value)));

  return (
    <div
      style={{
        width,
        padding: "28px 32px",
        borderRadius: 28,
        backgroundColor: "rgba(15, 23, 42, 0.72)",
        border: `1.5px solid ${accentColor}40`,
        boxShadow: "0 20px 50px rgba(0,0,0,0.45)",
        display: "flex",
        flexDirection: "column",
        gap: 22,
      }}
    >
      {title ? (
        <div
          style={{
            fontSize: 28,
            fontWeight: 800,
            color: textColor,
            textAlign: "left",
            letterSpacing: "-0.01em",
          }}
        >
          {title}
        </div>
      ) : null}

      <div
        style={{
          height: height - (title ? 90 : 40),
          display: "flex",
          alignItems: "flex-end",
          justifyContent: "space-between",
          gap: Math.max(14, Math.min(32, Math.floor(140 / Math.max(1, data.length)))),
          paddingTop: 34,
          borderBottom: "2px solid rgba(255,255,255,0.14)",
        }}
      >
        {data.map((item, idx) => {
          const s = spring({
            frame: Math.max(0, frame - delayFrames - idx * 5),
            fps,
            config: { damping: 15, stiffness: 115 },
          });
          const pct = Math.max(0.06, Math.abs(item.value) / maxVal);
          const barColor = item.color || (item.highlight ? "#f59e0b" : accentColor);
          const barHeightPct = pct * 100 * s;

          return (
            <div
              key={`${idx}-${item.label}`}
              style={{
                flex: 1,
                height: "100%",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "flex-end",
                gap: 10,
                minWidth: 0,
              }}
            >
              <div
                style={{
                  fontSize: 22,
                  fontWeight: 800,
                  color: item.highlight ? barColor : textColor,
                  opacity: s,
                  whiteSpace: "nowrap",
                }}
              >
                {item.displayValue ?? `${Math.round(item.value * s)}${unit}`}
              </div>
              <div
                style={{
                  width: "100%",
                  maxWidth: 96,
                  height: `${barHeightPct}%`,
                  minHeight: 8,
                  borderRadius: "14px 14px 4px 4px",
                  background: `linear-gradient(180deg, ${barColor} 0%, ${barColor}88 100%)`,
                  boxShadow: item.highlight ? `0 0 28px ${barColor}77` : `0 6px 18px ${barColor}33`,
                }}
              />
            </div>
          );
        })}
      </div>

      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          gap: Math.max(14, Math.min(32, Math.floor(140 / Math.max(1, data.length)))),
        }}
      >
        {data.map((item, idx) => (
          <div
            key={`${idx}-${item.label}-lbl`}
            style={{
              flex: 1,
              fontSize: 20,
              fontWeight: 600,
              color: `${textColor}cc`,
              textAlign: "center",
              lineHeight: 1.2,
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {item.label}
          </div>
        ))}
      </div>
    </div>
  );
};

export interface LineChartPoint {
  label: string;
  value: number;
}

export const AnimatedLineChart: React.FC<{
  data: LineChartPoint[];
  title?: string;
  width?: number;
  height?: number;
  accentColor?: string;
  textColor?: string;
  unit?: string;
  delayFrames?: number;
}> = ({
  data,
  title,
  width = 860,
  height = 380,
  accentColor = "#38bdf8",
  textColor = "#f8fafc",
  unit = "",
  delayFrames = 0,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const progress = spring({
    frame: Math.max(0, frame - delayFrames),
    fps,
    config: { damping: 20, stiffness: 70 },
  });

  const padX = 52;
  const padY = 44;
  const svgW = width - 64;
  const svgH = height - (title ? 130 : 80);

  const values = data.map((d) => d.value);
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const range = Math.max(1, maxVal - minVal);

  const pts = data.map((d, i) => {
    const x =
      data.length === 1
        ? svgW / 2
        : padX + (i / (data.length - 1)) * (svgW - padX * 2);
    const y = svgH - padY - ((d.value - minVal) / range) * (svgH - padY * 2);
    return { x, y, ...d };
  });

  const linePath = pts
    .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(" ");

  const areaPath =
    pts.length > 0
      ? `${linePath} L ${pts[pts.length - 1].x.toFixed(1)} ${(svgH - padY + 8).toFixed(1)} L ${pts[0].x.toFixed(1)} ${(svgH - padY + 8).toFixed(1)} Z`
      : "";

  const approxLen = 2200;

  return (
    <div
      style={{
        width,
        padding: "26px 32px",
        borderRadius: 28,
        backgroundColor: "rgba(15, 23, 42, 0.72)",
        border: `1.5px solid ${accentColor}40`,
        boxShadow: "0 20px 50px rgba(0,0,0,0.45)",
        display: "flex",
        flexDirection: "column",
        gap: 16,
      }}
    >
      {title ? (
        <div style={{ fontSize: 28, fontWeight: 800, color: textColor, textAlign: "left" }}>
          {title}
        </div>
      ) : null}

      <svg width={svgW} height={svgH} viewBox={`0 0 ${svgW} ${svgH}`}>
        <defs>
          <linearGradient id="remotionLineAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={accentColor} stopOpacity="0.42" />
            <stop offset="100%" stopColor={accentColor} stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {/* Subtle horizontal reference lines */}
        {[0, 0.5, 1].map((r, idx) => {
          const y = padY + r * (svgH - padY * 2);
          return (
            <line
              key={idx}
              x1={padX}
              x2={svgW - padX}
              y1={y}
              y2={y}
              stroke="rgba(255,255,255,0.1)"
              strokeDasharray="6 6"
            />
          );
        })}

        {areaPath ? (
          <path d={areaPath} fill="url(#remotionLineAreaGrad)" opacity={progress} />
        ) : null}

        {linePath ? (
          <path
            d={linePath}
            fill="none"
            stroke={accentColor}
            strokeWidth={5}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={approxLen}
            strokeDashoffset={interpolate(progress, [0, 1], [approxLen, 0])}
          />
        ) : null}

        {pts.map((p, idx) => {
          const dotReveal = spring({
            frame: Math.max(0, frame - delayFrames - idx * 4),
            fps,
            config: { damping: 14, stiffness: 150 },
          });
          return (
            <g key={idx} opacity={dotReveal}>
              <circle cx={p.x} cy={p.y} r={9 * dotReveal} fill="#0b1120" stroke={accentColor} strokeWidth={4} />
              <text
                x={p.x}
                y={p.y - 18}
                fill={textColor}
                fontSize={19}
                fontWeight={800}
                textAnchor="middle"
              >
                {`${p.value}${unit}`}
              </text>
              <text
                x={p.x}
                y={svgH - 8}
                fill={`${textColor}bb`}
                fontSize={18}
                fontWeight={600}
                textAnchor="middle"
              >
                {p.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};

export interface DonutSegment {
  label: string;
  value: number;
  color: string;
}

export const AnimatedDonutChart: React.FC<{
  data: DonutSegment[];
  centerValue?: string;
  centerLabel?: string;
  size?: number;
  textColor?: string;
  delayFrames?: number;
}> = ({
  data,
  centerValue,
  centerLabel,
  size = 300,
  textColor = "#f8fafc",
  delayFrames = 0,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const progress = spring({
    frame: Math.max(0, frame - delayFrames),
    fps,
    config: { damping: 18, stiffness: 85 },
  });

  const total = Math.max(1, data.reduce((s, d) => s + Math.max(0, d.value), 0));
  const strokeWidth = Math.round(size * 0.14);
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  let cumulativePct = 0;

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 44,
        flexWrap: "wrap",
      }}
    >
      <div style={{ position: "relative", width: size, height: size, flexShrink: 0 }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="rgba(255,255,255,0.1)"
            strokeWidth={strokeWidth}
          />
          {data.map((seg, idx) => {
            const segPct = Math.max(0, seg.value) / total;
            const dashLen = segPct * circumference * progress;
            const rotDeg = -90 + cumulativePct * 360;
            cumulativePct += segPct;
            return (
              <circle
                key={idx}
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke={seg.color}
                strokeWidth={strokeWidth}
                strokeDasharray={`${dashLen} ${circumference}`}
                strokeLinecap="butt"
                transform={`rotate(${rotDeg} ${size / 2} ${size / 2})`}
              />
            );
          })}
        </svg>

        {(centerValue || centerLabel) ? (
          <div
            style={{
              position: "absolute",
              inset: 0,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              textAlign: "center",
              padding: 24,
            }}
          >
            {centerValue ? (
              <div style={{ fontSize: Math.round(size * 0.18), fontWeight: 900, color: textColor, lineHeight: 1 }}>
                {centerValue}
              </div>
            ) : null}
            {centerLabel ? (
              <div style={{ fontSize: Math.round(size * 0.07), fontWeight: 600, color: `${textColor}bb`, marginTop: 6 }}>
                {centerLabel}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 14, minWidth: 220 }}>
        {data.map((seg, idx) => {
          const pct = Math.round((Math.max(0, seg.value) / total) * 100);
          return (
            <div key={idx} style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <div
                style={{
                  width: 18,
                  height: 18,
                  borderRadius: 6,
                  backgroundColor: seg.color,
                  flexShrink: 0,
                }}
              />
              <span style={{ fontSize: 24, fontWeight: 700, color: textColor }}>{seg.label}</span>
              <span style={{ fontSize: 22, fontWeight: 800, color: seg.color, marginLeft: "auto" }}>
                {pct}%
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const ProgressRing: React.FC<{
  percent: number;
  label?: string;
  size?: number;
  accentColor?: string;
  textColor?: string;
  delayFrames?: number;
}> = ({
  percent,
  label,
  size = 260,
  accentColor = "#34d399",
  textColor = "#f8fafc",
  delayFrames = 0,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const clamped = Math.max(0, Math.min(100, percent));
  const progress = spring({
    frame: Math.max(0, frame - delayFrames),
    fps,
    config: { damping: 16, stiffness: 90 },
  });
  const strokeWidth = Math.round(size * 0.11);
  const r = (size - strokeWidth) / 2;
  const c = 2 * Math.PI * r;
  const currentPct = Math.round(clamped * progress);

  return (
    <div style={{ position: "relative", width: size, height: size, flexShrink: 0 }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="rgba(255,255,255,0.12)"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={accentColor}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={`${(clamped / 100) * c * progress} ${c}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <span style={{ fontSize: Math.round(size * 0.23), fontWeight: 900, color: accentColor, lineHeight: 1 }}>
          {currentPct}%
        </span>
        {label ? (
          <span style={{ fontSize: Math.round(size * 0.085), fontWeight: 600, color: `${textColor}cc`, marginTop: 6 }}>
            {label}
          </span>
        ) : null}
      </div>
    </div>
  );
};

export const AnimatedCounter: React.FC<{
  from?: number;
  to: number;
  prefix?: string;
  suffix?: string;
  decimals?: number;
  fontSize?: number;
  color?: string;
  delayFrames?: number;
}> = ({
  from = 0,
  to,
  prefix = "",
  suffix = "",
  decimals = 0,
  fontSize = 112,
  color = "#38bdf8",
  delayFrames = 0,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = spring({
    frame: Math.max(0, frame - delayFrames),
    fps,
    config: { damping: 20, stiffness: 80 },
  });
  const current = interpolate(s, [0, 1], [from, to]);
  const formatted = current.toLocaleString("es-CO", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });

  return (
    <span
      style={{
        fontSize,
        fontWeight: 900,
        color,
        letterSpacing: "-0.03em",
        lineHeight: 1,
        textShadow: `0 0 36px ${color}55`,
      }}
    >
      {prefix}
      {formatted}
      {suffix}
    </span>
  );
};

/**
 * Collision-free comparison diagram (e.g. "SOSPECHA ≠ VERDAD" or "ANTES → DESPUÉS").
 * Every element lives in its own flexbox box with guaranteed gap and centered SVG operator.
 */
export const ComparisonBadge: React.FC<{
  leftIcon?: string;
  leftEmoji?: string;
  leftLabel: string;
  leftColor?: string;
  operator?: "≠" | "=" | "→" | "vs" | "+";
  operatorColor?: string;
  rightIcon?: string;
  rightEmoji?: string;
  rightLabel: string;
  rightColor?: string;
  circleSize?: number;
  gap?: number;
  delayFrames?: number;
}> = ({
  leftIcon = "question",
  leftEmoji,
  leftLabel,
  leftColor = "#34d399",
  operator = "≠",
  operatorColor = "#f8fafc",
  rightIcon = "check",
  rightEmoji,
  rightLabel,
  rightColor = "#f59e0b",
  circleSize = 148,
  gap = 44,
  delayFrames = 0,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const opSpring = spring({
    frame: Math.max(0, frame - delayFrames - 6),
    fps,
    config: { damping: 14, stiffness: 150 },
  });

  const renderOperator = () => {
    const boxSize = Math.round(circleSize * 0.56);
    if (operator === "≠") {
      return (
        <svg width={boxSize} height={boxSize} viewBox="0 0 64 64" fill="none">
          <line x1="12" y1="24" x2="52" y2="24" stroke={operatorColor} strokeWidth="6.5" strokeLinecap="round" />
          <line x1="12" y1="40" x2="52" y2="40" stroke={operatorColor} strokeWidth="6.5" strokeLinecap="round" />
          <line x1="42" y1="10" x2="22" y2="54" stroke={operatorColor} strokeWidth="6.5" strokeLinecap="round" />
        </svg>
      );
    }
    if (operator === "=") {
      return (
        <svg width={boxSize} height={boxSize} viewBox="0 0 64 64" fill="none">
          <line x1="12" y1="24" x2="52" y2="24" stroke={operatorColor} strokeWidth="6.5" strokeLinecap="round" />
          <line x1="12" y1="40" x2="52" y2="40" stroke={operatorColor} strokeWidth="6.5" strokeLinecap="round" />
        </svg>
      );
    }
    if (operator === "→") {
      return (
        <svg width={boxSize} height={boxSize} viewBox="0 0 64 64" fill="none">
          <line x1="10" y1="32" x2="52" y2="32" stroke={operatorColor} strokeWidth="6.5" strokeLinecap="round" />
          <polyline points="36,16 54,32 36,48" stroke={operatorColor} strokeWidth="6.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    }
    if (operator === "+") {
      return (
        <svg width={boxSize} height={boxSize} viewBox="0 0 64 64" fill="none">
          <line x1="32" y1="12" x2="32" y2="52" stroke={operatorColor} strokeWidth="6.5" strokeLinecap="round" />
          <line x1="12" y1="32" x2="52" y2="32" stroke={operatorColor} strokeWidth="6.5" strokeLinecap="round" />
        </svg>
      );
    }
    return (
      <span
        style={{
          fontSize: Math.round(boxSize * 0.56),
          fontWeight: 900,
          color: operatorColor,
          letterSpacing: "0.06em",
        }}
      >
        VS
      </span>
    );
  };

  return (
    <div
      style={{
        display: "flex",
        alignItems: "flex-start",
        justifyContent: "center",
        gap,
      }}
    >
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 18,
          flexShrink: 0,
        }}
      >
        <AnimatedIconBadge
          icon={leftIcon}
          iconEmoji={leftEmoji}
          accentColor={leftColor}
          size={circleSize}
          animation="pulse"
          delayFrames={delayFrames}
        />
        <span
          style={{
            fontSize: 26,
            fontWeight: 800,
            color: leftColor,
            letterSpacing: "0.1em",
            textTransform: "uppercase",
          }}
        >
          {leftLabel}
        </span>
      </div>

      <div
        style={{
          height: circleSize,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
          opacity: opSpring,
          transform: `scale(${interpolate(opSpring, [0, 1], [0.5, 1])})`,
        }}
      >
        {renderOperator()}
      </div>

      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 18,
          flexShrink: 0,
        }}
      >
        <AnimatedIconBadge
          icon={rightIcon}
          iconEmoji={rightEmoji}
          accentColor={rightColor}
          size={circleSize}
          animation="pulse"
          delayFrames={delayFrames + 10}
        />
        <span
          style={{
            fontSize: 26,
            fontWeight: 800,
            color: rightColor,
            letterSpacing: "0.1em",
            textTransform: "uppercase",
          }}
        >
          {rightLabel}
        </span>
      </div>
    </div>
  );
};

export const TimelineSteps: React.FC<{
  steps: Array<{ title: string; subtitle?: string; badge?: string }>;
  accentColor?: string;
  textColor?: string;
  delayFrames?: number;
}> = ({
  steps,
  accentColor = "#38bdf8",
  textColor = "#f8fafc",
  delayFrames = 0,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20, width: "100%", maxWidth: 820 }}>
      {steps.map((step, idx) => {
        const s = spring({
          frame: Math.max(0, frame - delayFrames - idx * 8),
          fps,
          config: { damping: 16, stiffness: 120 },
        });
        return (
          <div
            key={idx}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 22,
              padding: "20px 26px",
              borderRadius: 22,
              backgroundColor: "rgba(255,255,255,0.06)",
              border: `1.5px solid ${accentColor}44`,
              opacity: s,
              transform: `translateX(${interpolate(s, [0, 1], [-40, 0])}px)`,
              textAlign: "left",
            }}
          >
            <div
              style={{
                width: 52,
                height: 52,
                borderRadius: "50%",
                backgroundColor: accentColor,
                color: "#090d18",
                fontSize: 26,
                fontWeight: 900,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
                boxShadow: `0 0 20px ${accentColor}66`,
              }}
            >
              {step.badge || idx + 1}
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
              <div style={{ fontSize: 30, fontWeight: 800, color: textColor, lineHeight: 1.2 }}>
                {step.title}
              </div>
              {step.subtitle ? (
                <div style={{ fontSize: 22, fontWeight: 500, color: `${textColor}bb`, lineHeight: 1.3 }}>
                  {step.subtitle}
                </div>
              ) : null}
            </div>
          </div>
        );
      })}
    </div>
  );
};
