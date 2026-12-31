package com.eepiemi.materialbook.ui.components.settings

import android.content.ClipData
import android.content.ClipboardManager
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
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBackIos
import androidx.compose.material.icons.filled.Clear
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.DateRange
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.FilterList
import androidx.compose.material.icons.filled.PushPin
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.outlined.PushPin
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.DateRangePicker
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
import androidx.compose.material3.rememberDateRangePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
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
import com.eepiemi.materialbook.bookmarks.BookmarkFilter
import com.eepiemi.materialbook.bookmarks.BookmarkOps
import com.eepiemi.materialbook.bookmarks.BookmarkStore
import com.eepiemi.materialbook.bookmarks.DateField
import com.eepiemi.materialbook.bookmarks.DatePreset
import com.eepiemi.materialbook.bookmarks.GroupBy
import com.eepiemi.materialbook.utils.LinkResolver
import com.eepiemi.materialbook.utils.cleanLink
import java.text.DateFormat
import java.util.Date

/** What the add / edit box shows; [id] is null for a page that is not saved yet. */
private data class BookmarkDraft(
    val id: Long?,
    val url: String,
    val title: String,
    val folder: String,
    val tags: List<String>,
    val note: String,
)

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

fun copyBookmarkLink(context: Context, url: String) {
    context.getSystemService(ClipboardManager::class.java)?.setPrimaryClip(ClipData.newPlainText("link", url))
    Toast.makeText(context, R.string.bookmarks_link_copied, Toast.LENGTH_SHORT).show()
}

private fun toggleTag(tags: Set<String>, tag: String): Set<String> =
    if (tags.any { it.equals(tag, ignoreCase = true) }) {
        tags.filterNot { it.equals(tag, ignoreCase = true) }.toSet()
    } else {
        tags + tag
    }

@Composable
private fun presetLabel(preset: DatePreset): String = stringResource(
    when (preset) {
        DatePreset.TODAY -> R.string.bookmarks_today
        DatePreset.LAST_7_DAYS -> R.string.bookmarks_7days
        DatePreset.LAST_30_DAYS -> R.string.bookmarks_30days
        DatePreset.THIS_MONTH -> R.string.bookmarks_this_month
    },
)

@Composable
private fun groupByLabel(by: GroupBy): String = stringResource(
    when (by) {
        GroupBy.NONE -> R.string.bookmarks_group_none
        GroupBy.FOLDER -> R.string.bookmarks_group_folder
        GroupBy.TAG -> R.string.bookmarks_group_tag
        GroupBy.DAY -> R.string.bookmarks_group_day
    },
)

