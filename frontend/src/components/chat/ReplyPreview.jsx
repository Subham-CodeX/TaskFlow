import {
  motion,
} from "framer-motion";

import {
  FaReply,
  FaTimes,
} from "react-icons/fa";

export default function ReplyPreview({
  replyTo,
  onCancel,
}) {
  if (!replyTo) {
    return null;
  }

  return (
    <motion.div
      initial={{
        opacity: 0,
        y: 10,
      }}
      animate={{
        opacity: 1,
        y: 0,
      }}
      exit={{
        opacity: 0,
        y: 10,
      }}
      transition={{
        duration: 0.18,
      }}
      className="
        flex items-center gap-3
        px-3 py-2
        bg-white
        border-t border-gray-200
        dark:bg-gray-900
        dark:border-gray-700
      "
    >
      <FaReply
        className="
          shrink-0
          text-emerald-600
        "
      />

      <div
        className="
          flex-1 min-w-0
          border-l-4
          border-emerald-500
          rounded-md
          bg-gray-100
          dark:bg-gray-800
          px-3 py-2
        "
      >
        <p
          className="
            text-xs font-semibold
            text-emerald-600
            dark:text-emerald-400
          "
        >
          {replyTo.senderName || "User"}
        </p>

        <p
          className="
            text-sm truncate
            text-gray-600
            dark:text-gray-300
          "
        >
          {replyTo.text || "Message"}
        </p>
      </div>

      <button
        type="button"
        onClick={onCancel}
        aria-label="Cancel reply"
        className="
          p-2 rounded-full
          text-gray-500
          hover:bg-gray-200
          dark:hover:bg-gray-700
        "
      >
        <FaTimes size={16} />
      </button>

    </motion.div>
  );
}
