package com.subham.taskflow;

import android.content.ContentValues;
import android.content.Context;

import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;

import org.json.JSONObject;

import java.io.File;
import java.util.ArrayList;
import java.util.List;

public final class NativeChatOutbox
        implements AutoCloseable {

    private static final String DATABASE_FILE =
            "taskflow_chatSQLite.db";

    private final SQLiteDatabase database;


    public NativeChatOutbox(
            Context context
    ) {

        File databaseFile =
                context.getDatabasePath(
                        DATABASE_FILE
                );

        if (!databaseFile.exists()) {

            throw new IllegalStateException(
                    "Existing chat database not found"
            );
        }

        database =
                SQLiteDatabase.openDatabase(
                        databaseFile.getAbsolutePath(),
                        null,
                        SQLiteDatabase.OPEN_READWRITE
                );
    }


    public static final class PendingMessage {

        public String localKey;

        public String ownerId;

        public String clientMessageId;

        public String senderId;

        public String receiverId;

        public String text;

        public String replyTo;

        public String createdAt;
    }


    private static String getString(
            Cursor cursor,
            String column
    ) {

        int index =
                cursor.getColumnIndexOrThrow(
                        column
                );

        return cursor.isNull(index)
                ? null
                : cursor.getString(index);
    }



public List<PendingMessage> getPendingMessages(
        String ownerId,
        int limit
) {

    return getPendingMessagesAfter(
            ownerId,
            limit,
            null,
            null
    );
}


public List<PendingMessage> getPendingMessagesAfter(

        String ownerId,
        int limit,
        String afterCreatedAt,
        String afterLocalKey

) {

    List<PendingMessage> messages =
            new ArrayList<>();

    List<String> arguments =
            new ArrayList<>();

    arguments.add(ownerId);

    arguments.add(ownerId);

    String sql =

            "SELECT local_key, owner_id, " +

            "client_message_id, sender_id, " +

            "receiver_id, text, reply_to, " +

            "created_at " +

            "FROM messages " +

            "WHERE owner_id = ? " +

            "AND sender_id = ? " +

            "AND status IN ('pending', 'failed') ";

    if (
            afterCreatedAt != null &&
            afterLocalKey != null
    ) {

        sql +=

                "AND (created_at > ? " +

                "OR (created_at = ? " +

                "AND local_key > ?)) ";

        arguments.add(afterCreatedAt);

        arguments.add(afterCreatedAt);

        arguments.add(afterLocalKey);
    }

    sql +=

            "ORDER BY created_at ASC, " +

            "local_key ASC LIMIT ?";

    arguments.add(
            String.valueOf(limit)
    );

    try (
            Cursor cursor =
                    database.rawQuery(

                            sql,

                            arguments.toArray(
                                    new String[0]
                            )
                    )
    ) {

        while (cursor.moveToNext()) {

            PendingMessage message =
                    new PendingMessage();

            message.localKey =
                    getString(cursor, "local_key");

            message.ownerId =
                    getString(cursor, "owner_id");

            message.clientMessageId =
                    getString(cursor, "client_message_id");

            message.senderId =
                    getString(cursor, "sender_id");

            message.receiverId =
                    getString(cursor, "receiver_id");

            message.text =
                    getString(cursor, "text");

            message.replyTo =
                    getString(cursor, "reply_to");

            message.createdAt =
                    getString(cursor, "created_at");

            messages.add(message);
        }
    }

    return messages;
}


    public boolean isPending(
            PendingMessage message
    ) {

        try (
                Cursor cursor =
                        database.rawQuery(
                                "SELECT 1 FROM messages " +
                                "WHERE owner_id = ? " +
                                "AND local_key = ? " +
                                "AND client_message_id = ? " +
                                "AND sender_id = ? " +
                                "AND status IN ('pending', 'failed') " +
                                "LIMIT 1",

                                new String[]{
                                        message.ownerId,
                                        message.localKey,
                                        message.clientMessageId,
                                        message.senderId
                                }
                        )
        ) {

            return cursor.moveToFirst();
        }
    }


    public String findOriginalMessageId(
            String ownerId,
            String receiverId,
            String clientMessageId
    ) {

        try (
                Cursor cursor =
                        database.rawQuery(

                                "SELECT message_id " +

                                "FROM messages " +

                                "WHERE owner_id = ? " +

                                "AND client_message_id = ? " +

                                "AND ((sender_id = ? AND receiver_id = ?) " +

                                "OR (sender_id = ? AND receiver_id = ?)) " +

                                "LIMIT 1",

                                new String[]{
                                        ownerId,
                                        clientMessageId,
                                        ownerId,
                                        receiverId,
                                        receiverId,
                                        ownerId
                                }
                        )
        ) {

            if (!cursor.moveToFirst()) {
                return null;
            }

            return getString(
                    cursor,
                    "message_id"
            );
        }
    }


    public boolean hasPendingMessages(
            String ownerId
    ) {

        try (
                Cursor cursor =
                        database.rawQuery(

                                "SELECT 1 FROM messages " +

                                "WHERE owner_id = ? " +

                                "AND sender_id = ? " +

                                "AND status IN ('pending', 'failed') " +

                                "LIMIT 1",

                                new String[]{
                                        ownerId,
                                        ownerId
                                }
                        )
        ) {

            return cursor.moveToFirst();
        }
    }


    public void markSent(
            PendingMessage localMessage,
            JSONObject serverMessage
    ) throws Exception {

        String serverMessageId =
                serverMessage.optString(
                        "messageId",
                        ""
                );

        String serverClientId =
                serverMessage.optString(
                        "clientMessageId",
                        ""
                );

        String serverSenderId =
                serverMessage.optString(
                        "senderId",
                        ""
                );

        String serverReceiverId =
                serverMessage.optString(
                        "receiverId",
                        ""
                );

        if (
                serverMessageId.isEmpty() ||

                !localMessage.clientMessageId.equals(
                        serverClientId
                ) ||

                !localMessage.senderId.equals(
                        serverSenderId
                ) ||

                !localMessage.receiverId.equals(
                        serverReceiverId
                )
        ) {

            throw new IllegalStateException(
                    "Server message identity mismatch"
            );
        }

        String status =
                serverMessage.optString(
                        "status",
                        "sent"
                );

        if (
                !"sent".equals(status) &&
                !"delivered".equals(status) &&
                !"read".equals(status)
        ) {

            throw new IllegalStateException(
                    "Invalid server message status"
            );
        }

        ContentValues values =
                new ContentValues();

        values.put(
                "message_id",
                serverMessageId
        );

        values.put(
                "status",
                status
        );

        if (
                serverMessage.has("createdAt") &&
                !serverMessage.isNull("createdAt")
        ) {

            values.put(
                    "created_at",
                    serverMessage.getString(
                            "createdAt"
                    )
            );
        }

        if (
                serverMessage.has("deliveredAt") &&
                !serverMessage.isNull("deliveredAt")
        ) {

            values.put(
                    "delivered_at",
                    serverMessage.getString(
                            "deliveredAt"
                    )
            );
        }

        if (
                serverMessage.has("readAt") &&
                !serverMessage.isNull("readAt")
        ) {

            values.put(
                    "read_at",
                    serverMessage.getString(
                            "readAt"
                    )
            );
        }

        JSONObject reply =
                serverMessage.optJSONObject(
                        "replyTo"
                );

        if (reply != null) {

            values.put(
                    "reply_to",
                    reply.toString()
            );
        }


        database.update(

                "messages",

                values,

                "owner_id = ? " +

                "AND local_key = ? " +

                "AND client_message_id = ? " +

                "AND sender_id = ? " +

                "AND receiver_id = ? " +

                "AND status IN ('pending', 'failed')",

                new String[]{

                        localMessage.ownerId,

                        localMessage.localKey,

                        localMessage.clientMessageId,

                        localMessage.senderId,

                        localMessage.receiverId
                }
        );
    }


    @Override
    public void close() {

        if (
                database != null &&
                database.isOpen()
        ) {

            database.close();
        }
    }
}
