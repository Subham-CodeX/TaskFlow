import axios from "axios";

import {
  getCachedSession,
  getAuthToken,
  invalidateSession,
} from "./sessionStorage";

import {
  getPendingTasks,
  acknowledgeTask,
  mergeServerTasks,
} from "./taskStorage/androidTaskStorage";

import {
  withProductivitySyncLock,
} from "./productivityBackgroundSync";

const API_URL =
  `${import.meta.env.VITE_API_URL}/api`;

const activeSyncs = new Map();

export const assertTaskSession = (
  ownerId,
  token
) => {
  const session = getCachedSession();

  if (
    !session ||
    String(session.userId) !== ownerId ||
    session.token !== token ||
    getAuthToken() !== token
  ) {
    throw new Error("Task session changed");
  }
};

export const taskRequest = async (
  ownerId,
  token,
  method,
  path,
  data
) => {
  assertTaskSession(ownerId, token);

  try {
    const response = await axios({
      baseURL: API_URL,

      url: path,
      method,
      data,

      timeout: 20000,

      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    assertTaskSession(ownerId, token);

    return response.data;

  } catch (error) {
    if (error.response?.status === 401) {
      invalidateSession(token);
    }

    throw error;
  }
};

const getWritableFields = (task) => ({
  title: task.title,
  description: task.description,
  category: task.category,
  priority: task.priority,
  date: task.date,
  startTime: task.startTime,
  endTime: task.endTime,
  completed: Boolean(task.completed),
});

const performSync = async (
  ownerId,
  token
) => {
  assertTaskSession(ownerId, token);

  const pending = await getPendingTasks(
    ownerId
  );

  let synchronized = 0;
  let deferred = 0;

  console.info(
    "[TaskSync] Pending tasks:",
    pending.length
  );

  for (const row of pending) {
    assertTaskSession(ownerId, token);

    const path =
      `/tasks/${encodeURIComponent(row.task_id)}`;

    try {
      if (row.deleted) {
        try {
          await taskRequest(
            ownerId,
            token,
            "DELETE",
            path
          );

        } catch (error) {
          // A previously deleted task
          // is already in the desired state.

          if (error.response?.status !== 404) {
            throw error;
          }
        }

        assertTaskSession(ownerId, token);

        await acknowledgeTask(
          ownerId,
          row,
          null
        );

      } else {
        const task = JSON.parse(row.payload);

        const data = getWritableFields(task);

        if (row.needs_create) {
          const created = await taskRequest(
            ownerId,
            token,
            "POST",
            "/tasks",
            {
              ...data,
              clientTaskId: row.task_id,
            }
          );

          if (
            String(created?._id) !== row.task_id
          ) {
            throw new Error(
              "Backend offline ID mismatch"
            );
          }
        }

        // Apply the complete latest state,
        // including completion status.

        const updated = await taskRequest(
          ownerId,
          token,
          "PUT",
          path,
          data
        );

        if (
          String(updated?._id) !== row.task_id ||
          String(updated?.userId) !== ownerId
        ) {
          throw new Error(
            "Invalid synchronized task"
          );
        }

        assertTaskSession(ownerId, token);

        await acknowledgeTask(
          ownerId,
          row,
          updated
        );
      }

      synchronized++;

    } catch (error) {
      assertTaskSession(ownerId, token);

      const status =
        error.response?.status;

      console.warn(
        `[TaskSync] Task deferred. ` +
        `Status: ${status ?? "unknown"}, ` +
        `Code: ${error.code ?? "unknown"}`
      );


      if (
        !status ||
        status === 401 ||
        status === 408 ||
        status === 429 ||
        status >= 500
      ) {
        throw error;
      }


      deferred++;
    }
  }

  const serverTasks = await taskRequest(
    ownerId,
    token,
    "GET",
    "/tasks"
  );

  assertTaskSession(ownerId, token);

  await mergeServerTasks(
    ownerId,
    serverTasks
  );

  console.info(
    `[TaskSync] Synchronization completed. ` +
    `Synced: ${synchronized}, ` +
    `Deferred: ${deferred}`
  );
};

export const synchronizeTasks = (
  ownerId,
  token
) => {
  const existing = activeSyncs.get(ownerId);

  if (existing) {
    return existing;
  }

  const operation = withProductivitySyncLock(
    ownerId,

    () => performSync(
      ownerId,
      token
    ),

    () => assertTaskSession(
      ownerId,
      token
    )
  ).finally(() => {
    if (
      activeSyncs.get(ownerId) === operation
    ) {
      activeSyncs.delete(ownerId);
    }
  });

  activeSyncs.set(ownerId, operation);

  return operation;
};
