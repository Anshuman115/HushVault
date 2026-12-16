package com.hushvault.cloud

import org.json.JSONArray
import org.json.JSONObject

data class CatalogItem(
  val id: String,
  val name: String,
  val kind: String,
  val mimeType: String,
  val size: Long,
  val takenAt: String,
  val durationMs: Long?,
  val spaceKey: String?,
)

data class CloudCatalog(
  val rev: Long,
  val spaces: List<SpaceInfo>,
  val items: List<CatalogItem>,
  val order: List<String>,
) {
  fun toJson(): ByteArray = JSONObject()
    .put("rev", rev)
    .put(
      "spaces",
      JSONArray(spaces.map { JSONObject().put("key", it.key).put("type", it.type).put("label", it.label) }),
    )
    .put(
      "items",
      JSONArray(
        items.map {
          JSONObject()
            .put("id", it.id)
            .put("name", it.name)
            .put("kind", it.kind)
            .put("mimeType", it.mimeType)
            .put("size", it.size)
            .put("takenAt", it.takenAt)
            .put("durationMs", it.durationMs ?: JSONObject.NULL)
            .put("spaceKey", it.spaceKey)
        },
      ),
    )
    .put("order", JSONArray(order))
    .toString()
    .toByteArray()
}
