package com.subham.taskflow;

import android.content.Context;
import android.util.Log;

import androidx.annotation.NonNull;

import androidx.work.Worker;
import androidx.work.WorkerParameters;

import org.json.JSONObject;

import java.util.List;

public class ChatSyncWorker
        extends Worker {

    private static final String TAG =
            "TaskFlowWorkManager";

    private static final int BATCH_SIZE =
            20;
    private static final int MAX_SCAN_MESSAGES =
           200;

    private static final long MAX_RUN_TIME =
            4 * 60 * 1000L;


    public ChatSyncWorker(

            @NonNull Context context,

            @NonNull WorkerParameters workerParams

    ) {

        super(
                context,
                workerParams
        );
    }


    private static String nullableString(

            JSONObject object,

            String key

    ) {

        if (
                !object.has(key) ||
                object.isNull(key)
        ) {
            return null;
        }

        String value =
                object.optString(
                        key,
                        ""
                );

        return value.isEmpty()
                ? null
                : value;
    }


    private JSONObject resolveReply(

            NativeChatOutbox outbox,

            NativeChatOutbox.PendingMessage message

    ) throws Exception {

        if (
                message.replyTo == null ||

                message.replyTo.trim().isEmpty()
        ) {

            return null;
        }

        JSONObject original =
                new JSONObject(
                        message.replyTo
                );

        String messageId =
                nullableString(
                        original,
                        "messageId"
                );

        String clientMessageId =
                nullableString(
                        original,
                        "clientMessageId"
                );


        if (
                messageId == null &&
                clientMessageId != null
        ) {

            messageId =
                    outbox.findOriginalMessageId(

                            message.ownerId,

                            message.receiverId,

                            clientMessageId
                    );
        }

        if (messageId == null) {

            return null;
        }

        JSONObject reference =
                new JSONObject();

        reference.put(
                "messageId",
                messageId
        );

        reference.put(

                "clientMessageId",

                clientMessageId != null

                        ? clientMessageId

                        : JSONObject.NULL
        );

        return reference;
    }


    @NonNull
    @Override
    public Result doWork() {

        Context context =
                getApplicationContext();

        long startedAt =
                android.os.SystemClock.elapsedRealtime();

        Log.i(
                TAG,
                "[WorkManager] Native chat sync started"
        );


        String expectedOwnerId =
        getInputData().getString(
                ChatSyncScheduler.OWNER_KEY
        );

        NativeChatSession session =
                NativeChatSession.read(
                        context
                );

        if (session == null) {

        Log.i(
                TAG,
                "[WorkManager] No valid session; outbox preserved"
           );

            return Result.success();
        }

        if (
                expectedOwnerId == null ||

                !expectedOwnerId.equals(
                        session.ownerId
                )
        ) {

        Log.w(
                TAG,
                "[WorkManager] Scheduled account mismatch; sync skipped"
        );

        return Result.success();
        }

        Log.i(
                TAG,
                "[WorkManager] Scheduled account validated"
        );

        int sentCount = 0;

        int deferredCount = 0;


        try (
                NativeChatOutbox outbox =
                        new NativeChatOutbox(
                                context
                        )
        ) {

        String afterCreatedAt = null;

        String afterLocalKey = null;

        int scannedCount = 0;

        boolean reachedEnd = false;

        while (
                scannedCount < MAX_SCAN_MESSAGES
        ) {

        if (isStopped()) {
                return Result.retry();
        }

        if (!session.isCurrent(context)) {
                return Result.success();
        }

        if (
                android.os.SystemClock.elapsedRealtime()
                        - startedAt >= MAX_RUN_TIME
        ) {
                return Result.retry();
        }

        List<NativeChatOutbox.PendingMessage>
                messages =

                outbox.getPendingMessagesAfter(

                        session.ownerId,

                        Math.min(
                                BATCH_SIZE,
                                MAX_SCAN_MESSAGES - scannedCount
                        ),

                        afterCreatedAt,

                        afterLocalKey
                );

        if (messages.isEmpty()) {

                reachedEnd = true;

                if (scannedCount == 0) {

                Log.i(
                        TAG,
                        "[WorkManager] Outbox empty"
                );

                return Result.success();
                }

                break;
        }

        Log.i(
                TAG,
                "[WorkManager] Pending page size: " +
                        messages.size()
        );



            for (
                    NativeChatOutbox.PendingMessage
                            message : messages
            ) {

                scannedCount++;

                afterCreatedAt =
                        message.createdAt;

                afterLocalKey =
                        message.localKey;

                if (isStopped()) {

                    Log.i(
                            TAG,
                            "[WorkManager] Worker stopped"
                    );

                    return Result.retry();
                }

                if (
                        android.os.SystemClock.elapsedRealtime()
                                - startedAt
                                >= MAX_RUN_TIME
                ) {

                    Log.i(
                            TAG,
                            "[WorkManager] Execution limit reached"
                    );

                    return Result.retry();
                }


                // Verify the account before
                // processing every message.

                if (
                        !session.isCurrent(
                                context
                        )
                ) {

                    Log.i(
                            TAG,
                            "[WorkManager] Session changed; sync stopped"
                    );

                    return Result.success();
                }


                if (
                        !outbox.isPending(
                                message
                        )
                ) {

                    continue;
                }


                JSONObject replyTo;

                try {

                    replyTo =
                            resolveReply(
                                    outbox,
                                    message
                            );

                } catch (Exception exception) {

                    deferredCount++;

                    Log.w(
                            TAG,
                            "[WorkManager] Invalid reply metadata; message preserved"
                    );

                    continue;
                }

                if (

                        message.replyTo != null &&

                        !message.replyTo.trim().isEmpty() &&

                        replyTo == null

                ) {

                    deferredCount++;

                    Log.i(
                            TAG,
                            "[WorkManager] Reply waiting for original message"
                    );

                    continue;
                }


                if (isStopped()) {

                   Log.i(
                        TAG,
                        "[WorkManager] Worker stopped before request"
                   );

                   return Result.retry();
                }

                if (!session.isCurrent(context)) {

                   Log.i(
                        TAG,
                        "[WorkManager] Session changed before request"
                   );

                   return Result.success();
                }


                try {

                    JSONObject savedMessage =
                            NativeChatApi.sendMessage(

                                    session,

                                    message,

                                    replyTo
                            );



                    if (
                            isStopped() ||

                            !session.isCurrent(
                                        context
                                )
                        ) {

                        Log.i(
                                TAG,
                                "[WorkManager] Worker cancelled or session changed after request"
                        );

                        return Result.success();
                        }



                    outbox.markSent(

                            message,

                            savedMessage
                    );

                    sentCount++;

                    Log.i(
                            TAG,
                            "[WorkManager] Message synchronized"
                    );

                } catch (
                        NativeChatApi.HttpException exception
                ) {

                    int status =
                            exception.statusCode;

                    if (status == 401 ) {

                        Log.w(
                                TAG,
                                "[WorkManager] Authentication rejected; outbox preserved"
                        );

                        return Result.success();
                    }

                    if (
                            status == 408 ||

                            status == 429 ||

                            status >= 500
                    ) {

                        Log.w(
                                TAG,
                                "[WorkManager] Temporary server failure: " +
                                        status
                        );

                        return Result.retry();
                    }


                    deferredCount++;

                    Log.w(
                            TAG,

                            "[WorkManager] Message deferred; HTTP " +

                                    status
                    );

                } catch (IllegalArgumentException exception) {

                    deferredCount++;

                    Log.w(
                            TAG,
                            "[WorkManager] Invalid local message; preserved"
                    );

                } catch (Exception exception) {

                    Log.w(
                            TAG,

                            "[WorkManager] Temporary sync failure: " +

                                    exception.getClass()
                                            .getSimpleName()
                    );

                    return Result.retry();
                }
            }

                if (messages.size() < BATCH_SIZE) {

                reachedEnd = true;

                break;
                }

                } // End of paginated outbox scan

                Log.i(
                TAG,

                "[WorkManager] Scanned: " +

                        scannedCount +

                        ", reached end: " +

                        reachedEnd
                );


            Log.i(
                    TAG,

                    "[WorkManager] Batch completed. Synced: " +

                            sentCount +

                            ", deferred: " +

                            deferredCount
            );

            if (
                    !session.isCurrent(
                            context
                    )
            ) {

                return Result.success();
            }

            boolean remaining =
                    outbox.hasPendingMessages(
                            session.ownerId
                    );

            if (remaining) {

                if (sentCount > 0) {

                        Log.i(
                                TAG,
                                "[WorkManager] More pending messages; retry scheduled"
                        );

                        return Result.retry();
                }

                if (getRunAttemptCount() < 3) {

                        Log.w(
                                TAG,
                                "[WorkManager] No progress; deferred retry scheduled"
                        );

                        return Result.retry();
                }

                Log.w(
                        TAG,
                        "[WorkManager] Deferred retry limit reached; outbox preserved"
                );

                    return Result.success();
                }

            Log.i(
                    TAG,
                    "[WorkManager] Native chat sync completed"
            );

            return Result.success();

        } catch (IllegalStateException exception) {

            Log.w(
                    TAG,
                    "[WorkManager] Database or message state unavailable"
            );

            return Result.retry();

        } catch (Exception exception) {

            Log.w(
                    TAG,

                    "[WorkManager] Native synchronization failed: " +

                            exception.getClass()
                                    .getSimpleName()
            );

            return Result.retry();
        }
    }
}
