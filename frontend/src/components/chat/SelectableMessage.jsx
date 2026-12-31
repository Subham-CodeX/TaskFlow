import {
  useEffect,
  useRef,
} from "react";

import {
  FaCheckCircle,
} from "react-icons/fa";

const LONG_PRESS_DURATION = 450;

const MOVE_TOLERANCE = 10;

export default function SelectableMessage({
  children,
  selected = false,
  selectionMode = false,
  disabled = false,
  onSelect,
}) {
  const timerRef = useRef(null);

  const startRef = useRef(null);

  const longPressRef = useRef(false);

  const clearTimer = () => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);

      timerRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      clearTimeout(timerRef.current);
    };
  }, []);

  const handlePointerDown = (event) => {
    if (
      disabled ||
      selectionMode ||
      !event.isPrimary ||
      event.button !== 0
    ) {
      return;
    }

    clearTimer();

    longPressRef.current = false;

    startRef.current = {
      x: event.clientX,
      y: event.clientY,
    };

    timerRef.current = setTimeout(() => {
      longPressRef.current = true;

      timerRef.current = null;

      onSelect?.();
    }, LONG_PRESS_DURATION);
  };

  const handlePointerMove = (event) => {
    if (!startRef.current) return;

    const distance = Math.hypot(
      event.clientX - startRef.current.x,

      event.clientY - startRef.current.y
    );

    if (distance > MOVE_TOLERANCE) {
      clearTimer();

      startRef.current = null;
    }
  };

  const handlePointerEnd = () => {
    clearTimer();

    startRef.current = null;
  };

  const handleClickCapture = (event) => {
    if (longPressRef.current) {
      longPressRef.current = false;

      event.preventDefault();

      event.stopPropagation();

      return;
    }

    if (selectionMode && !disabled) {
      event.preventDefault();

      event.stopPropagation();

      onSelect?.();
    }
  };

  const handleContextMenu = (event) => {
    event.preventDefault();

    clearTimer();

    if (
      !disabled &&
      !longPressRef.current
    ) {
      longPressRef.current = true;

      onSelect?.();
    }
  };

  return (
    <div
      className={[
        "selectable-message",

        selectionMode
          ? "selection-mode"
          : "",

        selected
          ? "message-selected"
          : "",
      ].join(" ")}

      onPointerDown={handlePointerDown}

      onPointerMove={handlePointerMove}

      onPointerUp={handlePointerEnd}

      onPointerCancel={handlePointerEnd}

      onPointerLeave={handlePointerEnd}

      onClickCapture={handleClickCapture}

      onContextMenu={handleContextMenu}
    >
      {selectionMode && (
        <button
          type="button"

          className={[
            "message-selection-indicator",

            selected
              ? "selected"
              : "",
          ].join(" ")}

          aria-label={
            selected
              ? "Deselect message"
              : "Select message"
          }

          aria-pressed={selected}

          disabled={disabled}

          onClick={(event) => {
            event.stopPropagation();

            onSelect?.();
          }}
        >
          {selected && (
            <FaCheckCircle size={20} />
          )}
        </button>
      )}

      <div className="selectable-message-content">
        {children}
      </div>
    </div>
  );
}
