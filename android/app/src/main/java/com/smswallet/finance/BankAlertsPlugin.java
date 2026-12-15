package com.smswallet.finance;

import android.Manifest;
import com.getcapacitor.*;
import com.getcapacitor.annotation.*;

@CapacitorPlugin(name="BankAlerts",permissions={
    @Permission(alias="sms",strings={Manifest.permission.RECEIVE_SMS})
})
public class BankAlertsPlugin extends Plugin {
    @PluginMethod public void enable(PluginCall call) {
        if (getPermissionState("sms") == PermissionState.GRANTED) granted(call);
        else requestPermissionForAlias("sms",call,"granted");
    }
    @PermissionCallback private void granted(PluginCall call) {
        if (getPermissionState("sms") != PermissionState.GRANTED) {
            call.reject("SMS permission unavailable. You can still paste alerts manually.");
            return;
        }
        String uid = call.getString("uid","");
        if (uid.isEmpty()) { call.reject("Sign in first."); return; }
        try {
            AlertStore.start(getContext(),uid);
            review(call);
        } catch (Exception e) { call.reject("Cannot enable encrypted alert storage."); }
    }
    @PluginMethod public void disable(PluginCall call) {
        AlertStore.stop(getContext());
        call.resolve();
    }
    @PluginMethod public void review(PluginCall call) {
        try {
            String uid = call.getString("uid","");
            boolean active = !uid.isEmpty() && uid.equals(AlertStore.owner(getContext()));
            JSObject result = new JSObject();
            result.put("enabled",active);
            org.json.JSONArray rows = active ? AlertStore.review(getContext(),uid,call.getArray("remove",new JSArray())) : new JSArray();
            result.put("count",rows.length());
            result.put("alerts",call.getBoolean("includeAlerts",false) ? rows : new JSArray());
            call.resolve(result);
        } catch (Exception e) { call.reject("Unable to read pending alerts. Turn off detection to clear the queue."); }
    }
}
