import React from "react";
import { AbsoluteFill, Img, useVideoConfig } from "remotion";
import { loadVideoFont } from "./FontsLibrary";

/**
 * InfographicFlyerKit — Kit de Estudio para el Motor de Infografías y Flyers (Modo 2 TSX Libre)
 * Componentes Flexbox 100% libres de colisiones calibrados para 4:5 (1080×1350), 1:1 (1080×1080),
 * 9:16 (1080×1920), A4 (1240×1754), Infografía Vertical (1080×2160) e Infografía Wide (1920×1080).
 */

function resolveFont(name: string, fallback: string): string {
  try {
    const f: unknown = loadVideoFont(name as any);
    if (typeof f === "string" && f.trim()) return `${f}, ${fallback}`;
  } catch {}
  return fallback;
}

export interface FlyerCanvasProps {
  backgroundColor?: string;
  backgroundImage?: string;
  backgroundOpacity?: number;
  accentGlowColor?: string;
  accentGlowPosition?: string;
  padding?: number;
  fontFamily?: string;
  children: React.ReactNode;
}

export const FlyerCanvas: React.FC<FlyerCanvasProps> = ({
  backgroundColor = "#0a0d14",
  backgroundImage,
  backgroundOpacity = 0.28,
  accentGlowColor = "rgba(232, 184, 75, 0.20)",
  accentGlowPosition = "50% 8%",
  padding,
  fontFamily,
  children,
}) => {
  const { width, height } = useVideoConfig();
  const basePad = padding ?? Math.round(Math.min(width, height) * 0.058);
  const bodyFont = fontFamily || resolveFont("Montserrat", 'Inter, "Helvetica Neue", Arial, sans-serif');

  return (
    <AbsoluteFill
      style={{
        backgroundColor,
        fontFamily: bodyFont,
        color: "#f8fafc",
        overflow: "hidden",
      }}
    >
      {backgroundImage ? (
        <Img
          src={backgroundImage}
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
            opacity: backgroundOpacity,
          }}
        />
      ) : null}
      {accentGlowColor ? (
        <div
          style={{
            position: "absolute",
            inset: 0,
            background: `radial-gradient(ellipse 85% 45% at ${accentGlowPosition}, ${accentGlowColor} 0%, rgba(0,0,0,0) 72%)`,
            pointerEvents: "none",
          }}
        />
      ) : null}
      <div
        style={{
          position: "relative",
          zIndex: 2,
          width: "100%",
          height: "100%",
          boxSizing: "border-box",
          padding: basePad,
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          gap: Math.round(basePad * 0.45),
        }}
      >
        {children}
      </div>
    </AbsoluteFill>
  );
};

export interface InfographicHeaderProps {
  eyebrow?: string;
  title: string;
  highlight?: string;
  subtitle?: string;
  accentColor?: string;
  titleColor?: string;
  align?: "left" | "center";
  titleSize?: number;
}

export const InfographicHeader: React.FC<InfographicHeaderProps> = ({
  eyebrow,
  title,
  highlight,
  subtitle,
  accentColor = "#e8b84b",
  titleColor = "#ffffff",
  align = "left",
  titleSize,
}) => {
  const { width } = useVideoConfig();
  const displayFont = resolveFont("Montserrat", 'Impact, "Arial Black", sans-serif');
  const computedTitleSize = titleSize ?? Math.round(Math.min(82, Math.max(52, width * 0.068)));

  const renderTitle = () => {
    if (!highlight || !title.toLowerCase().includes(highlight.toLowerCase())) {
      return title;
    }
    const idx = title.toLowerCase().indexOf(highlight.toLowerCase());
    const before = title.slice(0, idx);
    const match = title.slice(idx, idx + highlight.length);
    const after = title.slice(idx + highlight.length);
    return (
      <>
        {before}
        <span style={{ color: accentColor }}>{match}</span>
        {after}
      </>
    );
  };

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: align === "center" ? "center" : "flex-start",
        textAlign: align,
        gap: 14,
        flexShrink: 0,
      }}
    >
      {eyebrow ? (
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <div style={{ width: 42, height: 3, backgroundColor: accentColor, borderRadius: 2 }} />
          <span
            style={{
              fontSize: Math.round(computedTitleSize * 0.28),
              fontWeight: 800,
              letterSpacing: 5,
              textTransform: "uppercase",
              color: accentColor,
              lineHeight: 1.1,
            }}
          >
            {eyebrow}
          </span>
        </div>
      ) : null}
      <div
        style={{
          fontFamily: displayFont,
          fontSize: computedTitleSize,
          fontWeight: 900,
          lineHeight: 0.98,
          letterSpacing: -1.6,
          color: titleColor,
          whiteSpace: "pre-line",
          textShadow: "0 10px 30px rgba(0,0,0,0.45)",
        }}
      >
        {renderTitle()}
      </div>
      {subtitle ? (
        <div
          style={{
            fontSize: Math.round(computedTitleSize * 0.33),
            fontWeight: 500,
            lineHeight: 1.35,
            color: "rgba(241,245,249,0.78)",
            maxWidth: "92%",
          }}
        >
          {subtitle}
        </div>
      ) : null}
    </div>
  );
};

