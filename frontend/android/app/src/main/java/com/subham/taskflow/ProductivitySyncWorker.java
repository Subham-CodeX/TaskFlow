package com.subham.taskflow;

import android.content.Context;
import android.os.SystemClock;
import android.util.Log;
import androidx.annotation.NonNull;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import org.json.JSONObject;

import java.util.List;


public final class ProductivitySyncWorker
        extends Worker {

    private static final String TAG =
            "ProductivitySyncWorker";

    private static final int BATCH_SIZE = 20;

    private static final int MAX_RECORDS_PER_MODULE =
            200;

    private static final long MAX_RUNTIME_MS =
            4 * 60 * 1000L;


    public ProductivitySyncWorker(
            @NonNull Context context,
            @NonNull WorkerParameters parameters
    ) {

        super(context, parameters);
    }


    private boolean sessionIsCurrent(
            NativeChatSession session
    ) {

        return !isStopped() &&

                session != null &&

                session.isCurrent(
                        getApplicationContext()
                );
    }

    private boolean runtimeExceeded(
            long startedAt
    ) {

        return SystemClock.elapsedRealtime()
                - startedAt >= MAX_RUNTIME_MS;
    }

    private boolean isTemporaryFailure(
            int status
    ) {

        return status == 408 ||

                status == 425 ||

                status == 429 ||

                status >= 500;
    }


        private String getSyncLane() {

        String lane =
                getInputData().getString(

                        ProductivitySyncScheduler.LANE_KEY
                );


        if (
                ProductivitySyncScheduler.FOLLOW_UP_LANE
                        .equals(lane)
        ) {

                return ProductivitySyncScheduler.FOLLOW_UP_LANE;
        }


        return ProductivitySyncScheduler.PRIMARY_LANE;
        }


        private long countAllPendingRecords(

                NativeChatSession session
        ) throws Exception {

        Context context =
                getApplicationContext();


        long totalPending = 0;


        for (
                ProductivityModule module :
                ProductivityModule.values()
        ) {

                if (!sessionIsCurrent(session)) {

                return -1;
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

                totalPending +=
                        outbox.countPendingRecords(

                                session.ownerId
                        );
                }
        }


        return totalPending;
        }


        @NonNull
        @Override
        public Result doWork() {

        if (isStopped()) {
                return Result.success();
        }

        String lease =
                ProductivitySyncCoordinator
                        .tryAcquire(
                                ProductivitySyncCoordinator
                                        .SyncSource.BACKGROUND
                        );

        
        if (lease == null) {

                Log.i(
                        TAG,

                        "Productivity sync busy. " +

                                "Owner: " +

                                ProductivitySyncCoordinator
                                        .getActiveSource() +

                                ", Held: " +

                                ProductivitySyncCoordinator
                                        .getHeldDurationMs() +

                                " ms. Retrying later"
                );

                return Result.retry();
        }


        try {

                return performSynchronization();

        } finally {

                ProductivitySyncCoordinator
                        .release(lease);
        }
        }


        @NonNull
        private Result performSynchronization() {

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
                    "Scheduled account unavailable"
            );

            return Result.success();
        }

        
        String syncLane =
                getSyncLane();


        Log.i(

                TAG,

                "Native productivity sync started. Lane: " +

                        syncLane +

                        ", Attempt: " +

                        (getRunAttemptCount() + 1)
        );


        Log.i(

                TAG,

                "Scheduled account validated"
        );


        try {

        long pending =
                countAllPendingRecords(session);


        if (
                pending < 0 ||

                !sessionIsCurrent(session)
        ) {

                return Result.success();
        }


        if (pending == 0) {

                Log.i(

                        TAG,

                        "No pending records. Lane: " +

                                syncLane +

                                ". Worker finished"
                );


                return Result.success();
        }


        Log.i(

                TAG,

                "Pending records detected: " +

                        pending +

                        ". Lane: " +

                        syncLane
        );

        } catch (Exception exception) {

        Log.w(

                TAG,

                "Pending record inspection failed. " +

                        exception.getClass()
                                .getSimpleName()
        );

        return Result.retry();
        }


        long startedAt =
                SystemClock.elapsedRealtime();

        int totalSynchronized = 0;
        int totalDeferred = 0;
        int totalSkipped = 0;
        long totalRemaining = 0;
        boolean retryRequired = false;


        ProductivityModule[] modules =
                ProductivityModule.values();

        int startIndex = Math.floorMod(
                ProductivityRecoveryState
                        .getNextModuleIndex(
                                context,
                                session.ownerId
                        ),
                modules.length
        );

        Log.i(
                TAG,

                "Starting module: " +

                        modules[startIndex].name()
        );

        for (
                int offset = 0;

                offset < modules.length;

                offset++
        ) {

        int moduleIndex =
                (startIndex + offset)
                        % modules.length;

        ProductivityModule module =
                modules[moduleIndex];


            if (!sessionIsCurrent(session)) {

                Log.i(
                        TAG,
                        "Session changed. Sync stopped"
                );

                return Result.success();
            }


            if (runtimeExceeded(startedAt)) {

                Log.i(
                        TAG,
                        "Runtime limit reached"
                );

                return Result.retry();
            }

            ProductivityRecoveryState.saveNextModuleIndex(

                        context,
                        session.ownerId,
                        (moduleIndex + 1) % modules.length
                );


            if (
                    !NativeProductivityOutbox.databaseExists(
                            context,
                            module
                    )
            ) {

                Log.i(
                        TAG,
                        module.name() +
                                ": Database unavailable"
                );

                continue;
            }


            int synchronizedCount = 0;
            int deferredCount = 0;
            int skippedCount = 0;
            
            int scannedCount = 0;

             String cursor =
                ProductivityRecoveryState.getCursor(

                        context,

                        session.ownerId,

                        module
                );

              boolean moduleInterrupted = false;

              boolean reachedEnd = false;

                if (cursor != null) {

                Log.i(
                        TAG,

                        module.name() +

                                ": Resuming saved recovery cursor"
                );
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

                Log.i(
                        TAG,

                        module.name() +

                                ": Pending records: " +

                                pending
                );


                while (
                        scannedCount <
                                MAX_RECORDS_PER_MODULE
                ) {

                    if (!sessionIsCurrent(session)) {

                        return Result.success();
                    }


                    if (runtimeExceeded(startedAt)) {

                        retryRequired = true;

                        break;
                    }


                    int limit = Math.min(

                            BATCH_SIZE,

                            MAX_RECORDS_PER_MODULE -
                                    scannedCount
                    );


                    List<NativeProductivityOutbox.PendingRecord>
                            records =
                            outbox.getPendingRecords(

                                    session.ownerId,

                                    limit,

                                    cursor
                            );


                    if (records.isEmpty()) {
                        reachedEnd = true;
                        break;
                    }


                    for (
                            NativeProductivityOutbox.PendingRecord
                                    record : records
                    ) {


                        if (!sessionIsCurrent(session)) {

                            return Result.success();
                        }


                        if (runtimeExceeded(startedAt)) {

                            retryRequired = true;

                            moduleInterrupted = true;

                            break;
                        }

                        cursor = record.recordId;

                        scannedCount++;


                        if (!outbox.isCurrent(record)) {

                            skippedCount++;

                            continue;
                        }


                        try {

                            boolean acknowledged;


                            if (record.deleted) {

                                NativeProductivityApi.deleteRecord(

                                        session,

                                        module,

                                        record
                                );


                                if (!sessionIsCurrent(session)) {

                                    return Result.success();
                                }


                                acknowledged =
                                        outbox.acknowledgeDeletion(
                                                record
                                        );

                            } else {


                                if (record.needsCreate) {

                                    NativeProductivityApi.createRecord(

                                            session,

                                            module,

                                            record
                                    );


                                    if (!sessionIsCurrent(session)) {

                                        return Result.success();
                                    }


                                    if (!outbox.isCurrent(record)) {

                                        skippedCount++;

                                        continue;
                                    }


                                    if (runtimeExceeded(startedAt)) {

                                        retryRequired = true;

                                        moduleInterrupted = true;

                                        break;
                                    }
                                }


                                JSONObject serverRecord =
                                        NativeProductivityApi.updateRecord(

                                                session,

                                                module,

                                                record
                                        );


                                if (!sessionIsCurrent(session)) {

                                    return Result.success();
                                }


                                acknowledged =
                                        outbox.acknowledge(

                                                record,

                                                serverRecord
                                        );
                            }


                            
                                if (acknowledged) {

                                synchronizedCount++;

                                ProductivitySyncEvents.recordChange(

                                        context,

                                        session.ownerId,

                                        module
                                );


                                Log.i(

                                        TAG,

                                        module.name() +

                                                ": Record synchronized"
                                );

                                } else {

                                skippedCount++;

                                Log.i(
                                        TAG,

                                        module.name() +

                                                ": Newer revision preserved"
                                );
                            }


                        } catch (
                                NativeProductivityApi.HttpException
                                        exception
                        ) {

                            int status =
                                    exception.statusCode;


                            if (!sessionIsCurrent(session)) {

                                return Result.success();
                            }


                            if (status == 401) {

                                Log.w(
                                        TAG,

                                        "Session rejected by server"
                                );

                                return Result.success();
                            }


                            if (isTemporaryFailure(status)) {

                                Log.w(
                                        TAG,

                                        module.name() +

                                                ": Temporary HTTP failure " +

                                                status
                                );

                                retryRequired = true;

                                moduleInterrupted = true;

                                break;
                            }


                            deferredCount++;


                            Log.w(
                                    TAG,

                                    module.name() +

                                            ": Record deferred. HTTP " +

                                            status
                            );


                        } catch (
                                java.io.IOException exception
                        ) {

                            Log.w(
                                    TAG,

                                    module.name() +

                                            ": Network failure. " +

                                            exception.getClass()
                                                    .getSimpleName()
                            );

                            retryRequired = true;

                            moduleInterrupted = true;

                            break;


                        } catch (Exception exception) {

                            deferredCount++;

                            Log.w(
                                    TAG,

                                    module.name() +

                                            ": Record deferred. " +

                                            exception.getClass()
                                                    .getSimpleName()
                            );
                        }
                    }

                    
                        if (cursor != null) {

                        ProductivityRecoveryState.saveCursor(

                                context,
                                session.ownerId,
                                module,
                                cursor
                        );
                        }

                        if (moduleInterrupted) {

                        break;
                        }

                        if (records.size() < limit) {

                        reachedEnd = true;

                        break;
                        }

                }


                long remaining =
                        outbox.countPendingRecords(
                                session.ownerId
                        );


                        if (
                                remaining == 0 ||

                                reachedEnd
                        ) {

                        ProductivityRecoveryState.clearCursor(

                                context,

                                session.ownerId,

                                module
                        );

                        Log.i(
                                TAG,

                                module.name() +

                                        ": Recovery cursor reset"
                        );

                        } else if (cursor != null) {

                        ProductivityRecoveryState.saveCursor(

                                context,

                                session.ownerId,

                                module,

                                cursor
                        );

                        Log.i(
                                TAG,

                                module.name() +

                                        ": Recovery cursor preserved"
                        );
                        }



                totalRemaining += remaining;

                totalSynchronized += synchronizedCount;

                totalDeferred += deferredCount;

                totalSkipped += skippedCount;


                Log.i(
                        TAG,

                        module.name() +

                                ": Batch completed. " +

                                "Synced: " +
                                synchronizedCount +

                                ", Deferred: " +
                                deferredCount +

                                ", Skipped: " +
                                skippedCount +

                                ", Remaining: " +
                                remaining
                );



                if (
                        remaining > 0 &&

                        (
                                synchronizedCount > 0 ||

                                skippedCount > 0 ||

                                scannedCount >=
                                        MAX_RECORDS_PER_MODULE
                        )
                ) {

                    retryRequired = true;
                }


            } catch (Exception exception) {

                Log.w(
                        TAG,

                        module.name() +

                                ": Database processing failed. " +

                                exception.getClass()
                                        .getSimpleName()
                );

                retryRequired = true;
            }
        }


        Log.i(
                TAG,

                "Native productivity sync completed. " +

                        "Synced: " +
                        totalSynchronized +

                        ", Deferred: " +
                        totalDeferred +

                        ", Skipped: " +
                        totalSkipped +

                        ", Remaining: " +
                        totalRemaining
        );


        if (!sessionIsCurrent(session)) {

            return Result.success();
        }

        try {

    long finalPending =
            countAllPendingRecords(session);


    if (
            finalPending < 0 ||

            !sessionIsCurrent(session)
    ) {

        return Result.success();
    }


    Log.i(

            TAG,

            "Final pending records: " +

                    finalPending +

                    ". Lane: " +

                    syncLane
    );


    if (finalPending > totalRemaining) {

        retryRequired = true;


        Log.i(

                TAG,

                "Additional pending records detected. " +

                        "Synchronization retry required"
        );
    }

} catch (Exception exception) {

    retryRequired = true;


    Log.w(

            TAG,

            "Final pending check failed. " +

                    exception.getClass()
                            .getSimpleName()
    );
}


        if (retryRequired) {

            if (
                    totalSynchronized == 0 &&

                    getRunAttemptCount() >= 3
            ) {

                Log.w(
                        TAG,

                        "Retry limit reached. " +

                                "Pending records retained. " +

                                "Waiting for periodic recovery"
                );

                return Result.success();
            }


            Log.i(
                    TAG,

                    "Productivity synchronization retry requested"
            );

            return Result.retry();
        }


        return Result.success();
    }
}
