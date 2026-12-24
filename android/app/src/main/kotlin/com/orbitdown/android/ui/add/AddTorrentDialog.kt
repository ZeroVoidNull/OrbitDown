package com.orbitdown.android.ui.add

import android.provider.OpenableColumns
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.orbitdown.android.R
import com.orbitdown.android.data.AppViewModel
import com.orbitdown.android.ui.theme.OrbitDialog
import com.orbitdown.android.ui.theme.formatQbitError
import kotlinx.coroutines.launch
import top.yukonga.miuix.kmp.basic.Button
import top.yukonga.miuix.kmp.basic.ButtonDefaults
import top.yukonga.miuix.kmp.basic.Text
import top.yukonga.miuix.kmp.basic.TextField
import top.yukonga.miuix.kmp.blur.Backdrop
import top.yukonga.miuix.kmp.preference.SwitchPreference
import top.yukonga.miuix.kmp.theme.MiuixTheme

@Composable
fun AddTorrentDialog(
    show: Boolean,
    viewModel: AppViewModel,
    backdrop: Backdrop?,
    onDismiss: () -> Unit,
    onAdded: () -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var urls by remember { mutableStateOf("") }
    var pickedFiles by remember { mutableStateOf<List<Pair<String, ByteArray>>>(emptyList()) }
    var paused by remember { mutableStateOf(false) }
    var submitting by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }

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
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            TextField(
                value = urls,
                onValueChange = {
                    urls = it
                    error = ""
                },
                label = stringResource(R.string.add_links_hint),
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

            SwitchPreference(
                title = stringResource(R.string.add_paused),
                checked = paused,
                onCheckedChange = { paused = it },
            )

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
                                    category = "",
                                )
                                urls = ""
                                pickedFiles = emptyList()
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