export interface ProductShowcaseItem {
  label: string;
  imageUrl: string;
  sublabel?: string;
  badge?: string;
}

export interface ProductShowcaseGridProps {
  items: ProductShowcaseItem[];
  columns?: 2 | 3;
  cardBackground?: string;
  cardBorderColor?: string;
  accentColor?: string;
  labelColor?: string;
  imageHeight?: number;
  pedestalGlow?: boolean;
}

export const ProductShowcaseGrid: React.FC<ProductShowcaseGridProps> = ({
  items,
  columns = 3,
  cardBackground = "rgba(255,255,255,0.045)",
  cardBorderColor = "rgba(232,184,75,0.24)",
  accentColor = "#e8b84b",
  labelColor = "#f8fafc",
  imageHeight = 188,
  pedestalGlow = true,
}) => {
  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
        gap: 18,
        width: "100%",
        flexShrink: 0,
      }}
    >
      {items.map((item, idx) => (
        <div
          key={`${item.label}_${idx}`}
          style={{
            position: "relative",
            background: cardBackground,
            border: `1px solid ${cardBorderColor}`,
            borderRadius: 20,
            padding: "20px 14px 16px 14px",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            overflow: "hidden",
          }}
        >
          {pedestalGlow ? (
            <div
              style={{
                position: "absolute",
                bottom: 42,
                left: "15%",
                right: "15%",
                height: 60,
                background: `radial-gradient(ellipse at center, ${accentColor}38 0%, rgba(0,0,0,0) 75%)`,
                pointerEvents: "none",
              }}
            />
          ) : null}
          {item.badge ? (
            <div
              style={{
                position: "absolute",
                top: 10,
                right: 10,
                backgroundColor: accentColor,
                color: "#0b0d12",
                fontSize: 13,
                fontWeight: 900,
                padding: "4px 10px",
                borderRadius: 999,
                letterSpacing: 0.6,
                textTransform: "uppercase",
              }}
            >
              {item.badge}
            </div>
          ) : null}
          <div
            style={{
              width: "100%",
              height: imageHeight,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              position: "relative",
              zIndex: 2,
            }}
          >
            <Img
              src={item.imageUrl}
              style={{
                maxWidth: "100%",
                maxHeight: "100%",
                width: "auto",
                height: "auto",
                objectFit: "contain",
                filter: "drop-shadow(0 14px 20px rgba(0,0,0,0.55))",
              }}
            />
          </div>
          <div style={{ textAlign: "center", zIndex: 2 }}>
            <div
              style={{
                fontSize: 20,
                fontWeight: 800,
                color: labelColor,
                letterSpacing: 1.2,
                textTransform: "uppercase",
                lineHeight: 1.15,
              }}
            >
              {item.label}
            </div>
            {item.sublabel ? (
              <div
                style={{
                  marginTop: 4,
                  fontSize: 14,
                  fontWeight: 500,
                  color: "rgba(226,232,240,0.72)",
                }}
              >
                {item.sublabel}
              </div>
            ) : null}
          </div>
        </div>
      ))}
    </div>
  );
};

export interface PriceOfferBadgeProps {
  kicker?: string;
  value: string;
  caption?: string;
  accentColor?: string;
  textColor?: string;
}

export const PriceOfferBadge: React.FC<PriceOfferBadgeProps> = ({
  kicker,
  value,
  caption,
  accentColor = "#e8b84b",
  textColor = "#ffffff",
}) => (
  <div
    style={{
      display: "flex",
      alignItems: "center",
      gap: 20,
      padding: "16px 24px",
      borderRadius: 16,
      background: "rgba(255,255,255,0.04)",
      border: `1.5px solid ${accentColor}66`,
      flexShrink: 0,
    }}
  >
    <div
      style={{
        fontSize: 64,
        fontWeight: 900,
        lineHeight: 0.95,
        letterSpacing: -2,
        color: accentColor,
        whiteSpace: "nowrap",
      }}
    >
      {value}
    </div>
    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      {kicker ? (
        <div
          style={{
            fontSize: 18,
            fontWeight: 800,
            letterSpacing: 2.5,
            textTransform: "uppercase",
            color: textColor,
          }}
        >
          {kicker}
        </div>
      ) : null}
      {caption ? (
        <div style={{ fontSize: 17, fontWeight: 500, color: "rgba(226,232,240,0.75)", lineHeight: 1.3 }}>
          {caption}
        </div>
      ) : null}
    </div>
  </div>
);

export interface ContactFooterBarProps {
  ctaText: string;
  phone?: string;
  address?: string;
  accentColor?: string;
  ctaTextColor?: string;
}

