package app.nexusmedia.plugins

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import android.provider.Settings
import androidx.core.app.NotificationCompat
import app.nexusmedia.widgets.NexusPlayerWidgetProvider
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/**
 * Keeps audio playback alive in background (Foreground Media Service),
 * synchronizes Android Home Screen Widgets, and guides battery optimization exemption.
 */
@CapacitorPlugin(name = "NexusPlayback")
class NexusPlaybackPlugin : Plugin() {

    companion object {
        const val PREFS_WIDGET = "nexus_player_widget_state"
        const val KEY_TITLE = "title"
        const val KEY_ARTIST = "artist"
        const val KEY_IS_PLAYING = "isPlaying"
    }

    @PluginMethod
    fun updatePlaybackState(call: PluginCall) {
        val title = call.getString("title") ?: "NEXUS MEDIA"
        val artist = call.getString("artist") ?: ""
        val isPlaying = call.getBoolean("isPlaying") ?: false

        val prefs = context.getSharedPreferences(PREFS_WIDGET, Context.MODE_PRIVATE)
        prefs.edit()
            .putString(KEY_TITLE, title)
            .putString(KEY_ARTIST, artist)
            .putBoolean(KEY_IS_PLAYING, isPlaying)
            .apply()

        val svcIntent = Intent(context, NexusPlaybackForegroundService::class.java).apply {
            putExtra(KEY_TITLE, title)
            putExtra(KEY_ARTIST, artist)
            putExtra(KEY_IS_PLAYING, isPlaying)
        }
        try {
            if (isPlaying) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    context.startForegroundService(svcIntent)
                } else {
                    context.startService(svcIntent)
                }
            } else {
                context.startService(svcIntent)
            }
        } catch (_: Exception) {
            // Avoid crashing WebView if OEM blocks background service start
        }

        triggerWidgetRefresh(context)
        call.resolve()
    }

    @PluginMethod
    fun refreshWidgets(call: PluginCall) {
        triggerWidgetRefresh(context)
        call.resolve()
    }

    @PluginMethod
    fun isIgnoringBatteryOptimizations(call: PluginCall) {
        val pm = context.getSystemService(Context.POWER_SERVICE) as? PowerManager
        val ignoring = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && pm != null) {
            pm.isIgnoringBatteryOptimizations(context.packageName)
        } else {
            true
        }
        call.resolve(JSObject().put("ignoring", ignoring))
    }

    @PluginMethod
    fun requestBatteryOptimizationExemption(call: PluginCall) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
            call.resolve(JSObject().put("requested", false).put("alreadyIgnoring", true))
            return
        }
        val pm = context.getSystemService(Context.POWER_SERVICE) as? PowerManager
        if (pm != null && pm.isIgnoringBatteryOptimizations(context.packageName)) {
            call.resolve(JSObject().put("requested", false).put("alreadyIgnoring", true))
            return
        }
        try {
            val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
                data = Uri.parse("package:${context.packageName}")
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(intent)
            call.resolve(JSObject().put("requested", true).put("alreadyIgnoring", false))
        } catch (_: Exception) {
            call.resolve(JSObject().put("requested", false).put("alreadyIgnoring", false))
        }
    }

    private fun triggerWidgetRefresh(ctx: Context) {
        val manager = AppWidgetManager.getInstance(ctx)
        val ids = manager.getAppWidgetIds(ComponentName(ctx, NexusPlayerWidgetProvider::class.java))
        if (ids.isNotEmpty()) {
            val updateIntent = Intent(ctx, NexusPlayerWidgetProvider::class.java).apply {
                action = AppWidgetManager.ACTION_APPWIDGET_UPDATE
                putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids)
            }
            ctx.sendBroadcast(updateIntent)
        }
    }
}

class NexusPlaybackForegroundService : Service() {
    companion object {
        private const val CHANNEL_ID = "nexus_media_playback_channel"
        private const val NOTIFICATION_ID = 4102
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        ensureChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val title = intent?.getStringExtra(NexusPlaybackPlugin.KEY_TITLE) ?: "NEXUS MEDIA"
        val artist = intent?.getStringExtra(NexusPlaybackPlugin.KEY_ARTIST) ?: "Reproduzindo áudio"
        val isPlaying = intent?.getBooleanExtra(NexusPlaybackPlugin.KEY_IS_PLAYING, false) ?: false

        val notification = buildNotification(title, artist, isPlaying)
        startForeground(NOTIFICATION_ID, notification)

        if (!isPlaying) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                stopForeground(STOP_FOREGROUND_DETACH)
            } else {
                @Suppress("DEPRECATION")
                stopForeground(false)
            }
        }
        return START_STICKY
    }

    private fun ensureChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                "Reprodução de Mídia",
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = "Mantém o áudio e os controles ativos em segundo plano."
                setShowBadge(false)
            }
            val nm = getSystemService(NotificationManager::class.java)
            nm?.createNotificationChannel(channel)
        }
    }

    private fun buildNotification(title: String, artist: String, isPlaying: Boolean): Notification {
        val launchIntent = packageManager.getLaunchIntentForPackage(packageName)
        val pendingFlags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        } else {
            PendingIntent.FLAG_UPDATE_CURRENT
        }
        val contentIntent = launchIntent?.let {
            PendingIntent.getActivity(this, 0, it, pendingFlags)
        }
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_media_play)
            .setContentTitle(title)
            .setContentText(if (artist.isNotBlank()) artist else if (isPlaying) "Reproduzindo" else "Pausado")
            .setContentIntent(contentIntent)
            .setOngoing(isPlaying)
            .setOnlyAlertOnce(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .build()
    }
}
