package com.orbitdown.android.data

import android.app.Application
import androidx.appcompat.app.AppCompatDelegate
import androidx.core.os.LocaleListCompat
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.orbitdown.android.BuildConfig
import com.orbitdown.android.domain.ConnectionProfile
import com.orbitdown.android.domain.ConnectionValidator
import com.orbitdown.android.domain.LanguagePreference
import com.orbitdown.android.domain.LiveUpdateFormatter
import com.orbitdown.android.domain.PendingAndroidIntake
import com.orbitdown.android.domain.QbitCapabilities
import com.orbitdown.android.domain.QbitException
import com.orbitdown.android.domain.SpeedPoint
import com.orbitdown.android.domain.StatusKey
import com.orbitdown.android.domain.ThemePreference
import com.orbitdown.android.domain.Torrent
import com.orbitdown.android.domain.TorrentFileDto
import com.orbitdown.android.domain.TorrentFilters
import com.orbitdown.android.domain.TorrentSort
import com.orbitdown.android.domain.TrackerDto
import com.orbitdown.android.domain.TransferState
import com.orbitdown.android.domain.UpdateCheckInfo
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonElement

data class AppUiState(
    val booting: Boolean = true,
    val authenticated: Boolean = false,
    val profile: ConnectionProfile = ConnectionProfile(),
    val profiles: List<ConnectionProfile> = emptyList(),
    val capabilities: QbitCapabilities? = null,
    val torrents: Map<String, Torrent> = emptyMap(),
    val transfer: TransferState = TransferState(),
    val speedHistory: List<SpeedPoint> = emptyList(),
    val categories: List<String> = emptyList(),
    val tags: List<String> = emptyList(),
    val syncDegraded: Boolean = false,
    val refreshing: Boolean = false,
    val searchQuery: String = "",
    val statusFilter: StatusKey = StatusKey.ALL,
    val categoryFilter: String = "",
    val tagFilter: String = "",
    val sort: TorrentSort = TorrentSort.ADDED,
    val theme: ThemePreference = ThemePreference.SYSTEM,
    val language: LanguagePreference = LanguagePreference.SYSTEM,
    val glassEnabled: Boolean = true,
    val liveUpdatesEnabled: Boolean = true,
    val liveUpdatesBackgroundEnabled: Boolean = true,
    val pendingIntake: PendingAndroidIntake? = null,
    val updateInfo: UpdateCheckInfo? = null,
    val checkingUpdate: Boolean = false,
    val lastAuthError: QbitException? = null,
)

class AppViewModel(application: Application) : AndroidViewModel(application) {
    private val appContext = application.applicationContext
    private val store = CredentialStore(application)
    private val liveUpdates = LiveUpdatesController(application)
    val client = QbitClient(onUnauthorized = { handleUnauthorized() })

    private val _state = MutableStateFlow(AppUiState())
    val state: StateFlow<AppUiState> = _state.asStateFlow()

    private var pollJob: Job? = null
    private var rid = 0
    private var failures = 0

    init {
        LiveTransferBridge.pollOnce = { syncOnce() }
        viewModelScope.launch {
            val theme = store.readTheme()
            val lang = store.readLanguage()
            val glassEnabled = store.readGlassEffect()
            val liveUpdatesEnabled = store.readLiveUpdates()
            val liveUpdatesBg = store.readLiveUpdatesBackground()
            val (activeId, profiles) = store.readProfiles()
            val profile = profiles.firstOrNull { it.id == activeId }
                ?: profiles.firstOrNull()
                ?: ConnectionProfile()

            _state.update {
                it.copy(
                    theme = theme,
                    language = lang,
                    glassEnabled = glassEnabled,
                    liveUpdatesEnabled = liveUpdatesEnabled,
                    liveUpdatesBackgroundEnabled = liveUpdatesBg,
                    profile = profile,
                    profiles = profiles,
                )
            }

            if (profile.configured && profile.passwordSaved) {
                val pw = store.readPassword(profile.url, profile.username)
                if (pw.isNotEmpty()) {
                    try {
                        val auth = client.authenticate(
                            url = profile.url,
                            username = profile.username,
                            password = pw,
                            bypassProxy = profile.bypassProxy,
                            allowInvalidCerts = profile.allowInvalidCerts,
                        )
                        client.adoptSession(
                            url = profile.url,
                            username = profile.username,
                            password = pw,
                            sid = auth.sid,
                            bypassProxy = profile.bypassProxy,
                            allowInvalidCerts = profile.allowInvalidCerts,
                            capabilities = auth.capabilities,
                        )
                        _state.update {
                            it.copy(
                                booting = false,
                                authenticated = true,
                                capabilities = auth.capabilities,
                                lastAuthError = null,
                            )
                        }
                        startPolling()
                        return@launch
                    } catch (e: QbitException) {
                        _state.update { it.copy(lastAuthError = e) }
                    }
                }
            }
            _state.update { it.copy(booting = false, authenticated = false) }
        }
    }

