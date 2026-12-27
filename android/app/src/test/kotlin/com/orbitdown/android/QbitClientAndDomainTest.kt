package com.orbitdown.android

import com.orbitdown.android.data.QbitClient
import com.orbitdown.android.domain.ConnectionValidator
import com.orbitdown.android.domain.Formatters
import com.orbitdown.android.domain.LiveUpdateFormatter
import com.orbitdown.android.domain.MainDataDto
import com.orbitdown.android.domain.StatusKey
import com.orbitdown.android.domain.Torrent
import com.orbitdown.android.domain.TorrentFilters
import com.orbitdown.android.domain.TorrentSort
import com.orbitdown.android.domain.TransferState
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class QbitClientAndDomainTest {
    @Test
    fun normalizesAndValidatesUrls() {
        assertEquals("http://192.168.1.10:8080", ConnectionValidator.normalizeUrl("192.168.1.10:8080"))
        assertEquals("https://nas.local/qb", ConnectionValidator.normalizeUrl("https://nas.local/qb///"))
        assertTrue(ConnectionValidator.isValidUrl("192.168.1.10:8080"))
        assertTrue(ConnectionValidator.isValidUrl("https://nas.local/qb"))
        assertFalse(ConnectionValidator.isValidUrl("ftp://nas.local"))
        assertFalse(ConnectionValidator.isValidUrl("http://user:pw@nas.local"))
    }

    @Test
    fun detects4xAnd5xCapabilities() {
        assertEquals(5, ConnectionValidator.detectCapabilities("v5.1.2")?.major)
        assertEquals(4, ConnectionValidator.detectCapabilities("v4.6.7")?.major)
        assertNull(ConnectionValidator.detectCapabilities("v3.3.16"))
    }

    @Test
    fun sendsMatchedOriginAndAdaptsV4StopEndpoint() = runTest {
        val server = MockWebServer()
        var capturedStopPath = ""
        var capturedStopBody = ""
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                val expectedOrigin = "http://${request.getHeader("Host")}"
                if (request.getHeader("Origin") != expectedOrigin) {
                    return MockResponse().setResponseCode(403).setBody("CSRF mismatch")
                }
                return when (request.path) {
                    "/api/v2/auth/login" -> MockResponse()
                        .setResponseCode(200)
                        .addHeader("Set-Cookie", "SID=android-sid-1; Path=/")
                        .setBody("Ok.")
                    "/api/v2/app/version" -> MockResponse()
                        .setResponseCode(200)
                        .setBody("v4.6.7")
                    "/api/v2/torrents/pause" -> {
                        capturedStopPath = request.path ?: ""
                        capturedStopBody = request.body.readUtf8()
                        MockResponse().setResponseCode(200).setBody("")
                    }
                    else -> MockResponse().setResponseCode(404)
                }
            }
        }
        server.start()
        try {
            val baseUrl = server.url("").toString().trimEnd('/')
            val client = QbitClient()
            val auth = client.authenticate(baseUrl, "admin", "secret", bypassProxy = true, allowInvalidCerts = false)
            assertEquals("android-sid-1", auth.sid)
            assertEquals(4, auth.capabilities.major)

            client.adoptSession(baseUrl, "admin", "secret", auth.sid, true, false, auth.capabilities)
            client.stopTorrents(emptyList())
            assertEquals("/api/v2/torrents/pause", capturedStopPath)
            assertEquals("hashes=all", capturedStopBody)
        } finally {
            server.shutdown()
        }
    }

    @Test
    fun mergesAndFiltersTorrentsCorrectly() {
        val dto = MainDataDto(
            rid = 1,
            fullUpdate = true,
            torrents = mapOf(
                "h1" to JsonObject(
                    mapOf(
                        "name" to JsonPrimitive("Ubuntu ISO"),
                        "state" to JsonPrimitive("downloading"),
                        "progress" to JsonPrimitive(0.5),
                        "size" to JsonPrimitive(1024L),
                        "dlspeed" to JsonPrimitive(500L),
                    ),
                ),
                "h2" to JsonObject(
                    mapOf(
                        "name" to JsonPrimitive("Debian ISO"),
                        "state" to JsonPrimitive("stoppedDL"),
                        "progress" to JsonPrimitive(0.2),
                        "size" to JsonPrimitive(2048L),
                        "dlspeed" to JsonPrimitive(0L),
                    ),
                ),
            ),
        )
        val merged = TorrentFilters.mergeMainData(emptyMap(), dto)
        assertNotNull(merged["h1"])
        val paused = TorrentFilters.filterAndSort(merged.values, "", StatusKey.PAUSED, "", TorrentSort.ADDED)
        assertEquals(listOf("h2"), paused.map { it.hash })
        assertEquals("1.00 MiB", Formatters.bytes(1024L * 1024L))
    }

    @Test
    fun computesLiveUpdateSnapshotAndDismissesWhenIdle() {
        val pausedOnly = listOf(
            Torrent(hash = "p1", name = "Paused", state = "stoppedDL", progress = 0.4, size = 1000L),
            Torrent(hash = "s1", name = "Seeding", state = "uploading", progress = 1.0, size = 2000L, upspeed = 500L),
        )
        assertNull(LiveUpdateFormatter.computeSnapshot(pausedOnly, TransferState(upInfoSpeed = 500L)))

        val active = listOf(
            Torrent(
                hash = "a1",
                name = "Linux ISO",
                state = "downloading",
                progress = 0.5,
                size = 1_000L,
                dlspeed = 2_000_000L,
                eta = 120L,
            ),
            Torrent(
                hash = "a2",
                name = "Kernel Source",
                state = "downloading",
                progress = 0.2,
                size = 3_000L,
                dlspeed = 1_000_000L,
                eta = 360L,
            ),
        )
        val snap = LiveUpdateFormatter.computeSnapshot(
            active,
            TransferState(dlInfoSpeed = 3_000_000L, upInfoSpeed = 250_000L),
        )
        assertNotNull(snap)
        assertEquals(2, snap!!.activeCount)
        assertEquals("Linux ISO", snap.primaryName)
        // Weighted progress: (1000*0.5 + 3000*0.2) / 4000 = 1100 / 4000 = 27.5% -> 28%
        assertEquals(28, snap.progressPercent)
        assertFalse(snap.indeterminate)
        assertEquals(360L, snap.etaSeconds)
        assertEquals("28%", snap.shortCriticalText)

        val meta = listOf(
            Torrent(hash = "m1", name = "Magnet", state = "metaDL", progress = 0.0, size = 0L, dlspeed = 0L),
        )
        val metaSnap = LiveUpdateFormatter.computeSnapshot(meta, TransferState())
        assertNotNull(metaSnap)
        assertTrue(metaSnap!!.indeterminate)
        assertEquals("Meta", metaSnap.shortCriticalText)
    }

    @Test
    fun filtersTorrentsByTag() {
        val items = listOf(
            Torrent(hash = "t1", name = "A", tags = "linux, iso", state = "downloading"),
            Torrent(hash = "t2", name = "B", tags = "media", state = "uploading"),
        )
        val filtered = TorrentFilters.filterAndSort(
            items = items,
            query = "",
            status = StatusKey.ALL,
            category = "",
            sort = TorrentSort.NAME,
            tag = "iso",
        )
        assertEquals(listOf("t1"), filtered.map { it.hash })
    }
}
