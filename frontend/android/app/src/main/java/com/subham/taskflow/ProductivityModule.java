package com.subham.taskflow;

public enum ProductivityModule {

    TASKS(
            "taskflow_tasks",
            "tasks",
            "task_id",
            "/tasks",
            "clientTaskId",
            new String[]{
                    "title",
                    "description",
                    "category",
                    "priority",
                    "date",
                    "startTime",
                    "endTime",
                    "completed"
            }
    ),

    NOTES(
            "taskflow_notes",
            "notes",
            "note_id",
            "/notes",
            "clientNoteId",
            new String[]{
                    "title",
                    "content",
                    "color",
                    "isPinned",
                    "archived",
                    "favorite"
            }
    ),

    TEMPLATES(
            "taskflow_templates",
            "templates",
            "template_id",
            "/templates",
            "clientTemplateId",
            new String[]{
                    "title",
                    "description",
                    "category",
                    "priority",
                    "date",
                    "startTime",
                    "endTime"
            }
    );

    public final String databaseName;
    public final String tableName;
    public final String idColumn;
    public final String endpoint;
    public final String clientIdField;
    public final String[] writableFields;

    ProductivityModule(
            String databaseName,
            String tableName,
            String idColumn,
            String endpoint,
            String clientIdField,
            String[] writableFields
    ) {

        this.databaseName = databaseName;
        this.tableName = tableName;
        this.idColumn = idColumn;
        this.endpoint = endpoint;
        this.clientIdField = clientIdField;
        this.writableFields = writableFields;
    }


    public String getDatabaseFile() {

        return databaseName + "SQLite.db";
    }
}
