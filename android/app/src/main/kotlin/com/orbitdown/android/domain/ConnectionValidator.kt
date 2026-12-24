package com.orbitdown.android.domain

import java.net.URI

object ConnectionValidator {
    private val schemeRegex = Regex("^[a-zA-Z][a-zA-Z0-9+.-]*://")
    private val versionRegex = Regex("^v?(\\d+)\\.(\\d+)", RegexOption.IGNORE_CASE)

    fun normalizeUrl(raw: String): String {
        val trimmed = raw.trim()
        if (trimmed.isEmpty()) return ""
        val withScheme = if (schemeRegex.containsMatchIn(trimmed)) trimmed else "http://$trimmed"
        return withScheme.replace(Regex("/+$"), "")
    }

    fun isValidUrl(raw: String): Boolean {
        val normalized = normalizeUrl(raw)
        if (normalized.isEmpty()) return false
        return try {
            val uri = URI(normalized)
            (uri.scheme == "http" || uri.scheme == "https") &&
                !uri.host.isNullOrBlank() &&
                uri.userInfo.isNullOrEmpty() &&
                uri.query.isNullOrEmpty() &&
                uri.fragment.isNullOrEmpty()
        } catch (_: Exception) {
            false
        }
    }

    fun canRetainPassword(saved: ConnectionProfile?, rawUrl: String, username: String): Boolean {
        if (saved == null || !saved.configured || !saved.passwordSaved) return false
        return normalizeUrl(saved.url) == normalizeUrl(rawUrl) &&
            saved.username.trim() == username.trim()
    }

    fun detectCapabilities(versionRaw: String, webapiVersionRaw: String = ""): QbitCapabilities? {
        val ver = versionRaw.trim()
        val match = versionRegex.find(ver) ?: return null
        val major = match.groupValues[1].toIntOrNull() ?: return null
        return when {
            major >= 5 -> QbitCapabilities(ver, webapiVersionRaw.trim(), 5)
            major == 4 -> QbitCapabilities(ver, webapiVersionRaw.trim(), 4)
            else -> null
        }
    }

    fun displayHost(url: String): String {
        return try {
            val uri = URI(normalizeUrl(url))
            val portPart = if (uri.port > 0) ":${uri.port}" else ""
            val pathPart = if (!uri.path.isNullOrEmpty() && uri.path != "/") uri.path else ""
            "${uri.host}$portPart$pathPart"
        } catch (_: Exception) {
            url
        }
    }
}
