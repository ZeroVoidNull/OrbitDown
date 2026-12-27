package com.orbitdown.android.ui.add

import android.provider.OpenableColumns
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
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
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.orbitdown.android.R
import com.orbitdown.android.data.AppUiState
import com.orbitdown.android.data.AppViewModel
import com.orbitdown.android.ui.theme.OrbitDialog
import com.orbitdown.android.ui.theme.OrbitTextField
import com.orbitdown.android.ui.theme.formatQbitError
import kotlinx.coroutines.launch
import top.yukonga.miuix.kmp.basic.Button
import top.yukonga.miuix.kmp.basic.ButtonDefaults
import top.yukonga.miuix.kmp.basic.Text
import top.yukonga.miuix.kmp.blur.Backdrop
import top.yukonga.miuix.kmp.preference.SwitchPreference
import top.yukonga.miuix.kmp.theme.MiuixTheme

@Composable
fun AddTorrentDialog(
    show: Boolean,
    uiState: AppUiState,
    viewModel: AppViewModel,
    backdrop: Backdrop?,
    onDismiss: () -> Unit,
    onAdded: () -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var urls by remember { mutableStateOf("") }
    var pickedFiles by remember { mutableStateOf<List<Pair<String, ByteArray>>>(emptyList()) }
    var category by remember { mutableStateOf("") }
    var savePath by remember { mutableStateOf("") }
    var tags by remember { mutableStateOf("") }
    var paused by remember { mutableStateOf(false) }
    var sequential by remember { mutableStateOf(false) }
    var firstLast by remember { mutableStateOf(false) }
    var submitting by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }

    // Prefill from incoming magnet: or .torrent OS Intent
    LaunchedEffect(show, uiState.pendingIntake) {
        val intake = uiState.pendingIntake
        if (show && intake != null) {
            if (intake.urls.isNotBlank()) {
                urls = listOfNotNull(urls.takeIf { it.isNotBlank() }, intake.urls).joinToString("\n")
            }
            if (intake.files.isNotEmpty()) {
                pickedFiles = pickedFiles + intake.files
            }
            error = ""
            viewModel.clearPendingIntake()
        }
    }

    val filePicker = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenMultipleDocuments(),
    ) { uris ->
        if (uris.isNullOrEmpty()) return@rememberLauncherForActivityResult
        val loaded = uris.mapNotNull { uri ->
            val name = context.contentResolver.query(uri, null, null, null, null)?.use { cursor ->
                val col = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                if (cursor.moveToFirst() && col >= 0) cursor.getString(col) else null
            } ?: "upload.torrent"
            val bytes = context.contentResolver.openInputStream(uri)?.use { it.readBytes() }
            if (bytes != null) name to bytes else null
        }
        pickedFiles = loaded
        error = ""
    }

    OrbitDialog(
        show = show,
        title = stringResource(R.string.add_title),
        backdrop = backdrop,
        onDismissRequest = { if (!submitting) onDismiss() },
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(max = 520.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Column(
                modifier = Modifier
                    .weight(1f, fill = false)
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                OrbitTextField(
                    value = urls,
                    onValueChange = {
                        urls = it
                        error = ""
                    },
                    label = stringResource(R.string.add_links_hint),
                    singleLine = false,
                    maxLines = 4,
                    modifier = Modifier.fillMaxWidth(),
                )

                Button(
                    onClick = { filePicker.launch(arrayOf("application/x-bittorrent", "*/*")) },
                    enabled = !submitting,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(
                        if (pickedFiles.isEmpty()) stringResource(R.string.add_pick_files)
                        else stringResource(R.string.add_files_selected, pickedFiles.size),
                    )
                }

                if (uiState.categories.isNotEmpty()) {
                    Text(
                        text = stringResource(R.string.category_label),
                        fontSize = 12.sp,
                        color = MiuixTheme.colorScheme.onSurfaceVariantSummary,
                    )
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Button(onClick = { category = "" }) {
                            Text(
                                text = stringResource(R.string.uncategorized),
                                fontSize = 12.sp,
                                fontWeight = if (category.isEmpty()) FontWeight.Bold else FontWeight.Normal,
                                color = if (category.isEmpty()) MiuixTheme.colorScheme.primary else MiuixTheme.colorScheme.onSurface,
                            )
                        }
                        uiState.categories.forEach { cat ->
                            val selected = category == cat
                            Button(onClick = { category = cat }) {
                                Text(
                                    text = cat,
                                    fontSize = 12.sp,
                                    fontWeight = if (selected) FontWeight.Bold else FontWeight.Normal,
                                    color = if (selected) MiuixTheme.colorScheme.primary else MiuixTheme.colorScheme.onSurface,
                                )
                            }
                        }
                    }
                }

                OrbitTextField(
                    value = savePath,
                    onValueChange = { savePath = it },
                    label = stringResource(R.string.add_save_path),
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )

                OrbitTextField(
                    value = tags,
                    onValueChange = { tags = it },
                    label = stringResource(R.string.add_tags),
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )

                SwitchPreference(
                    title = stringResource(R.string.add_paused),
                    checked = paused,
                    onCheckedChange = { paused = it },
                )
                SwitchPreference(
                    title = stringResource(R.string.add_sequential),
                    checked = sequential,
                    onCheckedChange = { sequential = it },
                )
                SwitchPreference(
                    title = stringResource(R.string.add_first_last),
                    checked = firstLast,
                    onCheckedChange = { firstLast = it },
                )
            }

            if (error.isNotEmpty()) {
                Text(text = error, fontSize = 12.5.sp, color = Color(0xFFDC2626))
            }

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(top = 4.dp),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Button(
                    onClick = onDismiss,
                    enabled = !submitting,
                    modifier = Modifier.weight(1f),
                ) {
                    Text(stringResource(R.string.action_cancel))
                }
                Button(
                    onClick = {
                        if (urls.isBlank() && pickedFiles.isEmpty()) return@Button
                        submitting = true
                        error = ""
                        scope.launch {
                            try {
                                viewModel.addTorrents(
                                    urls = urls,
                                    files = pickedFiles,
                                    paused = paused,
                                    category = category,
                                    savePath = savePath,
                                    tags = tags,
                                    sequential = sequential,
                                    firstLast = firstLast,
                                )
                                urls = ""
                                pickedFiles = emptyList()
                                savePath = ""
                                tags = ""
                                onAdded()
                            } catch (e: Exception) {
                                error = formatQbitError(context, e)
                            } finally {
                                submitting = false
                            }
                        }
                    },
                    enabled = !submitting && (urls.isNotBlank() || pickedFiles.isNotEmpty()),
                    colors = ButtonDefaults.buttonColorsPrimary(),
                    modifier = Modifier.weight(1f),
                ) {
                    Text(
                        text = stringResource(R.string.action_add),
                        color = MiuixTheme.colorScheme.onPrimary,
                    )
                }
            }
        }
    }
}
