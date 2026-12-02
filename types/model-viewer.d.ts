import type { CSSProperties } from "react";

/** Attributi di <model-viewer> usati dalla galleria (https://modelviewer.dev/docs). */
type AttributiModelViewer = {
  src: string;
  alt?: string;
  poster?: string;
  loading?: "auto" | "lazy" | "eager";
  reveal?: "auto" | "manual";
  "camera-controls"?: "" | boolean;
  "touch-action"?: "pan-y" | "pan-x" | "none";
  "auto-rotate"?: "" | boolean;
  "auto-rotate-delay"?: string;
  "rotation-per-second"?: string;
  "interaction-prompt"?: "auto" | "none";
  "shadow-intensity"?: string;
  "shadow-softness"?: string;
  "environment-image"?: string;
  exposure?: string;
  "camera-orbit"?: string;
  className?: string;
  style?: CSSProperties;
};

declare module "react" {
  namespace JSX {
    interface IntrinsicElements {
      "model-viewer": AttributiModelViewer;
    }
  }
}
