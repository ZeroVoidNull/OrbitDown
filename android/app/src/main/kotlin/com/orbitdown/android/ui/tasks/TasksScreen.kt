package com.orbitdown.android.ui.tasks

import android.Manifest
import android.os.Build
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.List
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.MoreVert
import androidx.compose.material.icons.rounded.Pause
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.Tune
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.orbitdown.android.R
import com.orbitdown.android.data.AppUiState
import com.orbitdown.android.data.AppViewModel
import com.orbitdown.android.data.LiveUpdatesController
import com.orbitdown.android.domain.ConnectionValidator
import com.orbitdown.android.domain.Formatters
import com.orbitdown.android.domain.StatusKey
import com.orbitdown.android.domain.Torrent
import com.orbitdown.android.domain.TorrentFilters
import com.orbitdown.android.domain.TorrentSort
import com.orbitdown.android.ui.add.AddTorrentDialog
import com.orbitdown.android.ui.detail.TorrentDetailDialog
import com.orbitdown.android.ui.settings.SettingsTabContent
import com.orbitdown.android.ui.theme.AndroidSpeedSparkline
import com.orbitdown.android.ui.theme.OrbitDialog
import com.orbitdown.android.ui.theme.OrbitTextField
import com.orbitdown.android.ui.theme.OrbitTopBar
import com.orbitdown.android.ui.theme.OrbitTopBarActionButton
import com.orbitdown.android.ui.theme.formatQbitError
import com.orbitdown.android.ui.theme.orbitBackdrop
import com.orbitdown.android.ui.theme.rememberOrbitBackdrop
import kotlinx.coroutines.launch
import top.yukonga.miuix.kmp.basic.Button
import top.yukonga.miuix.kmp.basic.Card
import top.yukonga.miuix.kmp.basic.FloatingActionButton
import top.yukonga.miuix.kmp.basic.FloatingNavigationBar
import top.yukonga.miuix.kmp.basic.FloatingNavigationBarItem
import top.yukonga.miuix.kmp.basic.Icon
import top.yukonga.miuix.kmp.basic.LinearProgressIndicator
import top.yukonga.miuix.kmp.basic.MiuixScrollBehavior
import top.yukonga.miuix.kmp.basic.PullToRefresh
import top.yukonga.miuix.kmp.basic.Scaffold
import top.yukonga.miuix.kmp.basic.ScrollBehavior
import top.yukonga.miuix.kmp.basic.SmallTitle
import top.yukonga.miuix.kmp.basic.Text
import top.yukonga.miuix.kmp.glass.GlassFloatingActionButton
import top.yukonga.miuix.kmp.glass.GlassNavigationBar
import top.yukonga.miuix.kmp.glass.GlassNavigationItem
import top.yukonga.miuix.kmp.theme.MiuixTheme

