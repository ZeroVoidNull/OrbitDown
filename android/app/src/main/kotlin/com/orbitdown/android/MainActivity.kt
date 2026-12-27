package com.orbitdown.android

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.provider.OpenableColumns
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.appcompat.app.AppCompatActivity
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import com.orbitdown.android.data.AppViewModel
import com.orbitdown.android.ui.login.LoginScreen
import com.orbitdown.android.ui.tasks.MainShellScreen
import com.orbitdown.android.ui.theme.OrbitDownTheme
import top.yukonga.miuix.kmp.basic.CircularProgressIndicator

class MainActivity : AppCompatActivity() {
    private val vm: AppViewModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        handleIncomingIntent(intent)
        setContent {
            val uiState by vm.state.collectAsState()

            OrbitDownTheme(preference = uiState.theme) {
                when {
                    uiState.booting -> {
                        Box(
                            modifier = Modifier.fillMaxSize(),
                            contentAlignment = Alignment.Center,
                        ) {
                            CircularProgressIndicator()
                        }
                    }

                    uiState.authenticated -> {
                        MainShellScreen(uiState = uiState, viewModel = vm)
                    }

                    else -> {
                        LoginScreen(uiState = uiState, viewModel = vm)
                    }
                }
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleIncomingIntent(intent)
    }

    private fun handleIncomingIntent(intent: Intent?) {
        if (intent == null) return
        when (intent.action) {
            Intent.ACTION_VIEW -> {
                val uri: Uri = intent.data ?: return
                if (uri.scheme.equals("magnet", ignoreCase = true)) {
                    vm.submitIncomingIntake(urls = uri.toString())
                } else {
                    readTorrentUri(uri)?.let { pair ->
                        vm.submitIncomingIntake(files = listOf(pair))
                    }
                }
            }
            Intent.ACTION_SEND -> {
                val text = intent.getStringExtra(Intent.EXTRA_TEXT)?.trim().orEmpty()
                if (text.startsWith("magnet:", ignoreCase = true) || text.startsWith("http://", ignoreCase = true) || text.startsWith("https://", ignoreCase = true)) {
                    vm.submitIncomingIntake(urls = text)
                }
            }
        }
    }

    private fun readTorrentUri(uri: Uri): Pair<String, ByteArray>? {
        return runCatching {
            val name = contentResolver.query(uri, null, null, null, null)?.use { cursor ->
                val col = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                if (cursor.moveToFirst() && col >= 0) cursor.getString(col) else null
            } ?: "incoming.torrent"
            val bytes = contentResolver.openInputStream(uri)?.use { it.readBytes() } ?: return null
            name to bytes
        }.getOrNull()
    }
}
