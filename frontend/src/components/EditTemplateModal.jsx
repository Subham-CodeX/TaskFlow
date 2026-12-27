import {
  useState,
  useEffect,
  useCallback,
  useRef,
} from "react";

import toast from "react-hot-toast";

export default function EditTemplateModal({
  isOpen,
  template,
  onClose,
  editTemplate,
}) {

  const [formData, setFormData] = useState(
    () => ({

      title:
        template?.title || "",

      description:
        template?.description || "",

      category:
        template?.category || "Work",

      priority:
        template?.priority || "High",

      date:
        template?.date || "",

      startTime:
        template?.startTime || "",

      endTime:
        template?.endTime || "",

    })
  );

  const [saving, setSaving] =
    useState(false);

  const savingRef =
    useRef(false);

  const handleClose = useCallback(() => {

    if (savingRef.current) {
      return;
    }

    onClose();

  }, [onClose]);

  useEffect(() => {

    if (!isOpen) {
      return;
    }

    const handleEsc = (e) => {

      if (e.key === "Escape") {

        handleClose();

      }

    };

    window.addEventListener(
      "keydown",
      handleEsc
    );

    return () => {

      window.removeEventListener(
        "keydown",
        handleEsc
      );

    };

  }, [
    isOpen,
    handleClose,
  ]);

  const handleChange = (e) => {

    const {
      name,
      value,
    } = e.target;

    setFormData((prev) => ({

      ...prev,

      [name]: value,

    }));

  };

  const handleSubmit = async (e) => {

    e.preventDefault();


    if (
      !template?._id ||
      savingRef.current
    ) {
      return;
    }


    savingRef.current = true;

    setSaving(true);


    try {

      await editTemplate(
        template._id,
        formData
      );


      toast.success(
        "Template updated successfully!"
      );


      onClose();

    } catch (error) {

      console.error(
        "Update Template Error:",
        error
      );


      toast.error(
        "Unable to update template."
      );

    } finally {

      savingRef.current = false;

      setSaving(false);

    }

  };


  if (!isOpen) {
    return null;
  }


  return (

    <>

      <div
        id="editOverlay"
        className="active"
        onClick={handleClose}
      />

      <div
        id="editTaskModal"
        className="active"
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-template-title"
      >

        <div className="drag-line" />


        <h2 id="edit-template-title">

          Edit Template

        </h2>


        <form
          id="editTaskForm"
          onSubmit={handleSubmit}
        >


          <input
            type="text"
            name="title"
            placeholder="Task Name"
            value={formData.title}
            onChange={handleChange}
            disabled={saving}
            required
          />

          <textarea
            name="description"
            placeholder="Description"
            value={formData.description}
            onChange={handleChange}
            disabled={saving}
          />

          <select
            name="category"
            value={formData.category}
            onChange={handleChange}
            disabled={saving}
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
            disabled={saving}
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
            disabled={saving}
          />


          <div className="time-row">

            <input
              type="time"
              name="startTime"
              value={formData.startTime}
              onChange={handleChange}
              disabled={saving}
            />

            <input
              type="time"
              name="endTime"
              value={formData.endTime}
              onChange={handleChange}
              disabled={saving}
            />

          </div>


          <button
            type="submit"
            disabled={saving}
          >

            {saving ? (

              <>

                <span className="spinner" />

                Updating...

              </>

            ) : (

              "Update Template"

            )}

          </button>

        </form>

      </div>

    </>

  );

}
