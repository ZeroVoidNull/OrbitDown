package com.orbitdown.android.data

import com.orbitdown.android.domain.ConnectionValidator
import com.orbitdown.android.domain.MainDataDto
import com.orbitdown.android.domain.QbitCapabilities
import com.orbitdown.android.domain.QbitErrorCode
import com.orbitdown.android.domain.QbitException
import com.orbitdown.android.domain.TorrentFileDto
import com.orbitdown.android.domain.TrackerDto
import com.orbitdown.android.domain.UpdateCheckInfo
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import okhttp3.FormBody
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.IOException
import java.net.Proxy
import java.net.SocketTimeoutException
import java.net.URI
import java.security.SecureRandom
import java.security.cert.X509Certificate
import java.util.concurrent.TimeUnit
import javax.net.ssl.SSLContext
import javax.net.ssl.SSLHandshakeException
import javax.net.ssl.TrustManager
import javax.net.ssl.X509TrustManager

data class AuthResult(
    val sid: String,
    val capabilities: QbitCapabilities,
)

/**
 * Direct OkHttp client for qBittorrent 4.x and 5.x WebUI APIs.
 * - Attaches matched Origin & Referer headers so qBittorrent CSRF protection passes cleanly.
 * - Supports LAN Proxy.NO_PROXY bypass and optional self-signed HTTPS certificates.
 * - Handles 403 single-flight relogin and transparent 4.x/5.x endpoint mapping.
 */