@Composable
fun MainShellScreen(
    uiState: AppUiState,
    viewModel: AppViewModel,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    var activeTab by remember { mutableIntStateOf(0) }
    var showAdd by remember { mutableStateOf(false) }
    var showFilter by remember { mutableStateOf(false) }
    var showMore by remember { mutableStateOf(false) }
    var detailTorrentHash by remember { mutableStateOf<String?>(null) }
    var selecting by remember { mutableStateOf(false) }
    var selectedHashes by remember { mutableStateOf<Set<String>>(emptySet()) }

    val activeBackdrop = rememberOrbitBackdrop(enabled = uiState.glassEnabled)
    val tasksScrollBehavior = MiuixScrollBehavior()
    val settingsScrollBehavior = MiuixScrollBehavior()
    val activeScrollBehavior = if (activeTab == 0) tasksScrollBehavior else settingsScrollBehavior

    var notificationPrompted by rememberSaveable { mutableStateOf(false) }
    val notificationPermissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission(),
    ) { granted ->
        if (granted) {
            viewModel.refreshLiveUpdateNotification()
        }
    }
    LaunchedEffect(uiState.pendingIntake) {
        if (uiState.pendingIntake != null) {
            activeTab = 0
            showAdd = true
        }
    }

    LaunchedEffect(uiState.liveUpdatesEnabled) {
        if (
            uiState.liveUpdatesEnabled &&
            !notificationPrompted &&
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            !LiveUpdatesController.hasNotificationPermission(context)
        ) {
            notificationPrompted = true
            notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
        }
    }

    fun toast(msg: String) {
        Toast.makeText(context, msg, Toast.LENGTH_SHORT).show()
    }

    Scaffold(
        topBar = {
            OrbitTopBar(
                title = if (selecting) {
                    stringResource(R.string.selected_count, selectedHashes.size)
                } else if (activeTab == 0) {
                    stringResource(R.string.nav_transfers)
                } else {
                    stringResource(R.string.nav_settings)
                },
                backdrop = activeBackdrop,
                scrollBehavior = activeScrollBehavior,
                actions = {
                    if (activeTab == 0) {
                        if (selecting) {
                            OrbitTopBarActionButton(
                                onClick = {
                                    scope.launch {
                                        runCatching { viewModel.startTorrents(selectedHashes.toList()) }
                                            .onFailure { toast(formatQbitError(context, it)) }
                                        selecting = false
                                        selectedHashes = emptySet()
                                    }
                                },
                                backdrop = activeBackdrop,
                            ) {
                                Icon(Icons.Rounded.PlayArrow, contentDescription = stringResource(R.string.action_resume))
                            }
                            OrbitTopBarActionButton(
                                onClick = {
                                    scope.launch {
                                        runCatching { viewModel.stopTorrents(selectedHashes.toList()) }
                                            .onFailure { toast(formatQbitError(context, it)) }
                                        selecting = false
                                        selectedHashes = emptySet()
                                    }
                                },
                                backdrop = activeBackdrop,
                            ) {
                                Icon(Icons.Rounded.Pause, contentDescription = stringResource(R.string.action_pause))
                            }
                            OrbitTopBarActionButton(
                                onClick = {
                                    scope.launch {
                                        runCatching {
                                            viewModel.deleteTorrents(selectedHashes.toList(), deleteFiles = false)
                                        }.onFailure { toast(formatQbitError(context, it)) }
                                        selecting = false
                                        selectedHashes = emptySet()
                                    }
                                },
                                backdrop = activeBackdrop,
                            ) {
                                Icon(
                                    Icons.Rounded.Delete,
                                    contentDescription = stringResource(R.string.action_delete),
                                    tint = Color(0xFFDC2626),
                                )
                            }
                        } else {
                            OrbitTopBarActionButton(
                                onClick = { showFilter = true },
                                backdrop = activeBackdrop,
                            ) {
                                Icon(Icons.Rounded.Tune, contentDescription = stringResource(R.string.action_filter))
                            }
                            OrbitTopBarActionButton(
                                onClick = { showMore = true },
                                backdrop = activeBackdrop,
                            ) {
                                Icon(Icons.Rounded.MoreVert, contentDescription = stringResource(R.string.action_more))
                            }
                        }
                    }
                },
            )
        },
        // User-requested floating pill navigation bar (glass or crisp Miuix)
        bottomBar = {
            val transfersLabel = stringResource(R.string.nav_transfers)
            val settingsLabel = stringResource(R.string.nav_settings)
            if (activeBackdrop != null) {
                GlassNavigationBar(
                    items = listOf(
                        GlassNavigationItem(
                            icon = Icons.AutoMirrored.Rounded.List,
                            label = transfersLabel,
                        ),
                        GlassNavigationItem(
                            icon = Icons.Rounded.Settings,
                            label = settingsLabel,
                        ),
                    ),
                    selectedIndex = activeTab,
                    onSelect = { idx ->
                        activeTab = idx
                        if (idx == 1) {
                            selecting = false
                            selectedHashes = emptySet()
                        }
                    },
                    backdrop = activeBackdrop,
                )
            } else {
                FloatingNavigationBar {
                    FloatingNavigationBarItem(
                        selected = activeTab == 0,
                        onClick = { activeTab = 0 },
                        icon = Icons.AutoMirrored.Rounded.List,
                        label = transfersLabel,
                    )
                    FloatingNavigationBarItem(
                        selected = activeTab == 1,
                        onClick = {
                            activeTab = 1
                            selecting = false
                            selectedHashes = emptySet()
                        },
                        icon = Icons.Rounded.Settings,
                        label = settingsLabel,
                    )
                }
            }
        },
        // User-requested floating action button (glass or crisp Miuix)
        floatingActionButton = {
            if (activeTab == 0 && !selecting) {
                if (activeBackdrop != null) {
                    GlassFloatingActionButton(
                        onClick = { showAdd = true },
                        backdrop = activeBackdrop,
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Add,
                            contentDescription = stringResource(R.string.action_add),
                            tint = MiuixTheme.colorScheme.onPrimary,
                        )
                    }
                } else {
                    FloatingActionButton(onClick = { showAdd = true }) {
                        Icon(
                            imageVector = Icons.Rounded.Add,
                            contentDescription = stringResource(R.string.action_add),
                            tint = MiuixTheme.colorScheme.onPrimary,
                        )
                    }
                }
            }
        },
    ) { contentPadding ->
        Box(
            modifier = Modifier
                .fillMaxSize()
                .orbitBackdrop(activeBackdrop),
        ) {
            if (activeTab == 0) {
                TasksListBody(
                    uiState = uiState,
                    viewModel = viewModel,
                    contentPadding = contentPadding,
                    scrollBehavior = tasksScrollBehavior,
                    selecting = selecting,
                    selectedHashes = selectedHashes,
                    onSelectToggle = { hash ->
                        val next = if (hash in selectedHashes) selectedHashes - hash else selectedHashes + hash
                        selectedHashes = next
                        if (next.isEmpty()) selecting = false
                    },
                    onEnterSelect = { hash ->
                        selecting = true
                        selectedHashes = setOf(hash)
                    },
                    onOpenDetail = { detailTorrentHash = it.hash },
                    onNotice = ::toast,
                )
            } else {
                SettingsTabContent(
                    uiState = uiState,
                    viewModel = viewModel,
                    contentPadding = contentPadding,
                    scrollBehavior = settingsScrollBehavior,
                    backdrop = activeBackdrop,
                    onNotice = ::toast,
                )
            }
        }

        AddTorrentDialog(
            show = showAdd,
            uiState = uiState,
            viewModel = viewModel,
            backdrop = activeBackdrop,
            onDismiss = { showAdd = false },
            onAdded = {
                showAdd = false
                toast(context.getString(R.string.add_success))
            },
        )

        TorrentDetailDialog(
            torrent = detailTorrentHash?.let { uiState.torrents[it] },
            uiState = uiState,
            viewModel = viewModel,
            backdrop = activeBackdrop,
            onDismiss = { detailTorrentHash = null },
            onNotice = ::toast,
        )

        // Sort & filter dialog
        OrbitDialog(
            show = showFilter,
            title = stringResource(R.string.action_filter),
            backdrop = activeBackdrop,
            onDismissRequest = { showFilter = false },
        ) {
            Column(
                modifier = Modifier.verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text(
                    text = stringResource(R.string.sort_label),
                    fontSize = 12.5.sp,
                    color = MiuixTheme.colorScheme.onSurfaceVariantSummary,
                )
                val sorts = listOf(
                    TorrentSort.ADDED to R.string.sort_added,
                    TorrentSort.NAME to R.string.sort_name,
                    TorrentSort.SIZE to R.string.sort_size,
                    TorrentSort.PROGRESS to R.string.sort_progress,
                    TorrentSort.SPEED to R.string.sort_speed,
                )
                sorts.forEach { (sortKey, resId) ->
                    Button(
                        onClick = { viewModel.setSort(sortKey) },
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Text(
                            text = stringResource(resId),
                            fontWeight = if (uiState.sort == sortKey) FontWeight.Bold else FontWeight.Normal,
                        )
                    }
                }
                if (uiState.categories.isNotEmpty()) {
                    Spacer(Modifier.height(4.dp))
                    Text(
                        text = stringResource(R.string.category_label),
                        fontSize = 12.5.sp,
                        color = MiuixTheme.colorScheme.onSurfaceVariantSummary,
                    )
                    Button(
                        onClick = { viewModel.setCategoryFilter("") },
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Text(
                            stringResource(R.string.status_all),
                            fontWeight = if (uiState.categoryFilter.isEmpty()) FontWeight.Bold else FontWeight.Normal,
                        )
                    }
                    uiState.categories.forEach { cat ->
                        Button(
                            onClick = { viewModel.setCategoryFilter(cat) },
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text(
                                cat,
                                fontWeight = if (uiState.categoryFilter == cat) FontWeight.Bold else FontWeight.Normal,
                            )
                        }
                    }
                }
                if (uiState.tags.isNotEmpty()) {
                    Spacer(Modifier.height(4.dp))
                    Text(
                        text = stringResource(R.string.tag_label),
                        fontSize = 12.5.sp,
                        color = MiuixTheme.colorScheme.onSurfaceVariantSummary,
                    )
                    Button(
                        onClick = { viewModel.setTagFilter("") },
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Text(
                            stringResource(R.string.status_all),
                            fontWeight = if (uiState.tagFilter.isEmpty()) FontWeight.Bold else FontWeight.Normal,
                        )
                    }
                    uiState.tags.forEach { tag ->
                        Button(
                            onClick = { viewModel.setTagFilter(tag) },
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text(
                                tag,
                                fontWeight = if (uiState.tagFilter == tag) FontWeight.Bold else FontWeight.Normal,
                            )
                        }
                    }
                }
            }
        }

        // Global actions dialog (correctly passes emptyList() -> hashes=all)
        OrbitDialog(
            show = showMore,
            title = stringResource(R.string.action_more),
            backdrop = activeBackdrop,
            onDismissRequest = { showMore = false },
        ) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Button(
                    onClick = {
                        showMore = false
                        scope.launch {
                            runCatching { viewModel.startTorrents(emptyList()) }
                                .onFailure { toast(formatQbitError(context, it)) }
                        }
                    },
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(stringResource(R.string.action_resume_all))
                }
                Button(
                    onClick = {
                        showMore = false
                        scope.launch {
                            runCatching { viewModel.stopTorrents(emptyList()) }
                                .onFailure { toast(formatQbitError(context, it)) }
                        }
                    },
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(stringResource(R.string.action_pause_all))
                }
                Button(
                    onClick = {
                        showMore = false
                        viewModel.signOut(forgetCredentials = false)
                    },
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(stringResource(R.string.action_sign_out), color = Color(0xFFDC2626))
                }
            }
        }
    }
}

