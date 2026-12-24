package com.orbitdown.android.data

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import com.orbitdown.android.domain.ConnectionProfile
import com.orbitdown.android.domain.ConnectionValidator
import com.orbitdown.android.domain.LanguagePreference
import com.orbitdown.android.domain.ThemePreference
import kotlinx.coroutines.flow.first
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

private val Context.orbitDataStore by preferencesDataStore(name = "orbitdown_prefs")

/**
 * Stores connection configuration in DataStore and encrypts passwords using
 * Android Keystore AES-256-GCM (zero deprecated EncryptedSharedPreferences).
 */
class CredentialStore(private val context: Context) {
    private val keyAlias = "orbitdown_cred_aes_v1"

    private val kUrl = stringPreferencesKey("conn_url")
    private val kUser = stringPreferencesKey("conn_user")
    private val kBypassProxy = booleanPreferencesKey("conn_bypass_proxy")
    private val kAllowInvalidCerts = booleanPreferencesKey("conn_allow_invalid_certs")
    private val kPasswordEnc = stringPreferencesKey("conn_pw_enc")
    private val kPasswordScope = stringPreferencesKey("conn_pw_scope")
    private val kTheme = stringPreferencesKey("app_theme")
    private val kLanguage = stringPreferencesKey("app_language")
    private val kGlassEffect = booleanPreferencesKey("app_glass_effect")
    private val kLiveUpdates = booleanPreferencesKey("app_live_updates")

    private fun getOrCreateKey(): SecretKey {
        val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (ks.getKey(keyAlias, null) as? SecretKey)?.let { return it }
        val gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        gen.init(
            KeyGenParameterSpec.Builder(
                keyAlias,
                KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT,
            )
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build(),
        )
        return gen.generateKey()
    }

    private fun encrypt(plain: String): String {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, getOrCreateKey())
        val iv = cipher.iv
        val ciphertext = cipher.doFinal(plain.toByteArray(Charsets.UTF_8))
        val combined = ByteArray(iv.size + ciphertext.size)
        System.arraycopy(iv, 0, combined, 0, iv.size)
        System.arraycopy(ciphertext, 0, combined, iv.size, ciphertext.size)
        return Base64.encodeToString(combined, Base64.NO_WRAP)
    }

    private fun decrypt(encoded: String): String {
        return try {
            val combined = Base64.decode(encoded, Base64.NO_WRAP)
            if (combined.size <= 12) return ""
            val iv = combined.copyOfRange(0, 12)
            val body = combined.copyOfRange(12, combined.size)
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, getOrCreateKey(), GCMParameterSpec(128, iv))
            String(cipher.doFinal(body), Charsets.UTF_8)
        } catch (_: Exception) {
            ""
        }
    }

    private fun scopeFor(url: String, username: String): String =
        "${ConnectionValidator.normalizeUrl(url)}::${username.trim()}"

    suspend fun readProfile(): ConnectionProfile {
        val prefs = context.orbitDataStore.data.first()
        val url = prefs[kUrl] ?: ""
        val user = prefs[kUser] ?: ""
        val hasPw = !prefs[kPasswordEnc].isNullOrEmpty() && prefs[kPasswordScope] == scopeFor(url, user)
        return ConnectionProfile(
            configured = url.isNotEmpty() && user.isNotEmpty(),
            url = url,
            username = user,
            passwordSaved = hasPw,
            bypassProxy = prefs[kBypassProxy] ?: true,
            allowInvalidCerts = prefs[kAllowInvalidCerts] ?: false,
        )
    }

    suspend fun readPassword(url: String, username: String): String {
        val prefs = context.orbitDataStore.data.first()
        if (prefs[kPasswordScope] != scopeFor(url, username)) return ""
        val enc = prefs[kPasswordEnc] ?: return ""
        return decrypt(enc)
    }

    suspend fun saveProfile(
        url: String,
        username: String,
        password: String?,
        bypassProxy: Boolean,
        allowInvalidCerts: Boolean,
    ): ConnectionProfile {
        val cleanUrl = ConnectionValidator.normalizeUrl(url)
        val cleanUser = username.trim()
        context.orbitDataStore.edit { prefs ->
            prefs[kUrl] = cleanUrl
            prefs[kUser] = cleanUser
            prefs[kBypassProxy] = bypassProxy
            prefs[kAllowInvalidCerts] = allowInvalidCerts
            if (!password.isNullOrEmpty()) {
                prefs[kPasswordEnc] = encrypt(password)
                prefs[kPasswordScope] = scopeFor(cleanUrl, cleanUser)
            }
        }
        return readProfile()
    }

    suspend fun clearAll() {
        context.orbitDataStore.edit { prefs ->
            prefs.remove(kUrl)
            prefs.remove(kUser)
            prefs.remove(kPasswordEnc)
            prefs.remove(kPasswordScope)
        }
    }

    suspend fun readTheme(): ThemePreference {
        val raw = context.orbitDataStore.data.first()[kTheme]
        return ThemePreference.entries.firstOrNull { it.name == raw } ?: ThemePreference.SYSTEM
    }

    suspend fun saveTheme(theme: ThemePreference) {
        context.orbitDataStore.edit { it[kTheme] = theme.name }
    }

    suspend fun readLanguage(): LanguagePreference {
        val raw = context.orbitDataStore.data.first()[kLanguage]
        return LanguagePreference.entries.firstOrNull { it.name == raw } ?: LanguagePreference.SYSTEM
    }

    suspend fun saveLanguage(lang: LanguagePreference) {
        context.orbitDataStore.edit { it[kLanguage] = lang.name }
    }

    suspend fun readGlassEffect(): Boolean {
        return context.orbitDataStore.data.first()[kGlassEffect] ?: true
    }

    suspend fun saveGlassEffect(enabled: Boolean) {
        context.orbitDataStore.edit { it[kGlassEffect] = enabled }
    }

    suspend fun readLiveUpdates(): Boolean {
        return context.orbitDataStore.data.first()[kLiveUpdates] ?: true
    }

    suspend fun saveLiveUpdates(enabled: Boolean) {
        context.orbitDataStore.edit { it[kLiveUpdates] = enabled }
    }
}
