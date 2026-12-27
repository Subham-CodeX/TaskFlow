import {
  useEffect,
  useRef,
  useState,
  useCallback,
} from "react";

import { useTasks } from "../hooks/useTasks";
import { useTemplates } from "../hooks/useTemplates";

const initialForm = {
  title: "",
  description: "",
  category: "Work",
  priority: "High",
  date: "",
  startTime: "",
  endTime: "",
  completed: false,
  isTemplate: false,
};

const AddTaskModal = ({
  isOpen,
  onClose,
}) => {

  const { addTask } = useTasks();

  const { addTemplate } =
    useTemplates();

  const formRef = useRef(null);


  const [formData, setFormData] =
    useState(initialForm);

  const [submitting, setSubmitting] =
  useState(false);

  const submittingRef = useRef(false);

  const handleChange = (e) => {

    const {
      name,
      value,
      type,
      checked,
    } = e.target;

    setFormData((prev) => ({
      ...prev,

      [name]:
        type === "checkbox"
          ? checked
          : value,
    }));
  };


  const handleFocus = (e) => {

    const element = e.target;

    setTimeout(() => {

      element.scrollIntoView({
        behavior: "smooth",
        block: "center",
        inline: "nearest",
      });

    }, 250);
  };

  
  const handleSubmit = async (e) => {

    e.preventDefault();

    if (submittingRef.current) {
      return;
    }

    submittingRef.current = true;

    setSubmitting(true);

    try {

      const taskData = {

        title: formData.title,
        description: formData.description,
        category: formData.category,
        priority: formData.priority,
        date: formData.date,
        startTime: formData.startTime,
        endTime: formData.endTime,

      };

      await addTask(taskData);

      if (formData.isTemplate) {

        try {

          await addTemplate(taskData);

        } catch (templateError) {

          console.error(
            "Create Template Error:",
            templateError
          );

          window.alert(
            "Task saved successfully, but the template could not be saved."
          );

        }

      }

      setFormData(initialForm);

      onClose();

    } catch (error) {

      console.error(
        "Create Task Error:",
        error
      );

      window.alert(
        "Unable to create task. Please try again."
      );

    } finally {

      submittingRef.current = false;

      setSubmitting(false);

    }

  };


  const handleClose = useCallback(() => {

    if (submittingRef.current) {
      return;
    }

    setFormData(initialForm);
    onClose();

  }, [onClose]);

  
  useEffect(() => {

    if (!isOpen) return;

    const handleEscape = (e) => {

      if (e.key === "Escape") {
        handleClose();
      }

    };

    document.addEventListener(
      "keydown",
      handleEscape
    );

    return () => {

      document.removeEventListener(
        "keydown",
        handleEscape
      );

    };

  }, [
    isOpen,
    handleClose,
  ]);


  if (!isOpen) return null;

  return (
    <>

      <div
        id="overlay"
        className="active"
        onClick={handleClose}
      />


      <div
        id="taskModal"
        className="active"
        role="dialog"
        aria-modal="true"
        onClick={(e) =>
          e.stopPropagation()
        }
      >


        <div className="drag-line"></div>


        <h2>
          Add New Task
        </h2>

        <form
          id="taskForm"
          ref={formRef}
          onSubmit={handleSubmit}
        >

          <input
            type="text"
            name="title"
            placeholder="Task Name"
            value={formData.title}
            onChange={handleChange}
            onFocus={handleFocus}
            autoComplete="off"
            required
          />

          <textarea
            name="description"
            placeholder="Description"
            value={formData.description}
            onChange={handleChange}
            onFocus={handleFocus}
          />

          <select
            name="category"
            value={formData.category}
            onChange={handleChange}
            onFocus={handleFocus}
          >

            <option value="Work">
              Work
            </option>

            <option value="Study">
              Study
            </option>

            <option value="Health">
              Health
            </option>

            <option value="Personal">
              Personal
            </option>

          </select>


          <select
            name="priority"
            value={formData.priority}
            onChange={handleChange}
            onFocus={handleFocus}
          >

            <option value="High">
              High Priority
            </option>

            <option value="Medium">
              Medium Priority
            </option>

            <option value="Low">
              Low Priority
            </option>

          </select>


          <input
            type="date"
            name="date"
            value={formData.date}
            onChange={handleChange}
            onFocus={handleFocus}
          />


          <div className="time-row">

            <input
              type="time"
              name="startTime"
              value={formData.startTime}
              onChange={handleChange}
              onFocus={handleFocus}
            />

            <input
              type="time"
              name="endTime"
              value={formData.endTime}
              onChange={handleChange}
              onFocus={handleFocus}
            />

          </div>


          <label className="template-option">

            <input
              type="checkbox"
              name="isTemplate"
              checked={
                formData.isTemplate
              }
              onChange={handleChange}
            />

            <span>
              Save as Template
            </span>

          </label>


          <button
            type="submit"
            disabled={submitting}
          >
            {submitting
              ? "Saving..."
              : "Create Task"}
          </button>

        </form>

      </div>
    </>
  );
};

export default AddTaskModal;