package com.hushvault.cloud

import org.json.JSONArray
import org.json.JSONObject

private val DIGEST = Regex("[0-9a-f]{64}")

data class CatalogItem(
  val id: String,
  val name: String,
  val kind: String,
  val mimeType: String,
  val size: Long,
  val takenAt: String,
  val durationMs: Long?,
  val spaceKey: String?,
  /** SHA-256 hex of the media content, so a restored item still blocks a duplicate import. */
  val digest: String,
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
            .put("digest", it.digest)
        },
      ),
    )
    .put("order", JSONArray(order))
    .toString()
    .toByteArray()

  companion object {
    /** A catalog read from a storage space is untrusted: every id is checked before it can reach a path or a query. */
    fun parse(json: ByteArray): CloudCatalog {
      val root = JSONObject(String(json))
      val spaces = root.getJSONArray("spaces").objects().map {
        SpaceInfo(it.string("key"), it.string("type"), it.string("label"))
      }
      val items = root.getJSONArray("items").objects().map {
        val kind = it.string("kind")
        require(kind == "photo" || kind == "video") { "Unknown item kind" }
        CatalogItem(
          requireItemId(it.string("id")),
          it.string("name"),
          kind,
          it.string("mimeType"),
          it.getLong("size"),
          it.string("takenAt"),
          if (it.isNull("durationMs")) null else it.getLong("durationMs"),
          it.string("spaceKey"),
          it.string("digest").also { digest -> require(DIGEST.matches(digest)) { "Not a content digest" } },
        )
      }
      val order = root.getJSONArray("order").let { array -> List(array.length()) { requireItemId(array.get(it) as String) } }
      val ids = items.map { it.id }.toSet()
      require(ids.size == items.size && ids.containsAll(order)) { "Catalog items and order do not match" }
      return CloudCatalog(root.getLong("rev"), spaces, items, order)
    }

    private fun JSONArray.objects() = List(length()) { getJSONObject(it) }

    // org.json turns a JSON null into the text "null".
    private fun JSONObject.string(name: String) = get(name) as? String ?: throw IllegalArgumentException("$name is not text")
  }
}
