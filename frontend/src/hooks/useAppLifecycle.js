
import { useEffect, useState } from "react";

import {
  getAppLifecycle,
  initializeAppLifecycle,
  subscribeAppLifecycle,
} from "../services/appLifecycle";

export default function useAppLifecycle() {
  const [lifecycle, setLifecycle] = useState(
    getAppLifecycle
  );

  useEffect(() => {
    let mounted = true;

    const unsubscribe = subscribeAppLifecycle(
      (nextState) => {
        if (mounted) {
          setLifecycle(nextState);
        }
      }
    );

    initializeAppLifecycle()
      .then((currentState) => {
        if (mounted) {
          setLifecycle(currentState);
        }
      })
      .catch((error) => {
        console.error(
          "Lifecycle initialization failed:",
          error
        );
      });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  return lifecycle;
}
