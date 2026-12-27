package com.orbitdown.android.data

import android.Manifest
import android.annotation.SuppressLint
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.provider.Settings
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.orbitdown.android.MainActivity
import com.orbitdown.android.R
import com.orbitdown.android.domain.Formatters
import com.orbitdown.android.domain.LiveUpdateSnapshot

/**
 * Publishes Android 16 Live Updates (promoted ongoing notifications using
 * NotificationCompat.ProgressStyle) and falls back cleanly to standard
 * silent ongoing progress notifications on Android 8.0–15.
 */
class LiveUpdatesController(private val context: Context) {
    private var channelCreated = false
    private var lastSnapshot: LiveUpdateSnapshot? = null
    private var lastHostLabel: String? = null

    private fun ensureChannel() {
        if (channelCreated) return
        val manager = context.getSystemService(NotificationManager::class.java) ?: return
        // Android 16 Live Updates require IMPORTANCE_DEFAULT or higher; disable sound/vibration for silent updates.
        val channel = NotificationChannel(
            CHANNEL_ID,
            context.getString(R.string.live_update_channel_name),
            NotificationManager.IMPORTANCE_DEFAULT,
        ).apply {
            description = context.getString(R.string.live_update_channel_desc)
            setSound(null, null)
            enableVibration(false)
            setShowBadge(false)
            lockscreenVisibility = NotificationCompat.VISIBILITY_PUBLIC
        }
        manager.createNotificationChannel(channel)
        channelCreated = true
    }

    fun buildNotification(snapshot: LiveUpdateSnapshot, hostLabel: String): android.app.Notification {
        ensureChannel()

        val title = if (snapshot.activeCount == 1) {
            snapshot.primaryName
        } else {
            context.getString(R.string.live_update_multi_title, snapshot.activeCount)
        }

        val parts = buildList {
            add("↓ ${Formatters.speed(snapshot.dlSpeed)}")
            if (snapshot.upSpeed > 0L) add("↑ ${Formatters.speed(snapshot.upSpeed)}")
            if (snapshot.etaSeconds > 0L) add(Formatters.duration(snapshot.etaSeconds))
        }
        val contentText = parts.joinToString(" · ")

        val launchIntent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val pendingIntent = PendingIntent.getActivity(
            context,
            0,
            launchIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

        val progressStyle = NotificationCompat.ProgressStyle()
            .setStyledByProgress(true)
            .setProgress(snapshot.progressPercent)
            .setProgressIndeterminate(snapshot.indeterminate)
            .addProgressSegment(
                NotificationCompat.ProgressStyle.Segment(100)
                    .setColor(ORBIT_COBALT_ARGB),
            )

        return NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_orbitdown)
            .setContentTitle(title)
            .setContentText(contentText)
            .setSubText(hostLabel.ifBlank { null })
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setCategory(NotificationCompat.CATEGORY_PROGRESS)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setContentIntent(pendingIntent)
            .setRequestPromotedOngoing(true)
            .setShortCriticalText(snapshot.shortCriticalText)
            .setStyle(progressStyle)
            .setProgress(100, snapshot.progressPercent, snapshot.indeterminate)
            .build()
    }

    @SuppressLint("MissingPermission")
    fun update(snapshot: LiveUpdateSnapshot?, hostLabel: String) {
        if (snapshot == null) {
            cancel()
            return
        }
        if (!hasNotificationPermission(context)) {
            cancel()
            return
        }
        if (snapshot == lastSnapshot && hostLabel == lastHostLabel) return

        val notification = buildNotification(snapshot, hostLabel)
        runCatching {
            NotificationManagerCompat.from(context).notify(NOTIFICATION_ID, notification)
            lastSnapshot = snapshot
            lastHostLabel = hostLabel
        }
    }

    fun cancel() {
        if (lastSnapshot == null) return
        lastSnapshot = null
        lastHostLabel = null
        runCatching {
            NotificationManagerCompat.from(context).cancel(NOTIFICATION_ID)
        }
    }

    companion object {
        const val CHANNEL_ID = "orbitdown_live_updates"
        const val NOTIFICATION_ID = 4102
        private const val ORBIT_COBALT_ARGB = 0xFF2563EB.toInt()
        private const val ACTION_APP_NOTIFICATION_PROMOTION_SETTINGS =
            "android.settings.APP_NOTIFICATION_PROMOTION_SETTINGS"

        fun isPromotedPlatformSupported(): Boolean = Build.VERSION.SDK_INT >= 36

        fun hasNotificationPermission(context: Context): Boolean {
            if (!NotificationManagerCompat.from(context).areNotificationsEnabled()) return false
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                val granted = ContextCompat.checkSelfPermission(
                    context,
                    Manifest.permission.POST_NOTIFICATIONS,
                ) == PackageManager.PERMISSION_GRANTED
                if (!granted) return false
            }
            return true
        }

        fun canPostPromotedNotifications(context: Context): Boolean {
            if (!isPromotedPlatformSupported()) return false
            return runCatching {
                NotificationManagerCompat.from(context).canPostPromotedNotifications()
            }.getOrDefault(false)
        }

        fun openLiveUpdateSettings(context: Context) {
            val intent = if (isPromotedPlatformSupported()) {
                Intent(ACTION_APP_NOTIFICATION_PROMOTION_SETTINGS).apply {
                    putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
            } else {
                Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).apply {
                    putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
            }
            val fallback = Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).apply {
                putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            runCatching { context.startActivity(intent) }
                .onFailure { runCatching { context.startActivity(fallback) } }
        }
    }
}
