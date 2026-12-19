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
  fun aFolderCoverSurvivesAndAFolderWithoutOneParsesAsNone() {
    val covered = catalog(CatalogFolder(id("trips"), "Trips", listOf(ITEM.id), ITEM.id))
    val json = JSONObject(String(covered.toJson()))

    assertEquals(covered, CloudCatalog.parse(covered.toJson()))
    json.getJSONArray("folders").getJSONObject(0).remove("coverId")
    assertEquals(null, CloudCatalog.parse(json.toString().toByteArray()).folders.single().coverId)
  }

  @Test
  fun aDocumentSurvivesSerializeAndParse() {
    val pdf = ITEM.copy(name = "Lease.pdf", kind = "document", mimeType = "application/pdf")
    val original = CloudCatalog(3, emptyList(), listOf(pdf), listOf(pdf.id))

    assertEquals(original, CloudCatalog.parse(original.toJson()))
  }

  @Test
  fun aFavouriteAndAnEditedNameSurviveAndAnItemWithoutTheFieldIsNotAFavourite() {
    val edited = ITEM.copy(name = "Beach.jpg", favourite = true)
    val original = CloudCatalog(3, emptyList(), listOf(edited), listOf(edited.id))
    val json = JSONObject(String(catalog().toJson()))

    assertEquals(original, CloudCatalog.parse(original.toJson()))
    assertEquals(false, json.getJSONArray("items").getJSONObject(0).getBoolean("favourite"))
    json.getJSONArray("items").getJSONObject(0).remove("favourite")
    assertEquals(false, CloudCatalog.parse(json.toString().toByteArray()).items.single().favourite)
  }

  @Test
  fun aRotationSurvivesAnItemWithoutOneIsUnrotatedAndAnUnknownAngleIsRejected() {
    val turned = ITEM.copy(rotation = 270)
    val original = CloudCatalog(3, emptyList(), listOf(turned), listOf(turned.id))
    val json = JSONObject(String(original.toJson()))

    assertEquals(original, CloudCatalog.parse(original.toJson()))
    json.getJSONArray("items").getJSONObject(0).remove("rotation")
    assertEquals(0, CloudCatalog.parse(json.toString().toByteArray()).items.single().rotation)
    json.getJSONArray("items").getJSONObject(0).put("rotation", 45)
    assertThrows(IllegalArgumentException::class.java) { CloudCatalog.parse(json.toString().toByteArray()) }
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
      catalog(CatalogFolder(id("f"), "F", emptyList(), ITEM.id)),
      catalog(CatalogFolder(id("f"), "F", listOf(ITEM.id), "../x")),
      catalog(CatalogFolder(id("f"), "F", emptyList()), CatalogFolder(id("f"), "G", emptyList())),
    )
    for (bad in hostile) assertThrows(IllegalArgumentException::class.java) { CloudCatalog.parse(bad.toJson()) }
  }
}