@Composable
private fun TasksListBody(
    uiState: AppUiState,
    viewModel: AppViewModel,
    contentPadding: PaddingValues,
    scrollBehavior: ScrollBehavior,
    selecting: Boolean,
    selectedHashes: Set<String>,
    onSelectToggle: (String) -> Unit,
    onEnterSelect: (String) -> Unit,
    onOpenDetail: (Torrent) -> Unit,
    onNotice: (String) -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    val filtered = remember(
        uiState.torrents,
        uiState.searchQuery,
        uiState.statusFilter,
        uiState.categoryFilter,
        uiState.tagFilter,
        uiState.sort,
    ) {
        TorrentFilters.filterAndSort(
            items = uiState.torrents.values,
            query = uiState.searchQuery,
            status = uiState.statusFilter,
            category = uiState.categoryFilter,
            sort = uiState.sort,
            tag = uiState.tagFilter,
        )
    }

    var showSparkline by remember { mutableStateOf(false) }

    PullToRefresh(
        isRefreshing = uiState.refreshing,
        onRefresh = viewModel::refreshManually,
        contentPadding = contentPadding,
        topAppBarScrollBehavior = scrollBehavior,
        modifier = Modifier.fillMaxSize(),
    ) {
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .nestedScroll(scrollBehavior.nestedScrollConnection),
            contentPadding = PaddingValues(
                start = 14.dp,
                end = 14.dp,
                top = contentPadding.calculateTopPadding() + 6.dp,
                bottom = contentPadding.calculateBottomPadding() + 112.dp,
            ),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            // Live speed, free space & collapsible sparkline summary card
            item {
                Card(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(18.dp))
                        .clickable { showSparkline = !showSparkline },
                ) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 14.dp, vertical = 12.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                val hostLabel = uiState.profile.name.ifBlank {
                                    ConnectionValidator.displayHost(uiState.profile.url)
                                }
                                Text(
                                    text = "$hostLabel · ${uiState.capabilities?.version ?: "—"}",
                                    fontSize = 11.5.sp,
                                    color = if (uiState.syncDegraded) Color(0xFFDC2626) else MiuixTheme.colorScheme.onSurfaceVariantSummary,
                                )
                                Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                                    Text(
                                        text = "↓ ${Formatters.speed(uiState.transfer.dlInfoSpeed)}",
                                        fontSize = 13.5.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        color = MiuixTheme.colorScheme.primary,
                                    )
                                    Text(
                                        text = "↑ ${Formatters.speed(uiState.transfer.upInfoSpeed)}",
                                        fontSize = 13.5.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        color = Color(0xFF16A34A),
                                    )
                                    Text(
                                        text = Formatters.bytes(uiState.transfer.freeSpaceOnDisk),
                                        fontSize = 12.5.sp,
                                        color = MiuixTheme.colorScheme.onSurfaceVariantSummary,
                                    )
                                }
                            }

                            Button(
                                onClick = {
                                    scope.launch {
                                        runCatching { viewModel.toggleAltSpeed() }
                                            .onFailure { onNotice(formatQbitError(context, it)) }
                                    }
                                },
                            ) {
                                Text(
                                    text = stringResource(R.string.summary_alt_speed),
                                    fontSize = 11.5.sp,
                                    color = if (uiState.transfer.useAltSpeedLimits) Color(0xFFD97706) else MiuixTheme.colorScheme.onSurface,
                                )
                            }
                        }

                        if (showSparkline) {
                            AndroidSpeedSparkline(
                                samples = uiState.speedHistory,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(44.dp),
                            )
                        }
                    }
                }
            }

            // Search box
            item {
                OrbitTextField(
                    value = uiState.searchQuery,
                    onValueChange = viewModel::setSearch,
                    label = stringResource(R.string.search_torrents),
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
            }

        // Status chips
        item {
            val statuses = listOf(
                StatusKey.ALL to R.string.status_all,
                StatusKey.DOWNLOADING to R.string.status_downloading,
                StatusKey.SEEDING to R.string.status_seeding,
                StatusKey.PAUSED to R.string.status_paused,
                StatusKey.COMPLETED to R.string.status_completed,
                StatusKey.ERROR to R.string.status_error,
            )
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                statuses.forEach { (key, resId) ->
                    val selected = uiState.statusFilter == key
                    Button(
                        onClick = { viewModel.setStatusFilter(key) },
                    ) {
                        Text(
                            text = stringResource(resId),
                            fontSize = 12.5.sp,
                            fontWeight = if (selected) FontWeight.Bold else FontWeight.Normal,
                            color = if (selected) MiuixTheme.colorScheme.primary else MiuixTheme.colorScheme.onSurface,
                        )
                    }
                }
            }
        }

        if (filtered.isEmpty()) {
            item {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(vertical = 72.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = stringResource(R.string.empty_torrents),
                        fontSize = 14.sp,
                        color = MiuixTheme.colorScheme.onSurfaceVariantSummary,
                    )
                }
            }
        } else {
            item {
                SmallTitle(text = "${filtered.size}")
            }
            items(filtered, key = { it.hash }) { torrent ->
                TorrentCardRow(
                    torrent = torrent,
                    selecting = selecting,
                    selected = torrent.hash in selectedHashes,
                    onClick = {
                        if (selecting) onSelectToggle(torrent.hash)
                        else onOpenDetail(torrent)
                    },
                    onLongClick = { onEnterSelect(torrent.hash) },
                )
            }
        }
        }
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun TorrentCardRow(
    torrent: Torrent,
    selecting: Boolean,
    selected: Boolean,
    onClick: () -> Unit,
    onLongClick: () -> Unit,
) {
    val stKey = TorrentFilters.statusKeyOf(torrent.state)
    Card(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(18.dp))
            .combinedClickable(onClick = onClick, onLongClick = onLongClick),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 14.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            if (selecting) {
                Box(
                    modifier = Modifier
                        .size(22.dp)
                        .clip(CircleShape)
                        .background(
                            if (selected) MiuixTheme.colorScheme.primary
                            else MiuixTheme.colorScheme.secondaryContainer,
                        ),
                    contentAlignment = Alignment.Center,
                ) {
                    if (selected) {
                        Icon(
                            imageVector = Icons.Rounded.Check,
                            contentDescription = null,
                            tint = MiuixTheme.colorScheme.onPrimary,
                            modifier = Modifier.size(14.dp),
                        )
                    }
                }
            }

            Column(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(5.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = torrent.name,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        fontSize = 14.5.sp,
                        fontWeight = FontWeight.Medium,
                        modifier = Modifier.weight(1f),
                    )
                    Text(
                        text = if (torrent.progress < 1.0) Formatters.percent(torrent.progress)
                        else Formatters.bytes(torrent.size),
                        fontSize = 12.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = when (stKey) {
                            StatusKey.ERROR -> Color(0xFFDC2626)
                            StatusKey.SEEDING -> Color(0xFF16A34A)
                            StatusKey.DOWNLOADING -> MiuixTheme.colorScheme.primary
                            else -> MiuixTheme.colorScheme.onSurfaceVariantSummary
                        },
                        modifier = Modifier.padding(start = 8.dp),
                    )
                }

                val metaParts = buildList {
                    if (torrent.category.isNotEmpty()) add(torrent.category)
                    if (torrent.dlspeed > 0) add("↓ ${Formatters.speed(torrent.dlspeed)}")
                    if (torrent.upspeed > 0) add("↑ ${Formatters.speed(torrent.upspeed)}")
                    if (torrent.progress < 1.0 && torrent.dlspeed > 0) {
                        add(Formatters.duration(torrent.eta))
                    } else {
                        add(Formatters.bytes(torrent.size))
                    }
                }
                Text(
                    text = metaParts.joinToString(" · "),
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    fontSize = 12.sp,
                    color = MiuixTheme.colorScheme.onSurfaceVariantSummary,
                )

                if (torrent.progress > 0.0 && torrent.progress < 1.0) {
                    LinearProgressIndicator(
                        progress = torrent.progress.toFloat().coerceIn(0f, 1f),
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            }
        }
    }
}
