package com.subham.taskflow;

import android.content.Context;
import android.util.Log;

import androidx.work.BackoffPolicy;
import androidx.work.Constraints;
import androidx.work.ExistingWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.OneTimeWorkRequest;
import androidx.work.WorkManager;

import java.util.concurrent.TimeUnit;

public final class ChatSyncScheduler {

    private static final String TAG =
            "TaskFlowWorkManager";

    public static final String WORK_NAME =
            "taskflow_chat_background_sync";

    private ChatSyncScheduler() {
        // Prevent direct instantiation.
    }

    public static void schedule(
            Context context
    ) {

        Constraints constraints =
                new Constraints.Builder()

                        .setRequiredNetworkType(
                                NetworkType.CONNECTED
                        )

                        .build();

        OneTimeWorkRequest request =
                new OneTimeWorkRequest.Builder(
                        ChatSyncWorker.class
                )

                        .setConstraints(
                                constraints
                        )

                        .setBackoffCriteria(
                                BackoffPolicy.EXPONENTIAL,
                                30,
                                TimeUnit.SECONDS
                        )

                        .addTag(
                                WORK_NAME
                        )

                        .build();

        WorkManager
                .getInstance(
                        context.getApplicationContext()
                )

                .enqueueUniqueWork(
                        WORK_NAME,
                        ExistingWorkPolicy.KEEP,
                        request
                );

        Log.i(
                TAG,
                "[WorkManager] Background sync scheduled"
        );
    }

    public static void cancel(
            Context context
    ) {

        WorkManager
                .getInstance(
                        context.getApplicationContext()
                )

                .cancelUniqueWork(
                        WORK_NAME
                );

        Log.i(
                TAG,
                "[WorkManager] Background sync cancelled"
        );
    }
}
