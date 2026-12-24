package com.orbitdown.android.ui.theme

import android.os.Build
import androidx.compose.foundation.layout.RowScope
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import top.yukonga.miuix.kmp.basic.IconButton
import top.yukonga.miuix.kmp.basic.ScrollBehavior
import top.yukonga.miuix.kmp.basic.TopAppBar
import top.yukonga.miuix.kmp.blur.Backdrop
import top.yukonga.miuix.kmp.blur.LayerBackdrop
import top.yukonga.miuix.kmp.blur.layerBackdrop
import top.yukonga.miuix.kmp.blur.rememberLayerBackdrop
import top.yukonga.miuix.kmp.glass.GlassDialog
import top.yukonga.miuix.kmp.glass.GlassIconButton
import top.yukonga.miuix.kmp.glass.GlassTopAppBar
import top.yukonga.miuix.kmp.theme.MiuixTheme
import top.yukonga.miuix.kmp.window.WindowDialog

/**
 * Miuix glass blur relies on Android 13+ (API 33) RuntimeShader/RenderEffect.
 * Guarding at runtime preserves minSdk 26 compatibility with graceful fallback.
 */
fun isGlassEffectSupported(): Boolean = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU

@Composable
fun rememberOrbitBackdrop(enabled: Boolean): LayerBackdrop? {
    if (!enabled || !isGlassEffectSupported()) return null
    return rememberLayerBackdrop(backgroundColor = MiuixTheme.colorScheme.background)
}

/**
 * Attaches a backdrop capture layer only when glass rendering is enabled,
 * avoiding offscreen layer recording overhead when turned off.
 */
fun Modifier.orbitBackdrop(backdrop: LayerBackdrop?): Modifier {
    return if (backdrop != null) this.layerBackdrop(backdrop) else this
}

@Composable
fun OrbitTopBar(
    title: String,
    backdrop: Backdrop?,
    scrollBehavior: ScrollBehavior? = null,
    actions: @Composable RowScope.() -> Unit = {},
) {
    if (backdrop != null) {
        GlassTopAppBar(
            title = title,
            backdrop = backdrop,
            progressiveBlur = true,
            scrollBehavior = scrollBehavior,
            actions = actions,
        )
    } else {
        TopAppBar(
            title = title,
            scrollBehavior = scrollBehavior,
            actions = actions,
        )
    }
}

@Composable
fun OrbitTopBarActionButton(
    onClick: () -> Unit,
    backdrop: Backdrop?,
    modifier: Modifier = Modifier,
    content: @Composable () -> Unit,
) {
    if (backdrop != null) {
        GlassIconButton(
            onClick = onClick,
            backdrop = backdrop,
            modifier = modifier,
            content = content,
        )
    } else {
        IconButton(
            onClick = onClick,
            modifier = modifier,
            content = content,
        )
    }
}

@Composable
fun OrbitDialog(
    show: Boolean,
    title: String,
    backdrop: Backdrop?,
    onDismissRequest: () -> Unit,
    content: @Composable () -> Unit,
) {
    if (backdrop != null) {
        GlassDialog(
            show = show,
            onDismissRequest = onDismissRequest,
            backdrop = backdrop,
            title = title,
            content = content,
        )
    } else {
        WindowDialog(
            show = show,
            title = title,
            onDismissRequest = onDismissRequest,
            content = content,
        )
    }
}
