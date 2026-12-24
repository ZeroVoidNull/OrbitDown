package com.orbitdown.android.domain

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull

@Serializable
data class PreferenceOptionSpec(
    val value: JsonPrimitive,
)

@Serializable
data class PreferenceFieldSpec(
    val key: String,
    val section: String,
    val type: String,
    val options: List<PreferenceOptionSpec> = emptyList(),
    val scale: Double? = null,
    val unit: String? = null,
    val min: Double? = null,
    val max: Double? = null,
    val secret: Boolean = false,
    val readonly: Boolean = false,
    val danger: Boolean = false,
)

@Serializable
data class PreferenceLocaleBundle(
    val sections: Map<String, String> = emptyMap(),
    val fields: Map<String, String> = emptyMap(),
    val hints: Map<String, String> = emptyMap(),
    val options: Map<String, Map<String, String>> = emptyMap(),
    val units: Map<String, String> = emptyMap(),
)

object PreferencesHelper {
    private val json = Json { ignoreUnknownKeys = true }

    val orderedSections = listOf(
        "behavior",
        "downloads",
        "connection",
        "speed",
        "bittorrent",
        "rss",
        "webui",
        "advanced",
        "other",
    )

    fun parseSpecs(raw: String): List<PreferenceFieldSpec> =
        json.decodeFromString(raw)

    fun parseLocale(raw: String): PreferenceLocaleBundle =
        json.decodeFromString(raw)

    fun diffPreferences(
        original: Map<String, JsonElement>,
        draft: Map<String, JsonElement>,
        specs: List<PreferenceFieldSpec>,
    ): Map<String, JsonElement> {
        val secretKeys = specs.filter { it.secret }.map { it.key }.toSet()
        val readonlyKeys = specs.filter { it.readonly }.map { it.key }.toSet()
        val patch = LinkedHashMap<String, JsonElement>()
        for ((key, value) in draft) {
            if (key in readonlyKeys) continue
            if (key in secretKeys && (value as? JsonPrimitive)?.contentOrNull.isNullOrEmpty()) {
                continue
            }
            if (original[key] != value) {
                patch[key] = value
            }
        }
        return patch
    }
}
