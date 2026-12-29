package com.virtualkeyboard.xr.model

import android.content.Context
import org.json.JSONObject

enum class LayoutId(val raw: String) {
    EN_US("en-US"),
    ES_ES("es-ES");

    fun toggled(): LayoutId = if (this == EN_US) ES_ES else EN_US

    companion object {
        fun fromRaw(raw: String): LayoutId =
            entries.firstOrNull { it.raw == raw } ?: EN_US
    }
}

data class KeyDefinition(
    val code: String,
    val label: String,
    val shiftLabel: String?,
    val action: String?,
    val width: Float,
)

data class KeyboardLayout(
    val id: LayoutId,
    val name: String,
    val shortLabel: String,
    val rows: List<List<KeyDefinition>>,
)

data class KeyRect(
    val key: KeyDefinition,
    val u0: Float,
    val v0: Float,
    val u1: Float,
    val v1: Float,
)

object KeyboardLayoutRepository {
    private const val ROW_GAP = 0.018f
    private const val COL_GAP = 0.008f
    private const val PAD_X = 0.02f
    private const val PAD_Y = 0.03f

    fun loadLayouts(context: Context): Map<LayoutId, KeyboardLayout> {
        val jsonText = context.assets.open("keyboard-layouts.json").bufferedReader().use { it.readText() }
        val root = JSONObject(jsonText)
        val layoutsObj = root.getJSONObject("layouts")
        val result = mutableMapOf<LayoutId, KeyboardLayout>()

        for (id in LayoutId.entries) {
            if (!layoutsObj.has(id.raw)) continue
            val layoutJson = layoutsObj.getJSONObject(id.raw)
            val rowsArray = layoutJson.getJSONArray("rows")
            val rows = buildList {
                for (r in 0 until rowsArray.length()) {
                    val rowArr = rowsArray.getJSONArray(r)
                    val keys = buildList {
                        for (c in 0 until rowArr.length()) {
                            val k = rowArr.getJSONObject(c)
                            add(
                                KeyDefinition(
                                    code = k.getString("code"),
                                    label = k.getString("label"),
                                    shiftLabel = if (k.has("shiftLabel")) k.getString("shiftLabel") else null,
                                    action = if (k.has("action")) k.getString("action") else null,
                                    width = k.optDouble("width", 1.0).toFloat(),
                                )
                            )
                        }
                    }
                    add(keys)
                }
            }
            result[id] = KeyboardLayout(
                id = id,
                name = layoutJson.getString("name"),
                shortLabel = layoutJson.getString("shortLabel"),
                rows = rows,
            )
        }
        return result
    }

    fun buildKeyRects(layout: KeyboardLayout): List<KeyRect> {
        val rects = mutableListOf<KeyRect>()
        val rowCount = layout.rows.size
        val usableH = 1f - PAD_Y * 2f - ROW_GAP * (rowCount - 1)
        val rowH = usableH / rowCount

        layout.rows.forEachIndexed { rowIndex, row ->
            val v0 = PAD_Y + rowIndex * (rowH + ROW_GAP)
            val v1 = v0 + rowH
            val totalWeight = row.sumOf { it.width.toDouble() }.toFloat()
            val usableW = 1f - PAD_X * 2f - COL_GAP * (row.size - 1)

            var cursorU = PAD_X
            row.forEach { key ->
                val keyW = (key.width / totalWeight) * usableW
                rects.add(KeyRect(key = key, u0 = cursorU, v0 = v0, u1 = cursorU + keyW, v1 = v1))
                cursorU += keyW + COL_GAP
            }
        }
        return rects
    }

    fun findKeyAt(rects: List<KeyRect>, u: Float, v: Float): KeyDefinition? {
        if (u < 0f || u > 1f || v < 0f || v > 1f) return null
        return rects.firstOrNull { u in it.u0..it.u1 && v in it.v0..it.v1 }?.key
    }
}
