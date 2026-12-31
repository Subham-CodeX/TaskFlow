import {
  motion,
  useMotionValue,
  useTransform,
  animate,
} from "framer-motion";
import { useEffect } from "react";
import {
  FaReply,
} from "react-icons/fa";

const SWIPE_THRESHOLD = 65;

const MAX_SWIPE_DISTANCE = 95;

export default function SwipeableMessage({
  children,
  onReply,
  disabled = false,
}) {
  const x = useMotionValue(0);

  useEffect(() => {
    if (disabled) {
      x.set(0);
    }
  }, [disabled, x]);

  const opacity = useTransform(
    x,
    [0, 20, SWIPE_THRESHOLD],
    [0, 0.4, 1]
  );

  const scale = useTransform(
    x,
    [0, SWIPE_THRESHOLD],
    [0.5, 1]
  );

  const resetPosition = () => {
    animate(x, 0, {
      type: "spring",
      stiffness: 450,
      damping: 32,
    });
  };

  const handleDragEnd = () => {
    const shouldReply =
      x.get() >= SWIPE_THRESHOLD;

    resetPosition();

    if (shouldReply && !disabled) {
      onReply?.();
    }
  };

  return (
    <div className="relative w-full">

      {/* Reply icon behind the message */}
      <motion.div
        aria-hidden="true"
        style={{
          opacity,
          scale,
        }}
        className="
          absolute left-2 top-1/2
          -translate-y-1/2
          flex items-center justify-center
          w-9 h-9 rounded-full
          bg-gray-200 text-gray-600
          dark:bg-gray-700
          dark:text-gray-200
          pointer-events-none
        "
      >
        <FaReply size={16} />
      </motion.div>

      {/* Swipeable message */}
      <motion.div
        drag={disabled ? false : "x"}
        dragConstraints={{
          left: 0,
          right: MAX_SWIPE_DISTANCE,
        }}
        dragElastic={0}
        dragMomentum={false}
        dragDirectionLock
        onDragEnd={handleDragEnd}
        onPointerCancel={resetPosition}
        style={{
          x,
          touchAction: "pan-y",
        }}
        className="relative z-10"
      >
        {children}
      </motion.div>

    </div>
  );
}
