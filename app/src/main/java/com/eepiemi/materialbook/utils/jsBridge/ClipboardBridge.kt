package com.eepiemi.materialbook.utils.jsBridge

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.util.Base64
import android.webkit.JavascriptInterface
import com.eepiemi.materialbook.utils.showToast
import androidx.core.content.FileProvider
import com.eepiemi.materialbook.R
import com.eepiemi.materialbook.bookmarks.BookmarkOps
import com.eepiemi.materialbook.bookmarks.BookmarkStore
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream

class ClipboardBridge(private val context: Context) {
    @JavascriptInterface
    fun copyText(text: String) {
        runCatching {
            val clipboardManager = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
            val clip = ClipData.newPlainText("text", text)
            clipboardManager.setPrimaryClip(clip)
            context.showToast(context.getString(R.string.text_copied_to_clipboard))
        }
    }

    /**
     * The page's "Save to PureBook" menu row. [json] is {url, title, author, source, text, postedAt, folder, tags}; only
     * an https Facebook link is kept, and a post that is already saved is updated instead of added twice.
     */
    @JavascriptInterface
    fun saveBookmark(json: String) {
        runCatching {
            if (json.length > MAX_BOOKMARK_JSON) return
            val o = JSONObject(json)
            val url = o.optString("url").trim()
            if (!url.startsWith("https://") || !BookmarkOps.isFacebookUrl(url)) return
            val tags = o.optJSONArray("tags")
                ?.let { arr -> (0 until arr.length()).map { arr.optString(it) } }
                .orEmpty()
                .take(MAX_TAGS_PER_BOOKMARK)
            val before = BookmarkStore.load(context)
            val after = BookmarkOps.add(
                before, url, o.optString("title"), o.optString("folder").take(MAX_FOLDER_NAME), System.currentTimeMillis(),
                tags = tags,
                note = o.optString("note"),
                author = o.optString("author"),
                source = o.optString("source"),
                text = o.optString("text"),
                postedAt = o.optLong("postedAt"),
            )
            BookmarkStore.save(context, after)
            val message = if (after.size > before.size) R.string.bookmarks_saved_to else R.string.bookmarks_updated
            context.showToast(context.getString(message))
        }
    }

    /**
     * The folders and tags that exist, for the save sheet in the page: {"folders": [...], "tags": [...]}. Not offered
     * to the page as a JavaScript interface; the page asks with a bookmarkMeta message and gets the answer back.
     */
    fun bookmarkMeta(): String =
        runCatching {
            val list = BookmarkStore.load(context)
            JSONObject()
                .put("folders", JSONArray(BookmarkOps.folders(list).take(MAX_META_FOLDERS)))
                .put("tags", JSONArray(BookmarkOps.allTags(list).take(MAX_META_TAGS).map { it.first }))
                .toString()
        }.getOrDefault("{}")

    @JavascriptInterface
    fun copyImageToClipboard(base64Data: String, mimeType: String) {
        runCatching {
            if (!base64Data.contains(",")) {
                context.showToast(context.getString(R.string.copy_failed_invalid_data))
                return
            }

            val data = Base64.decode(base64Data.split(",")[1], Base64.DEFAULT)

            // Decode bitmap to verify it's a valid image
            val bitmap = BitmapFactory.decodeByteArray(data, 0, data.size)
            if (bitmap == null) {
                context.showToast(context.getString(R.string.copy_failed_invalid_image))
                return
            }

            val clipboardManager = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager

            // Create a temporary file to hold the image
            val cacheDir = File(context.cacheDir, "clipboard_images")
            if (!cacheDir.exists()) {
                cacheDir.mkdirs()
            }

            // Clean up old cached images
            cacheDir.listFiles()?.forEach { file ->
                if (System.currentTimeMillis() - file.lastModified() > 3600000) { // 1 hour
                    file.delete()
                }
            }

            // Save as PNG for maximum compatibility across apps
            val imageFile = File(cacheDir, "clipboard_${System.currentTimeMillis()}.png")
            FileOutputStream(imageFile).use { outputStream ->
                bitmap.compress(Bitmap.CompressFormat.PNG, 100, outputStream)
            }

            val contentUri: Uri = FileProvider.getUriForFile(
                context,
                "${context.packageName}.fileprovider",
                imageFile
            )

            val clip = ClipData.newUri(context.contentResolver, "Image", contentUri)
            clipboardManager.setPrimaryClip(clip)

            context.showToast(context.getString(R.string.image_copied_to_clipboard))
        }.onFailure {
            context.showToast(context.getString(R.string.failed_to_copy_image))
        }
    }

    private companion object {
        const val MAX_BOOKMARK_JSON = 20_000
        const val MAX_TAGS_PER_BOOKMARK = 20
        const val MAX_FOLDER_NAME = 60
        const val MAX_META_FOLDERS = 100
        const val MAX_META_TAGS = 80
    }
}
