package app.nexusmedia.plugins

import android.Manifest
import android.app.Activity
import android.content.ContentResolver
import android.content.ContentUris
import android.content.Context
import android.content.Intent
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import android.provider.Settings
import androidx.activity.result.ActivityResult
import androidx.documentfile.provider.DocumentFile
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback

@CapacitorPlugin(
    name = "MediaStore",
    permissions = [
        Permission(
            alias = "mediaAudio",
            strings = [Manifest.permission.READ_MEDIA_AUDIO]
        ),
        Permission(
            alias = "mediaVideo",
            strings = [Manifest.permission.READ_MEDIA_VIDEO]
        ),
        Permission(
            alias = "mediaImages",
            strings = [Manifest.permission.READ_MEDIA_IMAGES]
        ),
        Permission(
            alias = "legacyStorage",
            strings = [Manifest.permission.READ_EXTERNAL_STORAGE]
        )
    ]
)
class NexusMediaStorePlugin : Plugin() {

    companion object {
        private const val PREFS_NAME = "nexus_media_saf_prefs"
        private const val KEY_SAF_URIS = "persisted_saf_uris"
        private const val KEY_KNOWN_URIS = "known_media_uris"
    }

    private fun hasAudioPermission(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            getPermissionState("mediaAudio") == PermissionState.GRANTED
        } else {
            getPermissionState("legacyStorage") == PermissionState.GRANTED
        }
    }

    private fun hasVideoPermission(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            getPermissionState("mediaVideo") == PermissionState.GRANTED
        } else {
            getPermissionState("legacyStorage") == PermissionState.GRANTED
        }
    }

    private fun hasImagesPermission(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            getPermissionState("mediaImages") == PermissionState.GRANTED
        } else {
            getPermissionState("legacyStorage") == PermissionState.GRANTED
        }
    }

    private fun ensurePermission(alias33Plus: String, call: PluginCall, callbackName: String): Boolean {
        val targetAlias = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) alias33Plus else "legacyStorage"
        if (getPermissionState(targetAlias) == PermissionState.GRANTED) {
            return true
        }
        requestPermissionForAlias(targetAlias, call, callbackName)
        return false
    }

    @PluginMethod
    fun scanAudio(call: PluginCall) {
        if (!ensurePermission("mediaAudio", call, "audioPermissionCallback")) return
        performAudioScan(call)
    }

    @PermissionCallback
    private fun audioPermissionCallback(call: PluginCall) {
        if (!hasAudioPermission()) {
            call.reject("Permissão de leitura de áudio negada pelo usuário.")
            return
        }
        performAudioScan(call)
    }

    private fun performAudioScan(call: PluginCall) {
        val minDurationMs = call.getInt("minDurationMs", 3000) ?: 3000
        val minSizeBytes = call.getLong("minSizeBytes", 16384L) ?: 16384L
        val includeAllAudio = call.getBoolean("includeAllAudio", true) ?: true

        val tracks = JSArray()
        val knownUris = mutableSetOf<String>()
        val resolver: ContentResolver = context.contentResolver

        val projection = mutableListOf(
            MediaStore.Audio.Media._ID,
            MediaStore.Audio.Media.DISPLAY_NAME,
            MediaStore.Audio.Media.MIME_TYPE,
            MediaStore.Audio.Media.ARTIST,
            MediaStore.Audio.Media.ALBUM,
            MediaStore.Audio.Media.DURATION,
            MediaStore.Audio.Media.SIZE,
            MediaStore.Audio.Media.DATE_MODIFIED
        )
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            projection.add(MediaStore.Audio.Media.RELATIVE_PATH)
        }

        val selection = if (includeAllAudio) {
            "${MediaStore.Audio.Media.IS_RINGTONE} == 0 AND ${MediaStore.Audio.Media.IS_NOTIFICATION} == 0 AND ${MediaStore.Audio.Media.IS_ALARM} == 0 AND ${MediaStore.Audio.Media.SIZE} >= ?"
        } else {
            "${MediaStore.Audio.Media.IS_MUSIC} != 0 AND ${MediaStore.Audio.Media.SIZE} >= ?"
        }
        val selectionArgs = arrayOf(minSizeBytes.toString())

        resolver.query(
            MediaStore.Audio.Media.EXTERNAL_CONTENT_URI,
            projection.toTypedArray(),
            selection,
            selectionArgs,
            "${MediaStore.Audio.Media.DATE_MODIFIED} DESC"
        )?.use { cursor ->
            val idIdx = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media._ID)
            val nameIdx = cursor.getColumnIndex(MediaStore.Audio.Media.DISPLAY_NAME)
            val mimeIdx = cursor.getColumnIndex(MediaStore.Audio.Media.MIME_TYPE)
            val artistIdx = cursor.getColumnIndex(MediaStore.Audio.Media.ARTIST)
            val albumIdx = cursor.getColumnIndex(MediaStore.Audio.Media.ALBUM)
            val durIdx = cursor.getColumnIndex(MediaStore.Audio.Media.DURATION)
            val sizeIdx = cursor.getColumnIndex(MediaStore.Audio.Media.SIZE)
            val modIdx = cursor.getColumnIndex(MediaStore.Audio.Media.DATE_MODIFIED)
            val relIdx = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                cursor.getColumnIndex(MediaStore.Audio.Media.RELATIVE_PATH)
            } else -1

            while (cursor.moveToNext()) {
                val duration = if (durIdx >= 0) cursor.getLong(durIdx) else 0L
                if (duration in 1 until minDurationMs) continue

                val id = cursor.getLong(idIdx)
                val contentUri = ContentUris.withAppendedId(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, id).toString()
                knownUris.add(contentUri)

                val item = JSObject().apply {
                    put("uri", contentUri)
                    put("displayName", (if (nameIdx >= 0) cursor.getString(nameIdx) else null) ?: "faixa_$id")
                    put("mimeType", (if (mimeIdx >= 0) cursor.getString(mimeIdx) else null) ?: "audio/*")
                    put("artist", (if (artistIdx >= 0) cursor.getString(artistIdx) else null) ?: "Artista Desconhecido")
                    put("album", (if (albumIdx >= 0) cursor.getString(albumIdx) else null) ?: "Álbum Desconhecido")
                    put("durationMs", duration)
                    put("sizeBytes", if (sizeIdx >= 0) cursor.getLong(sizeIdx) else 0L)
                    put("dateModifiedSec", if (modIdx >= 0) cursor.getLong(modIdx) else 0L)
                    if (relIdx >= 0) {
                        put("relativePath", cursor.getString(relIdx) ?: "")
                    }
                }
                tracks.put(item)
            }
        }

        saveKnownMediaUris(knownUris)
        call.resolve(JSObject().apply { put("tracks", tracks) })
    }

    @PluginMethod
    fun scanVideo(call: PluginCall) {
        if (!ensurePermission("mediaVideo", call, "videoPermissionCallback")) return
        performVideoScan(call)
    }

    @PermissionCallback
    private fun videoPermissionCallback(call: PluginCall) {
        if (!hasVideoPermission()) {
            call.reject("Permissão de leitura de vídeos negada pelo usuário.")
            return
        }
        performVideoScan(call)
    }

    private fun performVideoScan(call: PluginCall) {
        val minSizeBytes = call.getLong("minSizeBytes", 65536L) ?: 65536L
        val videos = JSArray()
        val resolver = context.contentResolver

        val projection = mutableListOf(
            MediaStore.Video.Media._ID,
            MediaStore.Video.Media.DISPLAY_NAME,
            MediaStore.Video.Media.MIME_TYPE,
            MediaStore.Video.Media.DURATION,
            MediaStore.Video.Media.SIZE,
            MediaStore.Video.Media.DATE_MODIFIED
        )
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            projection.add(MediaStore.Video.Media.RELATIVE_PATH)
        }

        resolver.query(
            MediaStore.Video.Media.EXTERNAL_CONTENT_URI,
            projection.toTypedArray(),
            "${MediaStore.Video.Media.SIZE} >= ?",
            arrayOf(minSizeBytes.toString()),
            "${MediaStore.Video.Media.DATE_MODIFIED} DESC"
        )?.use { cursor ->
            val idIdx = cursor.getColumnIndexOrThrow(MediaStore.Video.Media._ID)
            val nameIdx = cursor.getColumnIndexOrThrow(MediaStore.Video.Media.DISPLAY_NAME)
            val mimeIdx = cursor.getColumnIndexOrThrow(MediaStore.Video.Media.MIME_TYPE)
            val durIdx = cursor.getColumnIndexOrThrow(MediaStore.Video.Media.DURATION)
            val sizeIdx = cursor.getColumnIndexOrThrow(MediaStore.Video.Media.SIZE)
            val modIdx = cursor.getColumnIndexOrThrow(MediaStore.Video.Media.DATE_MODIFIED)
            val relIdx = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                cursor.getColumnIndex(MediaStore.Video.Media.RELATIVE_PATH)
            } else -1

            while (cursor.moveToNext()) {
                val id = cursor.getLong(idIdx)
                val contentUri = ContentUris.withAppendedId(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, id).toString()
                val item = JSObject().apply {
                    put("uri", contentUri)
                    put("displayName", cursor.getString(nameIdx) ?: "video_$id")
                    put("mimeType", cursor.getString(mimeIdx) ?: "video/mp4")
                    put("durationMs", cursor.getLong(durIdx))
                    put("sizeBytes", cursor.getLong(sizeIdx))
                    put("dateModifiedSec", cursor.getLong(modIdx))
                    if (relIdx >= 0) {
                        put("relativePath", cursor.getString(relIdx) ?: "")
                    }
                }
                videos.put(item)
            }
        }

        call.resolve(JSObject().apply { put("videos", videos) })
    }

    @PluginMethod
    fun scanImages(call: PluginCall) {
        if (!ensurePermission("mediaImages", call, "imagesPermissionCallback")) return
        performImageScan(call)
    }

    @PermissionCallback
    private fun imagesPermissionCallback(call: PluginCall) {
        if (!hasImagesPermission()) {
            call.reject("Permissão de leitura de imagens negada pelo usuário.")
            return
        }
        performImageScan(call)
    }

    private fun performImageScan(call: PluginCall) {
        val minSizeBytes = call.getLong("minSizeBytes", 4096L) ?: 4096L
        val images = JSArray()
        val resolver = context.contentResolver

        val projection = mutableListOf(
            MediaStore.Images.Media._ID,
            MediaStore.Images.Media.DISPLAY_NAME,
            MediaStore.Images.Media.MIME_TYPE,
            MediaStore.Images.Media.SIZE,
            MediaStore.Images.Media.DATE_MODIFIED
        )
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            projection.add(MediaStore.Images.Media.RELATIVE_PATH)
        }

        resolver.query(
            MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
            projection.toTypedArray(),
            "${MediaStore.Images.Media.SIZE} >= ?",
            arrayOf(minSizeBytes.toString()),
            "${MediaStore.Images.Media.DATE_MODIFIED} DESC"
        )?.use { cursor ->
            val idIdx = cursor.getColumnIndexOrThrow(MediaStore.Images.Media._ID)
            val nameIdx = cursor.getColumnIndexOrThrow(MediaStore.Images.Media.DISPLAY_NAME)
            val mimeIdx = cursor.getColumnIndexOrThrow(MediaStore.Images.Media.MIME_TYPE)
            val sizeIdx = cursor.getColumnIndexOrThrow(MediaStore.Images.Media.SIZE)
            val modIdx = cursor.getColumnIndexOrThrow(MediaStore.Images.Media.DATE_MODIFIED)
            val relIdx = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                cursor.getColumnIndex(MediaStore.Images.Media.RELATIVE_PATH)
            } else -1

            while (cursor.moveToNext()) {
                val id = cursor.getLong(idIdx)
                val contentUri = ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, id).toString()
                val item = JSObject().apply {
                    put("uri", contentUri)
                    put("displayName", cursor.getString(nameIdx) ?: "imagem_$id")
                    put("mimeType", cursor.getString(mimeIdx) ?: "image/*")
                    put("sizeBytes", cursor.getLong(sizeIdx))
                    put("dateModifiedSec", cursor.getLong(modIdx))
                    if (relIdx >= 0) {
                        put("relativePath", cursor.getString(relIdx) ?: "")
                    }
                }
                images.put(item)
            }
        }

        call.resolve(JSObject().apply { put("images", images) })
    }

    @PluginMethod
    fun queryChangedMedia(call: PluginCall) {
        if (!hasAudioPermission()) {
            call.reject("Permissão de leitura de mídia não concedida.")
            return
        }
        val sinceEpochSec = call.getLong("sinceEpochSec", 0L) ?: 0L
        val includeAllAudio = call.getBoolean("includeAllAudio", true) ?: true
        val addedOrModified = JSArray()
        val currentLiveUris = mutableSetOf<String>()
        val resolver = context.contentResolver

        val projection = mutableListOf(
            MediaStore.Audio.Media._ID,
            MediaStore.Audio.Media.DISPLAY_NAME,
            MediaStore.Audio.Media.MIME_TYPE,
            MediaStore.Audio.Media.ARTIST,
            MediaStore.Audio.Media.ALBUM,
            MediaStore.Audio.Media.DURATION,
            MediaStore.Audio.Media.SIZE,
            MediaStore.Audio.Media.DATE_MODIFIED
        )
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            projection.add(MediaStore.Audio.Media.RELATIVE_PATH)
        }

        val selection = if (includeAllAudio) {
            "${MediaStore.Audio.Media.IS_RINGTONE} == 0 AND ${MediaStore.Audio.Media.IS_NOTIFICATION} == 0 AND ${MediaStore.Audio.Media.IS_ALARM} == 0"
        } else {
            "${MediaStore.Audio.Media.IS_MUSIC} != 0"
        }

        resolver.query(
            MediaStore.Audio.Media.EXTERNAL_CONTENT_URI,
            projection.toTypedArray(),
            selection,
            null,
            "${MediaStore.Audio.Media.DATE_MODIFIED} DESC"
        )?.use { cursor ->
            val idIdx = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media._ID)
            val nameIdx = cursor.getColumnIndex(MediaStore.Audio.Media.DISPLAY_NAME)
            val mimeIdx = cursor.getColumnIndex(MediaStore.Audio.Media.MIME_TYPE)
            val artistIdx = cursor.getColumnIndex(MediaStore.Audio.Media.ARTIST)
            val albumIdx = cursor.getColumnIndex(MediaStore.Audio.Media.ALBUM)
            val durIdx = cursor.getColumnIndex(MediaStore.Audio.Media.DURATION)
            val sizeIdx = cursor.getColumnIndex(MediaStore.Audio.Media.SIZE)
            val modIdx = cursor.getColumnIndex(MediaStore.Audio.Media.DATE_MODIFIED)
            val relIdx = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                cursor.getColumnIndex(MediaStore.Audio.Media.RELATIVE_PATH)
            } else -1

            while (cursor.moveToNext()) {
                val id = cursor.getLong(idIdx)
                val uriStr = ContentUris.withAppendedId(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, id).toString()
                currentLiveUris.add(uriStr)

                val modifiedSec = if (modIdx >= 0) cursor.getLong(modIdx) else 0L
                if (modifiedSec >= sinceEpochSec) {
                    val obj = JSObject().apply {
                        put("uri", uriStr)
                        put("displayName", (if (nameIdx >= 0) cursor.getString(nameIdx) else null) ?: "faixa_$id")
                        put("mimeType", (if (mimeIdx >= 0) cursor.getString(mimeIdx) else null) ?: "audio/*")
                        put("artist", (if (artistIdx >= 0) cursor.getString(artistIdx) else null) ?: "Artista Desconhecido")
                        put("album", (if (albumIdx >= 0) cursor.getString(albumIdx) else null) ?: "Álbum Desconhecido")
                        put("durationMs", if (durIdx >= 0) cursor.getLong(durIdx) else 0L)
                        put("sizeBytes", if (sizeIdx >= 0) cursor.getLong(sizeIdx) else 0L)
                        put("dateModifiedSec", modifiedSec)
                        if (relIdx >= 0) {
                            put("relativePath", cursor.getString(relIdx) ?: "")
                        }
                    }
                    addedOrModified.put(obj)
                }
            }
        }

        val previousUris = loadKnownMediaUris()
        val removedUris = JSArray()
        for (oldUri in previousUris) {
            if (!currentLiveUris.contains(oldUri)) {
                removedUris.put(oldUri)
            }
        }
        saveKnownMediaUris(currentLiveUris)

        call.resolve(
            JSObject().apply {
                put("addedOrModified", addedOrModified)
                put("removedUris", removedUris)
            }
        )
    }

    @PluginMethod
    fun openSafDirectory(call: PluginCall) {
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).apply {
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            addFlags(Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION)
        }
        startActivityForResult(call, intent, "safDirectoryResult")
    }

    @ActivityCallback
    private fun safDirectoryResult(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        if (result.resultCode != Activity.RESULT_OK) {
            call.resolve(JSObject().apply { put("cancelled", true) })
            return
        }
        val treeUri = result.data?.data
        if (treeUri == null) {
            call.reject("URI da pasta SAF ausente.")
            return
        }

        val takeFlags = (result.data?.flags ?: 0) and Intent.FLAG_GRANT_READ_URI_PERMISSION
        context.contentResolver.takePersistableUriPermission(
            treeUri,
            if (takeFlags != 0) takeFlags else Intent.FLAG_GRANT_READ_URI_PERMISSION
        )
        storeSafUri(treeUri.toString())

        val entries = JSArray()
        val rootDoc = DocumentFile.fromTreeUri(context, treeUri)
        if (rootDoc != null) {
            walkSafTree(rootDoc, rootDoc.name ?: "Pasta", entries, 0)
        }

        call.resolve(
            JSObject().apply {
                put("uri", treeUri.toString())
                put("folderName", rootDoc?.name ?: "Pasta")
                put("persisted", true)
                put("entries", entries)
            }
        )
    }

    private fun walkSafTree(node: DocumentFile, prefix: String, out: JSArray, depth: Int) {
        if (depth > 8) return
        for (child in node.listFiles()) {
            val childName = child.name ?: continue
            val relPath = "$prefix/$childName"
            if (child.isDirectory) {
                walkSafTree(child, relPath, out, depth + 1)
            } else if (child.isFile) {
                out.put(
                    JSObject().apply {
                        put("uri", child.uri.toString())
                        put("displayName", childName)
                        put("relativePath", relPath)
                        put("mimeType", child.type ?: "application/octet-stream")
                        put("sizeBytes", child.length())
                        put("dateModifiedSec", child.lastModified() / 1000L)
                    }
                )
            }
        }
    }

    @PluginMethod
    fun persistSafTreeUri(call: PluginCall) {
        val uriStr = call.getString("uri")
        if (uriStr.isNullOrBlank()) {
            call.reject("Parâmetro 'uri' obrigatório.")
            return
        }
        try {
            val parsed = Uri.parse(uriStr)
            context.contentResolver.takePersistableUriPermission(
                parsed,
                Intent.FLAG_GRANT_READ_URI_PERMISSION
            )
            storeSafUri(uriStr)
            call.resolve(JSObject().apply { put("persisted", true) })
        } catch (ex: Exception) {
            call.resolve(JSObject().apply {
                put("persisted", false)
                put("reason", ex.localizedMessage ?: "Falha ao persistir URI SAF.")
            })
        }
    }

    @PluginMethod
    fun getPersistedSafTreeUris(call: PluginCall) {
        val uris = JSArray()
        val activePerms = context.contentResolver.persistedUriPermissions
            .filter { it.isReadPermission }
            .map { it.uri.toString() }
        for (u in activePerms) {
            uris.put(u)
        }
        call.resolve(JSObject().apply { put("uris", uris) })
    }

    @PluginMethod
    fun setAsRingtone(call: PluginCall) {
        val uriStr = call.getString("uri")
        if (uriStr.isNullOrBlank()) {
            call.reject("URI da faixa obrigatória para definir toque.")
            return
        }
        if (!Settings.System.canWrite(context)) {
            call.resolve(
                JSObject().apply {
                    put("granted", false)
                    put(
                        "reason",
                        "Ative 'Modificar configurações do sistema' (WRITE_SETTINGS) nas permissões do Android para definir toques."
                    )
                }
            )
            return
        }
        try {
            val targetUri = Uri.parse(uriStr)
            RingtoneManager.setActualDefaultRingtoneUri(
                context,
                RingtoneManager.TYPE_RINGTONE,
                targetUri
            )
            call.resolve(JSObject().apply { put("granted", true) })
        } catch (ex: Exception) {
            call.resolve(
                JSObject().apply {
                    put("granted", false)
                    put("reason", ex.localizedMessage ?: "Falha ao aplicar toque do sistema.")
                }
            )
        }
    }

    private fun storeSafUri(uriStr: String) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val existing = prefs.getStringSet(KEY_SAF_URIS, emptySet())?.toMutableSet() ?: mutableSetOf()
        existing.add(uriStr)
        prefs.edit().putStringSet(KEY_SAF_URIS, existing).apply()
    }

    private fun saveKnownMediaUris(uris: Set<String>) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        prefs.edit().putStringSet(KEY_KNOWN_URIS, uris).apply()
    }

    private fun loadKnownMediaUris(): Set<String> {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        return prefs.getStringSet(KEY_KNOWN_URIS, emptySet()) ?: emptySet()
    }
}
