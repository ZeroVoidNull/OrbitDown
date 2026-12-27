package com.orbitdown.android.data

import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import com.orbitdown.android.domain.LiveUpdateSnapshot
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

/**
 * Shared in-process bridge between AppViewModel and LiveTransferService.
 */
object LiveTransferBridge {
    @Volatile var latestSnapshot: LiveUpdateSnapshot? = null
    @Volatile var hostLabel: String = ""
    @Volatile var pollOnce: (suspend () -> Unit)? = null
    @Volatile var isRunning: Boolean = false
}

/**
 * On-demand foreground service (dataSync) that keeps Android 16 Live Updates
 * ticking smoothly while downloads are active in the background or on the lock screen.
 * Automatically stops itself as soon as downloads finish, pause, or Live Updates is disabled.
 */
class LiveTransferService : Service() {
    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var pollJob: Job? = null
    private lateinit var controller: LiveUpdatesController

    override fun onCreate() {
        super.onCreate()
        controller = LiveUpdatesController(applicationContext)
        LiveTransferBridge.isRunning = true
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            stopGracefully()
            return START_NOT_STICKY
        }

        val snap = LiveTransferBridge.latestSnapshot
        if (snap == null || !LiveUpdatesController.hasNotificationPermission(this)) {
            stopGracefully()
            return START_NOT_STICKY
        }

        val notification = controller.buildNotification(snap, LiveTransferBridge.hostLabel)
        val fgsType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
        } else {
            0
        }
        runCatching {
            ServiceCompat.startForeground(
                this,
                LiveUpdatesController.NOTIFICATION_ID,
                notification,
                fgsType,
            )
        }.onFailure {
            stopGracefully()
            return START_NOT_STICKY
        }

        ensurePolling()
        return START_NOT_STICKY
    }

    private fun ensurePolling() {
        if (pollJob?.isActive == true) return
        pollJob = serviceScope.launch {
            while (isActive) {
                delay(3000L)
                val poll = LiveTransferBridge.pollOnce
                if (poll == null || LiveTransferBridge.latestSnapshot == null) {
                    stopGracefully()
                    break
                }
                runCatching { poll.invoke() }
            }
        }
    }

    override fun onTimeout(startId: Int, fgsType: Int) {
        stopGracefully()
    }

    private fun stopGracefully() {
        LiveTransferBridge.isRunning = false
        pollJob?.cancel()
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    override fun onDestroy() {
        LiveTransferBridge.isRunning = false
        pollJob?.cancel()
        serviceScope.cancel()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    companion object {
        private const val ACTION_START = "com.orbitdown.android.action.START_LIVE_TRANSFER"
        private const val ACTION_STOP = "com.orbitdown.android.action.STOP_LIVE_TRANSFER"

        fun sync(context: Context, snapshot: LiveUpdateSnapshot?, hostLabel: String, allowBackground: Boolean) {
            LiveTransferBridge.latestSnapshot = snapshot
            LiveTransferBridge.hostLabel = hostLabel

            if (snapshot == null || !allowBackground || !LiveUpdatesController.hasNotificationPermission(context)) {
                stop(context)
                return
            }

            if (!LiveTransferBridge.isRunning) {
                val intent = Intent(context, LiveTransferService::class.java).apply {
                    action = ACTION_START
                }
                runCatching {
                    ContextCompat.startForegroundService(context, intent)
                }
            }
        }

        fun stop(context: Context) {
            if (!LiveTransferBridge.isRunning) return
            LiveTransferBridge.isRunning = false
            val intent = Intent(context, LiveTransferService::class.java).apply {
                action = ACTION_STOP
            }
            runCatching { context.stopService(intent) }
        }
    }
}
