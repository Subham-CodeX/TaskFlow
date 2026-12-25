import { useEffect, useState } from "react";

import "../styles/style.css";
import "../styles/modal.css";
import "../styles/deleteModal.css";
import "../styles/navbar.css";

import TaskCard from "../components/TaskCard";
import AddTaskModal from "../components/AddTaskModal";
import EditTaskModal from "../components/EditTaskModal";
import DeleteModal from "../components/DeleteModal";
import StickyNoteCard from "../components/StickyNoteCard";
import {
  useAuth,
} from "../context/AuthContext";

import { useTasks } from "../hooks/useTasks";

const Tasks = () => {
  const { user } = useAuth();

  const {
  tasks,
  loading,
  syncing,
  syncError,
  pendingCount,
  isOffline,
  loadTasks,
  syncTasks,
  removeTask,
  toggleComplete,
} = useTasks();

  const [search, setSearch] = useState("");

  const [selectedTask, setSelectedTask] =
    useState(null);

  const [editModalOpen, setEditModalOpen] =
    useState(false);

  const [addModalOpen, setAddModalOpen] =
    useState(false);

  const [deleteModalOpen, setDeleteModalOpen] =
    useState(false);

  const [taskToDelete, setTaskToDelete] =
    useState(null);


  useEffect(() => {
    void loadTasks();
    void syncTasks();
  }, [loadTasks, syncTasks]);


  const openEditModal = (task) => {
    setSelectedTask(task);
    setEditModalOpen(true);
  };

  const closeEditModal = () => {
    setSelectedTask(null);
    setEditModalOpen(false);
  };

  const openDeleteModal = (id) => {
    setTaskToDelete(id);
    setDeleteModalOpen(true);
  };

  const closeDeleteModal = () => {
    setTaskToDelete(null);
    setDeleteModalOpen(false);
  };

  
  const handleDeleteTask = async () => {
    if (!taskToDelete) return;

    try {
      await removeTask(taskToDelete);

      closeDeleteModal();

    } catch (error) {
      console.warn(
        "[Tasks] Delete failed",
        error?.response?.status ?? null
      );
    }
  };


  const handleToggleTask = async (id) => {
    try {
      await toggleComplete(id);

    } catch (error) {
      console.warn(
        "[Tasks] Completion update failed",
        error?.response?.status ?? null
      );
    }
  };

  const filteredTasks = tasks.filter((task) => {
    const keyword = search.toLowerCase();

    return (
      task.title
        ?.toLowerCase()
        .includes(keyword) ||
      task.description
        ?.toLowerCase()
        .includes(keyword) ||
      task.category
        ?.toLowerCase()
        .includes(keyword)
    );
  });

  // =========================
  // STATS
  // =========================

  const totalTasks = tasks.length;

  const completedTasks = tasks.filter(
    (task) => task.completed
  ).length;

  const workCount = tasks.filter(
    (task) => task.category === "Work"
  ).length;

  const studyCount = tasks.filter(
    (task) => task.category === "Study"
  ).length;

  const healthCount = tasks.filter(
    (task) => task.category === "Health"
  ).length;

  const personalCount = tasks.filter(
    (task) => task.category === "Personal"
  ).length;

  // =========================
  // UI
  // =========================

  return (
    <>
      <div className="app">
        {/* Header */}

        <header className="hero">
          <div className="welcome">
            <h3>Hello 👋</h3>
            <h1>{user?.name || "User"}</h1>
          </div>

          <div className="profile">
            <img
              src={
                user?.profileImage ||
                `https://ui-avatars.com/api/?name=${encodeURIComponent(
                  user?.name || "User"
                )}&background=7B2FF7&color=fff`
              }
              alt={
                user?.name || "Profile"
              }
              onClick={() =>
                window.location.href =
                  "/profile"
              }
            />
          </div>
        </header>

        {/* Search */}

        <div className="search-box">
          <span>🔍</span>
          <input
            type="text"
            placeholder="Search Tasks..."
            value={search}
            onChange={(e) =>
              setSearch(e.target.value)
            }
          />
        </div>

        {/* Categories */}

        <section className="categories">
          <h2>Category</h2>

          <div className="category-container">
            <div className="category-card work">
              <h3>Work</h3>
              <p>{workCount} Task</p>
            </div>

            <div className="category-card study">
              <h3>Study</h3>
              <p>{studyCount} Task</p>
            </div>

            <div className="category-card health">
              <h3>Health</h3>
              <p>{healthCount} Task</p>
            </div>

            <div className="category-card personal">
              <h3>Personal</h3>
              <p>{personalCount} Task</p>
            </div>
          </div>
        </section>

        {/* Sticky Note */}

        <StickyNoteCard />

        {/* Tasks */}

        <section className="task-section">
          <div className="sheet">
            <div className="task-header">
              <h2>Today's Tasks</h2>


                <div
                  className="task-sync-status"
                  role="status"
                >
                  {isOffline ? (
                    <span className="task-sync-offline">
                      Offline mode
                    </span>
                  ) : syncing ? (
                    <span className="task-sync-progress">
                      Synchronizing...
                    </span>
                  ) : syncError ? (
                    <span className="task-sync-offline">
                      Sync postponed
                    </span>
                  ) : pendingCount > 0 ? (
                    <span className="task-sync-progress">
                      Changes pending
                    </span>
                  ) : null}

                  {pendingCount > 0 && (
                    <span>
                      {pendingCount} pending
                    </span>
                  )}
                </div>


              <div className="stats">
                <span>{totalTasks}</span> Tasks |
                <span> {completedTasks}</span> Done
              </div>
            </div>

            <div id="taskList">
              {loading ? (
                <p>Loading tasks...</p>
              ) : filteredTasks.length > 0 ? (
                filteredTasks.map((task) => (
                  <TaskCard
                    key={task._id}
                    {...task}
                    onEdit={() =>
                      openEditModal(task)
                    }
                    onDelete={() =>
                      openDeleteModal(task._id)
                    }
                    onToggle={() =>
                      handleToggleTask(
                        task._id
                      )
                    }
                  />
                ))
              ) : (
                <p>No tasks found.</p>
              )}
            </div>
          </div>
        </section>


        <EditTaskModal
          isOpen={editModalOpen}
          onClose={closeEditModal}
          task={selectedTask}
        />
      </div>


      {/* Add Task */}

      <AddTaskModal
        isOpen={addModalOpen}
        onClose={() =>
          setAddModalOpen(false)
        }
      />

      {/* Delete Task */}

      <DeleteModal
        isOpen={deleteModalOpen}
        onClose={closeDeleteModal}
        onConfirm={handleDeleteTask}
      />
    </>
  );
};

export default Tasks;