class QbitClient(
    private val onUnauthorized: () -> Unit = {},
) {
    private val json = Json { ignoreUnknownKeys = true; isLenient = true }
    private val sidPattern = Regex("(?:^|;\\s*)SID=([^;]+)")
    private val reloginMutex = Mutex()

    @Volatile private var baseUrl: String = ""
    @Volatile private var username: String = ""
    @Volatile private var password: String = ""
    @Volatile private var sid: String = ""
    @Volatile private var bypassProxy: Boolean = true
    @Volatile private var allowInvalidCerts: Boolean = false
    @Volatile private var capabilities: QbitCapabilities = QbitCapabilities("v5.0.0", "2.11.0", 5)

    private var activeClient: OkHttpClient = buildHttpClient(bypassProxy = true, allowInvalidCerts = false)

    private fun buildHttpClient(bypassProxy: Boolean, allowInvalidCerts: Boolean): OkHttpClient {
        val builder = OkHttpClient.Builder()
            .connectTimeout(10, TimeUnit.SECONDS)
            .readTimeout(20, TimeUnit.SECONDS)
            .writeTimeout(20, TimeUnit.SECONDS)

        if (bypassProxy) {
            builder.proxy(Proxy.NO_PROXY)
        }

        if (allowInvalidCerts) {
            val trustAll = object : X509TrustManager {
                override fun checkClientTrusted(chain: Array<out X509Certificate>?, authType: String?) = Unit
                override fun checkServerTrusted(chain: Array<out X509Certificate>?, authType: String?) = Unit
                override fun getAcceptedIssuers(): Array<X509Certificate> = emptyArray()
            }
            val sslContext = SSLContext.getInstance("TLS")
            sslContext.init(null, arrayOf<TrustManager>(trustAll), SecureRandom())
            builder.sslSocketFactory(sslContext.socketFactory, trustAll)
            builder.hostnameVerifier { _, _ -> true }
        }

        return builder.build()
    }

    private fun originOf(url: String): String {
        val uri = URI(url)
        val port = if (uri.port > 0) ":${uri.port}" else ""
        return "${uri.scheme}://${uri.host}$port"
    }

    private fun Request.Builder.applyQbitHeaders(targetBase: String, sessionSid: String): Request.Builder {
        val origin = originOf(targetBase)
        header("Origin", origin)
        header("Referer", "$origin/")
        header("User-Agent", "OrbitDown-Android/1.0")
        if (sessionSid.isNotEmpty()) {
            header("Cookie", "SID=$sessionSid")
        }
        return this
    }

    private fun extractSid(headers: List<String>): String {
        for (raw in headers) {
            val match = sidPattern.find(raw)
            if (match != null) return match.groupValues[1]
        }
        return ""
    }

    private fun mapIoException(e: IOException): QbitException = when (e) {
        is SSLHandshakeException -> QbitException(QbitErrorCode.TLS_SELF_SIGNED, 0, e.message ?: "TLS error")
        is SocketTimeoutException -> QbitException(QbitErrorCode.TIMEOUT, 0, e.message ?: "Timeout")
        else -> {
            val msg = e.message ?: e.javaClass.simpleName
            if (msg.contains("certificate", ignoreCase = true) || msg.contains("SSL", ignoreCase = true)) {
                QbitException(QbitErrorCode.TLS_SELF_SIGNED, 0, msg)
            } else {
                QbitException(QbitErrorCode.NETWORK, 0, msg)
            }
        }
    }

    suspend fun authenticate(
        url: String,
        username: String,
        password: String,
        bypassProxy: Boolean,
        allowInvalidCerts: Boolean,
    ): AuthResult = withContext(Dispatchers.IO) {
        val cleanBase = ConnectionValidator.normalizeUrl(url)
        if (!ConnectionValidator.isValidUrl(cleanBase)) {
            throw QbitException(QbitErrorCode.INVALID_URL)
        }
        val client = buildHttpClient(bypassProxy, allowInvalidCerts)

        val loginReq = Request.Builder()
            .url("$cleanBase/api/v2/auth/login")
            .applyQbitHeaders(cleanBase, "")
            .post(
                FormBody.Builder()
                    .add("username", username.trim())
                    .add("password", password)
                    .build(),
            )
            .build()

        val loginResp = try {
            client.newCall(loginReq).execute()
        } catch (e: IOException) {
            throw mapIoException(e)
        }

        val loginCode: Int
        val loginBody: String
        val sessionSid: String
        loginResp.use { resp ->
            loginCode = resp.code
            loginBody = resp.body?.string()?.trim() ?: ""
            sessionSid = extractSid(resp.headers("Set-Cookie"))
        }

        if (loginCode == 403) throw QbitException(QbitErrorCode.CSRF_OR_BANNED, 403)
        if (loginCode != 200) throw QbitException(QbitErrorCode.HTTP_STATUS, loginCode)
        if (loginBody != "Ok.") throw QbitException(QbitErrorCode.AUTH_FAILED, 401)

        val versionReq = Request.Builder()
            .url("$cleanBase/api/v2/app/version")
            .applyQbitHeaders(cleanBase, sessionSid)
            .get()
            .build()

        val verResp = try {
            client.newCall(versionReq).execute()
        } catch (e: IOException) {
            throw mapIoException(e)
        }

        val verCode: Int
        val verText: String
        verResp.use { resp ->
            verCode = resp.code
            verText = resp.body?.string()?.trim() ?: ""
        }

        if (verCode == 403) throw QbitException(QbitErrorCode.SESSION_REJECTED, 403)
        if (verCode != 200) throw QbitException(QbitErrorCode.HTTP_STATUS, verCode)

        val caps = ConnectionValidator.detectCapabilities(verText)
            ?: throw QbitException(QbitErrorCode.UNSUPPORTED_VERSION, 400, verText)

        AuthResult(sid = sessionSid, capabilities = caps)
    }

    fun adoptSession(
        url: String,
        username: String,
        password: String,
        sid: String,
        bypassProxy: Boolean,
        allowInvalidCerts: Boolean,
        capabilities: QbitCapabilities,
    ) {
        this.baseUrl = ConnectionValidator.normalizeUrl(url)
        this.username = username.trim()
        this.password = password
        this.sid = sid
        this.bypassProxy = bypassProxy
        this.allowInvalidCerts = allowInvalidCerts
        this.capabilities = capabilities
        this.activeClient = buildHttpClient(bypassProxy, allowInvalidCerts)
    }

    fun clearSession() {
        baseUrl = ""
        username = ""
        password = ""
        sid = ""
    }

    private suspend fun reloginOnce(): Boolean = reloginMutex.withLock {
        if (baseUrl.isEmpty() || username.isEmpty()) return false
        return try {
            val auth = authenticate(baseUrl, username, password, bypassProxy, allowInvalidCerts)
            sid = auth.sid
            capabilities = auth.capabilities
            true
        } catch (_: QbitException) {
            false
        }
    }

    private suspend fun executeAuthed(buildRequest: (sessionSid: String) -> Request): Pair<Int, String> =
        withContext(Dispatchers.IO) {
            fun runOnce(): Pair<Int, String> {
                val req = buildRequest(sid)
                val resp = try {
                    activeClient.newCall(req).execute()
                } catch (e: IOException) {
                    throw mapIoException(e)
                }
                return resp.use { it.code to (it.body?.string() ?: "") }
            }

            var (code, body) = runOnce()
            if (code == 403 && reloginOnce()) {
                val retried = runOnce()
                code = retried.first
                body = retried.second
            }
            if (code == 403) {
                onUnauthorized()
                throw QbitException(QbitErrorCode.SESSION_REJECTED, 403)
            }
            code to body
        }

    private suspend fun getText(path: String): String {
        val (code, body) = executeAuthed { s ->
            Request.Builder()
                .url("$baseUrl$path")
                .applyQbitHeaders(baseUrl, s)
                .get()
                .build()
        }
        if (code !in 200..299) throw QbitException(QbitErrorCode.HTTP_STATUS, code)
        return body
    }

    private suspend fun postForm(path: String, fields: Map<String, String> = emptyMap()): String {
        val (code, body) = executeAuthed { s ->
            val form = FormBody.Builder()
            for ((k, v) in fields) form.add(k, v)
            Request.Builder()
                .url("$baseUrl$path")
                .applyQbitHeaders(baseUrl, s)
                .post(form.build())
                .build()
        }
        if (code !in 200..299) throw QbitException(QbitErrorCode.HTTP_STATUS, code)
        return body
    }

    suspend fun mainData(rid: Int): MainDataDto =
        json.decodeFromString(getText("/api/v2/sync/maindata?rid=$rid"))

    suspend fun startTorrents(hashes: List<String>) {
        val endpoint = if (capabilities.major == 4) "/api/v2/torrents/resume" else "/api/v2/torrents/start"
        val target = if (hashes.isEmpty()) "all" else hashes.joinToString("|")
        postForm(endpoint, mapOf("hashes" to target))
    }

    suspend fun stopTorrents(hashes: List<String>) {
        val endpoint = if (capabilities.major == 4) "/api/v2/torrents/pause" else "/api/v2/torrents/stop"
        val target = if (hashes.isEmpty()) "all" else hashes.joinToString("|")
        postForm(endpoint, mapOf("hashes" to target))
    }

    suspend fun deleteTorrents(hashes: List<String>, deleteFiles: Boolean) {
        postForm(
            "/api/v2/torrents/delete",
            mapOf("hashes" to hashes.joinToString("|"), "deleteFiles" to deleteFiles.toString()),
        )
    }

    suspend fun recheck(hashes: List<String>) {
        postForm("/api/v2/torrents/recheck", mapOf("hashes" to hashes.joinToString("|")))
    }

    suspend fun reannounce(hashes: List<String>) {
        postForm("/api/v2/torrents/reannounce", mapOf("hashes" to hashes.joinToString("|")))
    }

    suspend fun setForceStart(hashes: List<String>, enabled: Boolean) {
        postForm(
            "/api/v2/torrents/setForceStart",
            mapOf("hashes" to hashes.joinToString("|"), "value" to enabled.toString()),
        )
    }

    suspend fun setCategory(hashes: List<String>, category: String) {
        postForm(
            "/api/v2/torrents/setCategory",
            mapOf("hashes" to hashes.joinToString("|"), "category" to category),
        )
    }

    suspend fun addTags(hashes: List<String>, tags: String) {
        postForm(
            "/api/v2/torrents/addTags",
            mapOf("hashes" to hashes.joinToString("|"), "tags" to tags),
        )
    }

    suspend fun removeTags(hashes: List<String>, tags: String) {
        postForm(
            "/api/v2/torrents/removeTags",
            mapOf("hashes" to hashes.joinToString("|"), "tags" to tags),
        )
    }

    suspend fun setLocation(hashes: List<String>, location: String) {
        postForm(
            "/api/v2/torrents/setLocation",
            mapOf("hashes" to hashes.joinToString("|"), "location" to location),
        )
    }

    suspend fun setDownloadLimit(hashes: List<String>, bytesPerSec: Long) {
        postForm(
            "/api/v2/torrents/setDownloadLimit",
            mapOf("hashes" to hashes.joinToString("|"), "limit" to bytesPerSec.coerceAtLeast(0L).toString()),
        )
    }

    suspend fun setUploadLimit(hashes: List<String>, bytesPerSec: Long) {
        postForm(
            "/api/v2/torrents/setUploadLimit",
            mapOf("hashes" to hashes.joinToString("|"), "limit" to bytesPerSec.coerceAtLeast(0L).toString()),
        )
    }

    suspend fun toggleAltSpeedLimits() {
        postForm("/api/v2/transfer/toggleSpeedLimitsMode")
    }

    suspend fun addTorrents(
        urls: String = "",
        files: List<Pair<String, ByteArray>> = emptyList(),
        paused: Boolean = false,
        category: String = "",
        savePath: String = "",
        tags: String = "",
        sequential: Boolean = false,
        firstLast: Boolean = false,
    ) {
        val pauseKey = if (capabilities.major == 4) "paused" else "stopped"
        if (files.isEmpty()) {
            val fields = LinkedHashMap<String, String>()
            fields["urls"] = urls.trim()
            if (category.isNotEmpty()) fields["category"] = category
            if (savePath.isNotBlank()) fields["savepath"] = savePath.trim()
            if (tags.isNotBlank()) fields["tags"] = tags.trim()
            if (paused) fields[pauseKey] = "true"
            if (sequential) fields["sequentialDownload"] = "true"
            if (firstLast) fields["firstLastPiecePrio"] = "true"
            val result = postForm("/api/v2/torrents/add", fields)
            if (result.trim() == "Fails.") throw QbitException(QbitErrorCode.ADD_FAILED, 400)
            return
        }

        val (code, body) = executeAuthed { s ->
            val multi = MultipartBody.Builder().setType(MultipartBody.FORM)
            if (urls.isNotBlank()) multi.addFormDataPart("urls", urls.trim())
            if (category.isNotEmpty()) multi.addFormDataPart("category", category)
            if (savePath.isNotBlank()) multi.addFormDataPart("savepath", savePath.trim())
            if (tags.isNotBlank()) multi.addFormDataPart("tags", tags.trim())
            if (paused) multi.addFormDataPart(pauseKey, "true")
            if (sequential) multi.addFormDataPart("sequentialDownload", "true")
            if (firstLast) multi.addFormDataPart("firstLastPiecePrio", "true")
            val torrentMime = "application/x-bittorrent".toMediaType()
            for ((name, bytes) in files) {
                multi.addFormDataPart("torrents", name, bytes.toRequestBody(torrentMime))
            }
            Request.Builder()
                .url("$baseUrl/api/v2/torrents/add")
                .applyQbitHeaders(baseUrl, s)
                .post(multi.build())
                .build()
        }
        if (code !in 200..299 || body.trim() == "Fails.") {
            throw QbitException(QbitErrorCode.ADD_FAILED, code)
        }
    }

    suspend fun checkLatestRelease(currentVersion: String): UpdateCheckInfo = withContext(Dispatchers.IO) {
        val fallbackUrl = "https://github.com/ZeroVoidNull/OrbitDown/releases"
        try {
            val http = OkHttpClient.Builder()
                .connectTimeout(8, TimeUnit.SECONDS)
                .readTimeout(10, TimeUnit.SECONDS)
                .build()
            val req = Request.Builder()
                .url("https://api.github.com/repos/ZeroVoidNull/OrbitDown/releases/latest")
                .header("Accept", "application/vnd.github+json")
                .header("User-Agent", "OrbitDown-Android/$currentVersion")
                .get()
                .build()
            http.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) {
                    return@withContext UpdateCheckInfo(
                        currentVersion = currentVersion,
                        latestVersion = currentVersion,
                        hasUpdate = false,
                        releaseUrl = fallbackUrl,
                        error = "HTTP ${resp.code}",
                    )
                }
                val body = resp.body?.string().orEmpty()
                val obj = json.decodeFromString<JsonObject>(body)
                val latest = ((obj["tag_name"] as? JsonPrimitive)?.contentOrNull ?: currentVersion)
                    .removePrefix("v")
                    .removePrefix("V")
                val htmlUrl = (obj["html_url"] as? JsonPrimitive)?.contentOrNull ?: fallbackUrl
                UpdateCheckInfo(
                    currentVersion = currentVersion,
                    latestVersion = latest,
                    hasUpdate = compareSemver(latest, currentVersion) > 0,
                    releaseUrl = htmlUrl,
                )
            }
        } catch (e: Exception) {
            UpdateCheckInfo(
                currentVersion = currentVersion,
                latestVersion = currentVersion,
                hasUpdate = false,
                releaseUrl = fallbackUrl,
                error = e.message ?: "Error",
            )
        }
    }

    private fun compareSemver(a: String, b: String): Int {
        val pa = a.removePrefix("v").substringBefore("-").split(".").map { it.toIntOrNull() ?: 0 }
        val pb = b.removePrefix("v").substringBefore("-").split(".").map { it.toIntOrNull() ?: 0 }
        for (i in 0..2) {
            val diff = pa.getOrElse(i) { 0 } - pb.getOrElse(i) { 0 }
            if (diff != 0) return diff
        }
        return 0
    }

    suspend fun files(hash: String): List<TorrentFileDto> =
        json.decodeFromString(getText("/api/v2/torrents/files?hash=$hash"))

    suspend fun setFilePriority(hash: String, fileIndex: Int, priority: Int) {
        postForm(
            "/api/v2/torrents/filePrio",
            mapOf("hash" to hash, "id" to fileIndex.toString(), "priority" to priority.toString()),
        )
    }

    suspend fun trackers(hash: String): List<TrackerDto> =
        json.decodeFromString(getText("/api/v2/torrents/trackers?hash=$hash"))

    suspend fun preferences(): Map<String, JsonElement> {
        val obj = json.decodeFromString<JsonObject>(getText("/api/v2/app/preferences"))
        return obj.toMap()
    }

    suspend fun setPreferences(patch: Map<String, JsonElement>) {
        val serialized = json.encodeToString(JsonObject.serializer(), JsonObject(patch))
        postForm("/api/v2/app/setPreferences", mapOf("json" to serialized))
    }
}
