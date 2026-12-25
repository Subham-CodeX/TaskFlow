package com.subham.taskflow;

import android.util.Log;

import androidx.core.content.ContextCompat;
import androidx.work.Operation;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;

import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(
        name = "BackgroundSync"
)
public class BackgroundSyncPlugin
        extends Plugin {

    private static final String TAG =
            "TaskFlowWorkManager";


    private void completeOperation(
            PluginCall call,
            Operation operation,
            String successMessage
    ) {

        operation.getResult().addListener(

                () -> {

                    try {

                        operation.getResult().get();

                        Log.i(
                                TAG,
                                successMessage
                        );

                        JSObject result =
                                new JSObject();

                        result.put(
                                "success",
                                true
                        );

                        call.resolve(result);

                    } catch (Exception exception) {

                        call.reject(
                                "Background work operation failed",
                                exception
                        );
                    }
                },

                ContextCompat.getMainExecutor(
                        getContext()
                )
        );
    }


    @PluginMethod
    public void scheduleSync(
            PluginCall call
    ) {

        try {

            String ownerId =
                    call.getString("ownerId");

            NativeChatSession session =
                    NativeChatSession.read(
                            getContext()
                    );

            if (
                    session == null ||
                    ownerId == null ||
                    !ownerId.equals(session.ownerId)
            ) {

                call.reject(
                        "Background sync session unavailable"
                );

                return;
            }

            Operation operation =
                    ChatSyncScheduler.schedule(
                            getContext(),
                            ownerId
                    );

            completeOperation(
                    call,
                    operation,
                    "[WorkManager] Account sync scheduled"
            );

        } catch (Exception exception) {

            call.reject(
                    "Unable to schedule background sync",
                    exception
            );
        }
    }


@PluginMethod
public void schedulePeriodicSync(
        PluginCall call
        ) {

        try {

                String ownerId =
                        call.getString("ownerId");

                NativeChatSession session =
                        NativeChatSession.read(
                                getContext()
                        );

                if (
                        session == null ||

                        ownerId == null ||

                        !ownerId.equals(
                                session.ownerId
                        )
                ) {

                call.reject(
                        "Periodic sync session unavailable"
                );

                return;
                }

                Operation operation =
                        ChatSyncScheduler
                                .schedulePeriodicRecovery(
                                        getContext(),
                                        ownerId
                                );

                completeOperation(

                        call,

                        operation,

                        "[WorkManager] Periodic recovery scheduled"
                );

        } catch (Exception exception) {

                call.reject(
                        "Unable to schedule periodic recovery",
                        exception
                );
        }
        }


    @PluginMethod
    public void cancelSync(
            PluginCall call
    ) {

        try {

            String ownerId =
                    call.getString("ownerId");

            Operation operation =
                    ChatSyncScheduler.cancel(
                            getContext(),
                            ownerId
                    );

            completeOperation(
                    call,
                    operation,
                    "[WorkManager] Account sync cancelled"
            );

        } catch (Exception exception) {

            call.reject(
                    "Unable to cancel background sync",
                    exception
            );
        }
    }


    @PluginMethod
    public void cancelAllSync(
            PluginCall call
    ) {

        try {

            Operation operation =
                    ChatSyncScheduler.cancelAll(
                            getContext()
                    );

            completeOperation(
                    call,
                    operation,
                    "[WorkManager] All chat sync cancelled"
            );

        } catch (Exception exception) {

            call.reject(
                    "Unable to cancel background work",
                    exception
            );
        }
    }
}
