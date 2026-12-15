package com.smswallet.finance;

import androidx.core.content.ContextCompat;
import androidx.credentials.*;
import androidx.credentials.exceptions.GetCredentialCancellationException;
import androidx.credentials.exceptions.GetCredentialException;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;

@CapacitorPlugin(name = "WalletGoogle")
public class WalletGooglePlugin extends Plugin {
    @PluginMethod
    public void signIn(PluginCall call) {
        String clientId = call.getString("clientId");
        if (clientId == null || clientId.isEmpty()) {
            call.reject("Missing Google web client ID.", "google/config");
            return;
        }
        getActivity().runOnUiThread(() -> {
            try {
                GetCredentialRequest request = new GetCredentialRequest.Builder()
                    .addCredentialOption(new GetSignInWithGoogleOption.Builder(clientId).build())
                    .build();
                CredentialManager.create(getActivity()).getCredentialAsync(
                    getActivity(), request, null, ContextCompat.getMainExecutor(getActivity()),
                    new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                        @Override public void onResult(GetCredentialResponse result) {
                            try {
                                Credential credential = result.getCredential();
                                if (!GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(credential.getType())) {
                                    call.reject("Unexpected Google response.", "google/config");
                                    return;
                                }
                                String token = GoogleIdTokenCredential.createFrom(credential.getData()).getIdToken();
                                JSObject data = new JSObject();
                                data.put("idToken", token);
                                call.resolve(data);
                            } catch (Exception e) {
                                call.reject("Could not read Google account.", "google/config");
                            }
                        }
                        @Override public void onError(GetCredentialException e) {
                            call.reject("Google sign-in unavailable.", e instanceof GetCredentialCancellationException
                                ? "auth/popup-closed-by-user" : "google/config");
                        }
                    });
            } catch (RuntimeException e) {
                call.reject("Could not start Google sign-in.", "google/config");
            }
        });
    }
}
