package com.orbitdown.android.ui.settings

import android.Manifest
import android.content.Intent
import android.net.Uri
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.orbitdown.android.BuildConfig
import com.orbitdown.android.R
import com.orbitdown.android.data.AppUiState
import com.orbitdown.android.data.AppViewModel
import com.orbitdown.android.data.LiveUpdatesController
import com.orbitdown.android.domain.ConnectionValidator
import com.orbitdown.android.domain.LanguagePreference
import com.orbitdown.android.domain.PreferenceFieldSpec
import com.orbitdown.android.domain.PreferenceLocaleBundle
import com.orbitdown.android.domain.PreferencesHelper
import com.orbitdown.android.domain.ThemePreference
import com.orbitdown.android.ui.theme.OrbitDialog
import com.orbitdown.android.ui.theme.OrbitTextField
import com.orbitdown.android.ui.theme.formatQbitError
import com.orbitdown.android.ui.theme.isGlassEffectSupported
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull
import top.yukonga.miuix.kmp.basic.Button
import top.yukonga.miuix.kmp.basic.ButtonDefaults
import top.yukonga.miuix.kmp.basic.Card
import top.yukonga.miuix.kmp.basic.ScrollBehavior
import top.yukonga.miuix.kmp.basic.SmallTitle
import top.yukonga.miuix.kmp.basic.Text
import top.yukonga.miuix.kmp.blur.Backdrop
import top.yukonga.miuix.kmp.preference.ArrowPreference
import top.yukonga.miuix.kmp.preference.SwitchPreference
import top.yukonga.miuix.kmp.theme.MiuixTheme
import java.util.Locale

