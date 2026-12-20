
export default function QuotedMessage({
  replyTo,
  onClick,
}) {
  if (!replyTo) {
    return null;
  }

  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation();

        onClick?.(replyTo);
      }}
      className="
        block w-full
        text-left
        mb-2 px-3 py-2
        rounded-md
        border-l-4
        border-emerald-500
        bg-black/5
        dark:bg-white/10
        overflow-hidden
      "
    >
      <p
        className="
          text-xs font-semibold
          text-emerald-700
          dark:text-emerald-400
        "
      >
        {replyTo.senderName || "User"}
      </p>

      <p
        className="
          text-xs opacity-80
          line-clamp-2
          break-words
        "
      >
        {replyTo.text || "Original message"}
      </p>

    </button>
  );
}