@Composable
private fun groupLabel(by: GroupBy, key: String): String = when (by) {
    GroupBy.FOLDER -> key.ifEmpty { stringResource(R.string.bookmarks_unfiled) }
    GroupBy.TAG -> if (key.isEmpty()) stringResource(R.string.bookmarks_untagged) else "#$key"
    GroupBy.DAY -> when (key) {
        "today" -> stringResource(R.string.bookmarks_today)
        "yesterday" -> stringResource(R.string.bookmarks_yesterday)
        "" -> stringResource(R.string.bookmarks_unknown_date)
        else -> key
    }
    GroupBy.NONE -> ""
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
    var filter by remember { mutableStateOf(BookmarkFilter()) }
    var groupBy by remember { mutableStateOf(GroupBy.NONE) }
    var showFilters by remember { mutableStateOf(false) }
    var showRangePicker by remember { mutableStateOf(false) }
    var editor by remember { mutableStateOf<BookmarkDraft?>(null) }
    var deleting by remember { mutableStateOf<Bookmark?>(null) }
    val now = remember { System.currentTimeMillis() }

    fun commit(next: List<Bookmark>) {
        items = next
        BookmarkStore.save(context, next)
    }

    val folders = BookmarkOps.folders(items)
    val tagCounts = BookmarkOps.allTags(items)
    val effective = filter.copy(
        folder = filter.folder?.takeIf { it in folders },
        tags = filter.tags.filter { t -> tagCounts.any { it.first.equals(t, ignoreCase = true) } }.toSet(),
    )
    val visible = BookmarkOps.filter(items, effective)
    val groups = BookmarkOps.group(visible, groupBy, now)
    val savable = pageUrl?.takeIf { it.startsWith("http", ignoreCase = true) }?.let { cleanLink(it) }
    val presetMatched = DatePreset.values().any {
        val range = BookmarkOps.presetRange(it, now)
        effective.from == range.first && effective.to == range.second
    }
    val customRange = (effective.from != null || effective.to != null) && !presetMatched
    val dateFormat = remember { DateFormat.getDateInstance(DateFormat.MEDIUM) }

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
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Button(
                    enabled = savable != null,
                    onClick = {
                        savable?.let { url ->
                            val existing = items.firstOrNull { BookmarkOps.sameUrl(it.url, url) }
                            editor = if (existing != null) {
                                BookmarkDraft(existing.id, url, existing.title, existing.folder, existing.tags, existing.note)
                            } else {
                                BookmarkDraft(null, url, BookmarkOps.titleFor(url), "", emptyList(), "")
                            }
                        }
                    },
                    modifier = Modifier.fillMaxWidth(),
                ) { Text(stringResource(R.string.bookmarks_save_page)) }

                Row(verticalAlignment = Alignment.CenterVertically) {
                    OutlinedTextField(
                        value = filter.query,
                        onValueChange = { filter = filter.copy(query = it) },
                        singleLine = true,
                        modifier = Modifier.weight(1f),
                        placeholder = { Text(stringResource(R.string.bookmarks_search_hint)) },
                        leadingIcon = { Icon(Icons.Default.Search, contentDescription = null) },
                        trailingIcon = {
                            if (filter.query.isNotEmpty()) {
                                IconButton(onClick = { filter = filter.copy(query = "") }) {
                                    Icon(Icons.Default.Clear, contentDescription = stringResource(R.string.bookmarks_clear_search))
                                }
                            }
                        },
                    )
                    IconButton(onClick = { showFilters = !showFilters }) {
                        Icon(Icons.Default.FilterList, contentDescription = stringResource(R.string.bookmarks_filters))
                    }
                }

                if (folders.isNotEmpty()) {
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        item {
                            FilterChip(
                                selected = effective.folder == null,
                                onClick = { filter = filter.copy(folder = null) },
                                label = { Text(stringResource(R.string.bookmarks_all)) },
                            )
                        }
                        items(folders) { name ->
                            FilterChip(
                                selected = effective.folder == name,
                                onClick = { filter = filter.copy(folder = name) },
                                label = { Text(name) },
                            )
                        }
                    }
                }

                if (showFilters) {
                    if (tagCounts.isNotEmpty()) {
                        LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            items(tagCounts, key = { it.first.lowercase() }) { (tag, count) ->
                                FilterChip(
                                    selected = effective.tags.any { it.equals(tag, ignoreCase = true) },
                                    onClick = { filter = filter.copy(tags = toggleTag(filter.tags, tag)) },
                                    label = { Text("#$tag ($count)") },
                                )
                            }
                            if (effective.tags.size > 1) {
                                item {
                                    FilterChip(
                                        selected = effective.matchAllTags,
                                        onClick = { filter = filter.copy(matchAllTags = !filter.matchAllTags) },
                                        label = {
                                            Text(
                                                stringResource(
                                                    if (effective.matchAllTags) R.string.bookmarks_match_all else R.string.bookmarks_match_any,
                                                ),
                                            )
                                        },
                                    )
                                }
                            }
                        }
                    }

                    LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        item {
                            FilterChip(
                                selected = effective.dateField == DateField.SAVED,
                                onClick = { filter = filter.copy(dateField = DateField.SAVED) },
                                label = { Text(stringResource(R.string.bookmarks_date_saved)) },
                            )
                        }
                        item {
                            FilterChip(
                                selected = effective.dateField == DateField.POSTED,
                                onClick = { filter = filter.copy(dateField = DateField.POSTED) },
                                label = { Text(stringResource(R.string.bookmarks_date_posted)) },
                            )
                        }
                        items(DatePreset.values().toList()) { preset ->
                            val range = BookmarkOps.presetRange(preset, now)
                            val selected = effective.from == range.first && effective.to == range.second
                            FilterChip(
                                selected = selected,
                                onClick = {
                                    filter = if (selected) {
                                        filter.copy(from = null, to = null)
                                    } else {
                                        filter.copy(from = range.first, to = range.second)
                                    }
                                },
                                label = { Text(presetLabel(preset)) },
                            )
                        }
                        item {
                            FilterChip(
                                selected = customRange,
                                onClick = { showRangePicker = true },
                                leadingIcon = { Icon(Icons.Default.DateRange, contentDescription = null) },
                                label = {
                                    val from = effective.from
                                    val to = effective.to
                                    Text(
                                        if (customRange && from != null && to != null) {
                                            dateFormat.format(Date(from)) + " - " + dateFormat.format(Date(to))
                                        } else {
                                            stringResource(R.string.bookmarks_custom_range)
                                        },
                                    )
                                },
                            )
                        }
                    }

                    LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        item {
                            FilterChip(
                                selected = effective.pinnedOnly,
                                onClick = { filter = filter.copy(pinnedOnly = !filter.pinnedOnly) },
                                label = { Text(stringResource(R.string.bookmarks_pinned_only)) },
                            )
                        }
                        items(GroupBy.values().toList()) { by ->
                            FilterChip(
                                selected = groupBy == by,
                                onClick = { groupBy = by },
                                label = { Text(groupByLabel(by)) },
                            )
                        }
                    }
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        stringResource(R.string.bookmarks_results, visible.size),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    if (effective.isActive) {
                        TextButton(onClick = { filter = BookmarkFilter() }) {
                            Text(stringResource(R.string.bookmarks_clear_filters))
                        }
                    }
                }

                if (visible.isEmpty()) {
                    Text(
                        stringResource(if (items.isEmpty()) R.string.bookmarks_empty else R.string.bookmarks_no_results),
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(top = 16.dp),
                    )
                } else {
                    LazyColumn(
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                        contentPadding = PaddingValues(bottom = 24.dp),
                    ) {
                        groups.forEach { group ->
                            if (groupBy != GroupBy.NONE) {
                                item(key = "header#${group.key}") {
                                    Text(
                                        groupLabel(groupBy, group.key),
                                        style = MaterialTheme.typography.titleSmall,
                                        color = MaterialTheme.colorScheme.primary,
                                        modifier = Modifier.padding(top = 8.dp, bottom = 2.dp),
                                    )
                                }
                            }
                            items(group.items, key = { "${group.key}#${it.id}" }) { bookmark ->
                                BookmarkRow(
                                    bookmark = bookmark,
                                    onOpen = { onOpen(bookmark.url) },
                                    onCopy = { copyBookmarkLink(context, bookmark.url) },
                                    onPin = { commit(BookmarkOps.togglePin(items, bookmark.id)) },
                                    onEdit = {
                                        editor = BookmarkDraft(
                                            bookmark.id, bookmark.url, bookmark.title, bookmark.folder, bookmark.tags, bookmark.note,
                                        )
                                    },
                                    onDelete = { deleting = bookmark },
                                )
                            }
                        }
                    }
                }
            }
        }
    }

    if (showRangePicker) {
        val state = rememberDateRangePickerState()
        DatePickerDialog(
            onDismissRequest = { showRangePicker = false },
            confirmButton = {
                TextButton(
                    enabled = state.selectedStartDateMillis != null,
                    onClick = {
                        val start = state.selectedStartDateMillis
                        val end = state.selectedEndDateMillis ?: start
                        if (start != null && end != null) {
                            filter = filter.copy(
                                from = BookmarkOps.utcDayToLocal(start),
                                to = BookmarkOps.endOfDay(BookmarkOps.utcDayToLocal(end)),
                            )
                        }
                        showRangePicker = false
                    },
                ) { Text(stringResource(R.string.bookmarks_ok)) }
            },
            dismissButton = {
                TextButton(onClick = { showRangePicker = false }) { Text(stringResource(R.string.bookmarks_cancel)) }
            },
        ) {
            DateRangePicker(state = state, modifier = Modifier.height(500.dp))
        }
    }

    editor?.let { draft ->
        var title by remember(draft) { mutableStateOf(draft.title) }
        var folderText by remember(draft) { mutableStateOf(draft.folder) }
        var tagsText by remember(draft) { mutableStateOf(draft.tags.joinToString(", ")) }
        var noteText by remember(draft) { mutableStateOf(draft.note) }
        val current = BookmarkOps.parseTags(tagsText)
        val suggestions = tagCounts.map { it.first }.filter { t -> current.none { it.equals(t, ignoreCase = true) } }.take(8)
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
                    OutlinedTextField(
                        value = tagsText,
                        onValueChange = { tagsText = it },
                        label = { Text(stringResource(R.string.bookmarks_field_tags)) },
                    )
                    if (suggestions.isNotEmpty()) {
                        LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            items(suggestions) { tag ->
                                FilterChip(
                                    selected = false,
                                    onClick = { tagsText = (current + tag).joinToString(", ") },
                                    label = { Text("#$tag") },
                                )
                            }
                        }
                    }
                    OutlinedTextField(
                        value = noteText,
                        onValueChange = { noteText = it },
                        maxLines = 3,
                        label = { Text(stringResource(R.string.bookmarks_field_note)) },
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
                            BookmarkOps.add(
                                items, draft.url, title, folderText, System.currentTimeMillis(),
                                tags = current, note = noteText,
                            )
                        } else {
                            BookmarkOps.update(items, id, title, folderText, current, noteText)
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
    onCopy: () -> Unit,
    onPin: () -> Unit,
    onEdit: () -> Unit,
    onDelete: () -> Unit,
) {
    val saved = remember(bookmark.createdAt) {
        if (bookmark.createdAt > 0L) {
            DateFormat.getDateTimeInstance(DateFormat.MEDIUM, DateFormat.SHORT).format(Date(bookmark.createdAt))
        } else {
            ""
        }
    }
    val meta = listOf(bookmark.author, bookmark.source).filter { it.isNotBlank() }.joinToString(" - ")
    val labels = (listOfNotNull(bookmark.folder.takeIf { it.isNotBlank() }) + bookmark.tags.map { "#$it" })
        .joinToString("  ")
    Surface(
        shape = RoundedCornerShape(20.dp),
        color = MaterialTheme.colorScheme.surfaceContainer,
        modifier = Modifier.fillMaxWidth().clickable(onClick = onOpen),
    ) {
        Column(Modifier.padding(start = 16.dp, top = 12.dp, bottom = 4.dp, end = 4.dp)) {
            Text(
                bookmark.title,
                style = MaterialTheme.typography.titleMedium,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            if (meta.isNotEmpty()) {
                Text(meta, style = MaterialTheme.typography.labelMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            if (bookmark.text.isNotBlank()) {
                Text(
                    bookmark.text,
                    style = MaterialTheme.typography.bodySmall,
                    maxLines = 3,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            if (bookmark.note.isNotBlank()) {
                Text(
                    bookmark.note,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.tertiary,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            Text(
                bookmark.url,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            if (labels.isNotEmpty()) {
                Text(labels, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.primary)
            }
            Row(verticalAlignment = Alignment.CenterVertically) {
                if (saved.isNotEmpty()) {
                    Text(
                        saved,
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.weight(1f),
                    )
                } else {
                    Box(Modifier.weight(1f))
                }
                IconButton(modifier = Modifier.size(40.dp), onClick = onCopy) {
                    Icon(Icons.Default.ContentCopy, contentDescription = stringResource(R.string.bookmarks_copy_link))
                }
                IconButton(modifier = Modifier.size(40.dp), onClick = onPin) {
                    Icon(
                        if (bookmark.pinned) Icons.Default.PushPin else Icons.Outlined.PushPin,
                        contentDescription = stringResource(if (bookmark.pinned) R.string.bookmarks_unpin else R.string.bookmarks_pin),
                    )
                }
                IconButton(modifier = Modifier.size(40.dp), onClick = onEdit) {
                    Icon(Icons.Default.Edit, contentDescription = stringResource(R.string.bookmarks_edit))
                }
                IconButton(modifier = Modifier.size(40.dp), onClick = onDelete) {
                    Icon(Icons.Default.Delete, contentDescription = stringResource(R.string.bookmarks_delete))
                }
            }
        }
    }
}
