import React, { useEffect, useLayoutEffect, useState } from "react";
import { AbsoluteFill } from "remotion";
import * as Archetypes from "./ThumbnailArchetypes";
import {
  DesignLayerStage,
  type ExtraDesignLayer,
  type LayerTransformOverride,
} from "./DesignLayerStage";

export interface LiveDesignPayload {
  componentName: string;
  componentProps: Record<string, unknown>;
  layerOverrides?: Record<string, LayerTransformOverride>;
  extraLayers?: ExtraDesignLayer[];
  width?: number;
  height?: number;
  epoch?: number;
}

declare global {
  interface Window {
    __nexusSetLiveProps?: (next: LiveDesignPayload) => void;
    __nexusLiveEpoch?: number;
    __nexusLiveReady?: boolean;
  }
}

export const defaultLiveDesignProps: LiveDesignPayload = {
  componentName: "FreeCanvasStage",
  componentProps: {
    width: 1280,
    height: 720,
    baseColor: "#090d16",
    filmGrain: false,
    layers: [],
  },
  width: 1280,
  height: 720,
  epoch: 0,
};

/**
 * Hot-Chromium Live-Props Composition (`LiveDesignStage`).
 * Permanently compiled into the Remotion bundle so `compose_design`, `edit_layers`,
 * `refine_design`, `rollback_design`, and `preview_layer_variants` can render ANY of the
 * 36 studio templates OR `FreeCanvasStage` with 100% pixel-identical React+Chromium+Fonts
 * fidelity in < 1 second (ZERO Rspack/Webpack re-bundling!).
 */
export const LiveDesignStage: React.FC<LiveDesignPayload> = (initialProps) => {
  const [payload, setPayload] = useState<LiveDesignPayload>(() => ({
    ...defaultLiveDesignProps,
    ...initialProps,
  }));

  useEffect(() => {
    window.__nexusSetLiveProps = (next: LiveDesignPayload) => {
      window.__nexusLiveReady = false;
      setPayload({
        ...defaultLiveDesignProps,
        ...next,
      });
    };
    return () => {
      delete window.__nexusSetLiveProps;
    };
  }, []);

  useLayoutEffect(() => {
    window.__nexusLiveEpoch = payload.epoch ?? 0;
    window.__nexusLiveReady = true;
  }, [payload]);

  const Component = (Archetypes as Record<string, unknown>)[payload.componentName] as
    | React.ComponentType<Record<string, unknown>>
    | undefined;

  if (!Component) {
    return (
      <AbsoluteFill
        style={{
          background: "#090d16",
          color: "#f8fafc",
          alignItems: "center",
          justifyContent: "center",
          fontFamily: "sans-serif",
          fontSize: 28,
        }}
      >
        Unknown component: {String(payload.componentName || "")}
      </AbsoluteFill>
    );
  }

  return (
    <DesignLayerStage
      key={`${payload.componentName}_${payload.epoch ?? 0}`}
      overrides={payload.layerOverrides}
      extraLayers={payload.extraLayers}
    >
      <Component {...(payload.componentProps || {})} />
    </DesignLayerStage>
  );
};
