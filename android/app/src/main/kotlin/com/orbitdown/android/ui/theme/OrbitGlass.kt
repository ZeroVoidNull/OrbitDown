package com.orbitdown.android.ui.theme

import android.os.Build
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.text.input.OutputTransformation
import androidx.compose.foundation.text.input.TextFieldLineLimits
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.foundation.text.input.setTextAndPlaceCursorAtEnd
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.unit.dp
import com.orbitdown.android.domain.SpeedPoint
import kotlinx.coroutines.flow.collectLatest
import top.yukonga.miuix.kmp.basic.IconButton
import top.yukonga.miuix.kmp.basic.ScrollBehavior
import top.yukonga.miuix.kmp.basic.TextField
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

/**
 * Wrapper around Miuix's state-based TextField(TextFieldState) that bridges String
 * state cleanly with zero Compose deprecation warnings.
 */
@Composable
fun OrbitTextField(
    value: String,
    onValueChange: (String) -> Unit,
    label: String,
    modifier: Modifier = Modifier,
    singleLine: Boolean = true,
    maxLines: Int = if (singleLine) 1 else 4,
    isPassword: Boolean = false,
) {
    val state = rememberTextFieldState(initialText = value)
    LaunchedEffect(value) {
        if (state.text.toString() != value) {
            state.setTextAndPlaceCursorAtEnd(value)
        }
    }
    LaunchedEffect(state) {
        snapshotFlow { state.text.toString() }.collectLatest { current ->
            if (current != value) {
                onValueChange(current)
            }
        }
    }
    val passwordMask = if (isPassword) {
        OutputTransformation {
            for (i in 0 until length) {
                replace(i, i + 1, "•")
            }
        }
    } else {
        null
    }
    TextField(
        state = state,
        label = label,
        modifier = modifier,
        lineLimits = if (singleLine) {
            TextFieldLineLimits.SingleLine
        } else {
            TextFieldLineLimits.MultiLine(minHeightInLines = 1, maxHeightInLines = maxLines)
        },
        outputTransformation = passwordMask,
    )
}

/**
 * Compact dual-line transfer speed sparkline (download cobalt + upload green).
 */
@Composable
fun AndroidSpeedSparkline(
    samples: List<SpeedPoint>,
    modifier: Modifier = Modifier,
) {
    val baselineColor = MiuixTheme.colorScheme.onSurfaceVariantSummary.copy(alpha = 0.2f)
    val dlColor = MiuixTheme.colorScheme.primary
    val upColor = Color(0xFF16A34A)
    Canvas(modifier = modifier) {
        val points = if (samples.size >= 2) {
            samples
        } else {
            listOf(SpeedPoint(), samples.firstOrNull() ?: SpeedPoint())
        }
        val peak = maxOf(1024L, points.maxOf { maxOf(it.dl, it.up) }).toFloat()
        val pad = 4.dp.toPx()
        val usableH = (size.height - pad * 2f).coerceAtLeast(1f)
        val stepX = size.width / (points.size - 1).coerceAtLeast(1)

        drawLine(
            color = baselineColor,
            start = Offset(0f, size.height - pad),
            end = Offset(size.width, size.height - pad),
            strokeWidth = 1.dp.toPx(),
        )

        fun buildLine(selector: (SpeedPoint) -> Long): Path {
            val path = Path()
            points.forEachIndexed { i, p ->
                val x = i * stepX
                val ratio = (selector(p).toFloat() / peak).coerceIn(0f, 1f)
                val y = size.height - pad - ratio * usableH
                if (i == 0) path.moveTo(x, y) else path.lineTo(x, y)
            }
            return path
        }

        val stroke = Stroke(width = 1.75.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
        drawPath(path = buildLine { it.up }, color = upColor.copy(alpha = 0.85f), style = stroke)
        drawPath(path = buildLine { it.dl }, color = dlColor, style = stroke)
    }
}
