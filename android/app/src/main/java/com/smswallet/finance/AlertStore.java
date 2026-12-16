package com.smswallet.finance;

import android.Manifest;
import android.content.Context;
import android.content.pm.PackageManager;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.AtomicFile;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.File;
import java.io.FileOutputStream;
import java.security.KeyStore;
import java.util.Arrays;
import java.util.UUID;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

final class AlertStore {
    private static final String ALIAS = "wallet-bank-alerts-v1";
    private static AtomicFile file(Context c) {
        return new AtomicFile(new File(c.getNoBackupFilesDir(),"wallet-review.bin"));
    }
    static boolean enabled(Context c) {
        return c.checkSelfPermission(Manifest.permission.RECEIVE_SMS) == PackageManager.PERMISSION_GRANTED &&
            file(c).getBaseFile().exists();
    }
    private static SecretKey key() throws Exception {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        if (ks.containsAlias(ALIAS)) return (SecretKey)ks.getKey(ALIAS,null);
        KeyGenerator gen = KeyGenerator.getInstance("AES","AndroidKeyStore");
        gen.init(new KeyGenParameterSpec.Builder(ALIAS,KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        return gen.generateKey();
    }
    private static JSONObject read(Context c) throws Exception {
        if (!enabled(c)) return new JSONObject();
        byte[] data = file(c).readFully();
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE,key(),new GCMParameterSpec(128,Arrays.copyOf(data,12)));
        return new JSONObject(new String(cipher.doFinal(data,12,data.length-12),"UTF-8"));
    }
    private static void write(Context c, JSONObject state) throws Exception {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE,key());
        byte[] encrypted = cipher.doFinal(state.toString().getBytes("UTF-8"));
        AtomicFile f = file(c);
        FileOutputStream out = f.startWrite();
        try {
            out.write(cipher.getIV());
            out.write(encrypted);
            f.finishWrite(out);
        } catch (Exception ex) { f.failWrite(out); throw ex; }
    }
    static synchronized void stop(Context c) { file(c).delete(); }
    static synchronized String owner(Context c) throws Exception { return read(c).optString("owner"); }
    static synchronized void start(Context c,String uid) throws Exception {
        if (!uid.equals(owner(c))) write(c,new JSONObject().put("owner",uid).put("alerts",new JSONArray()));
    }
    static synchronized boolean add(Context c,String uid,String summary) throws Exception {
        JSONObject state = read(c);
        if (!uid.equals(state.optString("owner"))) return false;
        JSONArray alerts = state.getJSONArray("alerts");
        for (int i=0;i<alerts.length();i++) {
            JSONObject old = alerts.getJSONObject(i);
            if (summary.equals(old.getString("text")) && System.currentTimeMillis()-old.getLong("time") < 120000) return false;
        }
        alerts.put(new JSONObject().put("id",UUID.randomUUID().toString()).put("text",summary).put("time",System.currentTimeMillis()));
        while (alerts.length()>100) alerts.remove(0);
        write(c,state);
        return true;
    }
    static synchronized JSONArray review(Context c,String uid,JSONArray remove) throws Exception {
        JSONObject state = read(c);
        if (!uid.equals(state.optString("owner"))) return new JSONArray();
        JSONArray alerts = state.getJSONArray("alerts");
        int count = alerts.length();
        for (int i=count-1;i>=0;i--) {
            JSONObject row = alerts.getJSONObject(i);
            boolean expired = System.currentTimeMillis()-row.getLong("time") > 7L*86400000;
            for (int j=0;j<remove.length();j++) {
                if (row.getString("id").equals(remove.optString(j))) expired=true;
            }
            if (expired) alerts.remove(i);
        }
        if (alerts.length()!=count) write(c,state);
        return alerts;
    }
}
