package app.nexusmedia.widgets

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.os.Build
import android.widget.RemoteViews
import app.nexusmedia.plugins.NexusPlaybackPlugin

/**
 * Android Home Screen Widget (InShot Music Player parity).
 * Displays the current track title, artist, and play/pause status with quick app launch.
 */
class NexusPlayerWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        val prefs = context.getSharedPreferences(NexusPlaybackPlugin.PREFS_WIDGET, Context.MODE_PRIVATE)
        val title = prefs.getString(NexusPlaybackPlugin.KEY_TITLE, "NEXUS MEDIA") ?: "NEXUS MEDIA"
        val artist = prefs.getString(NexusPlaybackPlugin.KEY_ARTIST, "Toque para abrir o player") ?: ""
        val isPlaying = prefs.getBoolean(NexusPlaybackPlugin.KEY_IS_PLAYING, false)

        val layoutId = context.resources.getIdentifier("widget_nexus_player", "layout", context.packageName)
        val titleId = context.resources.getIdentifier("nexus_widget_title", "id", context.packageName)
        val artistId = context.resources.getIdentifier("nexus_widget_artist", "id", context.packageName)
        val rootId = context.resources.getIdentifier("nexus_widget_root", "id", context.packageName)
        val statusId = context.resources.getIdentifier("nexus_widget_status", "id", context.packageName)

        if (layoutId == 0) return

        val launchIntent = context.packageManager.getLaunchIntentForPackage(context.packageName)
        val pendingFlags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        } else {
            PendingIntent.FLAG_UPDATE_CURRENT
        }
        val pendingIntent = launchIntent?.let { PendingIntent.getActivity(context, 0, it, pendingFlags) }

        for (widgetId in appWidgetIds) {
            val views = RemoteViews(context.packageName, layoutId)
            if (titleId != 0) views.setTextViewText(titleId, title)
            if (artistId != 0) views.setTextViewText(artistId, if (artist.isNotBlank()) artist else "Pronto para tocar")
            if (statusId != 0) views.setTextViewText(statusId, if (isPlaying) "⏸" else "▶")
            if (rootId != 0 && pendingIntent != null) views.setOnClickPendingIntent(rootId, pendingIntent)
            appWidgetManager.updateAppWidget(widgetId, views)
        }
    }
}
