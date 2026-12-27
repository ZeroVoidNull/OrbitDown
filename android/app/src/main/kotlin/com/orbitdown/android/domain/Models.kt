package com.orbitdown.android.domain

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject

enum class StatusKey {
    ALL,
    DOWNLOADING,
    SEEDING,
    PAUSED,
    COMPLETED,
    ERROR,
}

enum class TorrentSort {
    ADDED,
    NAME,
    SIZE,
    PROGRESS,
    SPEED,
}

enum class ThemePreference {
    SYSTEM,
    LIGHT,
    DARK,
}

enum class LanguagePreference {
    SYSTEM,
    EN,
    ZH_CN,
}

data class ConnectionProfile(
    val id: String = "",
    val name: String = "",
    val configured: Boolean = false,
    val url: String = "",
    val username: String = "",
    val passwordSaved: Boolean = false,
    val bypassProxy: Boolean = true,
    val allowInvalidCerts: Boolean = false,
)

data class SpeedPoint(
    val dl: Long = 0L,
    val up: Long = 0L,
)

data class UpdateCheckInfo(
    val currentVersion: String,
    val latestVersion: String,
    val hasUpdate: Boolean,
    val releaseUrl: String,
    val error: String? = null,
)

data class PendingAndroidIntake(
    val urls: String = "",
    val files: List<Pair<String, ByteArray>> = emptyList(),
)

data class QbitCapabilities(
    val version: String,
    val webapiVersion: String,
    val major: Int,
)

data class Torrent(
    val hash: String,
    val name: String = "",
    val state: String = "",
    val progress: Double = 0.0,
    val size: Long = 0L,
    val dlspeed: Long = 0L,
    val upspeed: Long = 0L,
    val downloaded: Long = 0L,
    val uploaded: Long = 0L,
    val ratio: Double = 0.0,
    val eta: Long = 8640000L,
    val category: String = "",
    val tags: String = "",
    val numSeeds: Int = 0,
    val numLeechs: Int = 0,
    val savePath: String = "",
    val addedOn: Long = 0L,
)

data class TransferState(
    val dlInfoSpeed: Long = 0L,
    val upInfoSpeed: Long = 0L,
    val freeSpaceOnDisk: Long = -1L,
    val dhtNodes: Int = 0,
    val connectionStatus: String = "disconnected",
    val useAltSpeedLimits: Boolean = false,
)

@Serializable
data class MainDataDto(
    val rid: Int = 0,
    @SerialName("full_update") val fullUpdate: Boolean = false,
    val torrents: Map<String, JsonObject> = emptyMap(),
    @SerialName("torrents_removed") val torrentsRemoved: List<String> = emptyList(),
    @SerialName("server_state") val serverState: JsonObject? = null,
    val categories: Map<String, JsonElement> = emptyMap(),
    @SerialName("categories_removed") val categoriesRemoved: List<String> = emptyList(),
    val tags: List<String> = emptyList(),
    @SerialName("tags_removed") val tagsRemoved: List<String> = emptyList(),
)

@Serializable
data class TorrentFileDto(
    val index: Int = 0,
    val name: String = "",
    val size: Long = 0L,
    val progress: Double = 0.0,
    val priority: Int = 1,
)

@Serializable
data class TrackerDto(
    val url: String = "",
    val status: Int = 0,
    @SerialName("num_peers") val numPeers: Int = 0,
    val msg: String = "",
)

enum class QbitErrorCode {
    INVALID_URL,
    AUTH_FAILED,
    CSRF_OR_BANNED,
    SESSION_REJECTED,
    UNSUPPORTED_VERSION,
    TLS_SELF_SIGNED,
    TIMEOUT,
    NETWORK,
    HTTP_STATUS,
    ADD_FAILED,
}

class QbitException(
    val code: QbitErrorCode,
    val status: Int = 0,
    val detail: String = "",
) : Exception(detail.ifEmpty { code.name })
