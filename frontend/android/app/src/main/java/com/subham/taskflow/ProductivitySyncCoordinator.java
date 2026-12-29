package com.subham.taskflow;

import android.os.SystemClock;
import android.util.Log;

import java.util.UUID;

public final class ProductivitySyncCoordinator {

    private static final String TAG =
            "ProductivityCoordinator";

    public enum SyncSource {
        FOREGROUND,
        BACKGROUND
    }

    private static String activeLease = null;

    private static SyncSource activeSource = null;

    private static long acquiredAt = 0L;

    private ProductivitySyncCoordinator() {
    }


    public static synchronized String tryAcquire(
            SyncSource source
    ) {

        if (source == null) {

            throw new IllegalArgumentException(
                    "Synchronization source required"
            );
        }

        if (activeLease != null) {

            return null;
        }

        activeLease =
                UUID.randomUUID().toString();

        activeSource = source;

        acquiredAt =
                SystemClock.elapsedRealtime();

        Log.i(
                TAG,

                "Lock acquired by " +
                        activeSource.name()
        );

        return activeLease;
    }


    public static synchronized boolean release(
            String lease
    ) {

        if (
                lease == null ||

                !lease.equals(activeLease)
        ) {

            return false;
        }

        long duration =
                SystemClock.elapsedRealtime()
                        - acquiredAt;

        Log.i(
                TAG,

                "Lock released by " +

                        activeSource.name() +

                        ". Duration: " +

                        duration +

                        " ms"
        );

        activeLease = null;

        activeSource = null;

        acquiredAt = 0L;

        return true;
    }


    public static synchronized boolean isBusy() {

        return activeLease != null;
    }


    public static synchronized String getActiveSource() {

        return activeSource == null

                ? "NONE"

                : activeSource.name();
    }


    public static synchronized long getHeldDurationMs() {

        if (activeLease == null) {

            return 0L;
        }

        return SystemClock.elapsedRealtime()
                - acquiredAt;
    }
}
