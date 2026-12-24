package com.subham.taskflow;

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

    @PluginMethod
    public void scheduleSync(
            PluginCall call
    ) {

        try {

            ChatSyncScheduler.schedule(
                    getContext()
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
                    "Unable to request background sync",
                    exception
            );
        }
    }

    @PluginMethod
    public void cancelSync(
            PluginCall call
    ) {

        try {

            ChatSyncScheduler.cancel(
                    getContext()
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
                    "Unable to cancel background sync",
                    exception
            );
        }
    }
}
