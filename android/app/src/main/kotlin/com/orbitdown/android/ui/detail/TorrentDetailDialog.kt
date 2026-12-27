package com.orbitdown.android.ui.detail

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.net.Uri
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.orbitdown.android.R
import com.orbitdown.android.data.AppUiState
import com.orbitdown.android.data.AppViewModel
import com.orbitdown.android.domain.Formatters
import com.orbitdown.android.domain.StatusKey
import com.orbitdown.android.domain.Torrent
import com.orbitdown.android.domain.TorrentFileDto
import com.orbitdown.android.domain.TorrentFilters
import com.orbitdown.android.domain.TrackerDto
import com.orbitdown.android.ui.theme.OrbitDialog
import com.orbitdown.android.ui.theme.OrbitTextField
import com.orbitdown.android.ui.theme.formatQbitError
import kotlinx.coroutines.launch
import top.yukonga.miuix.kmp.basic.Button
import top.yukonga.miuix.kmp.basic.ButtonDefaults
import top.yukonga.miuix.kmp.basic.Card
import top.yukonga.miuix.kmp.basic.HorizontalDivider
import top.yukonga.miuix.kmp.basic.TabRow
import top.yukonga.miuix.kmp.basic.Text
import top.yukonga.miuix.kmp.blur.Backdrop
import top.yukonga.miuix.kmp.preference.SwitchPreference
import top.yukonga.miuix.kmp.theme.MiuixTheme

private enum class DetailEditMode {
    NONE,
    CATEGORY,
    TAGS,
    LOCATION,
    LIMITS,
    DELETE,
}

