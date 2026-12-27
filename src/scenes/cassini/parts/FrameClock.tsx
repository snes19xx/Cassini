import { addEffect, useThree } from "@react-three/fiber";
import { useLayoutEffect } from "react";
import { beginFrame, frameNowMs, stepClock } from "../lib/frameClock";

/** Puts every useFrame delta on the display's refresh timestamps. */
export function FrameClock() {
  const get = useThree((s) => s.get);

  useLayoutEffect(() => {
    const { clock } = get();
    const original = clock.getDelta;
    clock.oldTime = frameNowMs();
    clock.getDelta = () => stepClock(clock);
    const stop = addEffect(beginFrame);
    return () => {
      stop();
      clock.getDelta = original;
    };
  }, [get]);

  return null;
}
