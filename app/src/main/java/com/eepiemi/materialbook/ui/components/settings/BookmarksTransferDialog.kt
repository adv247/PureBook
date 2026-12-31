package com.eepiemi.materialbook.ui.components.settings

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import com.eepiemi.materialbook.R
import com.eepiemi.materialbook.bookmarks.BookmarkIo
import com.eepiemi.materialbook.bookmarks.BookmarkMerge
import com.eepiemi.materialbook.bookmarks.BookmarkStore
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

private const val MAX_IMPORT_CHARS = 5_000_000

/** Export the bookmarks to a JSON file the user picks, or import one (PureBook or Bookmark Pro) into the saved list. */
@Composable
fun BookmarksTransferDialog(onDismiss: () -> Unit) {
    val context = LocalContext.current
    var status by remember { mutableStateOf("") }

    // Read here, in composition: Lint rejects LocalContext.current.getString() inside the file picker callbacks.
    val exportedFormat = stringResource(R.string.bookmarks_exported)
    val importedFormat = stringResource(R.string.bookmarks_imported)
    val failedText = stringResource(R.string.bookmarks_transfer_failed)

    val exportLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.CreateDocument("application/json"),
    ) { uri ->
        if (uri != null) {
            status = runCatching {
                val list = BookmarkStore.load(context)
                val json = BookmarkIo.export(list, System.currentTimeMillis())
                val out = context.contentResolver.openOutputStream(uri) ?: error("no output")
                out.bufferedWriter().use { it.write(json) }
                String.format(Locale.getDefault(), exportedFormat, list.size)
            }.getOrElse { failedText }
        }
    }

    val importLauncher = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) {
            status = runCatching {
                val input = context.contentResolver.openInputStream(uri) ?: error("no input")
                val text = input.bufferedReader().use { it.readText() }
                require(text.length <= MAX_IMPORT_CHARS)
                val result = BookmarkMerge.merge(BookmarkStore.load(context), BookmarkIo.parse(text))
                BookmarkStore.save(context, result.list)
                String.format(Locale.getDefault(), importedFormat, result.added, result.updated)
            }.getOrElse { failedText }
        }
    }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(stringResource(R.string.bookmarks_backup_title)) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(stringResource(R.string.bookmarks_backup_help), style = MaterialTheme.typography.bodyMedium)
                Button(
                    modifier = Modifier.fillMaxWidth(),
                    onClick = {
                        val day = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())
                        exportLauncher.launch("purebook-bookmarks-$day.json")
                    },
                ) { Text(stringResource(R.string.bookmarks_export)) }
                Button(
                    modifier = Modifier.fillMaxWidth(),
                    onClick = { importLauncher.launch(arrayOf("*/*")) },
                ) { Text(stringResource(R.string.bookmarks_import)) }
                if (status.isNotEmpty()) {
                    Text(status, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.primary)
                }
            }
        },
        confirmButton = {
            TextButton(onClick = onDismiss) { Text(stringResource(R.string.bookmarks_close)) }
        },
    )
}
