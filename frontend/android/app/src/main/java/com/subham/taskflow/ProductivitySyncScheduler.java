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


    private static final String WORK_PREFIX =
            "taskflow_productivity_sync_";


    private static final String PERIODIC_PREFIX =
            "taskflow_productivity_recovery_";


    private static final String GLOBAL_TAG =
            "taskflow_productivity_background";


    private static final String ACCOUNT_TAG_PREFIX =
            "taskflow_productivity_account_";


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


    public static Operation schedule(

            Context context,

            String ownerId
    ) {

        validateOwner(ownerId);


        OneTimeWorkRequest request =
                new OneTimeWorkRequest.Builder(
                        ProductivitySyncWorker.class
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


        return WorkManager

                .getInstance(
                        context.getApplicationContext()
                )

                .enqueueUniqueWork(

                        WORK_PREFIX + ownerId,

                        ExistingWorkPolicy.APPEND_OR_REPLACE,

                        request
                );
    }


        public static Operation scheduleRecovery(

                Context context,

                String ownerId
        ) {

        validateOwner(ownerId);

        OneTimeWorkRequest request =
                new OneTimeWorkRequest.Builder(

                        ProductivitySyncWorker.class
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

        return WorkManager

                .getInstance(
                        context.getApplicationContext()
                )

                .enqueueUniqueWork(

                        WORK_PREFIX + ownerId,

                        ExistingWorkPolicy.KEEP,

                        request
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


        return WorkManager

                .getInstance(
                        context.getApplicationContext()
                )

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


        return WorkManager

                .getInstance(
                        context.getApplicationContext()
                )

                .cancelAllWorkByTag(

                        ACCOUNT_TAG_PREFIX +
                                ownerId
                );
    }


    public static Operation cancelAll(
            Context context
    ) {

        return WorkManager

                .getInstance(
                        context.getApplicationContext()
                )

                .cancelAllWorkByTag(
                        GLOBAL_TAG
                );
    }
}