    fun submitIncomingIntake(urls: String = "", files: List<Pair<String, ByteArray>> = emptyList()) {
        if (urls.isBlank() && files.isEmpty()) return
        _state.update { cur ->
            val existing = cur.pendingIntake
            val mergedUrls = listOfNotNull(
                existing?.urls?.takeIf { it.isNotBlank() },
                urls.takeIf { it.isNotBlank() },
            ).joinToString("\n")
            val mergedFiles = (existing?.files ?: emptyList()) + files
            cur.copy(pendingIntake = PendingAndroidIntake(urls = mergedUrls, files = mergedFiles))
        }
    }

    fun clearPendingIntake() {
        _state.update { it.copy(pendingIntake = null) }
    }

    suspend fun testConnection(
        url: String,
        username: String,
        password: String,
        bypassProxy: Boolean,
        allowInvalidCerts: Boolean,
    ): QbitCapabilities {
        val effectivePw = password.ifEmpty { store.readPassword(url, username) }
        return client.authenticate(url, username, effectivePw, bypassProxy, allowInvalidCerts).capabilities
    }

    suspend fun login(
        url: String,
        username: String,
        password: String,
        bypassProxy: Boolean,
        allowInvalidCerts: Boolean,
        id: String = "",
        name: String = "",
    ) {
        val effectivePw = password.ifEmpty { store.readPassword(url, username) }
        val auth = client.authenticate(url, username, effectivePw, bypassProxy, allowInvalidCerts)
        val saved = store.saveProfile(
            url = url,
            username = username,
            password = effectivePw,
            bypassProxy = bypassProxy,
            allowInvalidCerts = allowInvalidCerts,
            id = id,
            name = name,
        )
        val (_, profiles) = store.readProfiles()
        client.adoptSession(
            url = saved.url,
            username = saved.username,
            password = effectivePw,
            sid = auth.sid,
            bypassProxy = saved.bypassProxy,
            allowInvalidCerts = saved.allowInvalidCerts,
            capabilities = auth.capabilities,
        )
        rid = 0
        failures = 0
        _state.update {
            it.copy(
                authenticated = true,
                profile = saved,
                profiles = profiles,
                capabilities = auth.capabilities,
                torrents = emptyMap(),
                transfer = TransferState(),
                speedHistory = emptyList(),
                categories = emptyList(),
                tags = emptyList(),
                lastAuthError = null,
            )
        }
        startPolling()
    }

    suspend fun switchProfile(id: String) {
        pollJob?.cancel()
        liveUpdates.cancel()
        LiveTransferService.stop(appContext)
        val (_, profiles) = store.setActiveProfile(id)
        val target = profiles.firstOrNull { it.id == id } ?: return
        val pw = store.readPassword(target.url, target.username)
        if (pw.isEmpty()) {
            client.clearSession()
            _state.update {
                it.copy(
                    authenticated = false,
                    profile = target,
                    profiles = profiles,
                    capabilities = null,
                    torrents = emptyMap(),
                    transfer = TransferState(),
                    speedHistory = emptyList(),
                )
            }
            return
        }
        val auth = client.authenticate(
            url = target.url,
            username = target.username,
            password = pw,
            bypassProxy = target.bypassProxy,
            allowInvalidCerts = target.allowInvalidCerts,
        )
        client.adoptSession(
            url = target.url,
            username = target.username,
            password = pw,
            sid = auth.sid,
            bypassProxy = target.bypassProxy,
            allowInvalidCerts = target.allowInvalidCerts,
            capabilities = auth.capabilities,
        )
        rid = 0
        failures = 0
        _state.update {
            it.copy(
                authenticated = true,
                profile = target,
                profiles = profiles,
                capabilities = auth.capabilities,
                torrents = emptyMap(),
                transfer = TransferState(),
                speedHistory = emptyList(),
                categories = emptyList(),
                tags = emptyList(),
                lastAuthError = null,
            )
        }
        startPolling()
    }

    fun removeProfile(id: String) {
        viewModelScope.launch {
            val removingCurrent = _state.value.profile.id == id
            val (activeId, profiles) = store.removeProfile(id)
            val nextProfile = profiles.firstOrNull { it.id == activeId }
                ?: profiles.firstOrNull()
                ?: ConnectionProfile()
            if (removingCurrent) {
                pollJob?.cancel()
                liveUpdates.cancel()
                LiveTransferService.stop(appContext)
                client.clearSession()
                rid = 0
                _state.update {
                    it.copy(
                        authenticated = false,
                        profile = nextProfile,
                        profiles = profiles,
                        capabilities = null,
                        torrents = emptyMap(),
                        transfer = TransferState(),
                        speedHistory = emptyList(),
                    )
                }
            } else {
                _state.update { it.copy(profile = nextProfile, profiles = profiles) }
            }
        }
    }

