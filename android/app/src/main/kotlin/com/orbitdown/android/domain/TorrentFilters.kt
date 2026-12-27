package com.orbitdown.android.domain

import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.longOrNull

object TorrentFilters {
    fun statusKeyOf(state: String): StatusKey = when {
        state == "error" || state == "missingFiles" || state == "unknown" -> StatusKey.ERROR
        state.startsWith("paused") || state.startsWith("stopped") -> StatusKey.PAUSED
        state in setOf("uploading", "stalledUP", "queuedUP", "forcedUP") -> StatusKey.SEEDING
        else -> StatusKey.DOWNLOADING
    }

    fun mergeMainData(current: Map<String, Torrent>, dto: MainDataDto): Map<String, Torrent> {
        val next = if (dto.fullUpdate) LinkedHashMap<String, Torrent>() else LinkedHashMap(current)
        for ((hash, patch) in dto.torrents) {
            val base = next[hash] ?: Torrent(hash = hash)
            next[hash] = base.copy(
                name = patch.str("name") ?: base.name,
                state = patch.str("state") ?: base.state,
                progress = patch.dbl("progress") ?: base.progress,
                size = patch.lng("size") ?: base.size,
                dlspeed = patch.lng("dlspeed") ?: base.dlspeed,
                upspeed = patch.lng("upspeed") ?: base.upspeed,
                downloaded = patch.lng("downloaded") ?: base.downloaded,
                uploaded = patch.lng("uploaded") ?: base.uploaded,
                ratio = patch.dbl("ratio") ?: base.ratio,
                eta = patch.lng("eta") ?: base.eta,
                category = patch.str("category") ?: base.category,
                tags = patch.str("tags") ?: base.tags,
                numSeeds = patch.int("num_seeds") ?: base.numSeeds,
                numLeechs = patch.int("num_leechs") ?: base.numLeechs,
                savePath = patch.str("save_path") ?: base.savePath,
                addedOn = patch.lng("added_on") ?: base.addedOn,
            )
        }
        for (removed in dto.torrentsRemoved) {
            next.remove(removed)
        }
        return next
    }

    fun mergeTransfer(current: TransferState, patch: JsonObject?, fullUpdate: Boolean): TransferState {
        if (patch == null) return if (fullUpdate) TransferState() else current
        val base = if (fullUpdate) TransferState() else current
        return base.copy(
            dlInfoSpeed = patch.lng("dl_info_speed") ?: base.dlInfoSpeed,
            upInfoSpeed = patch.lng("up_info_speed") ?: base.upInfoSpeed,
            freeSpaceOnDisk = patch.lng("free_space_on_disk") ?: base.freeSpaceOnDisk,
            dhtNodes = patch.int("dht_nodes") ?: base.dhtNodes,
            connectionStatus = patch.str("connection_status") ?: base.connectionStatus,
            useAltSpeedLimits = patch.bool("use_alt_speed_limits") ?: base.useAltSpeedLimits,
        )
    }

    fun filterAndSort(
        items: Collection<Torrent>,
        query: String,
        status: StatusKey,
        category: String,
        sort: TorrentSort,
        tag: String = "",
    ): List<Torrent> {
        val q = query.trim().lowercase()
        val filtered = items.filter { t ->
            val matchQuery = q.isEmpty() || t.name.lowercase().contains(q)
            val matchStatus = when (status) {
                StatusKey.ALL -> true
                StatusKey.COMPLETED -> t.progress >= 1.0
                else -> statusKeyOf(t.state) == status
            }
            val matchCategory = when (category) {
                "" -> true
                "__none" -> t.category.isEmpty()
                else -> t.category == category
            }
            val matchTag = if (tag.isEmpty()) {
                true
            } else {
                t.tags.split(",").map { it.trim() }.contains(tag)
            }
            matchQuery && matchStatus && matchCategory && matchTag
        }
        return when (sort) {
            TorrentSort.NAME -> filtered.sortedBy { it.name.lowercase() }
            TorrentSort.SIZE -> filtered.sortedByDescending { it.size }
            TorrentSort.PROGRESS -> filtered.sortedByDescending { it.progress }
            TorrentSort.SPEED -> filtered.sortedByDescending { it.dlspeed }
            TorrentSort.ADDED -> filtered.sortedByDescending { it.addedOn }
        }
    }

    private fun JsonObject.str(key: String): String? = (this[key] as? JsonPrimitive)?.contentOrNull
    private fun JsonObject.lng(key: String): Long? = (this[key] as? JsonPrimitive)?.longOrNull
    private fun JsonObject.int(key: String): Int? = (this[key] as? JsonPrimitive)?.intOrNull
    private fun JsonObject.dbl(key: String): Double? = (this[key] as? JsonPrimitive)?.doubleOrNull
    private fun JsonObject.bool(key: String): Boolean? = (this[key] as? JsonPrimitive)?.booleanOrNull
}
