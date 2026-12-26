package com.splittrip.app;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.HashSet;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * SQLite storage for the web layer (src/lib/storage.native.ts).
 * Records and bill photos are separate files so that Android's Google backup (25 MB per app) always
 * fits the records; photos.db is excluded from it in res/xml/backup_rules.xml.
 */
@CapacitorPlugin(name = "Store")
public class StorePlugin extends Plugin {
    static final String PHOTO = "img/";
    private StoreDb records;
    private StoreDb photos;

    @Override public void load() {
        records = new StoreDb(getContext(), "splittrip.db");
        photos = new StoreDb(getContext(), "photos.db");
    }

    private StoreDb dbFor(String key) { return key.startsWith(PHOTO) ? photos : records; }

    /** { prefix } -> { rows: [{ k, v }] } */
    @PluginMethod
    public void read(PluginCall call) {
        String prefix = call.getString("prefix", "");
        try {
            StoreDb db = dbFor(prefix);
            JSArray rows = new JSArray();
            for (String k : db.keys(prefix)) rows.put(new JSObject().put("k", k).put("v", db.get(k)));
            call.resolve(new JSObject().put("rows", rows));
        } catch (RuntimeException e) { call.reject("Couldn't read saved data: " + e.getMessage(), e); }
    }

    /**
     * { set: [{ k, v }], del: [k], prune: [{ prefix, keep: [k] }] }
     * Order matters across the two files: new photos first, then the records that point at them in one
     * transaction, then photos nothing points at. A crash in between leaves at worst an unused photo.
     */
    @PluginMethod
    public void write(PluginCall call) {
        try {
            JSONArray set = call.getArray("set", new JSArray()), del = call.getArray("del", new JSArray()), prune = call.getArray("prune", new JSArray());
            photos.inTransaction(() -> putAll(photos, set, true));
            records.inTransaction(() -> {
                putAll(records, set, false);
                for (int i = 0; i < del.length(); i++) records.delete(del.optString(i));
            });
            photos.inTransaction(() -> {
                for (int i = 0; i < prune.length(); i++) {
                    JSONObject p = prune.optJSONObject(i);
                    JSONArray keep = p.optJSONArray("keep");
                    Set<String> keepSet = new HashSet<>();
                    for (int j = 0; keep != null && j < keep.length(); j++) keepSet.add(keep.optString(j));
                    String prefix = p.optString("prefix");
                    if (prefix.length() > PHOTO.length() && prefix.startsWith(PHOTO)) photos.prune(prefix, keepSet);
                }
            });
            call.resolve();
        } catch (RuntimeException e) { call.reject("Couldn't save: " + e.getMessage(), e); }
    }

    private static void putAll(StoreDb db, JSONArray set, boolean wantPhotos) {
        try {
            for (int i = 0; i < set.length(); i++) {
                JSONObject row = set.getJSONObject(i);
                String k = row.getString("k");
                if (k.startsWith(PHOTO) == wantPhotos) db.put(k, row.getString("v"));
            }
        } catch (JSONException e) { throw new IllegalArgumentException(e); }
    }
}
