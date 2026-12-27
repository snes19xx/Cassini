import { useFrame } from "@react-three/fiber";
import { useMissionStore } from "@/store/missionStore";
import { inDescentView } from "../../lib/titanCamera";
import { descentClock } from "./descentPath";

/** Runs fn with the descent clock on every frame the descent view is up. */
export function useDescentFrame(fn: (s: number) => void) {
  useFrame(() => {
    const { currentT, titanCameraOverride } = useMissionStore.getState();
    if (inDescentView(currentT, titanCameraOverride)) fn(descentClock(currentT));
  });
}
