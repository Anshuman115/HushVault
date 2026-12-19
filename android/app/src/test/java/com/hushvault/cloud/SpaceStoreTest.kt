package com.hushvault.cloud

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import javax.crypto.KeyGenerator

class SpaceStoreTest {
  @get:Rule val tmp = TemporaryFolder()

  private val key = KeyGenerator.getInstance("AES").apply { init(256) }.generateKey()
  private val file get() = tmp.root.resolve("cloud/spaces.bin")

  private fun record(id: String, label: String = "$id@example.com") =
    SpaceRecord(SpaceInfo("gdrive:$id", "gdrive", label), "account-$id")

  @Test
  fun recordsSurviveReopeningAndAreNotReadableInTheFile() {
    SpaceStore(file, key).apply {
      add(record("1"))
      add(record("2"))
    }

    assertEquals(listOf(record("1"), record("2")), SpaceStore(file, key).list())
    assertFalse(String(file.readBytes(), Charsets.ISO_8859_1).contains("example.com"))
  }

  @Test
  fun reconnectingTheSameAccountReplacesItsRecord() {
    val store = SpaceStore(file, key)
    store.add(record("1", "old@example.com"))
    store.add(record("1", "new@example.com"))

    assertEquals(listOf(record("1", "new@example.com")), store.list())
  }

  @Test
  fun replacingARecordKeepsItsPosition() {
    val store = SpaceStore(file, key)
    store.add(record("1"))
    store.add(record("2"))
    store.add(record("1", "new@example.com"))

    assertEquals(listOf(record("1", "new@example.com"), record("2")), store.list())
  }

  @Test
  fun removeDropsOnlyThatSpace() {
    val store = SpaceStore(file, key)
    store.add(record("1"))
    store.add(record("2"))
    store.remove("gdrive:1")

    assertEquals(listOf(record("2")), store.list())
    assertTrue(SpaceStore(tmp.root.resolve("none.bin"), key).list().isEmpty())
  }
}
