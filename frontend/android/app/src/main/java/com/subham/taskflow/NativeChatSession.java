package com.subham.taskflow;

import android.content.Context;
import android.content.SharedPreferences;
import android.util.Base64;

import org.json.JSONObject;

import java.nio.charset.StandardCharsets;

public final class NativeChatSession {

    private static final String PREFERENCES_NAME =
            "CapacitorStorage";

    private static final String SESSION_KEY =
            "taskflowSession_v1";

    public final String ownerId;

    public final String token;

    private NativeChatSession(
            String ownerId,
            String token
    ) {

        this.ownerId = ownerId;

        this.token = token;
    }


    public static NativeChatSession read(
            Context context
    ) {

        try {

            SharedPreferences preferences =
                    context.getSharedPreferences(
                            PREFERENCES_NAME,
                            Context.MODE_PRIVATE
                    );

            String raw =
                    preferences.getString(
                            SESSION_KEY,
                            null
                    );

            if (raw == null || raw.isEmpty()) {
                return null;
            }

            JSONObject session =
                    new JSONObject(raw);

            String token =
                    session.optString(
                            "token",
                            ""
                    );

            String ownerId =
                    session.optString(
                            "userId",
                            ""
                    );

            JSONObject user =
                    session.optJSONObject(
                            "user"
                    );

            if (
                    token.isEmpty() ||
                    !ownerId.matches(
                            "[a-fA-F0-9]{24}"
                    ) ||
                    user == null
            ) {
                return null;
            }

            String userId =
                    user.optString(
                            "_id",
                            user.optString(
                                    "id",
                                    ""
                            )
                    );

            if (!ownerId.equals(userId)) {
                return null;
            }


            String[] parts =
                    token.split("\\.");

            if (parts.length != 3) {
                return null;
            }

            byte[] decoded =
                    Base64.decode(
                            parts[1],
                            Base64.URL_SAFE |
                            Base64.NO_WRAP |
                            Base64.NO_PADDING
                    );

            JSONObject payload =
                    new JSONObject(
                            new String(
                                    decoded,
                                    StandardCharsets.UTF_8
                            )
                    );

            String tokenOwner =
                    payload.optString(
                            "id",
                            ""
                    );

            long expiresAt =
                    payload.optLong(
                            "exp",
                            0
                    );

            long now =
                    System.currentTimeMillis() / 1000;

            if (
                    !ownerId.equals(tokenOwner) ||
                    expiresAt <= now
            ) {
                return null;
            }

            return new NativeChatSession(
                    ownerId,
                    token
            );

        } catch (Exception exception) {

            return null;
        }
    }


    public boolean isCurrent(
            Context context
    ) {

        NativeChatSession current =
                read(context);

        return current != null &&

                ownerId.equals(
                        current.ownerId
                ) &&

                token.equals(
                        current.token
                );
    }
}
