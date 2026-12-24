package com.orbitdown.android.ui.theme

import android.content.Context
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.runtime.Composable
import com.orbitdown.android.R
import com.orbitdown.android.domain.QbitErrorCode
import com.orbitdown.android.domain.QbitException
import com.orbitdown.android.domain.ThemePreference
import top.yukonga.miuix.kmp.theme.ColorSchemeMode
import top.yukonga.miuix.kmp.theme.MiuixTheme
import top.yukonga.miuix.kmp.theme.ThemeController

@Composable
fun OrbitDownTheme(
    preference: ThemePreference,
    content: @Composable () -> Unit,
) {
    val systemDark = isSystemInDarkTheme()
    val mode = when (preference) {
        ThemePreference.LIGHT -> ColorSchemeMode.Light
        ThemePreference.DARK -> ColorSchemeMode.Dark
        ThemePreference.SYSTEM -> if (systemDark) ColorSchemeMode.Dark else ColorSchemeMode.Light
    }
    MiuixTheme(
        controller = ThemeController(colorSchemeMode = mode),
        content = content,
    )
}

fun formatQbitError(context: Context, e: Throwable): String {
    if (e !is QbitException) {
        return context.getString(R.string.err_network, e.message ?: "Unknown")
    }
    return when (e.code) {
        QbitErrorCode.INVALID_URL -> context.getString(R.string.err_invalid_url)
        QbitErrorCode.AUTH_FAILED -> context.getString(R.string.err_auth_failed)
        QbitErrorCode.CSRF_OR_BANNED -> context.getString(R.string.err_csrf_or_banned)
        QbitErrorCode.SESSION_REJECTED -> context.getString(R.string.err_session_rejected)
        QbitErrorCode.UNSUPPORTED_VERSION -> context.getString(R.string.err_unsupported_version, e.detail)
        QbitErrorCode.TLS_SELF_SIGNED -> context.getString(R.string.err_tls_self_signed)
        QbitErrorCode.TIMEOUT -> context.getString(R.string.err_timeout)
        QbitErrorCode.HTTP_STATUS -> context.getString(R.string.err_http, e.status)
        QbitErrorCode.ADD_FAILED -> context.getString(R.string.err_add_failed)
        QbitErrorCode.NETWORK -> context.getString(R.string.err_network, e.detail)
    }
}