    fun signOut(forgetCredentials: Boolean = false) {
        pollJob?.cancel()
        liveUpdates.cancel()
        LiveTransferService.stop(appContext)
        client.clearSession()
        rid = 0
        viewModelScope.launch {
            if (forgetCredentials) store.clearAll()
            val (activeId, profiles) = store.readProfiles()
            val refreshed = profiles.firstOrNull { it.id == activeId }
                ?: profiles.firstOrNull()
                ?: ConnectionProfile()
            _state.update {
                it.copy(
                    authenticated = false,
                    profile = refreshed,
                    profiles = profiles,
                    capabilities = null,
                    torrents = emptyMap(),
                    transfer = TransferState(),
                    speedHistory = emptyList(),
                    lastAuthError = null,
                )
            }
        }
    }

    private fun handleUnauthorized() {
        pollJob?.cancel()
        liveUpdates.cancel()
        LiveTransferService.stop(appContext)
        client.clearSession()
        rid = 0
        _state.update {
            it.copy(
                authenticated = false,
                capabilities = null,
                torrents = emptyMap(),
                speedHistory = emptyList(),
            )
        }
    }

    private fun startPolling() {
        pollJob?.cancel()
        pollJob = viewModelScope.launch {
            while (isActive) {
                syncOnce()
                val waitMs = if (failures == 0) 2000L else minOf(30_000L, 2000L shl minOf(failures, 4))
                delay(waitMs)
            }
        }
    }

    fun refreshManually() {
        viewModelScope.launch {
            _state.update { it.copy(refreshing = true) }
            try {
                syncOnce()
            } finally {
                _state.update { it.copy(refreshing = false) }
            }
        }
    }

    suspend fun syncOnce() {
        try {
            val dto = client.mainData(rid)
            rid = dto.rid
            failures = 0
            _state.update { cur ->
                val merged = TorrentFilters.mergeMainData(cur.torrents, dto)
                val transfer = TorrentFilters.mergeTransfer(cur.transfer, dto.serverState, dto.fullUpdate)
                val baseCats = if (dto.fullUpdate) emptySet() else cur.categories.toSet()
                val nextCats = (baseCats + dto.categories.keys + merged.values.map { it.category }.filter { it.isNotEmpty() })
                    .minus(dto.categoriesRemoved.toSet())
                    .sorted()
                val baseTags = if (dto.fullUpdate) emptySet() else cur.tags.toSet()
                val torrentTags = merged.values.flatMap { t ->
                    t.tags.split(",").map { s -> s.trim() }.filter { s -> s.isNotEmpty() }
                }
                val nextTags = (baseTags + dto.tags + torrentTags)
                    .minus(dto.tagsRemoved.toSet())
                    .sorted()
                val nextHistory = (cur.speedHistory + SpeedPoint(
                    dl = transfer.dlInfoSpeed.coerceAtLeast(0L),
                    up = transfer.upInfoSpeed.coerceAtLeast(0L),
                )).takeLast(60)
                cur.copy(
                    torrents = merged,
                    transfer = transfer,
                    speedHistory = nextHistory,
                    categories = nextCats,
                    tags = nextTags,
                    syncDegraded = false,
                )
            }
            refreshLiveUpdateNotification()
        } catch (_: Exception) {
            failures = minOf(failures + 1, 6)
            _state.update { it.copy(syncDegraded = true) }
        }
    }

    fun setSearch(q: String) = _state.update { it.copy(searchQuery = q) }
    fun setStatusFilter(s: StatusKey) = _state.update { it.copy(statusFilter = s) }
    fun setCategoryFilter(c: String) = _state.update { it.copy(categoryFilter = c) }
    fun setTagFilter(tag: String) = _state.update { it.copy(tagFilter = tag) }
    fun setSort(s: TorrentSort) = _state.update { it.copy(sort = s) }

    fun setTheme(theme: ThemePreference) {
        _state.update { it.copy(theme = theme) }
        viewModelScope.launch { store.saveTheme(theme) }
    }

    fun setGlassEnabled(enabled: Boolean) {
        _state.update { it.copy(glassEnabled = enabled) }
        viewModelScope.launch { store.saveGlassEffect(enabled) }
    }

    fun setLiveUpdatesEnabled(enabled: Boolean) {
        _state.update { it.copy(liveUpdatesEnabled = enabled) }
        viewModelScope.launch { store.saveLiveUpdates(enabled) }
        refreshLiveUpdateNotification()
    }

    fun setLiveUpdatesBackgroundEnabled(enabled: Boolean) {
        _state.update { it.copy(liveUpdatesBackgroundEnabled = enabled) }
        viewModelScope.launch { store.saveLiveUpdatesBackground(enabled) }
        refreshLiveUpdateNotification()
    }