@Composable
fun TorrentDetailDialog(
    torrent: Torrent?,
    uiState: AppUiState,
    viewModel: AppViewModel,
    backdrop: Backdrop?,
    onDismiss: () -> Unit,
    onNotice: (String) -> Unit,
) {
    if (torrent == null) return
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var tab by remember(torrent.hash) { mutableIntStateOf(0) }
    var files by remember(torrent.hash) { mutableStateOf<List<TorrentFileDto>>(emptyList()) }
    var trackers by remember(torrent.hash) { mutableStateOf<List<TrackerDto>>(emptyList()) }
    var editMode by remember(torrent.hash) { mutableStateOf(DetailEditMode.NONE) }
    var deleteFiles by remember(torrent.hash) { mutableStateOf(false) }
    var categoryDraft by remember(torrent.hash) { mutableStateOf(torrent.category) }
    var tagsDraft by remember(torrent.hash) { mutableStateOf("") }
    var locationDraft by remember(torrent.hash) { mutableStateOf(torrent.savePath) }
    var dlLimitDraft by remember(torrent.hash) { mutableStateOf("0") }
    var upLimitDraft by remember(torrent.hash) { mutableStateOf("0") }

    LaunchedEffect(torrent.hash) {
        runCatching { viewModel.loadFiles(torrent.hash) }.onSuccess { files = it }
        runCatching { viewModel.loadTrackers(torrent.hash) }.onSuccess { trackers = it }
    }

    val isPaused = TorrentFilters.statusKeyOf(torrent.state) == StatusKey.PAUSED

    fun copyMagnet() {
        val xt = if (torrent.hash.length == 64) {
            "urn:btmh:1220${torrent.hash}"
        } else {
            "urn:btih:${torrent.hash}"
        }
        val magnet = "magnet:?xt=$xt&dn=${Uri.encode(torrent.name)}"
        val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
        cm?.setPrimaryClip(ClipData.newPlainText("Magnet", magnet))
        onNotice(context.getString(R.string.action_magnet_copied))
    }

    OrbitDialog(
        show = true,
        title = torrent.name,
        backdrop = backdrop,
        onDismissRequest = onDismiss,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(max = 540.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            TabRow(
                tabs = listOf(
                    stringResource(R.string.detail_overview),
                    stringResource(R.string.detail_files),
                    stringResource(R.string.detail_trackers),
                ),
                selectedTabIndex = tab,
                onTabSelected = { tab = it },
            )

            Column(
                modifier = Modifier
                    .weight(1f, fill = false)
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                when (tab) {
                    0 -> {
                        DetailRow(stringResource(R.string.detail_size), Formatters.bytes(torrent.size))
                        DetailRow(stringResource(R.string.summary_down), Formatters.speed(torrent.dlspeed))
                        DetailRow(stringResource(R.string.summary_up), Formatters.speed(torrent.upspeed))
                        DetailRow(stringResource(R.string.detail_ratio), String.format("%.2f", torrent.ratio))
                        DetailRow(
                            stringResource(R.string.detail_eta),
                            if (torrent.progress >= 1.0) "—" else Formatters.duration(torrent.eta),
                        )
                        DetailRow(stringResource(R.string.category_label), torrent.category.ifEmpty { "—" })
                        DetailRow(stringResource(R.string.tag_label), torrent.tags.ifEmpty { "—" })
                        DetailRow(stringResource(R.string.detail_save_path), torrent.savePath.ifEmpty { "—" })

                        // Secondary quick actions strip
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .horizontalScroll(rememberScrollState())
                                .padding(top = 4.dp),
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Button(onClick = ::copyMagnet) {
                                Text(stringResource(R.string.action_copy_magnet), fontSize = 12.sp)
                            }
                            Button(
                                onClick = {
                                    scope.launch {
                                        runCatching { viewModel.setForceStart(listOf(torrent.hash), true) }
                                            .onSuccess { onNotice(context.getString(R.string.action_force_start)) }
                                            .onFailure { onNotice(formatQbitError(context, it)) }
                                    }
                                },
                            ) {
                                Text(stringResource(R.string.action_force_start), fontSize = 12.sp)
                            }
                            Button(
                                onClick = {
                                    scope.launch {
                                        runCatching { viewModel.reannounce(listOf(torrent.hash)) }
                                            .onSuccess { onNotice(context.getString(R.string.action_reannounce)) }
                                            .onFailure { onNotice(formatQbitError(context, it)) }
                                    }
                                },
                            ) {
                                Text(stringResource(R.string.action_reannounce), fontSize = 12.sp)
                            }
                            Button(onClick = { editMode = DetailEditMode.CATEGORY }) {
                                Text(stringResource(R.string.action_set_category), fontSize = 12.sp)
                            }
                            Button(onClick = { editMode = DetailEditMode.TAGS }) {
                                Text(stringResource(R.string.action_edit_tags), fontSize = 12.sp)
                            }
                            Button(onClick = { editMode = DetailEditMode.LOCATION }) {
                                Text(stringResource(R.string.action_set_location), fontSize = 12.sp)
                            }
                            Button(onClick = { editMode = DetailEditMode.LIMITS }) {
                                Text(stringResource(R.string.action_speed_limit), fontSize = 12.sp)
                            }
                        }
                    }

                    1 -> {
                        if (files.isEmpty()) {
                            Text(
                                text = stringResource(R.string.detail_no_files),
                                fontSize = 13.sp,
                                color = MiuixTheme.colorScheme.onSurfaceVariantSummary,
                            )
                        } else {
                            Card(modifier = Modifier.fillMaxWidth()) {
                                Column {
                                    files.forEachIndexed { i, file ->
                                        if (i > 0) HorizontalDivider()
                                        Row(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .clickable {
                                                    val nextPrio = when (file.priority) {
                                                        0 -> 1
                                                        1 -> 6
                                                        6 -> 7
                                                        else -> 0
                                                    }
                                                    scope.launch {
                                                        try {
                                                            viewModel.setFilePriority(
                                                                torrent.hash,
                                                                file.index,
                                                                nextPrio,
                                                            )
                                                            files = files.map {
                                                                if (it.index == file.index) it.copy(priority = nextPrio)
                                                                else it
                                                            }
                                                        } catch (e: Exception) {
                                                            onNotice(formatQbitError(context, e))
                                                        }
                                                    }
                                                }
                                                .padding(horizontal = 12.dp, vertical = 10.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                                        ) {
                                            Column(modifier = Modifier.weight(1f)) {
                                                Text(
                                                    text = file.name,
                                                    maxLines = 1,
                                                    overflow = TextOverflow.Ellipsis,
                                                    fontSize = 13.sp,
                                                )
                                                Text(
                                                    text = "${Formatters.bytes(file.size)} · ${Formatters.percent(file.progress)}",
                                                    fontSize = 11.5.sp,
                                                    color = MiuixTheme.colorScheme.onSurfaceVariantSummary,
                                                )
                                            }
                                            Text(
                                                text = when (file.priority) {
                                                    0 -> stringResource(R.string.prio_skip)
                                                    6 -> stringResource(R.string.prio_high)
                                                    7 -> stringResource(R.string.prio_max)
                                                    else -> stringResource(R.string.prio_normal)
                                                },
                                                fontSize = 12.sp,
                                                fontWeight = FontWeight.Medium,
                                                color = MiuixTheme.colorScheme.primary,
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }

                    else -> {
                        if (trackers.isEmpty()) {
                            Text(
                                text = stringResource(R.string.detail_no_trackers),
                                fontSize = 13.sp,
                                color = MiuixTheme.colorScheme.onSurfaceVariantSummary,
                            )
                        } else {
                            Card(modifier = Modifier.fillMaxWidth()) {
                                Column {
                                    trackers.forEachIndexed { i, tr ->
                                        if (i > 0) HorizontalDivider()
                                        Column(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .padding(horizontal = 12.dp, vertical = 9.dp),
                                        ) {
                                            Text(
                                                text = tr.url,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                                fontSize = 12.5.sp,
                                            )
                                            Text(
                                                text = when (tr.status) {
                                                    2 -> stringResource(
                                                        R.string.detail_tracker_working,
                                                        maxOf(0, tr.numPeers),
                                                    )
                                                    4 -> stringResource(R.string.detail_tracker_error)
                                                    else -> stringResource(R.string.detail_tracker_waiting)
                                                },
                                                fontSize = 11.5.sp,
                                                color = when (tr.status) {
                                                    2 -> Color(0xFF16A34A)
                                                    4 -> Color(0xFFDC2626)
                                                    else -> MiuixTheme.colorScheme.onSurfaceVariantSummary
                                                },
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }

            when (editMode) {
                DetailEditMode.CATEGORY -> {
                    OrbitTextField(
                        value = categoryDraft,
                        onValueChange = { categoryDraft = it },
                        label = stringResource(R.string.category_label),
                        modifier = Modifier.fillMaxWidth(),
                    )
                    if (uiState.categories.isNotEmpty()) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            uiState.categories.forEach { cat ->
                                Button(onClick = { categoryDraft = cat }) {
                                    Text(cat, fontSize = 11.5.sp)
                                }
                            }
                        }
                    }
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(onClick = { editMode = DetailEditMode.NONE }, modifier = Modifier.weight(1f)) {
                            Text(stringResource(R.string.action_cancel))
                        }
                        Button(
                            onClick = {
                                scope.launch {
                                    runCatching { viewModel.setCategory(listOf(torrent.hash), categoryDraft.trim()) }
                                        .onSuccess {
                                            editMode = DetailEditMode.NONE
                                            onNotice(context.getString(R.string.action_done))
                                        }
                                        .onFailure { onNotice(formatQbitError(context, it)) }
                                }
                            },
                            colors = ButtonDefaults.buttonColorsPrimary(),
                            modifier = Modifier.weight(1f),
                        ) {
                            Text(stringResource(R.string.action_save), color = MiuixTheme.colorScheme.onPrimary)
                        }
                    }
                }

                DetailEditMode.TAGS -> {
                    OrbitTextField(
                        value = tagsDraft,
                        onValueChange = { tagsDraft = it },
                        label = stringResource(R.string.action_tags_hint),
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        Button(onClick = { editMode = DetailEditMode.NONE }) {
                            Text(stringResource(R.string.action_cancel), fontSize = 12.sp)
                        }
                        Button(
                            onClick = {
                                scope.launch {
                                    runCatching { viewModel.addTags(listOf(torrent.hash), tagsDraft.trim()) }
                                        .onSuccess {
                                            tagsDraft = ""
                                            editMode = DetailEditMode.NONE
                                            onNotice(context.getString(R.string.action_done))
                                        }
                                        .onFailure { onNotice(formatQbitError(context, it)) }
                                }
                            },
                            colors = ButtonDefaults.buttonColorsPrimary(),
                            modifier = Modifier.weight(1f),
                        ) {
                            Text(stringResource(R.string.action_add_tags), fontSize = 12.sp, color = MiuixTheme.colorScheme.onPrimary)
                        }
                        Button(
                            onClick = {
                                scope.launch {
                                    runCatching { viewModel.removeTags(listOf(torrent.hash), tagsDraft.trim()) }
                                        .onSuccess {
                                            tagsDraft = ""
                                            editMode = DetailEditMode.NONE
                                            onNotice(context.getString(R.string.action_done))
                                        }
                                        .onFailure { onNotice(formatQbitError(context, it)) }
                                }
                            },
                            modifier = Modifier.weight(1f),
                        ) {
                            Text(stringResource(R.string.action_remove_tags), fontSize = 12.sp)
                        }
                    }
                }

                DetailEditMode.LOCATION -> {
                    OrbitTextField(
                        value = locationDraft,
                        onValueChange = { locationDraft = it },
                        label = stringResource(R.string.detail_save_path),
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(onClick = { editMode = DetailEditMode.NONE }, modifier = Modifier.weight(1f)) {
                            Text(stringResource(R.string.action_cancel))
                        }
                        Button(
                            onClick = {
                                scope.launch {
                                    runCatching { viewModel.setLocation(listOf(torrent.hash), locationDraft.trim()) }
                                        .onSuccess {
                                            editMode = DetailEditMode.NONE
                                            onNotice(context.getString(R.string.action_done))
                                        }
                                        .onFailure { onNotice(formatQbitError(context, it)) }
                                }
                            },
                            colors = ButtonDefaults.buttonColorsPrimary(),
                            modifier = Modifier.weight(1f),
                        ) {
                            Text(stringResource(R.string.action_save), color = MiuixTheme.colorScheme.onPrimary)
                        }
                    }
                }

                DetailEditMode.LIMITS -> {
                    OrbitTextField(
                        value = dlLimitDraft,
                        onValueChange = { dlLimitDraft = it },
                        label = stringResource(R.string.action_dl_limit_kib),
                        modifier = Modifier.fillMaxWidth(),
                    )
                    OrbitTextField(
                        value = upLimitDraft,
                        onValueChange = { upLimitDraft = it },
                        label = stringResource(R.string.action_up_limit_kib),
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(onClick = { editMode = DetailEditMode.NONE }, modifier = Modifier.weight(1f)) {
                            Text(stringResource(R.string.action_cancel))
                        }
                        Button(
                            onClick = {
                                val dlBytes = (dlLimitDraft.trim().toLongOrNull() ?: 0L).coerceAtLeast(0L) * 1024L
                                val upBytes = (upLimitDraft.trim().toLongOrNull() ?: 0L).coerceAtLeast(0L) * 1024L
                                scope.launch {
                                    runCatching {
                                        viewModel.setDownloadLimit(listOf(torrent.hash), dlBytes)
                                        viewModel.setUploadLimit(listOf(torrent.hash), upBytes)
                                    }
                                        .onSuccess {
                                            editMode = DetailEditMode.NONE
                                            onNotice(context.getString(R.string.action_done))
                                        }
                                        .onFailure { onNotice(formatQbitError(context, it)) }
                                }
                            },
                            colors = ButtonDefaults.buttonColorsPrimary(),
                            modifier = Modifier.weight(1f),
                        ) {
                            Text(stringResource(R.string.action_save), color = MiuixTheme.colorScheme.onPrimary)
                        }
                    }
                }

                DetailEditMode.DELETE -> {
                    SwitchPreference(
                        title = stringResource(R.string.action_delete_files),
                        checked = deleteFiles,
                        onCheckedChange = { deleteFiles = it },
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Button(
                            onClick = { editMode = DetailEditMode.NONE },
                            modifier = Modifier.weight(1f),
                        ) {
                            Text(stringResource(R.string.action_cancel))
                        }
                        Button(
                            onClick = {
                                scope.launch {
                                    try {
                                        viewModel.deleteTorrents(listOf(torrent.hash), deleteFiles)
                                        onDismiss()
                                    } catch (e: Exception) {
                                        onNotice(formatQbitError(context, e))
                                    }
                                }
                            },
                            modifier = Modifier.weight(1f),
                        ) {
                            Text(stringResource(R.string.action_delete), color = Color(0xFFDC2626))
                        }
                    }
                }

                DetailEditMode.NONE -> {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Button(
                            onClick = {
                                scope.launch {
                                    try {
                                        if (isPaused) viewModel.startTorrents(listOf(torrent.hash))
                                        else viewModel.stopTorrents(listOf(torrent.hash))
                                        onDismiss()
                                    } catch (e: Exception) {
                                        onNotice(formatQbitError(context, e))
                                    }
                                }
                            },
                            colors = ButtonDefaults.buttonColorsPrimary(),
                            modifier = Modifier.weight(1f),
                        ) {
                            Text(
                                text = if (isPaused) stringResource(R.string.action_resume)
                                else stringResource(R.string.action_pause),
                                color = MiuixTheme.colorScheme.onPrimary,
                            )
                        }
                        Button(
                            onClick = {
                                scope.launch {
                                    try {
                                        viewModel.recheck(listOf(torrent.hash))
                                        onNotice(context.getString(R.string.action_recheck))
                                    } catch (e: Exception) {
                                        onNotice(formatQbitError(context, e))
                                    }
                                }
                            },
                        ) {
                            Text(stringResource(R.string.action_recheck))
                        }
                        Button(onClick = { editMode = DetailEditMode.DELETE }) {
                            Text(stringResource(R.string.action_delete), color = Color(0xFFDC2626))
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun DetailRow(label: String, value: String) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Text(
            text = label,
            fontSize = 13.sp,
            color = MiuixTheme.colorScheme.onSurfaceVariantSummary,
        )
        Text(
            text = value,
            fontSize = 13.sp,
            fontWeight = FontWeight.Medium,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}
