package app.monotap.student;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.net.Uri;
import android.provider.ContactsContract;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyPermanentlyInvalidatedException;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import javax.crypto.AEADBadTagException;
import javax.crypto.Cipher;
import javax.crypto.IllegalBlockSizeException;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import org.json.JSONObject;

/** Selected contacts, dialer handoff, and encrypted session storage. */
@CapacitorPlugin(name = "MonotapNative")
public class MonotapNativePlugin extends Plugin {
    private boolean pickingContact = false;
    private static final String SESSION_KEY_ALIAS = "app.monotap.student.session";
    private static final String SESSION_PREFERENCES = "monotap_secure_session";
    private static final String SESSION_RECORD = "session_token";
    private final Object sessionLock = new Object();

    private SharedPreferences sessionPreferences() {
        return getContext().getSharedPreferences(SESSION_PREFERENCES, Context.MODE_PRIVATE);
    }

    private SecretKey sessionKey(boolean create) throws Exception {
        KeyStore keyStore = KeyStore.getInstance("AndroidKeyStore");
        keyStore.load(null);
        if (keyStore.containsAlias(SESSION_KEY_ALIAS)) {
            return (SecretKey) keyStore.getKey(SESSION_KEY_ALIAS, null);
        }
        if (!create) return null;
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(SESSION_KEY_ALIAS,
            KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build());
        return generator.generateKey();
    }

    private void removeInvalidSessionKey() throws Exception {
        KeyStore keyStore = KeyStore.getInstance("AndroidKeyStore");
        keyStore.load(null);
        keyStore.deleteEntry(SESSION_KEY_ALIAS);
    }

    @PluginMethod
    public void setSession(PluginCall call) {
        String token = call.getString("token");
        byte[] tokenBytes = token == null ? null : token.getBytes(StandardCharsets.UTF_8);
        if (tokenBytes == null || tokenBytes.length == 0 || tokenBytes.length > 4096) {
            call.reject("The session token is invalid. Please sign in again.");
            return;
        }
        synchronized (sessionLock) {
            try {
                Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
                try {
                    cipher.init(Cipher.ENCRYPT_MODE, sessionKey(true));
                } catch (KeyPermanentlyInvalidatedException error) {
                    removeInvalidSessionKey();
                    cipher.init(Cipher.ENCRYPT_MODE, sessionKey(true));
                }
                String record = "v1:" + Base64.encodeToString(cipher.getIV(), Base64.NO_WRAP) + ":"
                    + Base64.encodeToString(cipher.doFinal(tokenBytes), Base64.NO_WRAP);
                if (!sessionPreferences().edit().putString(SESSION_RECORD, record).commit()) {
                    call.reject("Could not save your session securely. Please try signing in again.");
                    return;
                }
                call.resolve();
            } catch (Exception error) {
                call.reject("Could not save your session securely. Please try signing in again.");
            }
        }
    }