    fun refreshLiveUpdateNotification() {
        val cur = _state.value
        if (!cur.authenticated || !cur.liveUpdatesEnabled) {
            liveUpdates.cancel()
            LiveTransferService.stop(appContext)
            return
        }
        val snapshot = LiveUpdateFormatter.computeSnapshot(cur.torrents.values, cur.transfer)
        val hostLabel = cur.profile.name.ifBlank { ConnectionValidator.displayHost(cur.profile.url) }
        liveUpdates.update(snapshot, hostLabel)
        LiveTransferService.sync(
            context = appContext,
            snapshot = snapshot,
            hostLabel = hostLabel,
            allowBackground = cur.liveUpdatesBackgroundEnabled,
        )
    }

    fun checkForUpdates() {
        if (_state.value.checkingUpdate) return
        viewModelScope.launch {
            _state.update { it.copy(checkingUpdate = true) }
            val result = client.checkLatestRelease(BuildConfig.VERSION_NAME)
            _state.update { it.copy(checkingUpdate = false, updateInfo = result) }
        }
    }

    override fun onCleared() {
        super.onCleared()
        LiveTransferBridge.pollOnce = null
        liveUpdates.cancel()
        LiveTransferService.stop(appContext)
    }

    fun setLanguage(lang: LanguagePreference) {
        _state.update { it.copy(language = lang) }
        viewModelScope.launch { store.saveLanguage(lang) }
        val tag = when (lang) {
            LanguagePreference.EN -> "en"
            LanguagePreference.ZH_CN -> "zh-CN"
            LanguagePreference.SYSTEM -> ""
        }
        val locales = if (tag.isEmpty()) LocaleListCompat.getEmptyLocaleList() else LocaleListCompat.forLanguageTags(tag)
        AppCompatDelegate.setApplicationLocales(locales)
    }

    suspend fun startTorrents(hashes: List<String>) {
        client.startTorrents(hashes)
        syncOnce()
    }

    suspend fun stopTorrents(hashes: List<String>) {
        client.stopTorrents(hashes)
        syncOnce()
    }

    suspend fun setForceStart(hashes: List<String>, enabled: Boolean) {
        client.setForceStart(hashes, enabled)
        syncOnce()
    }

    suspend fun deleteTorrents(hashes: List<String>, deleteFiles: Boolean) {
        client.deleteTorrents(hashes, deleteFiles)
        syncOnce()
    }

    suspend fun recheck(hashes: List<String>) {
        client.recheck(hashes)
        syncOnce()
    }

    suspend fun reannounce(hashes: List<String>) {
        client.reannounce(hashes)
        syncOnce()
    }

    suspend fun setCategory(hashes: List<String>, category: String) {
        client.setCategory(hashes, category)
        syncOnce()
    }

    suspend fun addTags(hashes: List<String>, tags: String) {
        client.addTags(hashes, tags)
        syncOnce()
    }

    suspend fun removeTags(hashes: List<String>, tags: String) {
        client.removeTags(hashes, tags)
        syncOnce()
    }

    suspend fun setLocation(hashes: List<String>, location: String) {
        client.setLocation(hashes, location)
        syncOnce()
    }

    suspend fun setDownloadLimit(hashes: List<String>, bytesPerSec: Long) {
        client.setDownloadLimit(hashes, bytesPerSec)
        syncOnce()
    }

    suspend fun setUploadLimit(hashes: List<String>, bytesPerSec: Long) {
        client.setUploadLimit(hashes, bytesPerSec)
        syncOnce()
    }

    suspend fun toggleAltSpeed() {
        client.toggleAltSpeedLimits()
        syncOnce()
    }

    suspend fun addTorrents(
        urls: String,
        files: List<Pair<String, ByteArray>>,
        paused: Boolean,
        category: String,
        savePath: String = "",
        tags: String = "",
        sequential: Boolean = false,
        firstLast: Boolean = false,
    ) {
        client.addTorrents(
            urls = urls,
            files = files,
            paused = paused,
            category = category,
            savePath = savePath,
            tags = tags,
            sequential = sequential,
            firstLast = firstLast,
        )
        syncOnce()
    }

    suspend fun loadFiles(hash: String): List<TorrentFileDto> = client.files(hash)

    suspend fun setFilePriority(hash: String, index: Int, priority: Int) {
        client.setFilePriority(hash, index, priority)
    }

    suspend fun loadTrackers(hash: String): List<TrackerDto> = client.trackers(hash)

    suspend fun loadPreferences(): Map<String, JsonElement> = client.preferences()

    suspend fun savePreferences(patch: Map<String, JsonElement>) {
        client.setPreferences(patch)
        syncOnce()
    }
}
