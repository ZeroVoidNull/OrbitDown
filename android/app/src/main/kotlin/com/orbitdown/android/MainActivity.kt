package com.orbitdown.android

import android.os.Bundle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.appcompat.app.AppCompatActivity
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.lifecycle.viewmodel.compose.viewModel
import com.orbitdown.android.data.AppViewModel
import com.orbitdown.android.ui.login.LoginScreen
import com.orbitdown.android.ui.tasks.MainShellScreen
import com.orbitdown.android.ui.theme.OrbitDownTheme
import top.yukonga.miuix.kmp.basic.CircularProgressIndicator

class MainActivity : AppCompatActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            val vm: AppViewModel = viewModel()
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
}
