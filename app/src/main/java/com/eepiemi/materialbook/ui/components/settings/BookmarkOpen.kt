package com.eepiemi.materialbook.ui.components.settings

import java.net.URI

/**
 * A bookmark saved without the post's own link: its address is the Facebook home page plus the
 * pb_post marker that keeps it unique. Opening it only reloads the feed, never the post.
 * (A marker on an author's page link still opens that page, so it is not counted here.)
 */
internal fun isHomeOnlyBookmark(url: String): Boolean {
    val uri = runCatching { URI(url) }.getOrNull() ?: return false
    val marked = uri.rawQuery?.split('&')?.any { it.startsWith("pb_post=") } == true
    return marked && uri.rawPath.orEmpty().trim('/').isEmpty()
}
