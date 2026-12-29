package com.subham.taskflow;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;

import java.net.URL;

import java.nio.charset.StandardCharsets;

import javax.net.ssl.HttpsURLConnection;


public final class NativeProductivityApi {

    private static final String API_BASE_URL =
            "https://todo-app-41m0.onrender.com/api";

    private static final int CONNECT_TIMEOUT =
            15000;

    private static final int READ_TIMEOUT =
            20000;

    private static final int MAX_RESPONSE_SIZE =
            2 * 1024 * 1024;


    private NativeProductivityApi() {
    }


    public static final class HttpException
            extends Exception {

        public final int statusCode;

        public HttpException(int statusCode) {

            super("HTTP " + statusCode);

            this.statusCode = statusCode;
        }
    }


    private static void validateRecord(
            NativeChatSession session,
            NativeProductivityOutbox.PendingRecord record
    ) {

        if (
                session == null ||

                record == null ||

                !session.ownerId.equals(
                        record.ownerId
                ) ||

                record.recordId == null ||

                !record.recordId.matches(
                        "[a-fA-F0-9]{24}"
                )
        ) {

            throw new IllegalArgumentException(
                    "Invalid productivity record"
            );
        }
    }


    public static void validateServerRecord(
            ProductivityModule module,

            NativeProductivityOutbox.PendingRecord record,

            JSONObject serverRecord
    ) {

        if (serverRecord == null) {

            throw new IllegalArgumentException(
                    "Empty server record"
            );
        }

        String serverId =
                serverRecord.optString(
                        "_id",
                        ""
                );

        String serverOwner =
                serverRecord.optString(
                        "userId",
                        ""
                );

        if (
                !record.recordId.equals(serverId) ||

                !record.ownerId.equals(serverOwner)
        ) {

            throw new IllegalArgumentException(
                    "Server record ownership mismatch"
            );
        }

        if (
                module == ProductivityModule.TEMPLATES &&

                !serverRecord.optBoolean(
                        "isTemplate",
                        false
                )
        ) {

            throw new IllegalArgumentException(
                    "Invalid server template"
            );
        }

        if (
                module == ProductivityModule.TASKS &&

                serverRecord.optBoolean(
                        "isTemplate",
                        true
                )
        ) {

            throw new IllegalArgumentException(
                    "Invalid server task"
            );
        }
    }


    private static JSONObject buildPayload(
            ProductivityModule module,

            NativeProductivityOutbox.PendingRecord record

    ) throws Exception {

        JSONObject source =
                new JSONObject(
                        record.payload
                );

        JSONObject payload =
                new JSONObject();

        for (
                String field :
                module.writableFields
        ) {

            if (source.has(field)) {

                payload.put(
                        field,
                        source.get(field)
                );
            }
        }


        if (
                module == ProductivityModule.TASKS
        ) {

            payload.put(
                    "completed",
                    source.optBoolean(
                            "completed",
                            false
                    )
            );
        }


        if (
                module == ProductivityModule.NOTES
        ) {

            payload.put(
                    "title",
                    source.optString(
                            "title",
                            ""
                    )
            );

            payload.put(
                    "color",
                    source.optString(
                            "color",
                            "#FFF9C4"
                    )
            );

            payload.put(
                    "isPinned",
                    source.optBoolean(
                            "isPinned",
                            false
                    )
            );

            payload.put(
                    "archived",
                    source.optBoolean(
                            "archived",
                            false
                    )
            );

            payload.put(
                    "favorite",
                    source.optBoolean(
                            "favorite",
                            false
                    )
            );
        }

        return payload;
    }


    private static String readResponse(
            InputStream input
    ) throws Exception {

        try (
                InputStream stream = input;

                ByteArrayOutputStream output =
                        new ByteArrayOutputStream()
        ) {

            byte[] buffer =
                    new byte[4096];

            int count;

            while (
                    (count = stream.read(buffer)) != -1
            ) {

                output.write(
                        buffer,
                        0,
                        count
                );

                if (
                        output.size() >
                        MAX_RESPONSE_SIZE
                ) {

                    throw new IllegalStateException(
                            "Response too large"
                    );
                }
            }

            return new String(
                    output.toByteArray(),
                    StandardCharsets.UTF_8
            );
        }
    }


    private static JSONObject request(

            NativeChatSession session,

            String method,

            String path,

            JSONObject body

    ) throws Exception {

        URL url = new URL(
                API_BASE_URL + path
        );

        HttpsURLConnection connection =
                (HttpsURLConnection)
                        url.openConnection();

        try {

            connection.setRequestMethod(
                    method
            );

            connection.setConnectTimeout(
                    CONNECT_TIMEOUT
            );

            connection.setReadTimeout(
                    READ_TIMEOUT
            );

            connection.setInstanceFollowRedirects(
                    false
            );

            connection.setUseCaches(false);

            connection.setRequestProperty(
                    "Authorization",
                    "Bearer " + session.token
            );

            connection.setRequestProperty(
                    "Accept",
                    "application/json"
            );


            if (body != null) {

                byte[] bytes =
                        body.toString().getBytes(
                                StandardCharsets.UTF_8
                        );

                connection.setDoOutput(true);

                connection.setRequestProperty(
                        "Content-Type",
                        "application/json; charset=UTF-8"
                );

                connection.setFixedLengthStreamingMode(
                        bytes.length
                );

                try (
                        OutputStream output =
                                connection.getOutputStream()
                ) {

                    output.write(bytes);
                }
            }


            int status =
                    connection.getResponseCode();

            if (
                    status < 200 ||
                    status >= 300
            ) {

                throw new HttpException(status);
            }


            if ("DELETE".equals(method)) {

                return null;
            }


            String response = readResponse(
                    connection.getInputStream()
            );

            return new JSONObject(response);

        } finally {

            connection.disconnect();
        }
    }


    public static JSONObject createRecord(

            NativeChatSession session,

            ProductivityModule module,

            NativeProductivityOutbox.PendingRecord record

    ) throws Exception {

        validateRecord(
                session,
                record
        );

        if (record.deleted) {

            throw new IllegalArgumentException(
                    "Cannot create deleted record"
            );
        }

        JSONObject payload =
                buildPayload(
                        module,
                        record
                );

        payload.put(
                module.clientIdField,
                record.recordId
        );

        JSONObject response = request(

                session,

                "POST",

                module.endpoint,

                payload
        );

        validateServerRecord(
                module,
                record,
                response
        );

        return response;
    }


    public static JSONObject updateRecord(

            NativeChatSession session,

            ProductivityModule module,

            NativeProductivityOutbox.PendingRecord record

    ) throws Exception {

        validateRecord(
                session,
                record
        );

        if (record.deleted) {

            throw new IllegalArgumentException(
                    "Cannot update deleted record"
            );
        }

        JSONObject payload =
                buildPayload(
                        module,
                        record
                );

        JSONObject response = request(

                session,

                "PUT",

                module.endpoint +
                        "/" +
                        record.recordId,

                payload
        );

        validateServerRecord(
                module,
                record,
                response
        );

        return response;
    }


    public static void deleteRecord(

            NativeChatSession session,

            ProductivityModule module,

            NativeProductivityOutbox.PendingRecord record

    ) throws Exception {

        validateRecord(
                session,
                record
        );

        if (!record.deleted) {

            throw new IllegalArgumentException(
                    "Record is not marked deleted"
            );
        }

        try {

            request(

                    session,

                    "DELETE",

                    module.endpoint +
                            "/" +
                            record.recordId,

                    null
            );

        } catch (HttpException exception) {

            if (exception.statusCode != 404) {

                throw exception;
            }
        }
    }
}
