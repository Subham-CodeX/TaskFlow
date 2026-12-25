package com.subham.taskflow;

import android.content.Context;
import android.util.Log;
import androidx.annotation.NonNull;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import java.util.concurrent.TimeUnit;

public class ChatRecoveryWorker
        extends Worker {

    private static final String TAG =
            "TaskFlowWorkManager";

    public ChatRecoveryWorker(

            @NonNull Context context,

            @NonNull WorkerParameters parameters

    ) {

        super(
                context,
                parameters
        );
    }


    @NonNull
    @Override
    public Result doWork() {

        Context context =
                getApplicationContext();

        String expectedOwnerId =
                getInputData().getString(
                        ChatSyncScheduler.OWNER_KEY
                );

        NativeChatSession session =
                NativeChatSession.read(context);

        if (
                session == null ||

                expectedOwnerId == null ||

                !expectedOwnerId.equals(
                        session.ownerId
                )
        ) {

            Log.i(
                    TAG,
                    "[RecoveryWorker] No matching session"
            );

            return Result.success();
        }

        Log.i(
                TAG,
                "[RecoveryWorker] Checking persistent outbox"
        );

        try (
                NativeChatOutbox outbox =
                        new NativeChatOutbox(
                                context
                        )
        ) {

            if (
                    !outbox.hasPendingMessages(
                            session.ownerId
                    )
            ) {

                Log.i(
                        TAG,
                        "[RecoveryWorker] Outbox empty"
                );

                return Result.success();
            }

            if (
                    isStopped() ||

                    !session.isCurrent(context)
            ) {

                return Result.success();
            }

            ChatSyncScheduler

                    .schedule(
                            context,
                            session.ownerId
                    )

                    .getResult()

                    .get(
                            15,
                            TimeUnit.SECONDS
                    );

            Log.i(
                    TAG,
                    "[RecoveryWorker] Pending outbox recovery scheduled"
            );

            return Result.success();

        } catch (InterruptedException exception) {

            Thread.currentThread().interrupt();

            return Result.retry();

        } catch (Exception exception) {

            Log.w(
                    TAG,

                    "[RecoveryWorker] Recovery check failed: " +

                            exception.getClass()
                                    .getSimpleName()
            );

            return Result.retry();
        }
    }
}
