package com.subham.taskflow;

import android.content.Context;
import android.content.SharedPreferences;
import android.util.Log;

public final class ProductivityRecoveryState {

    private static final String TAG =
            "ProductivityRecoveryState";

    private static final String PREFS_NAME =
            "taskflow_productivity_recovery_v1";

    private ProductivityRecoveryState() {
    }

    private static SharedPreferences preferences(
            Context context
    ) {

        return context.getApplicationContext()

                .getSharedPreferences(

                        PREFS_NAME,

                        Context.MODE_PRIVATE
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

    private static String cursorKey(

            String ownerId,

            ProductivityModule module
    ) {

        validateOwner(ownerId);

        return "cursor_" +

                ownerId +

                "_" +

                module.name();
    }

    public static String getCursor(

            Context context,

            String ownerId,

            ProductivityModule module
    ) {

        String cursor =
                preferences(context)

                        .getString(

                                cursorKey(
                                        ownerId,
                                        module
                                ),

                                null
                        );

        if (
                cursor == null ||

                !cursor.matches(
                        "[a-fA-F0-9]{24}"
                )
        ) {

            return null;
        }

        return cursor;
    }

    public static void saveCursor(

            Context context,

            String ownerId,

            ProductivityModule module,

            String recordId
    ) {

        if (
                recordId == null ||

                !recordId.matches(
                        "[a-fA-F0-9]{24}"
                )
        ) {

            return;
        }

        boolean saved =
                preferences(context)

                        .edit()

                        .putString(

                                cursorKey(
                                        ownerId,
                                        module
                                ),

                                recordId
                        )

                        .commit();

        if (!saved) {

            Log.w(
                    TAG,

                    module.name() +
                            ": Cursor persistence failed"
            );
        }
    }

    public static void clearCursor(

            Context context,

            String ownerId,

            ProductivityModule module
    ) {

        preferences(context)

                .edit()

                .remove(
                        cursorKey(
                                ownerId,
                                module
                        )
                )

                .commit();
    }

    public static int getNextModuleIndex(

            Context context,

            String ownerId
    ) {

        validateOwner(ownerId);

        int moduleCount =
                ProductivityModule.values().length;

        int index =
                preferences(context)

                        .getInt(

                                "module_" + ownerId,

                                0
                        );

        return Math.floorMod(
                index,
                moduleCount
        );
    }

    public static void saveNextModuleIndex(

            Context context,

            String ownerId,

            int index
    ) {

        validateOwner(ownerId);

        int moduleCount =
                ProductivityModule.values().length;

        preferences(context)

                .edit()

                .putInt(

                        "module_" + ownerId,

                        Math.floorMod(
                                index,
                                moduleCount
                        )
                )

                .commit();
    }
}
