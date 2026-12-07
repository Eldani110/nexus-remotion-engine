import React, { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Player, type PlayerRef } from "@remotion/player";
import {
  AgentVideo,
  defaultAgentVideoProps,
  defaultReelProProps,
  resolveFormatDimensions,
} from "./AgentVideo";
import { HelloWorld } from "./HelloWorld";
import { Logo } from "./HelloWorld/Logo";
import { Title } from "./HelloWorld/Title";
import { CUSTOM_COMPOSITION_MAP } from "./custom";

interface PreviewBootConfig {
  compositionId: string;
  inputProps?: Record<string, any>;
}

declare global {
  interface Window {
    __REMOTION_PREVIEW__?: PreviewBootConfig;
  }
}

interface ResolvedPreviewEntry {
  component: React.ComponentType<any>;
  durationInFrames: number;
  fps: number;
  width: number;
  height: number;
  inputProps: Record<string, any>;
}

function resolvePreviewEntry(cfg: PreviewBootConfig): ResolvedPreviewEntry | null {
  const id = String(cfg.compositionId || "").trim();
  const overrides = cfg.inputProps && typeof cfg.inputProps === "object" ? cfg.inputProps : {};

  if (id === "AgentVideo" || id === "ReelPro" || id === "SquareSocial") {
    const base =
      id === "ReelPro"
        ? defaultReelProProps
        : id === "SquareSocial"
          ? { ...defaultAgentVideoProps, format: "square" as const, width: 1080, height: 1080, safeZones: false }
          : defaultAgentVideoProps;
    const merged: any = { ...base, ...overrides };
    const fps = typeof merged.fps === "number" && merged.fps >= 15 && merged.fps <= 60 ? merged.fps : 30;
    const scenes = Array.isArray(merged.scenes) && merged.scenes.length > 0 ? merged.scenes : base.scenes;
    const totalFrames = scenes.reduce(
      (sum: number, s: any) => sum + Math.max(1, Math.round((s?.durationInSeconds ?? 3) * fps)),
      0,
    );
    const dims = resolveFormatDimensions(merged);
    return {
      component: AgentVideo,
      durationInFrames: Math.max(1, totalFrames),
      fps,
      width: dims.width,
      height: dims.height,
      inputProps: merged,
    };
  }

  if (id === "HelloWorld") {
    return {
      component: HelloWorld as React.ComponentType<any>,
      durationInFrames: 150,
      fps: 30,
      width: 1920,
      height: 1080,
      inputProps: { titleText: "Welcome to Remotion", titleColor: "#000000", ...overrides },
    };
  }
  if (id === "Logo") {
    return {
      component: Logo as React.ComponentType<any>,
      durationInFrames: 150,
      fps: 30,
      width: 1920,
      height: 1080,
      inputProps: { logoColor1: "#91EAE4", logoColor2: "#86A8E7", ...overrides },
    };
  }
  if (id === "Title") {
    return {
      component: Title as React.ComponentType<any>,
      durationInFrames: 90,
      fps: 30,
      width: 1920,
      height: 1080,
      inputProps: { titleText: "Title", titleColor: "#000000", ...overrides },
    };
  }

  const custom = CUSTOM_COMPOSITION_MAP[id];
  if (!custom) return null;

  const mergedProps = { ...(custom.defaultProps || {}), ...overrides };
  const fps =
    typeof mergedProps.fps === "number" && mergedProps.fps >= 15 && mergedProps.fps <= 60
      ? mergedProps.fps
      : custom.fps;
  const durationInFrames =
    typeof mergedProps.durationInFrames === "number" && mergedProps.durationInFrames >= 1
      ? Math.round(mergedProps.durationInFrames)
      : typeof mergedProps.durationInSeconds === "number" && mergedProps.durationInSeconds > 0
        ? Math.max(1, Math.round(mergedProps.durationInSeconds * fps))
        : custom.durationInFrames;
  const width =
    typeof mergedProps.width === "number" && mergedProps.width >= 320 && mergedProps.width <= 3840
      ? Math.round(mergedProps.width)
      : custom.width;
  const height =
    typeof mergedProps.height === "number" && mergedProps.height >= 320 && mergedProps.height <= 3840
      ? Math.round(mergedProps.height)
      : custom.height;

  return {
    component: custom.component,
    durationInFrames,
    fps,
    width,
    height,
    inputProps: mergedProps,
  };
}

