package com.splittrip.app;

import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import android.util.Log;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;

/**
 * One key/value table in Android's built-in SQLite. The database lives in the app's private data
 * directory: the OS never evicts it, only uninstalling or "Clear data" removes it.
 */
final class StoreDb extends SQLiteOpenHelper {
    /** Android refuses to read a row over ~2 MB, so values are read in slices. A char is at most 3 bytes here. */
    private static final int SLICE = 300_000;

    StoreDb(Context ctx, String file) {
        // The platform's default handler DELETES a corrupt database. Keep the file and let reads fail instead.
        super(ctx, file, null, 1, db -> Log.e("StoreDb", "Database reported corrupt, file kept: " + db.getPath()));
    }

    @Override public void onCreate(SQLiteDatabase db) { db.execSQL("CREATE TABLE kv (k TEXT PRIMARY KEY NOT NULL, v TEXT NOT NULL)"); }
    @Override public void onUpgrade(SQLiteDatabase db, int from, int to) { /* only version 1 exists */ }

    /** Keys starting with prefix. Not LIKE: ids may contain % and _. */
    List<String> keys(String prefix) {
        List<String> out = new ArrayList<>();
        try (Cursor c = getReadableDatabase().rawQuery("SELECT k FROM kv WHERE substr(k, 1, length(?1)) = ?1 ORDER BY k", new String[] { prefix })) {
            while (c.moveToNext()) out.add(c.getString(0));
        }
        return out;
    }

    String get(String key) {
        StringBuilder sb = new StringBuilder();
        for (int from = 1; ; from += SLICE) {
            try (Cursor c = getReadableDatabase().rawQuery("SELECT substr(v, " + from + ", " + SLICE + "), length(v) FROM kv WHERE k = ?", new String[] { key })) {
                if (!c.moveToFirst()) return null;
                sb.append(c.getString(0));
                if (from + SLICE > c.getInt(1)) return sb.toString();
            }
        }
    }

    void put(String key, String value) { getWritableDatabase().execSQL("INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)", new Object[] { key, value }); }
    void delete(String key) { getWritableDatabase().execSQL("DELETE FROM kv WHERE k = ?", new Object[] { key }); }

    /** Delete every key under prefix that is not in keep. */
    void prune(String prefix, Set<String> keep) {
        for (String k : keys(prefix)) if (!keep.contains(k)) delete(k);
    }

    /** All of it or none of it, even if the process dies half way. */
    void inTransaction(Runnable work) {
        SQLiteDatabase db = getWritableDatabase();
        db.beginTransaction();
        try { work.run(); db.setTransactionSuccessful(); } finally { db.endTransaction(); }
    }
}
