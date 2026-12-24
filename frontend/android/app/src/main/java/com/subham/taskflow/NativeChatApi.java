package com.subham.taskflow;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;

import java.net.URL;

import java.nio.charset.StandardCharsets;

import javax.net.ssl.HttpsURLConnection;

public final class NativeChatApi {

    private static final String API_BASE_URL =
            "https://todo-app-41m0.onrender.com/api";

    private static final int CONNECT_TIMEOUT =
            15000;

    private static final int READ_TIMEOUT =
            20000;


    private NativeChatApi() {
    }


    public static final class HttpException
            extends Exception {

        public final int statusCode;

        public HttpException(
                int statusCode
        ) {

            super(
                    "HTTP " + statusCode
            );

            this.statusCode =
                    statusCode;
        }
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

                if (output.size() > 1024 * 1024) {

                    throw new IllegalStateException(
                            "Server response too large"
                    );
                }
            }

            return new String(
                    output.toByteArray(),
                    StandardCharsets.UTF_8
            );
        }
    }


    public static JSONObject sendMessage(

            NativeChatSession session,

            NativeChatOutbox.PendingMessage message,

            JSONObject replyTo

    ) throws Exception {

        if (
                !session.ownerId.equals(
                        message.ownerId
                ) ||

                !session.ownerId.equals(
                        message.senderId
                ) ||

                message.receiverId == null ||

                !message.receiverId.matches(
                        "[a-fA-F0-9]{24}"
                ) ||

                session.ownerId.equals(
                        message.receiverId
                ) ||

                message.clientMessageId == null ||

                message.clientMessageId.isEmpty() ||

                message.text == null ||

                message.text.trim().isEmpty()
        ) {

            throw new IllegalArgumentException(
                    "Invalid pending message"
            );
        }

        URL url =
                new URL(
                        API_BASE_URL +

                        "/messages/" +

                        message.receiverId
                );

        HttpsURLConnection connection =
                (HttpsURLConnection)
                        url.openConnection();

        try {

            connection.setRequestMethod(
                    "POST"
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

            connection.setUseCaches(
                    false
            );

            connection.setDoOutput(
                    true
            );

            connection.setRequestProperty(

                    "Authorization",

                    "Bearer " + session.token
            );

            connection.setRequestProperty(

                    "Content-Type",

                    "application/json; charset=UTF-8"
            );

            connection.setRequestProperty(

                    "Accept",

                    "application/json"
            );


            JSONObject payload =
                    new JSONObject();

            payload.put(
                    "text",
                    message.text.trim()
            );

            payload.put(
                    "clientMessageId",
                    message.clientMessageId
            );

            payload.put(

                    "replyTo",

                    replyTo != null

                            ? replyTo

                            : JSONObject.NULL
            );

            byte[] body =
                    payload.toString()
                            .getBytes(
                                    StandardCharsets.UTF_8
                            );

            connection.setFixedLengthStreamingMode(
                    body.length
            );

            try (
                    OutputStream output =
                            connection.getOutputStream()
            ) {

                output.write(body);
            }


            int statusCode =
                    connection.getResponseCode();

            if (
                    statusCode < 200 ||
                    statusCode >= 300
            ) {

                throw new HttpException(
                        statusCode
                );
            }

            String responseBody =
                    readResponse(
                            connection.getInputStream()
                    );

            JSONObject response =
                    new JSONObject(
                            responseBody
                    );

            JSONObject savedMessage =
                    response.optJSONObject(
                            "message"
                    );

            if (
                    !response.optBoolean(
                            "success",
                            false
                    ) ||

                    savedMessage == null
            ) {

                throw new IllegalStateException(
                        "Server returned no saved message"
                );
            }

            return savedMessage;

        } finally {

            connection.disconnect();
        }
    }
}
