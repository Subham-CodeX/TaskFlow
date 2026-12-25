package com.subham.taskflow;

import android.content.Context;
import android.util.Log;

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

public final class ChatSyncScheduler {

    private static final String TAG =
            "TaskFlowWorkManager";

    public static final String WORK_NAME =
            "taskflow_chat_background_sync";

    public static final String OWNER_KEY =
            "ownerId";

    public static final String RECOVERY_WORK_NAME =
            "taskflow_chat_periodic_recovery";


    private ChatSyncScheduler() {
    }

    private static String accountWorkName(
            String ownerId
    ) {

        if (
                ownerId == null ||
                !ownerId.matches("[a-fA-F0-9]{24}")
        ) {

            throw new IllegalArgumentException(
                    "Invalid account identifier"
            );
        }

        return WORK_NAME + "_" + ownerId;
    }


    private static String recoveryWorkName(
            String ownerId
    ) {

        return accountWorkName(ownerId)
                + "_periodic_recovery";
    }


    public static Operation schedule(
            Context context,
            String ownerId
    ) {

        String uniqueName =
                accountWorkName(ownerId);

        Constraints constraints =
                new Constraints.Builder()

                        .setRequiredNetworkType(
                                NetworkType.CONNECTED
                        )

                        .build();

        Data inputData =
                new Data.Builder()

                        .putString(
                                OWNER_KEY,
                                ownerId
                        )

                        .build();

        OneTimeWorkRequest request =
                new OneTimeWorkRequest.Builder(
                        ChatSyncWorker.class
                )

                        .setInputData(inputData)

                        .setConstraints(constraints)

                        .setBackoffCriteria(
                                BackoffPolicy.EXPONENTIAL,
                                30,
                                TimeUnit.SECONDS
                        )

                        .addTag(WORK_NAME)

                        .addTag(uniqueName)

                        .build();

        Operation operation =
                WorkManager

                        .getInstance(
                                context.getApplicationContext()
                        )

                        .enqueueUniqueWork(
                                uniqueName,
                                ExistingWorkPolicy.APPEND_OR_REPLACE,
                                request
                        );

        Log.i(
                TAG,
                "[WorkManager] Account sync enqueue requested"
        );

        return operation;
    }


    public static Operation schedulePeriodicRecovery(
            Context context,
            String ownerId
    ) {

        String uniqueName =
                recoveryWorkName(ownerId);

        Constraints constraints =
                new Constraints.Builder()

                        .setRequiredNetworkType(
                                NetworkType.CONNECTED
                        )

                        .build();

        Data inputData =
                new Data.Builder()

                        .putString(
                                OWNER_KEY,
                                ownerId
                        )

                        .build();

        PeriodicWorkRequest request =
                new PeriodicWorkRequest.Builder(

                        ChatRecoveryWorker.class,

                        15,

                        TimeUnit.MINUTES
                )

                        .setInitialDelay(
                                15,
                                TimeUnit.MINUTES
                        )

                        .setInputData(inputData)

                        .setConstraints(constraints)

                        .addTag(WORK_NAME)

                        .addTag(RECOVERY_WORK_NAME)

                        .addTag(
                                accountWorkName(ownerId)
                        )

                        .build();

        Operation operation =
                WorkManager

                        .getInstance(
                                context.getApplicationContext()
                        )

                        .enqueueUniquePeriodicWork(

                                uniqueName,

                                ExistingPeriodicWorkPolicy.KEEP,

                                request
                        );

        Log.i(
                TAG,
                "[WorkManager] Periodic recovery enqueue requested"
        );

        return operation;
    }


    public static Operation cancel(
            Context context,
            String ownerId
    ) {

        return WorkManager

                .getInstance(
                        context.getApplicationContext()
                )

                .cancelAllWorkByTag(
                        accountWorkName(ownerId)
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
                        WORK_NAME
                );
    }
}