const PlayerPreviewApp: React.FC = () => {
  const boot = window.__REMOTION_PREVIEW__ || { compositionId: "ReelPro", inputProps: {} };
  const entry = useMemo(() => resolvePreviewEntry(boot), [boot.compositionId]);
  const playerRef = useRef<PlayerRef | null>(null);
  const [currentFrame, setCurrentFrame] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);

  useEffect(() => {
    if (!entry) return;
    const postState = (frameVal: number, playingVal: boolean) => {
      try {
        window.parent?.postMessage(
          {
            type: "remotion-player-state",
            compositionId: boot.compositionId,
            frame: frameVal,
            sec: Number((frameVal / entry.fps).toFixed(2)),
            durationInFrames: entry.durationInFrames,
            durationSec: Number((entry.durationInFrames / entry.fps).toFixed(2)),
            fps: entry.fps,
            width: entry.width,
            height: entry.height,
            isPlaying: playingVal,
          },
          "*",
        );
      } catch {}
    };

    postState(0, false);

    let lastPostedAt = 0;
    const player = playerRef.current;
    if (!player) return;

    const onFrameUpdate = (e: { detail: { frame: number } }) => {
      const f = e.detail.frame;
      setCurrentFrame(f);
      const now = Date.now();
      if (now - lastPostedAt >= 160) {
        lastPostedAt = now;
        postState(f, player.isPlaying());
      }
    };
    const onPlay = () => {
      setIsPlaying(true);
      postState(player.getCurrentFrame(), true);
    };
    const onPause = () => {
      setIsPlaying(false);
      postState(player.getCurrentFrame(), false);
    };
    const onSeeked = (e: { detail: { frame: number } }) => {
      setCurrentFrame(e.detail.frame);
      postState(e.detail.frame, player.isPlaying());
    };

    player.addEventListener("frameupdate", onFrameUpdate as any);
    player.addEventListener("play", onPlay as any);
    player.addEventListener("pause", onPause as any);
    player.addEventListener("seeked", onSeeked as any);

    const onParentMessage = (ev: MessageEvent) => {
      const msg = ev.data;
      if (!msg || msg.type !== "remotion-player-command") return;
      if (msg.command === "seek") {
        const targetFrame =
          typeof msg.frame === "number"
            ? Math.round(msg.frame)
            : typeof msg.sec === "number"
              ? Math.round(msg.sec * entry.fps)
              : 0;
        const clamped = Math.max(0, Math.min(entry.durationInFrames - 1, targetFrame));
        player.seekTo(clamped);
        setCurrentFrame(clamped);
        postState(clamped, player.isPlaying());
      } else if (msg.command === "play") {
        player.play();
      } else if (msg.command === "pause") {
        player.pause();
      } else if (msg.command === "toggle") {
        if (player.isPlaying()) player.pause();
        else player.play();
      }
    };
    window.addEventListener("message", onParentMessage);

    return () => {
      player.removeEventListener("frameupdate", onFrameUpdate as any);
      player.removeEventListener("play", onPlay as any);
      player.removeEventListener("pause", onPause as any);
      player.removeEventListener("seeked", onSeeked as any);
      window.removeEventListener("message", onParentMessage);
    };
  }, [entry, boot.compositionId]);

  if (!entry) {
    return (
      <div
        style={{
          width: "100vw",
          height: "100vh",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          background: "#090d16",
          color: "#f8fafc",
          fontFamily: "Inter, system-ui, sans-serif",
          padding: 24,
          textAlign: "center",
        }}
      >
        <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 8 }}>
          Composición no encontrada: {boot.compositionId}
        </div>
        <div style={{ fontSize: 13, color: "#94a3b8" }}>
          Verifica que la composición exista en tu servidor local de Remotion (`http://localhost:3030`).
        </div>
      </div>
    );
  }

  const aspect = entry.width / entry.height;
  const curSec = (currentFrame / entry.fps).toFixed(1);
  const totSec = (entry.durationInFrames / entry.fps).toFixed(1);

  return (
    <div
      style={{
        width: "100vw",
        height: "100vh",
        background: "radial-gradient(circle at 50% 30%, #111827 0%, #050811 100%)",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
        boxSizing: "border-box",
        padding: 12,
        fontFamily: "Inter, system-ui, sans-serif",
      }}
    >
      <div
        style={{
          position: "relative",
          aspectRatio: `${aspect}`,
          maxWidth: "100%",
          maxHeight: "calc(100vh - 54px)",
          height: aspect < 1 ? "calc(100vh - 54px)" : "auto",
          width: aspect >= 1 ? "min(100%, calc((100vh - 54px) * 1.777))" : "auto",
          borderRadius: 12,
          overflow: "hidden",
          boxShadow: "0 20px 60px rgba(0,0,0,0.65), 0 0 0 1px rgba(255,255,255,0.09)",
          background: "#000",
        }}
      >
        <Player
          ref={playerRef}
          component={entry.component}
          inputProps={entry.inputProps}
          durationInFrames={entry.durationInFrames}
          fps={entry.fps}
          compositionWidth={entry.width}
          compositionHeight={entry.height}
          controls
          loop
          showVolumeControls
          clickToPlay
          allowFullscreen
          style={{ width: "100%", height: "100%" }}
        />
      </div>
      <div
        style={{
          marginTop: 8,
          display: "flex",
          alignItems: "center",
          gap: 12,
          fontSize: 12,
          color: "#94a3b8",
        }}
      >
        <span style={{ color: isPlaying ? "#34d399" : "#e2e8f0", fontWeight: 600 }}>
          {isPlaying ? "● En vivo" : "❚❚ Pausado"} · {curSec}s / {totSec}s
        </span>
        <span>•</span>
        <span>
          {entry.width}×{entry.height} @ {entry.fps}fps
        </span>
        <span>•</span>
        <span style={{ color: "#38bdf8" }}>{boot.compositionId}</span>
      </div>
    </div>
  );
};

const rootEl = document.getElementById("root");
if (rootEl) {
  createRoot(rootEl).render(<PlayerPreviewApp />);
}
