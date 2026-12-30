package com.subham.taskflow;

import android.util.Log;
import androidx.core.content.ContextCompat;
import androidx.work.Operation;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import android.content.Context;
import com.getcapacitor.annotation.CapacitorPlugin;
import android.content.SharedPreferences;

@CapacitorPlugin(
        name = "ProductivitySync"
)
public class ProductivitySyncPlugin
        extends Plugin {

    private static final String TAG =
            "ProductivityWorkManager";
        
     
    private static final String EVENT_NAME =
        "productivityDataChanged";

    private SharedPreferences eventPreferences;

    private SharedPreferences
        .OnSharedPreferenceChangeListener
        changeListener;

    
        @Override
        public void load() {

        super.load();


        eventPreferences =
                ProductivitySyncEvents.preferences(
                        getContext()
                );


        changeListener =
                (preferences, key) -> {

                        if (key == null) {

                        return;
                        }


                        NativeChatSession session =
                                NativeChatSession.read(
                                        getContext()
                                );


                        if (session == null) {

                        return;
                        }


                        String expectedKey =
                                ProductivitySyncEvents.changeKey(
                                        session.ownerId
                                );


                        if (!expectedKey.equals(key)) {

                        return;
                        }


                        String changeId =
                                ProductivitySyncEvents.getChangeId(

                                        getContext(),

                                        session.ownerId
                                );


                        if (changeId.isEmpty()) {

                        return;
                        }


                        if (!session.isCurrent(getContext())) {

                        return;
                        }


                        JSObject event =
                                new JSObject();


                        event.put(

                                "ownerId",

                                session.ownerId
                        );


                        event.put(

                                "changeId",

                                changeId
                        );


                        notifyListeners(

                                EVENT_NAME,

                                event
                        );


                        Log.d(

                                TAG,

                                "Native productivity change event emitted"
                        );
                };


        eventPreferences
                .registerOnSharedPreferenceChangeListener(
                        changeListener
                );
        }


        @Override
        protected void handleOnDestroy() {

        if (
                eventPreferences != null &&

                changeListener != null
        ) {

                eventPreferences
                        .unregisterOnSharedPreferenceChangeListener(
                                changeListener
                        );
        }


        changeListener = null;

        eventPreferences = null;


        super.handleOnDestroy();
        }



    private String requireOwner(
            PluginCall call
    ) {

        String ownerId =
                call.getString("ownerId");

        NativeChatSession session =
                NativeChatSession.read(
                        getContext()
                );

        if (
                ownerId == null ||

                session == null ||

                !ownerId.equals(
                        session.ownerId
                )
        ) {

            throw new IllegalStateException(
                    "Productivity session unavailable"
            );
        }

        return ownerId;
    }


        @PluginMethod
        public void getProductivityChange(
                PluginCall call
        ) {

        try {

                String ownerId =
                        requireOwner(call);


                String changeId =
                        ProductivitySyncEvents.getChangeId(

                                getContext(),

                                ownerId
                        );


                JSObject result =
                        new JSObject();


                result.put(

                        "ownerId",

                        ownerId
                );


                result.put(

                        "changeId",

                        changeId
                );


                call.resolve(result);

        } catch (Exception exception) {

                call.reject(

                        "Unable to retrieve productivity change",

                        exception
                );
        }
        }


    private void completeOperation(

            PluginCall call,

            Operation operation,

            String message
    ) {

        operation.getResult().addListener(

                () -> {

                    try {

                        operation.getResult().get();

                        Log.i(TAG, message);

                        JSObject result =
                                new JSObject();

                        result.put(
                                "success",
                                true
                        );

                        call.resolve(result);

                    } catch (Exception exception) {

                        call.reject(
                                "Productivity operation failed",
                                exception
                        );
                    }
                },

                ContextCompat.getMainExecutor(
                        getContext()
                )
        );
    }


private void scheduleCoalescedWork(

        PluginCall call,

        String ownerId
) {

    Context context =
            getContext().getApplicationContext();


    Operation primaryOperation =
            ProductivitySyncScheduler.schedule(

                    context,

                    ownerId
            );


    Operation followUpOperation =
            ProductivitySyncScheduler.scheduleFollowUp(

                    context,

                    ownerId
            );


    primaryOperation.getResult().addListener(

            () -> {

                try {

                    primaryOperation.getResult().get();


                    followUpOperation
                            .getResult()
                            .addListener(

                                    () -> {

                                        try {

                                            followUpOperation
                                                    .getResult()
                                                    .get();


                                            Log.i(

                                                    TAG,

                                                    "Primary and follow-up scheduling accepted"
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

                                                    "Follow-up scheduling failed",

                                                    exception
                                            );
                                        }
                                    },

                                    ContextCompat.getMainExecutor(
                                            context
                                    )
                            );

                } catch (Exception exception) {

                    call.reject(

                            "Primary scheduling failed",

                            exception
                    );
                }
            },

            ContextCompat.getMainExecutor(
                    context
            )
    );
}

  
        @PluginMethod
        public void scheduleSync(
                PluginCall call
        ) {

        try {

                String ownerId =
                        requireOwner(call);


                scheduleCoalescedWork(

                        call,

                        ownerId
                );

        } catch (Exception exception) {

                call.reject(

                        "Unable to schedule productivity sync",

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
                    requireOwner(call);

            completeOperation(

                    call,

                    ProductivitySyncScheduler
                            .schedulePeriodicRecovery(

                                    getContext(),

                                    ownerId
                            ),

                    "Periodic productivity recovery scheduled"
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

            completeOperation(

                    call,

                    ProductivitySyncScheduler
                            .cancelAccount(

                                    getContext(),

                                    ownerId
                            ),

                    "Account productivity work cancelled"
            );

        } catch (Exception exception) {

            call.reject(
                    "Unable to cancel productivity work",
                    exception
            );
        }
    }

    @PluginMethod
    public void cancelAllSync(
            PluginCall call
    ) {

        try {

            completeOperation(

                    call,

                    ProductivitySyncScheduler.cancelAll(
                            getContext()
                    ),

                    "All productivity work cancelled"
            );

        } catch (Exception exception) {

            call.reject(
                    "Unable to cancel productivity work",
                    exception
            );
        }
    }

    @PluginMethod
    public void acquireSync(
            PluginCall call
    ) {

        try {

            requireOwner(call);

            String lease =
                ProductivitySyncCoordinator
                        .tryAcquire(
                                ProductivitySyncCoordinator
                                        .SyncSource.FOREGROUND
                        );

            JSObject result =
                    new JSObject();

            result.put(
                    "acquired",
                    lease != null
            );

            if (lease != null) {

                result.put(
                        "lease",
                        lease
                );
            }

            call.resolve(result);

        } catch (Exception exception) {

            call.reject(
                    "Unable to acquire productivity lock",
                    exception
            );
        }
    }

    @PluginMethod
    public void releaseSync(
            PluginCall call
    ) {

        String lease =
                call.getString("lease");

        boolean released =
                ProductivitySyncCoordinator
                        .release(lease);

        JSObject result =
                new JSObject();

        result.put(
                "released",
                released
        );

        call.resolve(result);
    }

    
@PluginMethod
public void getSyncStatus(
        PluginCall call
) {

    JSObject result =
            new JSObject();

    result.put(
            "busy",

            ProductivitySyncCoordinator
                    .isBusy()
    );

    result.put(
            "source",

            ProductivitySyncCoordinator
                    .getActiveSource()
    );

    result.put(
            "heldDurationMs",

            ProductivitySyncCoordinator
                    .getHeldDurationMs()
    );

    call.resolve(result);
}

}
