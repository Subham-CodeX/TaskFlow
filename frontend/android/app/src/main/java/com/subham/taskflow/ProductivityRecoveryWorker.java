package com.subham.taskflow;

import android.content.Context;
import android.util.Log;
import androidx.annotation.NonNull;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import java.util.concurrent.TimeUnit;

public final class ProductivityRecoveryWorker
        extends Worker {

    private static final String TAG =
            "ProductivityRecoveryWorker";


    public ProductivityRecoveryWorker(

            @NonNull Context context,

            @NonNull WorkerParameters parameters
    ) {

        super(context, parameters);
    }


    @NonNull
    @Override
    public Result doWork() {

        Context context =
                getApplicationContext();


        String scheduledOwner =
                getInputData().getString(

                        ProductivitySyncScheduler.OWNER_KEY
                );


        NativeChatSession session =
                NativeChatSession.read(context);


        if (
                scheduledOwner == null ||

                session == null ||

                !scheduledOwner.equals(
                        session.ownerId
                )
        ) {

            Log.i(
                    TAG,

                    "Recovery skipped. Account unavailable"
            );

            return Result.success();
        }


        Log.i(
                TAG,

                "Periodic productivity recovery started"
        );


        long totalPending = 0;

        boolean databaseFailure = false;


        for (
                ProductivityModule module :
                ProductivityModule.values()
        ) {

            if (
                    isStopped() ||

                    !session.isCurrent(context)
            ) {

                return Result.success();
            }


            if (
                    !NativeProductivityOutbox.databaseExists(

                            context,

                            module
                    )
            ) {

                continue;
            }


            try (
                    NativeProductivityOutbox outbox =
                            new NativeProductivityOutbox(

                                    context,

                                    module
                            )
            ) {

                long pending =
                        outbox.countPendingRecords(
                                session.ownerId
                        );


                totalPending += pending;


                Log.i(
                        TAG,

                        module.name() +

                                ": Pending records: " +

                                pending
                );


            } catch (Exception exception) {

                databaseFailure = true;

                Log.w(
                        TAG,

                        module.name() +

                                ": Recovery check failed. " +

                                exception.getClass()
                                        .getSimpleName()
                );
            }
        }


        if (
                isStopped() ||

                !session.isCurrent(context)
        ) {

            return Result.success();
        }


        if (totalPending > 0) {

            try {

                ProductivitySyncScheduler.scheduleRecovery(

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

                        "Recovery synchronization scheduled. " +

                                "Pending: " +

                                totalPending
                );


                return Result.success();


            } catch (Exception exception) {

                Log.w(
                        TAG,

                        "Recovery scheduling failed. " +

                                exception.getClass()
                                        .getSimpleName()
                );


                return Result.retry();
            }
        }


        if (databaseFailure) {

            return Result.retry();
        }


        Log.i(
                TAG,

                "Recovery completed. No pending records"
        );


        return Result.success();
    }
}
