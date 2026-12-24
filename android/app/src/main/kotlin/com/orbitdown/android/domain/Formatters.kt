package com.orbitdown.android.domain

import java.util.Locale

object Formatters {
    private val units = arrayOf("B", "KiB", "MiB", "GiB", "TiB", "PiB")

    fun bytes(value: Long): String {
        if (value < 0) return "—"
        if (value == 0L) return "0 B"
        var size = value.toDouble()
        var idx = 0
        while (size >= 1024.0 && idx < units.lastIndex) {
            size /= 1024.0
            idx++
        }
        val fmt = when {
            idx == 0 -> "%.0f %s"
            size >= 100.0 -> "%.0f %s"
            size >= 10.0 -> "%.1f %s"
            else -> "%.2f %s"
        }
        return String.format(Locale.US, fmt, size, units[idx])
    }

    fun speed(bytesPerSec: Long): String {
        if (bytesPerSec <= 0L) return "0 B/s"
        return "${bytes(bytesPerSec)}/s"
    }

    fun percent(progress: Double): String {
        val pct = (progress * 100.0).coerceIn(0.0, 100.0)
        return if (pct == 0.0 || pct == 100.0) {
            String.format(Locale.US, "%.0f%%", pct)
        } else {
            String.format(Locale.US, "%.1f%%", pct)
        }
    }

    fun duration(seconds: Long): String {
        if (seconds < 0 || seconds >= 8640000L) return "∞"
        if (seconds < 60) return "${seconds}s"
        val minutes = seconds / 60
        if (minutes < 60) return "${minutes}m ${seconds % 60}s"
        val hours = minutes / 60
        if (hours < 24) return "${hours}h ${minutes % 60}m"
        val days = hours / 24
        return "${days}d ${hours % 24}h"
    }
}