export const ContactFooterBar: React.FC<ContactFooterBarProps> = ({
  ctaText,
  phone,
  address,
  accentColor = "#e8b84b",
  ctaTextColor = "#0b0d12",
}) => (
  <div style={{ display: "flex", flexDirection: "column", gap: 14, flexShrink: 0, width: "100%" }}>
    {phone ? (
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 12 }}>
        <span style={{ fontSize: 16, fontWeight: 700, letterSpacing: 4, color: "rgba(226,232,240,0.62)", textTransform: "uppercase" }}>
          ATENCIÓN INMEDIATA
        </span>
        <span style={{ fontSize: 44, fontWeight: 900, color: "#ffffff", letterSpacing: -1 }}>{phone}</span>
      </div>
    ) : null}
    <div
      style={{
        width: "100%",
        padding: "22px 28px",
        boxSizing: "border-box",
        borderRadius: 16,
        background: accentColor,
        color: ctaTextColor,
        textAlign: "center",
        fontSize: 26,
        fontWeight: 900,
        letterSpacing: 2.2,
        textTransform: "uppercase",
        boxShadow: `0 12px 32px ${accentColor}44`,
      }}
    >
      {ctaText}
    </div>
    {address ? (
      <div
        style={{
          textAlign: "center",
          fontSize: 17,
          fontWeight: 500,
          color: "rgba(226,232,240,0.65)",
          letterSpacing: 0.6,
        }}
      >
        {address}
      </div>
    ) : null}
  </div>
);

export interface StatKpiItem {
  value: string;
  label: string;
  sublabel?: string;
  accentColor?: string;
}

export const StatKpiRow: React.FC<{
  items: StatKpiItem[];
  accentColor?: string;
  cardBackground?: string;
}> = ({ items, accentColor = "#38bdf8", cardBackground = "rgba(255,255,255,0.05)" }) => (
  <div
    style={{
      display: "grid",
      gridTemplateColumns: `repeat(${Math.min(4, Math.max(1, items.length))}, minmax(0, 1fr))`,
      gap: 16,
      width: "100%",
      flexShrink: 0,
    }}
  >
    {items.map((st, idx) => (
      <div
        key={`${st.label}_${idx}`}
        style={{
          background: cardBackground,
          border: `1px solid ${(st.accentColor || accentColor)}44`,
          borderRadius: 18,
          padding: "20px 18px",
          display: "flex",
          flexDirection: "column",
          gap: 6,
        }}
      >
        <div
          style={{
            fontSize: 46,
            fontWeight: 900,
            color: st.accentColor || accentColor,
            lineHeight: 1,
            letterSpacing: -1.5,
          }}
        >
          {st.value}
        </div>
        <div style={{ fontSize: 18, fontWeight: 700, color: "#f8fafc", lineHeight: 1.2 }}>{st.label}</div>
        {st.sublabel ? (
          <div style={{ fontSize: 14, fontWeight: 500, color: "rgba(203,213,225,0.74)", lineHeight: 1.3 }}>
            {st.sublabel}
          </div>
        ) : null}
      </div>
    ))}
  </div>
);

export interface StepTimelineItem {
  step?: string;
  title: string;
  description: string;
  iconUrl?: string;
}

export const StepTimelineList: React.FC<{
  items: StepTimelineItem[];
  accentColor?: string;
  cardBackground?: string;
}> = ({ items, accentColor = "#38bdf8", cardBackground = "rgba(255,255,255,0.045)" }) => (
  <div style={{ display: "flex", flexDirection: "column", gap: 16, width: "100%", flexShrink: 0 }}>
    {items.map((it, idx) => (
      <div
        key={`${it.title}_${idx}`}
        style={{
          display: "flex",
          alignItems: "center",
          gap: 20,
          background: cardBackground,
          border: `1px solid ${accentColor}33`,
          borderRadius: 18,
          padding: "18px 22px",
        }}
      >
        <div
          style={{
            width: 58,
            height: 58,
            borderRadius: 14,
            background: `${accentColor}22`,
            border: `1.5px solid ${accentColor}`,
            color: accentColor,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 24,
            fontWeight: 900,
            flexShrink: 0,
          }}
        >
          {it.iconUrl ? (
            <Img src={it.iconUrl} style={{ width: 34, height: 34, objectFit: "contain" }} />
          ) : (
            it.step || String(idx + 1).padStart(2, "0")
          )}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 4, flex: 1 }}>
          <div style={{ fontSize: 24, fontWeight: 800, color: "#ffffff", lineHeight: 1.15 }}>{it.title}</div>
          <div style={{ fontSize: 17, fontWeight: 500, color: "rgba(226,232,240,0.78)", lineHeight: 1.35 }}>
            {it.description}
          </div>
        </div>
      </div>
    ))}
  </div>
);
