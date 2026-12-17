package com.hushvault.cloud

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test

private fun id(name: String) = name.padEnd(22, '_')

private val ITEM = CatalogItem(id("a"), "a.jpg", "photo", "image/jpeg", 1, "2024-05-01T10:00:00Z", null, "gdrive:a", "0".repeat(64))

class CloudCatalogTest {
  private fun catalog(vararg folders: CatalogFolder) = CloudCatalog(3, emptyList(), listOf(ITEM), listOf(ITEM.id), folders.toList())

  @Test
  fun foldersSurviveSerializeAndParse() {
    val original = catalog(CatalogFolder(id("trips"), "Trips", listOf(ITEM.id)), CatalogFolder(id("empty"), "Empty", emptyList()))

    assertEquals(original, CloudCatalog.parse(original.toJson()))
  }

  @Test
  fun aCatalogWithoutFoldersParsesAsNoFolders() {
    val json = JSONObject(String(catalog().toJson())).apply { remove("folders") }

    assertEquals(emptyList<CatalogFolder>(), CloudCatalog.parse(json.toString().toByteArray()).folders)
  }

  @Test
  fun aFolderWithAnUnknownItemABadIdOrADuplicateIsRejected() {
    val hostile = listOf(
      catalog(CatalogFolder(id("f"), "F", listOf(id("missing")))),
      catalog(CatalogFolder(id("f"), "F", listOf(ITEM.id, ITEM.id))),
      catalog(CatalogFolder("../x", "F", emptyList())),
      catalog(CatalogFolder(id("f"), "F", listOf("../x"))),
      catalog(CatalogFolder(id("f"), "F", emptyList()), CatalogFolder(id("f"), "G", emptyList())),
    )
    for (bad in hostile) assertThrows(IllegalArgumentException::class.java) { CloudCatalog.parse(bad.toJson()) }
  }
}
