package com.orbitdown.android.ui.login

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.orbitdown.android.R
import com.orbitdown.android.data.AppUiState
import com.orbitdown.android.data.AppViewModel
import com.orbitdown.android.domain.ConnectionProfile
import com.orbitdown.android.domain.ConnectionValidator
import com.orbitdown.android.ui.theme.OrbitTextField
import com.orbitdown.android.ui.theme.OrbitTopBar
import com.orbitdown.android.ui.theme.formatQbitError
import com.orbitdown.android.ui.theme.orbitBackdrop
import com.orbitdown.android.ui.theme.rememberOrbitBackdrop
import kotlinx.coroutines.launch
import top.yukonga.miuix.kmp.basic.Button
import top.yukonga.miuix.kmp.basic.ButtonDefaults
import top.yukonga.miuix.kmp.basic.Card
import top.yukonga.miuix.kmp.basic.MiuixScrollBehavior
import top.yukonga.miuix.kmp.basic.Scaffold
import top.yukonga.miuix.kmp.basic.Text
import top.yukonga.miuix.kmp.preference.SwitchPreference
import top.yukonga.miuix.kmp.theme.MiuixTheme

@Composable
fun LoginScreen(
    uiState: AppUiState,
    viewModel: AppViewModel,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    var editingProfile by remember(uiState.profile.id) { mutableStateOf(uiState.profile) }
    var name by remember(editingProfile.id) { mutableStateOf(editingProfile.name) }
    var url by remember(editingProfile.id) { mutableStateOf(editingProfile.url) }
    var username by remember(editingProfile.id) { mutableStateOf(editingProfile.username) }
    var password by remember { mutableStateOf("") }
    var bypassProxy by remember(editingProfile.id) { mutableStateOf(editingProfile.bypassProxy) }
    var allowInvalidCerts by remember(editingProfile.id) {
        mutableStateOf(editingProfile.allowInvalidCerts)
    }
    var busyMode by remember { mutableStateOf<String?>(null) }
    var errorText by remember(uiState.lastAuthError) {
        mutableStateOf(uiState.lastAuthError?.let { formatQbitError(context, it) } ?: "")
    }
    var testedVersion by remember { mutableStateOf("") }

    val retainSaved = ConnectionValidator.canRetainPassword(editingProfile, url, username)
    val activeBackdrop = rememberOrbitBackdrop(enabled = uiState.glassEnabled)
    val scrollBehavior = MiuixScrollBehavior()

    fun selectProfile(target: ConnectionProfile) {
        editingProfile = target
        name = target.name
        url = target.url
        username = target.username
        password = ""
        bypassProxy = target.bypassProxy
        allowInvalidCerts = target.allowInvalidCerts
        errorText = ""
        testedVersion = ""
    }

    fun validate(): String? {
        if (!ConnectionValidator.isValidUrl(url)) return context.getString(R.string.err_invalid_url)
        if (username.trim().isEmpty()) return context.getString(R.string.err_username_required)
        if (password.isEmpty() && !retainSaved) return context.getString(R.string.err_password_required)
        return null
    }

    Scaffold(
        topBar = {
            OrbitTopBar(
                title = stringResource(R.string.login_title),
                backdrop = activeBackdrop,
                scrollBehavior = scrollBehavior,
            )
        },
    ) { padding ->
        Box(
            modifier = Modifier
                .fillMaxSize()
                .orbitBackdrop(activeBackdrop),
        ) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .nestedScroll(scrollBehavior.nestedScrollConnection)
                    .verticalScroll(rememberScrollState())
                    .padding(
                        start = 16.dp,
                        end = 16.dp,
                        top = padding.calculateTopPadding() + 12.dp,
                        bottom = padding.calculateBottomPadding() + 24.dp,
                    ),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Text(
                    text = stringResource(R.string.login_subtitle),
                    fontSize = 13.sp,
                    color = MiuixTheme.colorScheme.onSurfaceVariantSummary,
                    modifier = Modifier.padding(horizontal = 4.dp),
                )

                if (uiState.profiles.isNotEmpty()) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        uiState.profiles.forEach { srv ->
                            val selected = editingProfile.id == srv.id
                            Button(onClick = { selectProfile(srv) }) {
                                Text(
                                    text = srv.name.ifBlank { ConnectionValidator.displayHost(srv.url) },
                                    fontSize = 12.sp,
                                    fontWeight = if (selected) FontWeight.Bold else FontWeight.Normal,
                                    color = if (selected) MiuixTheme.colorScheme.primary else MiuixTheme.colorScheme.onSurface,
                                )
                            }
                        }
                        Button(onClick = { selectProfile(ConnectionProfile()) }) {
                            Text(stringResource(R.string.action_manage_servers), fontSize = 12.sp)
                        }
                    }
                }

                Card(modifier = Modifier.fillMaxWidth()) {
                    Column(
                        modifier = Modifier.padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        OrbitTextField(
                            value = name,
                            onValueChange = { name = it },
                            label = stringResource(R.string.login_server_name),
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth(),
                        )
                        OrbitTextField(
                            value = url,
                            onValueChange = {
                                url = it
                                errorText = ""
                                testedVersion = ""
                            },
                            label = stringResource(R.string.login_server_url),
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth(),
                        )
                        OrbitTextField(
                            value = username,
                            onValueChange = {
                                username = it
                                errorText = ""
                                testedVersion = ""
                            },
                            label = stringResource(R.string.login_username),
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth(),
                        )
                        OrbitTextField(
                            value = password,
                            onValueChange = {
                                password = it
                                errorText = ""
                                testedVersion = ""
                            },
                            label = if (retainSaved) {
                                stringResource(R.string.login_password_retained)
                            } else {
                                stringResource(R.string.login_password)
                            },
                            isPassword = true,
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                }

                Card(modifier = Modifier.fillMaxWidth()) {
                    Column {
                        SwitchPreference(
                            title = stringResource(R.string.login_bypass_proxy),
                            checked = bypassProxy,
                            onCheckedChange = { bypassProxy = it },
                        )
                        SwitchPreference(
                            title = stringResource(R.string.login_self_signed),
                            checked = allowInvalidCerts,
                            onCheckedChange = { allowInvalidCerts = it },
                        )
                    }
                }

                if (errorText.isNotEmpty()) {
                    Text(
                        text = errorText,
                        fontSize = 13.sp,
                        color = Color(0xFFDC2626),
                        modifier = Modifier.padding(horizontal = 4.dp),
                    )
                }

                if (testedVersion.isNotEmpty()) {
                    Text(
                        text = stringResource(R.string.login_test_ok, testedVersion),
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Medium,
                        color = Color(0xFF16A34A),
                        modifier = Modifier.padding(horizontal = 4.dp),
                    )
                }

                Spacer(Modifier.height(4.dp))

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Button(
                        onClick = {
                            val err = validate()
                            if (err != null) {
                                errorText = err
                                return@Button
                            }
                            busyMode = "test"
                            errorText = ""
                            testedVersion = ""
                            scope.launch {
                                try {
                                    val caps = viewModel.testConnection(
                                        url, username, password, bypassProxy, allowInvalidCerts,
                                    )
                                    testedVersion = caps.version
                                } catch (e: Exception) {
                                    errorText = formatQbitError(context, e)
                                } finally {
                                    busyMode = null
                                }
                            }
                        },
                        enabled = busyMode == null,
                        modifier = Modifier.weight(1f),
                    ) {
                        Text(
                            if (busyMode == "test") stringResource(R.string.login_testing)
                            else stringResource(R.string.login_test),
                        )
                    }

                    Button(
                        onClick = {
                            val err = validate()
                            if (err != null) {
                                errorText = err
                                return@Button
                            }
                            busyMode = "connect"
                            errorText = ""
                            testedVersion = ""
                            scope.launch {
                                try {
                                    viewModel.login(
                                        url = url,
                                        username = username,
                                        password = password,
                                        bypassProxy = bypassProxy,
                                        allowInvalidCerts = allowInvalidCerts,
                                        id = editingProfile.id,
                                        name = name,
                                    )
                                    password = ""
                                } catch (e: Exception) {
                                    errorText = formatQbitError(context, e)
                                } finally {
                                    busyMode = null
                                }
                            }
                        },
                        enabled = busyMode == null,
                        colors = ButtonDefaults.buttonColorsPrimary(),
                        modifier = Modifier.weight(1f),
                    ) {
                        Text(
                            text = if (busyMode == "connect") stringResource(R.string.login_connecting)
                            else stringResource(R.string.login_connect),
                            color = MiuixTheme.colorScheme.onPrimary,
                        )
                    }
                }
            }
        }
    }
}