@Composable
fun SettingsTabContent(
    uiState: AppUiState,
    viewModel: AppViewModel,
    contentPadding: PaddingValues,
    scrollBehavior: ScrollBehavior,
    backdrop: Backdrop?,
    onNotice: (String) -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val lifecycleOwner = LocalLifecycleOwner.current

    var permissionRefreshTick by remember { mutableIntStateOf(0) }
    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) {
                permissionRefreshTick++
                viewModel.refreshLiveUpdateNotification()
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    val notificationPermissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission(),
    ) { granted ->
        permissionRefreshTick++
        if (granted) {
            viewModel.setLiveUpdatesEnabled(true)
        }
    }

    var specs by remember { mutableStateOf<List<PreferenceFieldSpec>>(emptyList()) }
    var localeBundle by remember { mutableStateOf(PreferenceLocaleBundle()) }
    var original by remember { mutableStateOf<Map<String, JsonElement>>(emptyMap()) }
    var draft by remember { mutableStateOf<Map<String, JsonElement>>(emptyMap()) }
    var search by remember { mutableStateOf("") }
    var editingSpec by remember { mutableStateOf<PreferenceFieldSpec?>(null) }
    var saving by remember { mutableStateOf(false) }

    LaunchedEffect(uiState.authenticated, uiState.language) {
        val isZh = when (uiState.language) {
            LanguagePreference.ZH_CN -> true
            LanguagePreference.EN -> false
            LanguagePreference.SYSTEM -> Locale.getDefault().language.startsWith("zh")
        }
        runCatching {
            val rawSpec = context.assets.open("preferences.json").bufferedReader().use { it.readText() }
            val localeFile = if (isZh) "locales/preferences.zh-CN.json" else "locales/preferences.en.json"
            val rawLocale = context.assets.open(localeFile).bufferedReader().use { it.readText() }
            specs = PreferencesHelper.parseSpecs(rawSpec)
            localeBundle = PreferencesHelper.parseLocale(rawLocale)
            val remote = viewModel.loadPreferences()
            original = remote
            draft = remote
        }.onFailure { e ->
            onNotice(formatQbitError(context, e))
        }
    }

    val diff = remember(original, draft, specs) {
        PreferencesHelper.diffPreferences(original, draft, specs)
    }

    val filteredSpecs = remember(specs, search, localeBundle, draft) {
        val q = search.trim().lowercase()
        specs.filter { spec ->
            draft.containsKey(spec.key) && (
                q.isEmpty() ||
                    spec.key.lowercase().contains(q) ||
                    (localeBundle.fields[spec.key] ?: spec.key).lowercase().contains(q)
                )
        }
    }

    val grouped = remember(filteredSpecs) {
        PreferencesHelper.orderedSections.mapNotNull { sec ->
            val items = filteredSpecs.filter { it.section == sec }
            if (items.isEmpty()) null else sec to items
        }
    }

    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .nestedScroll(scrollBehavior.nestedScrollConnection),
        contentPadding = PaddingValues(
            start = 14.dp,
            end = 14.dp,
            top = contentPadding.calculateTopPadding() + 8.dp,
            bottom = contentPadding.calculateBottomPadding() + 112.dp,
        ),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        item {
            OrbitTextField(
                value = search,
                onValueChange = { search = it },
                label = stringResource(R.string.search_preferences),
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
        }

        item {
            SmallTitle(text = stringResource(R.string.settings_appearance))
            Card(modifier = Modifier.fillMaxWidth()) {
                Column {
                    ArrowPreference(
                        title = stringResource(R.string.settings_theme),
                        endActions = {
                            Text(
                                text = when (uiState.theme) {
                                    ThemePreference.SYSTEM -> stringResource(R.string.theme_system)
                                    ThemePreference.LIGHT -> stringResource(R.string.theme_light)
                                    ThemePreference.DARK -> stringResource(R.string.theme_dark)
                                },
                                fontSize = 13.sp,
                                color = MiuixTheme.colorScheme.onSurfaceVariantSummary,
                            )
                        },
                        onClick = {
                            val next = when (uiState.theme) {
                                ThemePreference.SYSTEM -> ThemePreference.LIGHT
                                ThemePreference.LIGHT -> ThemePreference.DARK
                                ThemePreference.DARK -> ThemePreference.SYSTEM
                            }
                            viewModel.setTheme(next)
                        },
                    )
                    ArrowPreference(
                        title = stringResource(R.string.settings_language),
                        endActions = {
                            Text(
                                text = when (uiState.language) {
                                    LanguagePreference.SYSTEM -> stringResource(R.string.lang_system)
                                    LanguagePreference.EN -> stringResource(R.string.lang_en)
                                    LanguagePreference.ZH_CN -> stringResource(R.string.lang_zh)
                                },
                                fontSize = 13.sp,
                                color = MiuixTheme.colorScheme.onSurfaceVariantSummary,
                            )
                        },
                        onClick = {
                            val next = when (uiState.language) {
                                LanguagePreference.SYSTEM -> LanguagePreference.EN
                                LanguagePreference.EN -> LanguagePreference.ZH_CN
                                LanguagePreference.ZH_CN -> LanguagePreference.SYSTEM
                            }
                            viewModel.setLanguage(next)
                        },
                    )
                    val glassSupported = isGlassEffectSupported()
                    SwitchPreference(
                        title = stringResource(R.string.settings_glass_effect),
                        summary = stringResource(
                            if (glassSupported) R.string.settings_glass_effect_summary
                            else R.string.settings_glass_effect_unsupported,
                        ),
                        checked = glassSupported && uiState.glassEnabled,
                        enabled = glassSupported,
                        onCheckedChange = viewModel::setGlassEnabled,
                    )
                }
            }
        }

        item {
            val promotedSupported = LiveUpdatesController.isPromotedPlatformSupported()
            val hasNotifPerm = remember(permissionRefreshTick) {
                LiveUpdatesController.hasNotificationPermission(context)
            }
            val canPromote = remember(permissionRefreshTick) {
                LiveUpdatesController.canPostPromotedNotifications(context)
            }
            SmallTitle(text = stringResource(R.string.settings_notifications))
            Card(modifier = Modifier.fillMaxWidth()) {
                Column {
                    SwitchPreference(
                        title = stringResource(R.string.settings_live_updates),
                        summary = stringResource(
                            if (promotedSupported) R.string.settings_live_updates_summary
                            else R.string.settings_live_updates_legacy_summary,
                        ),
                        checked = uiState.liveUpdatesEnabled,
                        onCheckedChange = { enabled ->
                            if (enabled && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && !hasNotifPerm) {
                                viewModel.setLiveUpdatesEnabled(true)
                                notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                            } else {
                                viewModel.setLiveUpdatesEnabled(enabled)
                            }
                        },
                    )
                    if (uiState.liveUpdatesEnabled) {
                        SwitchPreference(
                            title = stringResource(R.string.settings_live_updates_bg),
                            summary = stringResource(R.string.settings_live_updates_bg_summary),
                            checked = uiState.liveUpdatesBackgroundEnabled,
                            onCheckedChange = viewModel::setLiveUpdatesBackgroundEnabled,
                        )
                    }
                    if (uiState.liveUpdatesEnabled && (promotedSupported || !hasNotifPerm)) {
                        val ready = hasNotifPerm && (!promotedSupported || canPromote)
                        ArrowPreference(
                            title = stringResource(R.string.settings_live_updates_permission),
                            endActions = {
                                Text(
                                    text = stringResource(
                                        if (ready) R.string.settings_live_updates_status_ready
                                        else R.string.settings_live_updates_status_needed,
                                    ),
                                    fontSize = 13.sp,
                                    color = MiuixTheme.colorScheme.onSurfaceVariantSummary,
                                )
                            },
                            onClick = { LiveUpdatesController.openLiveUpdateSettings(context) },
                        )
                    }
                }
            }
        }

        item {
            SmallTitle(text = stringResource(R.string.settings_connection))
            Card(modifier = Modifier.fillMaxWidth()) {
                Column {
                    uiState.profiles.forEach { srv ->
                        val isCurrent = srv.id == uiState.profile.id
                        val title = srv.name.ifBlank { ConnectionValidator.displayHost(srv.url) }
                        val summary = if (isCurrent) {
                            "${srv.username} · qBittorrent ${uiState.capabilities?.version ?: "—"}"
                        } else {
                            "${srv.username} · ${srv.url}"
                        }
                        ArrowPreference(
                            title = title,
                            summary = summary,
                            endActions = {
                                if (isCurrent) {
                                    Text(
                                        text = stringResource(R.string.settings_live_updates_status_ready),
                                        fontSize = 12.sp,
                                        color = MiuixTheme.colorScheme.primary,
                                    )
                                }
                            },
                            onClick = {
                                if (!isCurrent && srv.id.isNotEmpty()) {
                                    scope.launch {
                                        runCatching { viewModel.switchProfile(srv.id) }
                                            .onFailure { onNotice(formatQbitError(context, it)) }
                                    }
                                }
                            },
                        )
                    }
                    ArrowPreference(
                        title = stringResource(R.string.action_manage_servers),
                        onClick = { viewModel.signOut(forgetCredentials = false) },
                    )
                    ArrowPreference(
                        title = stringResource(R.string.action_sign_out),
                        onClick = { viewModel.signOut(forgetCredentials = false) },
                    )
                    ArrowPreference(
                        title = stringResource(R.string.action_forget_credentials),
                        onClick = { viewModel.signOut(forgetCredentials = true) },
                    )
                }
            }
        }

        item {
            val info = uiState.updateInfo
            SmallTitle(text = stringResource(R.string.settings_updates))
            Card(modifier = Modifier.fillMaxWidth()) {
                Column {
                    val summaryText = when {
                        uiState.checkingUpdate -> stringResource(R.string.settings_checking_update)
                        info == null -> stringResource(R.string.settings_version_current, BuildConfig.VERSION_NAME)
                        info.error != null -> stringResource(R.string.settings_update_failed)
                        info.hasUpdate -> stringResource(R.string.settings_update_available, info.latestVersion)
                        else -> stringResource(R.string.settings_up_to_date, info.currentVersion)
                    }
                    ArrowPreference(
                        title = stringResource(R.string.settings_check_update),
                        summary = summaryText,
                        onClick = {
                            if (info?.hasUpdate == true) {
                                runCatching {
                                    context.startActivity(
                                        Intent(Intent.ACTION_VIEW, Uri.parse(info.releaseUrl)),
                                    )
                                }
                            } else {
                                viewModel.checkForUpdates()
                            }
                        },
                    )
                }
            }
        }

        if (diff.isNotEmpty()) {
            item {
                Button(
                    onClick = {
                        if (saving) return@Button
                        saving = true
                        scope.launch {
                            try {
                                viewModel.savePreferences(diff)
                                original = draft
                                onNotice(context.getString(R.string.settings_saved))
                            } catch (e: Exception) {
                                onNotice(formatQbitError(context, e))
                            } finally {
                                saving = false
                            }
                        }
                    },
                    enabled = !saving,
                    colors = ButtonDefaults.buttonColorsPrimary(),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(
                        text = stringResource(R.string.settings_save_changes, diff.size),
                        color = MiuixTheme.colorScheme.onPrimary,
                    )
                }
            }
        }

        items(grouped, key = { it.first }) { (sectionKey, sectionSpecs) ->
            Column {
                SmallTitle(text = localeBundle.sections[sectionKey] ?: sectionKey)
                Card(modifier = Modifier.fillMaxWidth()) {
                    Column {
                        sectionSpecs.forEach { spec ->
                            val label = localeBundle.fields[spec.key] ?: spec.key
                            val value = draft[spec.key]
                            if (spec.type == "boolean") {
                                SwitchPreference(
                                    title = label,
                                    checked = (value as? JsonPrimitive)?.booleanOrNull == true,
                                    onCheckedChange = { checked ->
                                        draft = draft + (spec.key to JsonPrimitive(checked))
                                    },
                                )
                            } else {
                                val display = when {
                                    spec.secret -> stringResource(R.string.settings_secret_configured)
                                    spec.type == "enum" -> {
                                        val raw = (value as? JsonPrimitive)?.contentOrNull ?: ""
                                        localeBundle.options[spec.key]?.get(raw) ?: raw
                                    }
                                    else -> (value as? JsonPrimitive)?.contentOrNull ?: value?.toString() ?: "—"
                                }
                                ArrowPreference(
                                    title = label,
                                    summary = display,
                                    onClick = { if (!spec.readonly) editingSpec = spec },
                                )
                            }
                        }
                    }
                }
            }
        }
    }

    editingSpec?.let { spec ->
        val label = localeBundle.fields[spec.key] ?: spec.key
        var textVal by remember(spec.key) {
            mutableStateOf(
                if (spec.secret) "" else (draft[spec.key] as? JsonPrimitive)?.contentOrNull ?: "",
            )
        }
        OrbitDialog(
            show = true,
            title = label,
            backdrop = backdrop,
            onDismissRequest = { editingSpec = null },
        ) {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                if (spec.type == "enum" && spec.options.isNotEmpty()) {
                    spec.options.forEach { opt ->
                        val keyStr = opt.value.content
                        val optLabel = localeBundle.options[spec.key]?.get(keyStr) ?: keyStr
                        Button(
                            onClick = {
                                draft = draft + (spec.key to opt.value)
                                editingSpec = null
                            },
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text(optLabel, fontWeight = if (draft[spec.key] == opt.value) FontWeight.Bold else FontWeight.Normal)
                        }
                    }
                } else {
                    OrbitTextField(
                        value = textVal,
                        onValueChange = { textVal = it },
                        label = label,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Spacer(Modifier.height(4.dp))
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Button(
                            onClick = { editingSpec = null },
                            modifier = Modifier.weight(1f),
                        ) {
                            Text(stringResource(R.string.action_cancel))
                        }
                        Button(
                            onClick = {
                                val nextElement = if (spec.type == "number") {
                                    val num = textVal.trim().toDoubleOrNull()
                                    if (num != null) {
                                        if (num % 1.0 == 0.0) JsonPrimitive(num.toLong()) else JsonPrimitive(num)
                                    } else {
                                        draft[spec.key] ?: JsonPrimitive(0)
                                    }
                                } else {
                                    JsonPrimitive(textVal)
                                }
                                draft = draft + (spec.key to nextElement)
                                editingSpec = null
                            },
                            colors = ButtonDefaults.buttonColorsPrimary(),
                            modifier = Modifier.weight(1f),
                        ) {
                            Text(stringResource(R.string.action_save), color = MiuixTheme.colorScheme.onPrimary)
                        }
                    }
                }
            }
        }
    }
}
