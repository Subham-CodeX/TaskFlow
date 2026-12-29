package com.subham.taskflow;

import java.util.UUID;

public final class ProductivitySyncCoordinator {

    private static String activeLease = null;

    private ProductivitySyncCoordinator() {
    }


    public static synchronized String tryAcquire() {

        if (activeLease != null) {
            return null;
        }

        activeLease =
                UUID.randomUUID().toString();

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

        activeLease = null;

        return true;
    }

    public static synchronized boolean isBusy() {

        return activeLease != null;
    }
}
