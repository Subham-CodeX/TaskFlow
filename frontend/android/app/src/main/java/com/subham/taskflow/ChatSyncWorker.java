package com.subham.taskflow;

import android.content.Context;
import android.util.Log;

import androidx.annotation.NonNull;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

public class ChatSyncWorker extends Worker {

    private static final String TAG =
            "TaskFlowWorkManager";

    public ChatSyncWorker(
            @NonNull Context context,
            @NonNull WorkerParameters workerParams
    ) {
        super(context, workerParams);
    }

    @NonNull
    @Override
    public Result doWork() {

        Log.i(
                TAG,
                "[WorkManager] Background worker started"
        );

        if (isStopped()) {

            Log.i(
                    TAG,
                    "[WorkManager] Worker stopped"
            );

            return Result.retry();
        }

        try {

            Log.i(
                    TAG,
                    "[WorkManager] Network constraint satisfied"
            );

            Log.i(
                    TAG,
                    "[WorkManager] Background worker completed"
            );

            return Result.success();

        } catch (Exception exception) {

            Log.e(
                    TAG,
                    "[WorkManager] Background worker failed",
                    exception
            );

            return Result.retry();
        }
    }
}
