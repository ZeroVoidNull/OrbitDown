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
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.security.KeyStore
import java.security.MessageDigest
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

private val Context.orbitDataStore by preferencesDataStore(name = "orbitdown_prefs")

@Serializable
private data class StoredServerDto(
    val id: String,
    val name: String = "",
    val url: String,
    val username: String,
    val bypassProxy: Boolean = true,
    val allowInvalidCerts: Boolean = false,
)

/**
 * Stores multi-server connection profiles and preferences in DataStore,
 * encrypting passwords per (url, username) using Android Keystore AES-256-GCM.
 */
class CredentialStore(private val context: Context) {
    private val keyAlias = "orbitdown_cred_aes_v1"
    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }

    // Legacy v1.0 single-profile keys (read for automatic migration)
    private val kUrl = stringPreferencesKey("conn_url")
    private val kUser = stringPreferencesKey("conn_user")
    private val kBypassProxy = booleanPreferencesKey("conn_bypass_proxy")
    private val kAllowInvalidCerts = booleanPreferencesKey("conn_allow_invalid_certs")
    private val kPasswordEnc = stringPreferencesKey("conn_pw_enc")
    private val kPasswordScope = stringPreferencesKey("conn_pw_scope")

    // Multi-server v1.1 keys
    private val kProfilesJson = stringPreferencesKey("conn_profiles_v2")
    private val kActiveProfileId = stringPreferencesKey("conn_active_id")
    private val kPasswordsJson = stringPreferencesKey("conn_passwords_v2")

    // App preference keys
    private val kTheme = stringPreferencesKey("app_theme")
    private val kLanguage = stringPreferencesKey("app_language")
    private val kGlassEffect = booleanPreferencesKey("app_glass_effect")
    private val kLiveUpdates = booleanPreferencesKey("app_live_updates")
    private val kLiveUpdatesBg = booleanPreferencesKey("app_live_updates_bg")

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

    private fun profileIdFor(url: String, username: String): String {
        val digest = MessageDigest.getInstance("SHA-256").digest(scopeFor(url, username).toByteArray())
        return digest.take(6).joinToString("") { "%02x".format(it) }
    }

    private fun decodePasswordMap(raw: String?, legacyScope: String?, legacyEnc: String?): MutableMap<String, String> {
        val map = LinkedHashMap<String, String>()
        if (!raw.isNullOrBlank()) {
            runCatching {
                map.putAll(json.decodeFromString<Map<String, String>>(raw))
            }
        }
        if (!legacyScope.isNullOrBlank() && !legacyEnc.isNullOrBlank() && !map.containsKey(legacyScope)) {
            map[legacyScope] = legacyEnc
        }
        return map
    }

    private fun decodeServerList(
        raw: String?,
        legacyUrl: String?,
        legacyUser: String?,
        legacyBypass: Boolean,
        legacyCerts: Boolean,
    ): MutableList<StoredServerDto> {
        if (!raw.isNullOrBlank()) {
            runCatching {
                return json.decodeFromString<List<StoredServerDto>>(raw).toMutableList()
            }
        }
        val cleanUrl = legacyUrl?.let { ConnectionValidator.normalizeUrl(it) } ?: ""
        val cleanUser = legacyUser?.trim() ?: ""
        if (cleanUrl.isNotEmpty() && cleanUser.isNotEmpty()) {
            return mutableListOf(
                StoredServerDto(
                    id = profileIdFor(cleanUrl, cleanUser),
                    name = "",
                    url = cleanUrl,
                    username = cleanUser,
                    bypassProxy = legacyBypass,
                    allowInvalidCerts = legacyCerts,
                ),
            )
        }
        return mutableListOf()
    }

    suspend fun readProfiles(): Pair<String, List<ConnectionProfile>> {
        val prefs = context.orbitDataStore.data.first()
        val servers = decodeServerList(
            raw = prefs[kProfilesJson],
            legacyUrl = prefs[kUrl],
            legacyUser = prefs[kUser],
            legacyBypass = prefs[kBypassProxy] ?: true,
            legacyCerts = prefs[kAllowInvalidCerts] ?: false,
        )
        val pwMap = decodePasswordMap(prefs[kPasswordsJson], prefs[kPasswordScope], prefs[kPasswordEnc])
        val profiles = servers.map { dto ->
            val scope = scopeFor(dto.url, dto.username)
            ConnectionProfile(
                id = dto.id,
                name = dto.name,
                configured = dto.url.isNotEmpty() && dto.username.isNotEmpty(),
                url = dto.url,
                username = dto.username,
                passwordSaved = !pwMap[scope].isNullOrEmpty(),
                bypassProxy = dto.bypassProxy,
                allowInvalidCerts = dto.allowInvalidCerts,
            )
        }
        val rawActive = prefs[kActiveProfileId]
        val activeId = if (!rawActive.isNullOrEmpty() && profiles.any { it.id == rawActive }) {
            rawActive
        } else {
            profiles.firstOrNull()?.id ?: ""
        }
        return activeId to profiles
    }

    suspend fun readProfile(): ConnectionProfile {
        val (activeId, profiles) = readProfiles()
        return profiles.firstOrNull { it.id == activeId }
            ?: profiles.firstOrNull()
            ?: ConnectionProfile()
    }

    suspend fun readPassword(url: String, username: String): String {
        val prefs = context.orbitDataStore.data.first()
        val pwMap = decodePasswordMap(prefs[kPasswordsJson], prefs[kPasswordScope], prefs[kPasswordEnc])
        val enc = pwMap[scopeFor(url, username)] ?: return ""
        return decrypt(enc)
    }

    suspend fun saveProfile(
        url: String,
        username: String,
        password: String?,
        bypassProxy: Boolean,
        allowInvalidCerts: Boolean,
        id: String = "",
        name: String = "",
    ): ConnectionProfile {
        val cleanUrl = ConnectionValidator.normalizeUrl(url)
        val cleanUser = username.trim()
        val cleanName = name.trim()
        val scope = scopeFor(cleanUrl, cleanUser)

        context.orbitDataStore.edit { prefs ->
            val servers = decodeServerList(
                raw = prefs[kProfilesJson],
                legacyUrl = prefs[kUrl],
                legacyUser = prefs[kUser],
                legacyBypass = prefs[kBypassProxy] ?: true,
                legacyCerts = prefs[kAllowInvalidCerts] ?: false,
            )
            val idx = servers.indexOfFirst {
                (id.isNotEmpty() && it.id == id) || (it.url == cleanUrl && it.username == cleanUser)
            }
            val resolvedId = when {
                idx >= 0 -> servers[idx].id
                id.isNotEmpty() -> id
                else -> profileIdFor(cleanUrl, cleanUser)
            }
            val entry = StoredServerDto(
                id = resolvedId,
                name = cleanName,
                url = cleanUrl,
                username = cleanUser,
                bypassProxy = bypassProxy,
                allowInvalidCerts = allowInvalidCerts,
            )
            if (idx >= 0) servers[idx] = entry else servers.add(entry)

            prefs[kProfilesJson] = json.encodeToString(servers)
            prefs[kActiveProfileId] = resolvedId
            // Keep legacy keys updated for smooth downgrade safety
            prefs[kUrl] = cleanUrl
            prefs[kUser] = cleanUser
            prefs[kBypassProxy] = bypassProxy
            prefs[kAllowInvalidCerts] = allowInvalidCerts

            if (!password.isNullOrEmpty()) {
                val pwMap = decodePasswordMap(prefs[kPasswordsJson], prefs[kPasswordScope], prefs[kPasswordEnc])
                val enc = encrypt(password)
                pwMap[scope] = enc
                prefs[kPasswordsJson] = json.encodeToString<Map<String, String>>(pwMap)
                prefs[kPasswordEnc] = enc
                prefs[kPasswordScope] = scope
            }
        }
        return readProfile()
    }

    suspend fun setActiveProfile(id: String): Pair<String, List<ConnectionProfile>> {
        context.orbitDataStore.edit { prefs ->
            prefs[kActiveProfileId] = id
        }
        return readProfiles()
    }

    suspend fun removeProfile(id: String): Pair<String, List<ConnectionProfile>> {
        context.orbitDataStore.edit { prefs ->
            val servers = decodeServerList(
                raw = prefs[kProfilesJson],
                legacyUrl = prefs[kUrl],
                legacyUser = prefs[kUser],
                legacyBypass = prefs[kBypassProxy] ?: true,
                legacyCerts = prefs[kAllowInvalidCerts] ?: false,
            )
            val removed = servers.firstOrNull { it.id == id }
            servers.removeAll { it.id == id }
            prefs[kProfilesJson] = json.encodeToString(servers)
            val nextId = if (prefs[kActiveProfileId] == id) servers.firstOrNull()?.id ?: "" else prefs[kActiveProfileId] ?: ""
            prefs[kActiveProfileId] = nextId
            if (removed != null) {
                val scope = scopeFor(removed.url, removed.username)
                val pwMap = decodePasswordMap(prefs[kPasswordsJson], prefs[kPasswordScope], prefs[kPasswordEnc])
                pwMap.remove(scope)
                prefs[kPasswordsJson] = json.encodeToString<Map<String, String>>(pwMap)
                if (prefs[kPasswordScope] == scope) {
                    prefs.remove(kPasswordEnc)
                    prefs.remove(kPasswordScope)
                }
            }
            if (servers.isEmpty()) {
                prefs.remove(kUrl)
                prefs.remove(kUser)
            }
        }
        return readProfiles()
    }

    suspend fun clearAll() {
        context.orbitDataStore.edit { prefs ->
            prefs.remove(kUrl)
            prefs.remove(kUser)
            prefs.remove(kPasswordEnc)
            prefs.remove(kPasswordScope)
            prefs.remove(kProfilesJson)
            prefs.remove(kActiveProfileId)
            prefs.remove(kPasswordsJson)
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

    suspend fun readLiveUpdatesBackground(): Boolean {
        return context.orbitDataStore.data.first()[kLiveUpdatesBg] ?: true
    }

    suspend fun saveLiveUpdatesBackground(enabled: Boolean) {
        context.orbitDataStore.edit { it[kLiveUpdatesBg] = enabled }
    }
}
