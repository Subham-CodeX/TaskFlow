package com.subham.taskflow;

import android.content.ContentValues;
import android.content.Context;

import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;

import org.json.JSONObject;

import java.io.File;
import java.util.ArrayList;
import java.util.List;


public final class NativeProductivityOutbox
        implements AutoCloseable {

    private final SQLiteDatabase database;
    private final ProductivityModule module;

    public static final class PendingRecord {

        public final String ownerId;
        public final String recordId;
        public final String payload;
        public final long revision;
        public final boolean deleted;
        public final boolean needsCreate;


        public PendingRecord(
                String ownerId,
                String recordId,
                String payload,
                long revision,
                boolean deleted,
                boolean needsCreate
        ) {

            this.ownerId = ownerId;
            this.recordId = recordId;
            this.payload = payload;
            this.revision = revision;
            this.deleted = deleted;
            this.needsCreate = needsCreate;
        }
    }


    public static boolean databaseExists(
            Context context,
            ProductivityModule module
    ) {

        File file = context.getDatabasePath(
                module.getDatabaseFile()
        );

        return file.exists();
    }

    public NativeProductivityOutbox(
            Context context,
            ProductivityModule module
    ) {

        this.module = module;

        File databaseFile =
                context.getDatabasePath(
                        module.getDatabaseFile()
                );

        if (!databaseFile.exists()) {

            throw new IllegalStateException(
                    "Productivity database unavailable"
            );
        }

        database = SQLiteDatabase.openDatabase(
                databaseFile.getAbsolutePath(),
                null,
                SQLiteDatabase.OPEN_READWRITE
        );
    }

    private static void validateOwner(
            String ownerId
    ) {

        if (
                ownerId == null ||
                !ownerId.matches(
                        "[a-fA-F0-9]{24}"
                )
        ) {

            throw new IllegalArgumentException(
                    "Invalid productivity owner"
            );
        }
    }

    public List<PendingRecord> getPendingRecords(
            String ownerId,
            int limit,
            String afterRecordId
    ) {

        validateOwner(ownerId);

        if (limit < 1 || limit > 200) {

            throw new IllegalArgumentException(
                    "Invalid batch limit"
            );
        }

        List<PendingRecord> records =
                new ArrayList<>();

        List<String> arguments =
                new ArrayList<>();

        arguments.add(ownerId);

        String sql =
                "SELECT owner_id, " +

                module.idColumn + ", " +

                "payload, revision, deleted, " +
                "needs_create " +

                "FROM " + module.tableName + " " +

                "WHERE owner_id = ? " +
                "AND dirty = 1 ";


        if (afterRecordId != null) {

            sql +=
                    "AND " +
                    module.idColumn +
                    " > ? ";

            arguments.add(afterRecordId);
        }

        sql +=
                "ORDER BY " +
                module.idColumn +
                " ASC LIMIT ?";

        arguments.add(
                String.valueOf(limit)
        );


        try (
                Cursor cursor = database.rawQuery(
                        sql,
                        arguments.toArray(
                                new String[0]
                        )
                )
        ) {

            while (cursor.moveToNext()) {

                records.add(
                        new PendingRecord(

                                cursor.getString(0),

                                cursor.getString(1),

                                cursor.getString(2),

                                cursor.getLong(3),

                                cursor.getInt(4) == 1,

                                cursor.getInt(5) == 1
                        )
                );
            }
        }

        return records;
    }

    public long countPendingRecords(
            String ownerId
    ) {

        validateOwner(ownerId);

        String sql =
                "SELECT COUNT(*) FROM " +

                module.tableName +

                " WHERE owner_id = ? " +

                "AND dirty = 1";

        try (
                Cursor cursor = database.rawQuery(
                        sql,
                        new String[]{
                                ownerId
                        }
                )
        ) {

            if (cursor.moveToFirst()) {

                return cursor.getLong(0);
            }

            return 0;
        }
    }

    public boolean isCurrent(
            PendingRecord record
    ) {

        validateOwner(record.ownerId);

        String sql =
                "SELECT 1 FROM " +

                module.tableName +

                " WHERE owner_id = ? " +

                "AND " +
                module.idColumn +
                " = ? " +

                "AND revision = ? " +

                "AND dirty = 1 " +

                "AND deleted = ? " +

                "AND needs_create = ? " +

                "LIMIT 1";

        try (
                Cursor cursor = database.rawQuery(
                        sql,
                        new String[]{

                                record.ownerId,

                                record.recordId,

                                String.valueOf(
                                        record.revision
                                ),

                                record.deleted
                                        ? "1"
                                        : "0",

                                record.needsCreate
                                        ? "1"
                                        : "0"
                        }
                )
        ) {

            return cursor.moveToFirst();
        }
    }

    public boolean acknowledge(
            PendingRecord record,
            JSONObject serverRecord
    ) {

        validateOwner(record.ownerId);

        if (record.deleted) {

            throw new IllegalArgumentException(
                    "Use acknowledgeDeletion"
            );
        }

        NativeProductivityApi.validateServerRecord(
                module,
                record,
                serverRecord
        );

        ContentValues values =
                new ContentValues();

        values.put(
                "payload",
                serverRecord.toString()
        );

        values.put("dirty", 0);

        values.put("needs_create", 0);


        int updated = database.update(

                module.tableName,

                values,

                "owner_id = ? AND " +

                        module.idColumn +
                        " = ? " +

                        "AND revision = ? " +

                        "AND dirty = 1 " +

                        "AND deleted = 0",

                new String[]{

                        record.ownerId,
                        record.recordId,
                        String.valueOf(
                                record.revision
                        )
                }
        );

        return updated == 1;
    }

    public boolean acknowledgeDeletion(
            PendingRecord record
    ) {

        validateOwner(record.ownerId);

        if (!record.deleted) {

            throw new IllegalArgumentException(
                    "Record is not deleted"
            );
        }

        int deleted = database.delete(

                module.tableName,

                "owner_id = ? AND " +

                        module.idColumn +
                        " = ? " +

                        "AND revision = ? " +
                        "AND dirty = 1 " +
                        "AND deleted = 1",

                new String[]{

                        record.ownerId,
                        record.recordId,
                        String.valueOf(
                                record.revision
                        )
                }
        );

        return deleted == 1;
    }

    @Override
    public void close() {

        if (database.isOpen()) {
            database.close();
        }
    }
}
