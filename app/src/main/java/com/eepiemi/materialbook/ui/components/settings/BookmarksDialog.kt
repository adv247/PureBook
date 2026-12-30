package com.eepiemi.materialbook.ui.components.settings

import android.content.Context
import android.content.Intent
import android.widget.Toast
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBackIos
import androidx.compose.material.icons.filled.Bookmark
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.PushPin
import androidx.compose.material.icons.outlined.PushPin
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.core.net.toUri
import com.eepiemi.materialbook.MainActivity
import com.eepiemi.materialbook.R
import com.eepiemi.materialbook.bookmarks.Bookmark
import com.eepiemi.materialbook.bookmarks.BookmarkOps
import com.eepiemi.materialbook.bookmarks.BookmarkStore
import com.eepiemi.materialbook.utils.LinkResolver
import com.eepiemi.materialbook.utils.cleanLink

/** What the add / edit box shows; [id] is null for a page that is not saved yet. */
private data class BookmarkDraft(val id: Long?, val url: String, val title: String, val folder: String)

/**
 * Opens a saved link. Facebook links go back to the app's own page through the VIEW intent that
 * MainActivity already handles; any other link is cleaned and opened by LinkResolver (store app,
 * Custom Tab or browser).
 */
fun openBookmark(context: Context, url: String) {
    if (BookmarkOps.isFacebookUrl(url)) {
        context.startActivity(
            Intent(context, MainActivity::class.java)
                .setAction(Intent.ACTION_VIEW)
                .setData(url.toUri())
                .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT),
        )
    } else {
        LinkResolver.open(context, url, viaTab = true)
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun BookmarksDialog(
    pageUrl: String?,
    onDismiss: () -> Unit,
    onOpen: (String) -> Unit,
) {
    val context = LocalContext.current
    var items by remember { mutableStateOf(BookmarkStore.load(context)) }
    var folder by rememberSaveable { mutableStateOf<String?>(null) }
    var editor by remember { mutableStateOf<BookmarkDraft?>(null) }
    var deleting by remember { mutableStateOf<Bookmark?>(null) }

    fun commit(next: List<Bookmark>) {
        items = next
        BookmarkStore.save(context, next)
    }

    val folders = BookmarkOps.folders(items)
    val activeFolder = folder?.takeIf { it in folders }
    val visible = BookmarkOps.sorted(BookmarkOps.inFolder(items, activeFolder))
    val savable = pageUrl?.takeIf { it.startsWith("http", ignoreCase = true) }?.let { cleanLink(it) }

    Dialog(
        properties = DialogProperties(usePlatformDefaultWidth = false),
        onDismissRequest = onDismiss,
    ) {
        Scaffold(
            modifier = Modifier.fillMaxSize(),
            topBar = {
                Box(
                    Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 12.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    IconButton(
                        modifier = Modifier.align(Alignment.TopStart).size(22.dp),
                        onClick = onDismiss,
                    ) { Icon(Icons.AutoMirrored.Default.ArrowBackIos, "back button") }
                    Text(
                        stringResource(R.string.bookmarks_title),
                        style = MaterialTheme.typography.titleLarge,
                        modifier = Modifier.align(Alignment.Center),
                    )
                }
            },
        ) { padding ->
            Column(
                modifier = Modifier.padding(padding).padding(horizontal = 16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Button(
                    enabled = savable != null,
                    onClick = {
                        savable?.let { url ->
                            val existing = items.firstOrNull { BookmarkOps.sameUrl(it.url, url) }
                            editor = if (existing != null) {
                                BookmarkDraft(existing.id, url, existing.title, existing.folder)
                            } else {
                                BookmarkDraft(null, url, BookmarkOps.titleFor(url), "")
                            }
                        }
                    },
                    modifier = Modifier.fillMaxWidth(),
                ) { Text(stringResource(R.string.bookmarks_save_page)) }

                if (folders.isNotEmpty()) {
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        item {
                            FilterChip(
                                selected = activeFolder == null,
                                onClick = { folder = null },
                                label = { Text(stringResource(R.string.bookmarks_all)) },
                            )
                        }
                        items(folders) { name ->
                            FilterChip(
                                selected = activeFolder == name,
                                onClick = { folder = name },
                                label = { Text(name) },
                            )
                        }
                    }
                }

                if (visible.isEmpty()) {
                    Text(
                        stringResource(R.string.bookmarks_empty),
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(top = 24.dp),
                    )
                } else {
                    LazyColumn(
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                        contentPadding = PaddingValues(bottom = 24.dp),
                    ) {
                        items(visible, key = { it.id }) { bookmark ->
                            BookmarkRow(
                                bookmark = bookmark,
                                onOpen = { onOpen(bookmark.url) },
                                onPin = { commit(BookmarkOps.togglePin(items, bookmark.id)) },
                                onEdit = {
                                    editor = BookmarkDraft(bookmark.id, bookmark.url, bookmark.title, bookmark.folder)
                                },
                                onDelete = { deleting = bookmark },
                            )
                        }
                    }
                }
            }
        }
    }

    editor?.let { draft ->
        var title by remember(draft) { mutableStateOf(draft.title) }
        var folderText by remember(draft) { mutableStateOf(draft.folder) }
        AlertDialog(
            onDismissRequest = { editor = null },
            title = { Text(stringResource(R.string.bookmarks_edit_title)) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = title,
                        onValueChange = { title = it },
                        singleLine = true,
                        label = { Text(stringResource(R.string.bookmarks_field_title)) },
                    )
                    OutlinedTextField(
                        value = folderText,
                        onValueChange = { folderText = it },
                        singleLine = true,
                        label = { Text(stringResource(R.string.bookmarks_field_folder)) },
                    )
                    Text(
                        draft.url,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            },
            confirmButton = {
                TextButton(onClick = {
                    val id = draft.id
                    commit(
                        if (id == null) {
                            BookmarkOps.add(items, draft.url, title, folderText, System.currentTimeMillis())
                        } else {
                            BookmarkOps.update(items, id, title, folderText)
                        },
                    )
                    editor = null
                    Toast.makeText(context, R.string.bookmarks_saved_toast, Toast.LENGTH_SHORT).show()
                }) { Text(stringResource(R.string.bookmarks_save)) }
            },
            dismissButton = {
                TextButton(onClick = { editor = null }) { Text(stringResource(R.string.bookmarks_cancel)) }
            },
        )
    }

    deleting?.let { bookmark ->
        AlertDialog(
            onDismissRequest = { deleting = null },
            title = { Text(stringResource(R.string.bookmarks_delete_title)) },
            text = { Text(bookmark.title, maxLines = 2, overflow = TextOverflow.Ellipsis) },
            confirmButton = {
                TextButton(onClick = {
                    commit(BookmarkOps.remove(items, bookmark.id))
                    deleting = null
                }) { Text(stringResource(R.string.bookmarks_delete)) }
            },
            dismissButton = {
                TextButton(onClick = { deleting = null }) { Text(stringResource(R.string.bookmarks_cancel)) }
            },
        )
    }
}

@Composable
private fun BookmarkRow(
    bookmark: Bookmark,
    onOpen: () -> Unit,
    onPin: () -> Unit,
    onEdit: () -> Unit,
    onDelete: () -> Unit,
) {
    Surface(
        shape = RoundedCornerShape(20.dp),
        color = MaterialTheme.colorScheme.surfaceContainer,
        modifier = Modifier.fillMaxWidth().clickable(onClick = onOpen),
    ) {
        Row(
            modifier = Modifier.padding(start = 16.dp, top = 8.dp, bottom = 8.dp, end = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Icon(Icons.Default.Bookmark, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
            Column(Modifier.weight(1f)) {
                Text(
                    bookmark.title,
                    style = MaterialTheme.typography.titleMedium,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    bookmark.url,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                if (bookmark.folder.isNotBlank()) {
                    Text(
                        bookmark.folder,
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.primary,
                    )
                }
            }
            IconButton(onClick = onPin) {
                Icon(
                    if (bookmark.pinned) Icons.Default.PushPin else Icons.Outlined.PushPin,
                    contentDescription = stringResource(if (bookmark.pinned) R.string.bookmarks_unpin else R.string.bookmarks_pin),
                )
            }
            IconButton(onClick = onEdit) {
                Icon(Icons.Default.Edit, contentDescription = stringResource(R.string.bookmarks_edit))
            }
            IconButton(onClick = onDelete) {
                Icon(Icons.Default.Delete, contentDescription = stringResource(R.string.bookmarks_delete))
            }
        }
    }
}
