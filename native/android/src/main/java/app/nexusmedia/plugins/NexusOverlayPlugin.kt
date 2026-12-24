package app.nexusmedia.plugins

import android.app.Service
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.IBinder
import android.provider.Settings
import android.view.Gravity
import android.view.MotionEvent
import android.view.WindowManager
import android.widget.TextView
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/**
 * Floating synchronized lyrics overlay over other apps (Lark Player parity)
 * using Android SYSTEM_ALERT_WINDOW.
 */
@CapacitorPlugin(name = "NexusOverlay")
class NexusOverlayPlugin : Plugin() {

    @PluginMethod
    fun canDrawOverlays(call: PluginCall) {
        val granted = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            Settings.canDrawOverlays(context)
        } else {
            true
        }
        call.resolve(JSObject().put("granted", granted))
    }

    @PluginMethod
    fun requestOverlayPermission(call: PluginCall) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(context)) {
            call.resolve(JSObject().put("requested", false).put("granted", true))
            return
        }
        try {
            val intent = Intent(
                Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                Uri.parse("package:${context.packageName}")
            ).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(intent)
            call.resolve(JSObject().put("requested", true).put("granted", false))
        } catch (_: Exception) {
            call.resolve(JSObject().put("requested", false).put("granted", false))
        }
    }

    @PluginMethod
    fun showFloatingLyrics(call: PluginCall) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(context)) {
            call.resolve(JSObject().put("shown", false))
            return
        }
        val text = call.getString("text") ?: ""
        val intent = Intent(context, NexusFloatingLyricsService::class.java).apply {
            putExtra("text", text)
        }
        context.startService(intent)
        call.resolve(JSObject().put("shown", true))
    }

    @PluginMethod
    fun updateFloatingLyrics(call: PluginCall) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(context)) {
            call.resolve()
            return
        }
        val text = call.getString("text") ?: ""
        val intent = Intent(context, NexusFloatingLyricsService::class.java).apply {
            putExtra("text", text)
        }
        context.startService(intent)
        call.resolve()
    }

    @PluginMethod
    fun hideFloatingLyrics(call: PluginCall) {
        context.stopService(Intent(context, NexusFloatingLyricsService::class.java))
        call.resolve()
    }
}

class NexusFloatingLyricsService : Service() {
    private var windowManager: WindowManager? = null
    private var lyricsView: TextView? = null
    private var params: WindowManager.LayoutParams? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        windowManager = getSystemService(Context.WINDOW_SERVICE) as? WindowManager
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val text = intent?.getStringExtra("text").orEmpty()
        if (text.isBlank()) {
            stopSelf()
            return START_NOT_STICKY
        }
        ensureOverlayView()
        lyricsView?.text = text
        return START_NOT_STICKY
    }

    private fun ensureOverlayView() {
        if (lyricsView != null || windowManager == null) return
        val overlayType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        } else {
            @Suppress("DEPRECATION")
            WindowManager.LayoutParams.TYPE_PHONE
        }

        val lp = WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            overlayType,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.TOP or Gravity.CENTER_HORIZONTAL
            y = 140
        }

        val tv = TextView(this).apply {
            setTextColor(Color.WHITE)
            textSize = 14f
            setPadding(36, 20, 36, 20)
            maxLines = 2
            background = GradientDrawable().apply {
                setColor(Color.argb(215, 14, 12, 20))
                cornerRadius = 40f
                setStroke(2, Color.argb(120, 255, 46, 76))
            }
        }

        var initialX = 0
        var initialY = 0
        var touchX = 0f
        var touchY = 0f
        tv.setOnTouchListener { _, event ->
            when (event.action) {
                MotionEvent.ACTION_DOWN -> {
                    initialX = lp.x
                    initialY = lp.y
                    touchX = event.rawX
                    touchY = event.rawY
                    true
                }
                MotionEvent.ACTION_MOVE -> {
                    lp.x = initialX + (event.rawX - touchX).toInt()
                    lp.y = initialY + (event.rawY - touchY).toInt()
                    windowManager?.updateViewLayout(tv, lp)
                    true
                }
                else -> false
            }
        }

        params = lp
        lyricsView = tv
        try {
            windowManager?.addView(tv, lp)
        } catch (_: Exception) {
            lyricsView = null
        }
    }

    override fun onDestroy() {
        lyricsView?.let {
            try {
                windowManager?.removeView(it)
            } catch (_: Exception) {
                // ignore
            }
        }
        lyricsView = null
        super.onDestroy()
    }
}
