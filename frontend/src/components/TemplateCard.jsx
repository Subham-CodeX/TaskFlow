import {
  useRef,
  useState,
} from "react";

import {
  FaBriefcase,
  FaBook,
  FaHeart,
  FaUser,
  FaPlay,
  FaPen,
  FaTrash,
} from "react-icons/fa";

import toast from "react-hot-toast";

import {
  useTemplates,
} from "../hooks/useTemplates";


const getTodayDate = () => {
  const now = new Date();

  const year = now.getFullYear();

  const month = String(
    now.getMonth() + 1
  ).padStart(2, "0");

  const day = String(
    now.getDate()
  ).padStart(2, "0");

  return `${year}-${month}-${day}`;
};

export default function TemplateCard({
  template,
  openEditModal,
}) {
  const {
    removeTemplate,
    createFromTemplate,
  } = useTemplates();

  const [busy, setBusy] =
    useState("");

  const actionRunning = useRef(false);


  const handleUse = async () => {
    if (actionRunning.current) {
      return;
    }

    actionRunning.current = true;

    setBusy("use");

    try {
      const today = getTodayDate();

      await createFromTemplate(
        template._id,
        today
      );

      toast.success(
        "Task created successfully!"
      );

    } catch (error) {
      console.warn(
        "[Templates] Use failed:",
        error.name
      );

      toast.error(
        "Failed to create task."
      );

    } finally {
      actionRunning.current = false;

      setBusy("");
    }
  };

  const handleDelete = async () => {
    if (actionRunning.current) {
      return;
    }

    const confirmDelete =
      window.confirm(
        "Delete this template?"
      );

    if (!confirmDelete) {
      return;
    }

    actionRunning.current = true;

    setBusy("delete");

    try {
      await removeTemplate(
        template._id
      );

      toast.success(
        "Template deleted."
      );

    } catch (error) {
      console.warn(
        "[Templates] Delete failed:",
        error.name
      );

      toast.error(
        "Unable to delete template."
      );

    } finally {
      actionRunning.current = false;

      setBusy("");
    }
  };

  const categoryIcons = {
    Work: <FaBriefcase />,
    Study: <FaBook />,
    Health: <FaHeart />,
    Personal: <FaUser />,
  };

  const category =
    template.category || "Work";

  const priority =
    template.priority || "High";

  return (
    <div className="template-card">

      {/* CATEGORY ICON */}

      <div
        className={
          `template-icon ${category.toLowerCase()}`
        }
      >
        {categoryIcons[category] ||
          <FaBook />}
      </div>

      {/* TEMPLATE CONTENT */}

      <div className="template-content">

        <h3>{template.title}</h3>

        <small>
          Reusable template
        </small>

        <p>
          {template.description ||
            "No description available"}
        </p>

        <div className="template-meta">

          <span className="category-pill">
            {category}
          </span>

          <span
            className={
              `priority ${priority.toLowerCase()}`
            }
          >
            {priority}
          </span>

          {template.syncStatus ===
            "pending" && (
              <span className="template-pending-label">
                Pending
              </span>
            )}

        </div>

      </div>


      <div className="template-buttons">

        <button
          type="button"
          className="use-btn"
          onClick={handleUse}
          disabled={Boolean(busy)}
        >
          <FaPlay />

          {busy === "use"
            ? "Creating..."
            : "Use"}
        </button>

        <button
          type="button"
          className="icon-btn"
          onClick={() =>
            openEditModal(template)
          }
          disabled={Boolean(busy)}
          title="Edit Template"
          aria-label="Edit template"
        >
          <FaPen />
        </button>

        <button
          type="button"
          className="icon-btn delete"
          onClick={handleDelete}
          disabled={Boolean(busy)}
          title="Delete Template"
          aria-label="Delete template"
        >
          <FaTrash />
        </button>

      </div>

    </div>
  );
}
