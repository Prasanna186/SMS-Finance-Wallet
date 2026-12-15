package com.smswallet.finance;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(android.os.Bundle state) {
        registerPlugin(WalletGooglePlugin.class);
        super.onCreate(state);
    }
}
