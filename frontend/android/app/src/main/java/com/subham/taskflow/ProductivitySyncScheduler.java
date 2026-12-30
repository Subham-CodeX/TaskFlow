package com.subham.taskflow;

import android.content.Context;

import androidx.work.BackoffPolicy;
import androidx.work.Constraints;
import androidx.work.Data;
import androidx.work.ExistingWorkPolicy;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.OneTimeWorkRequest;
import androidx.work.PeriodicWorkRequest;
import androidx.work.Operation;
import androidx.work.WorkManager;

import java.util.concurrent.TimeUnit;


public final class ProductivitySyncScheduler {

    public static final String OWNER_KEY =
            "ownerId";

    public static final String LANE_KEY =
            "syncLane";

    public static final String PRIMARY_LANE =
            "PRIMARY";

    public static final String FOLLOW_UP_LANE =
            "FOLLOW_UP";


    private static final String WORK_PREFIX =
            "taskflow_productivity_sync_";

    private static final String FOLLOW_UP_PREFIX =
            "taskflow_productivity_follow_up_";

    private static final String PERIODIC_PREFIX =
            "taskflow_productivity_recovery_";

    private static final String GLOBAL_TAG =
            "taskflow_productivity_background";

    private static final String ACCOUNT_TAG_PREFIX =
            "taskflow_productivity_account_";

    private static final long FOLLOW_UP_DELAY_SECONDS =
            10;


    private ProductivitySyncScheduler() {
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


    private static WorkManager workManager(
            Context context
    ) {

        return WorkManager.getInstance(
                context.getApplicationContext()
        );
    }


    private static Constraints networkConstraints() {

        return new Constraints.Builder()

                .setRequiredNetworkType(
                        NetworkType.CONNECTED
                )

                .build();
    }


    private static Data accountData(
            String ownerId
    ) {

        return new Data.Builder()

                .putString(
                        OWNER_KEY,
                        ownerId
                )

                .build();
    }


    private static Data workerData(

            String ownerId,

            String lane
    ) {

        return new Data.Builder()

                .putString(
                        OWNER_KEY,
                        ownerId
                )

                .putString(
                        LANE_KEY,
                        lane
                )

                .build();
    }


    private static OneTimeWorkRequest createRequest(

            String ownerId,

            String lane,

            long delaySeconds
    ) {

        return new OneTimeWorkRequest.Builder(

                ProductivitySyncWorker.class
        )

                .setInputData(
                        workerData(
                                ownerId,
                                lane
                        )
                )

                .setConstraints(
                        networkConstraints()
                )

                .setInitialDelay(
                        delaySeconds,
                        TimeUnit.SECONDS
                )

                .setBackoffCriteria(

                        BackoffPolicy.EXPONENTIAL,

                        30,

                        TimeUnit.SECONDS
                )

                .addTag(GLOBAL_TAG)

                .addTag(
                        ACCOUNT_TAG_PREFIX +
                                ownerId
                )

                .build();
    }


    public static Operation schedule(

            Context context,

            String ownerId
    ) {

        validateOwner(ownerId);


        OneTimeWorkRequest request =
                createRequest(

                        ownerId,

                        PRIMARY_LANE,

                        0
                );


        return workManager(context)

                .enqueueUniqueWork(

                        WORK_PREFIX + ownerId,

                        ExistingWorkPolicy.KEEP,

                        request
                );
    }

    public static Operation scheduleFollowUp(

            Context context,

            String ownerId
    ) {

        validateOwner(ownerId);


        OneTimeWorkRequest request =
                createRequest(

                        ownerId,

                        FOLLOW_UP_LANE,

                        FOLLOW_UP_DELAY_SECONDS
                );


        return workManager(context)

                .enqueueUniqueWork(

                        FOLLOW_UP_PREFIX + ownerId,

                        ExistingWorkPolicy.KEEP,

                        request
                );
    }

    public static Operation scheduleRecovery(

            Context context,

            String ownerId
    ) {

        return schedule(
                context,
                ownerId
        );
    }

    public static Operation schedulePeriodicRecovery(

            Context context,

            String ownerId
    ) {

        validateOwner(ownerId);


        PeriodicWorkRequest request =
                new PeriodicWorkRequest.Builder(

                        ProductivityRecoveryWorker.class,

                        15,

                        TimeUnit.MINUTES
                )

                        .setInitialDelay(

                                15,

                                TimeUnit.MINUTES
                        )

                        .setInputData(
                                accountData(ownerId)
                        )

                        .setConstraints(
                                networkConstraints()
                        )

                        .setBackoffCriteria(

                                BackoffPolicy.EXPONENTIAL,

                                30,

                                TimeUnit.SECONDS
                        )

                        .addTag(GLOBAL_TAG)

                        .addTag(

                                ACCOUNT_TAG_PREFIX +
                                        ownerId
                        )

                        .build();


        return workManager(context)

                .enqueueUniquePeriodicWork(

                        PERIODIC_PREFIX + ownerId,

                        ExistingPeriodicWorkPolicy.KEEP,

                        request
                );
    }

    public static Operation cancelAccount(

            Context context,

            String ownerId
    ) {

        validateOwner(ownerId);


        return workManager(context)

                .cancelAllWorkByTag(

                        ACCOUNT_TAG_PREFIX +
                                ownerId
                );
    }

    public static Operation cancelAll(
            Context context
    ) {

        return workManager(context)

                .cancelAllWorkByTag(
                        GLOBAL_TAG
                );
    }
}
