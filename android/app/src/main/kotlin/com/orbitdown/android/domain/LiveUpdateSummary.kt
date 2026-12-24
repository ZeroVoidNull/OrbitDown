package com.orbitdown.android.domain

import kotlin.math.roundToInt

/**
 * Aggregated transfer snapshot used to render Android 16 Live Updates
 * (promoted ongoing progress notification) and standard ongoing notifications.
 */
data class LiveUpdateSnapshot(
    val activeCount: Int,
    val primaryName: String,
    val progressPercent: Int,
    val indeterminate: Boolean,
    val dlSpeed: Long,
    val upSpeed: Long,
    val etaSeconds: Long,
    val shortCriticalText: String,
)

object LiveUpdateFormatter {
    private const val MAX_VALID_ETA_SECONDS = 8_640_000L
    private val ACTIVE_DOWNLOAD_STATES = setOf(
        "downloading",
        "forcedDL",
        "metaDL",
        "forcedMetaDL",
        "allocating",
        "checkingDL",
        "checkingResumeData",
        "moving",
    )
    private val METADATA_STATES = setOf("metaDL", "forcedMetaDL")

    /**
     * Computes a Live Update snapshot for currently active downloads.
     * Returns null when no download is actively progressing so the ongoing
     * Live Update notification is dismissed cleanly once transfers finish or pause.
     */
    fun computeSnapshot(
        torrents: Collection<Torrent>,
        transfer: TransferState,
    ): LiveUpdateSnapshot? {
        val active = torrents.filter { t ->
            t.state in ACTIVE_DOWNLOAD_STATES ||
                (TorrentFilters.statusKeyOf(t.state) == StatusKey.DOWNLOADING && t.progress < 1.0 && t.dlspeed > 0L)
        }
        if (active.isEmpty()) return null

        val primary = active.maxWith(
            compareBy<Torrent> { it.dlspeed }
                .thenBy { it.progress }
                .thenBy { it.addedOn },
        )

        val knownSizeItems = active.filter { it.size > 0L }
        val allMetadata = active.all {
            it.state in METADATA_STATES && it.size <= 0L
        }

        val progressFraction = when {
            allMetadata -> 0.0
            knownSizeItems.isNotEmpty() -> {
                val totalSize = knownSizeItems.sumOf { it.size }.coerceAtLeast(1L)
                val weightedDone = knownSizeItems.sumOf { it.size.toDouble() * it.progress.coerceIn(0.0, 1.0) }
                (weightedDone / totalSize.toDouble()).coerceIn(0.0, 1.0)
            }
            else -> active.map { it.progress.coerceIn(0.0, 1.0) }.average().coerceIn(0.0, 1.0)
        }

        val progressPercent = (progressFraction * 100.0).roundToInt().coerceIn(0, 100)
        val dlSpeed = maxOf(transfer.dlInfoSpeed, active.sumOf { it.dlspeed.coerceAtLeast(0L) })
        val upSpeed = maxOf(transfer.upInfoSpeed, active.sumOf { it.upspeed.coerceAtLeast(0L) })

        val etaSeconds = if (active.size == 1) {
            primary.eta.takeIf { it in 1 until MAX_VALID_ETA_SECONDS } ?: -1L
        } else {
            active.mapNotNull { it.eta.takeIf { eta -> eta in 1 until MAX_VALID_ETA_SECONDS } }
                .maxOrNull() ?: -1L
        }

        val shortText = formatShortChipText(
            progressPercent = progressPercent,
            indeterminate = allMetadata,
            dlSpeed = dlSpeed,
        )

        return LiveUpdateSnapshot(
            activeCount = active.size,
            primaryName = primary.name.ifBlank { primary.hash.take(8) },
            progressPercent = progressPercent,
            indeterminate = allMetadata,
            dlSpeed = dlSpeed,
            upSpeed = upSpeed,
            etaSeconds = etaSeconds,
            shortCriticalText = shortText,
        )
    }

    /**
     * Produces a compact status-bar chip label (<= 7 chars) for Android 16 Live Updates.
     */
    fun formatShortChipText(
        progressPercent: Int,
        indeterminate: Boolean,
        dlSpeed: Long,
    ): String {
        if (!indeterminate) return "${progressPercent.coerceIn(0, 100)}%"
        if (dlSpeed <= 0L) return "Meta"
        val mbps = dlSpeed / (1024.0 * 1024.0)
        return if (mbps >= 1.0) {
            String.format("%.1fM", mbps)
        } else {
            val kbps = (dlSpeed / 1024.0).roundToInt().coerceAtLeast(1)
            "${kbps}K"
        }
    }
}
