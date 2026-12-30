package com.subham.taskflow;

import android.content.Context;
import android.content.SharedPreferences;
import android.util.Log;

import java.util.UUID;


public final class ProductivitySyncEvents {

    private static final String TAG =
            "ProductivitySyncEvents";

    private static final String PREFS_NAME =
            "taskflow_productivity_events_v1";

    private static final String CHANGE_PREFIX =
            "change_";


    private ProductivitySyncEvents() {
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


    public static SharedPreferences preferences(
            Context context
    ) {

        return context
                .getApplicationContext()
                .getSharedPreferences(

                        PREFS_NAME,

                        Context.MODE_PRIVATE
                );
    }


    public static String changeKey(
            String ownerId
    ) {

        validateOwner(ownerId);

        return CHANGE_PREFIX + ownerId;
    }


    public static String getChangeId(

            Context context,

            String ownerId
    ) {

        return preferences(context)
                .getString(

                        changeKey(ownerId),

                        ""
                );
    }

    public static void recordChange(

            Context context,

            String ownerId,

            ProductivityModule module
    ) {

        try {

            String changeId =
                    UUID.randomUUID().toString();


            boolean saved =
                    preferences(context)

                            .edit()

                            .putString(

                                    changeKey(ownerId),

                                    changeId
                            )

                            .commit();


            if (saved) {

                Log.d(

                        TAG,

                        module.name() +

                                ": Native change recorded"
                );

            } else {

                Log.w(

                        TAG,

                        "Native change marker persistence failed"
                );
            }

        } catch (Exception exception) {

            Log.w(

                    TAG,

                    "Native change notification failed. " +

                            exception.getClass()
                                    .getSimpleName()
            );
        }
    }
}
