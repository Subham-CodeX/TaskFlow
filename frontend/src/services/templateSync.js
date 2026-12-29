import axios from "axios";

import {
  getCachedSession,
  getAuthToken,
  invalidateSession,
} from "./sessionStorage";

import {
  getPendingTemplates,
  acknowledgeTemplate,
  mergeServerTemplates,
} from "./templateStorage/androidTemplateStorage";

import {
  withProductivitySyncLock,
} from "./productivityBackgroundSync";

const API_URL =
  `${import.meta.env.VITE_API_URL}/api`;

const activeSyncs = new Map();

export const assertTemplateSession = (
  ownerId,
  token
) => {
  const session = getCachedSession();

  if (
    !session ||
    !token ||
    String(session.userId) !== ownerId ||
    session.token !== token ||
    getAuthToken() !== token
  ) {
    throw new Error(
      "Template session changed"
    );
  }
};

const templateRequest = async (
  ownerId,
  token,
  method,
  path,
  data
) => {
  assertTemplateSession(
    ownerId,
    token
  );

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

    assertTemplateSession(
      ownerId,
      token
    );

    return response.data;

  } catch (error) {
    if (error.response?.status === 401) {
      invalidateSession(token);
    }

    throw error;
  }
};

const getWritableFields = (template) => ({
  title: template.title,
  description: template.description,
  category: template.category,
  priority: template.priority,
  date: template.date,
  startTime: template.startTime,
  endTime: template.endTime,
});

const validateServerTemplate = (
  template,
  ownerId,
  templateId
) => {
  if (
    String(template?._id) !== templateId ||
    String(template?.userId) !== ownerId ||
    template?.isTemplate !== true
  ) {
    throw new Error(
      "Invalid synchronized template"
    );
  }
};


const performSync = async (
  ownerId,
  token
) => {
  assertTemplateSession(
    ownerId,
    token
  );

  const pending =
    await getPendingTemplates(ownerId);

  let synchronized = 0;
  let deferred = 0;

  console.info(
    `[TemplateSync] Pending templates: ` +
    `${pending.length}`
  );

  for (const row of pending) {
    assertTemplateSession(
      ownerId,
      token
    );

    const path =
      `/templates/${encodeURIComponent(
        row.template_id
      )}`;

    try {

      if (row.deleted) {
        try {
          await templateRequest(
            ownerId,
            token,
            "DELETE",
            path
          );

        } catch (error) {

          if (
            error.response?.status !== 404
          ) {
            throw error;
          }
        }

        assertTemplateSession(
          ownerId,
          token
        );

        await acknowledgeTemplate(
          ownerId,
          row,
          null
        );

      } else {
        const template = JSON.parse(
          row.payload
        );

        const data = getWritableFields(
          template
        );


        if (row.needs_create) {
          const created =
            await templateRequest(
              ownerId,
              token,
              "POST",
              "/templates",
              {
                ...data,

                clientTemplateId:
                  row.template_id,
              }
            );

          validateServerTemplate(
            created,
            ownerId,
            row.template_id
          );
        }


        const updated =
          await templateRequest(
            ownerId,
            token,
            "PUT",
            path,
            data
          );

        validateServerTemplate(
          updated,
          ownerId,
          row.template_id
        );

        assertTemplateSession(
          ownerId,
          token
        );

        await acknowledgeTemplate(
          ownerId,
          row,
          updated
        );
      }

      synchronized++;

    } catch (error) {
      assertTemplateSession(
        ownerId,
        token
      );

      const status =
        error.response?.status;

      console.warn(
        `[TemplateSync] Template deferred. ` +
        `Status: ${status ?? "none"}, ` +
        `Code: ${error.code ?? "none"}, ` +
        `Type: ${error.name ?? "unknown"}`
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


  const serverTemplates =
    await templateRequest(
      ownerId,
      token,
      "GET",
      "/templates"
    );

  assertTemplateSession(
    ownerId,
    token
  );

  await mergeServerTemplates(
    ownerId,
    serverTemplates
  );

  assertTemplateSession(
    ownerId,
    token
  );

  const remaining = (
    await getPendingTemplates(ownerId)
  ).length;

  console.info(
    `[TemplateSync] Synchronization completed. ` +
    `Synced: ${synchronized}, ` +
    `Deferred: ${deferred}, ` +
    `Remaining: ${remaining}`
  );

  return {
    synchronized,
    deferred,
    remaining,
  };
};


export const synchronizeTemplates = (
  ownerId,
  token
) => {
  assertTemplateSession(
    ownerId,
    token
  );

  const existing = activeSyncs.get(
    ownerId
  );

  if (existing) {
    return existing;
  }

  const operation = withProductivitySyncLock(
    ownerId,

    () => performSync(
      ownerId,
      token
    ),

    () => assertTemplateSession(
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

  activeSyncs.set(
    ownerId,
    operation
  );

  return operation;
};
