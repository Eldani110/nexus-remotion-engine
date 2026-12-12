import "./index.css";
import { Composition, Folder } from "remotion";
import {
  AgentVideo,
  agentVideoSchema,
  defaultAgentVideoProps,
  defaultReelProProps,
  resolveFormatDimensions,
  type AgentVideoProps,
} from "./AgentVideo";
import { HelloWorld } from "./HelloWorld";
import { Logo } from "./HelloWorld/Logo";
import { Title } from "./HelloWorld/Title";
import { CustomCompositions } from "./custom";
import {
  LiveDesignStage,
  defaultLiveDesignProps,
  type LiveDesignPayload,
} from "./LiveDesignStage";

const calculateDynamicMetadata = ({ props }: { props: AgentVideoProps }) => {
  const fps = props.fps ?? 30;
  const totalFrames = props.scenes.reduce(
    (sum, scene) =>
      sum + Math.max(1, Math.round((scene.durationInSeconds ?? 3) * fps)),
    0,
  );
  const { width, height } = resolveFormatDimensions(props);
  return {
    durationInFrames: Math.max(1, totalFrames),
    fps,
    width,
    height,
  };
};

export const RemotionRoot: React.FC = () => {
  return (
    <>
      {/* Composición Principal: Horizontal 16:9 por defecto, soporta format: 'reel' | 'square' | 'landscape' */}
      <Composition
        id="AgentVideo"
        component={AgentVideo}
        schema={agentVideoSchema}
        defaultProps={defaultAgentVideoProps}
        durationInFrames={180}
        fps={30}
        width={1920}
        height={1080}
        calculateMetadata={calculateDynamicMetadata}
      />

      {/* Composición Vertical 9:16 lista para Instagram Reels, TikTok y YouTube Shorts con Safe Zones + Karaoke + Iconos SVG */}
      <Composition
        id="ReelPro"
        component={AgentVideo}
        schema={agentVideoSchema}
        defaultProps={defaultReelProProps}
        durationInFrames={330}
        fps={30}
        width={1080}
        height={1920}
        calculateMetadata={calculateDynamicMetadata}
      />

      {/* Composición Cuadrada 1:1 para Feed Instagram / LinkedIn */}
      <Composition
        id="SquareSocial"
        component={AgentVideo}
        schema={agentVideoSchema}
        defaultProps={{
          ...defaultAgentVideoProps,
          format: "square",
          width: 1080,
          height: 1080,
          safeZones: false,
        }}
        durationInFrames={180}
        fps={30}
        width={1080}
        height={1080}
        calculateMetadata={calculateDynamicMetadata}
      />

      <Folder name="Elements">
        <Composition
          id="Logo"
          component={Logo}
          durationInFrames={150}
          fps={30}
          width={1920}
          height={1080}
          defaultProps={{
            logoColor1: "#91EAE4",
            logoColor2: "#86A8E7",
          }}
        />
        <Composition
          id="Title"
          component={Title}
          durationInFrames={115}
          fps={30}
          width={1920}
          height={1080}
          defaultProps={{
            titleText: "Welcome to Remotion",
            titleColor: "#000000",
          }}
        />
      </Folder>
      <Composition
        id="HelloWorld"
        component={HelloWorld}
        durationInFrames={150}
        fps={30}
        width={1920}
        height={1080}
        defaultProps={{
          titleText: "Welcome to Remotion",
          titleColor: "#000000",
        }}
      />

      {/* Escenario caliente Live-Props (< 1s por edición sin recompilar bundle) */}
      <Composition
        id="LiveDesignStage"
        component={LiveDesignStage as any}
        defaultProps={defaultLiveDesignProps}
        durationInFrames={1}
        fps={30}
        width={1280}
        height={720}
        calculateMetadata={({ props }: { props: LiveDesignPayload }) => ({
          width: props?.width || 1280,
          height: props?.height || 720,
          fps: 30,
          durationInFrames: 1,
        })}
      />

      {/* Composiciones personalizadas creadas dinámicamente por agentes vía API (POST /compositions) */}
      <CustomCompositions />
    </>
  );
};