    @PluginMethod
    public void getSession(PluginCall call) {
        synchronized (sessionLock) {
            try {
                SharedPreferences preferences = sessionPreferences();
                try {
                    String record = preferences.getString(SESSION_RECORD, null);
                    if (record == null) {
                        call.resolve(new JSObject().put("token", JSONObject.NULL));
                        return;
                    }
                    String[] parts = record.split(":", -1);
                    if (parts.length != 3 || !parts[0].equals("v1")) throw new IllegalArgumentException();
                    byte[] iv = Base64.decode(parts[1], Base64.NO_WRAP);
                    byte[] encrypted = Base64.decode(parts[2], Base64.NO_WRAP);
                    SecretKey key = sessionKey(false);
                    if (key == null || iv.length != 12 || encrypted.length < 17 || encrypted.length > 4112) {
                        throw new IllegalArgumentException();
                    }
                    Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
                    cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(128, iv));
                    byte[] tokenBytes = cipher.doFinal(encrypted);
                    if (tokenBytes.length == 0 || tokenBytes.length > 4096) throw new IllegalArgumentException();
                    call.resolve(new JSObject().put("token", new String(tokenBytes, StandardCharsets.UTF_8)));
                } catch (IllegalArgumentException | ClassCastException | AEADBadTagException | IllegalBlockSizeException
                         | KeyPermanentlyInvalidatedException error) {
                    // A missing/invalid key or damaged encrypted record requires a new sign-in.
                    if (error instanceof KeyPermanentlyInvalidatedException) removeInvalidSessionKey();
                    if (preferences.edit().remove(SESSION_RECORD).commit()) {
                        call.resolve(new JSObject().put("token", JSONObject.NULL));
                    } else {
                        call.reject("Could not read your saved session. Please try again.");
                    }
                }
            } catch (Exception error) {
                // Keep the record intact when secure storage is temporarily unavailable.
                call.reject("Could not read your saved session. Please try again.");
            }
        }
    }

    @PluginMethod
    public void clearSession(PluginCall call) {
        synchronized (sessionLock) {
            try {
                if (sessionPreferences().edit().remove(SESSION_RECORD).commit()) {
                    call.resolve();
                } else {
                    call.reject("Could not remove your saved session. Please try again.");
                }
            } catch (Exception error) {
                call.reject("Could not remove your saved session. Please try again.");
            }
        }
    }

    @PluginMethod
    public void pickContact(PluginCall call) {
        if (pickingContact) {
            call.reject("A contact picker is already open.");
            return;
        }
        Intent intent = new Intent(Intent.ACTION_PICK, ContactsContract.CommonDataKinds.Phone.CONTENT_URI);
        if (intent.resolveActivity(getContext().getPackageManager()) == null) {
            call.reject("This device has no contact picker. Enter a number manually.");
            return;
        }
        pickingContact = true;
        try {
            startActivityForResult(call, intent, "contactSelected");
        } catch (RuntimeException error) {
            pickingContact = false;
            call.reject("Could not open the contact picker. Enter a number manually.");
        }
    }

    @ActivityCallback
    private void contactSelected(PluginCall call, ActivityResult result) {
        pickingContact = false;
        if (call == null) return;
        Intent data = result.getData();
        if (result.getResultCode() != Activity.RESULT_OK || data == null || data.getData() == null) {
            call.resolve(new JSObject().put("cancelled", true).put("name", "").put("number", ""));
            return;
        }
        String[] columns = {
            ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME,
            ContactsContract.CommonDataKinds.Phone.NUMBER
        };
        try (Cursor cursor = getContext().getContentResolver().query(data.getData(), columns, null, null, null)) {
            if (cursor == null || !cursor.moveToFirst()) {
                call.reject("The selected contact has no phone number.");
                return;
            }
            String name = cursor.getString(cursor.getColumnIndexOrThrow(columns[0]));
            String number = cursor.getString(cursor.getColumnIndexOrThrow(columns[1]));
            if (number == null || number.trim().isEmpty()) {
                call.reject("The selected contact has no phone number.");
                return;
            }
            String safeName = name == null ? "Trusted contact" : name;
            call.resolve(new JSObject().put("name", safeName.substring(0, Math.min(safeName.length(), 100)))
                .put("number", number.substring(0, Math.min(number.length(), 40))));
        } catch (RuntimeException error) {
            call.reject("Could not read the selected contact. Enter a number manually.");
        }
    }

    @PluginMethod
    public void openDialer(PluginCall call) {
        String number = call.getString("number", "").replaceAll("[\\s().-]", "");
        if (!number.matches("\\+?[0-9]{3,15}")) {
            call.reject("Enter a valid phone number before calling.");
            return;
        }
        Intent intent = new Intent(Intent.ACTION_DIAL, Uri.fromParts("tel", number, null));
        if (intent.resolveActivity(getContext().getPackageManager()) == null) {
            call.reject("This device has no phone dialer.");
            return;
        }
        try {
            getActivity().startActivity(intent);
            call.resolve();
        } catch (RuntimeException error) {
            call.reject("Could not open the phone dialer.");
        }
    }
}
