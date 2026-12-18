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
  val favourite: Boolean = false,
  /** Clockwise degrees a photo is shown turned: 0, 90, 180 or 270. */
  val rotation: Int = 0,
)

/**
 * An album. [itemIds] are the items in it, in the order they were added; an item can be in any number of folders.
 * [coverId], when set, is the item in [itemIds] shown as the folder's cover.
 */
data class CatalogFolder(val id: String, val name: String, val itemIds: List<String>, val coverId: String? = null)

data class CloudCatalog(
  val rev: Long,
  val spaces: List<SpaceInfo>,
  val items: List<CatalogItem>,
  val order: List<String>,
  val folders: List<CatalogFolder> = emptyList(),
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
            .put("favourite", it.favourite)
            .put("rotation", it.rotation)
        },
      ),
    )
    .put("order", JSONArray(order))
    .put(
      "folders",
      JSONArray(
        folders.map { JSONObject().put("id", it.id).put("name", it.name).put("itemIds", JSONArray(it.itemIds)).put("coverId", it.coverId) },
      ),
    )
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
          // A catalog made before favourites existed has none.
          it.optBoolean("favourite", false),
          // A catalog made before rotation existed has none.
          it.optInt("rotation", 0).also { rotation -> require(rotation in listOf(0, 90, 180, 270)) { "Unknown rotation" } },
        )
      }
      val order = root.getJSONArray("order").ids()
      val ids = items.map { it.id }.toSet()
      require(ids.size == items.size && ids.containsAll(order)) { "Catalog items and order do not match" }
      // A catalog made before folders existed has none.
      val folders = root.optJSONArray("folders")?.objects().orEmpty().map {
        CatalogFolder(
          requireItemId(it.string("id")),
          it.string("name"),
          it.getJSONArray("itemIds").ids(),
          if (it.isNull("coverId")) null else requireItemId(it.string("coverId")),
        )
      }
      require(folders.map { it.id }.toSet().size == folders.size) { "Duplicate folder" }
      require(
        folders.all { folder ->
          ids.containsAll(folder.itemIds) && folder.itemIds.toSet().size == folder.itemIds.size && (folder.coverId == null || folder.coverId in folder.itemIds)
        },
      ) {
        "Folder items do not match the catalog"
      }
      return CloudCatalog(root.getLong("rev"), spaces, items, order, folders)
    }

    private fun JSONArray.objects() = List(length()) { getJSONObject(it) }

    private fun JSONArray.ids() = List(length()) { requireItemId(get(it) as? String ?: throw IllegalArgumentException("Not an item id")) }

    // org.json turns a JSON null into the text "null".
    private fun JSONObject.string(name: String) = get(name) as? String ?: throw IllegalArgumentException("$name is not text")
  }
}
