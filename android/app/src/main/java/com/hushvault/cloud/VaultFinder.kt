package com.hushvault.cloud

import org.json.JSONObject
import java.io.File
import java.io.FileNotFoundException

/**
 * The `vault.json` text of every vault in one account, read before any vault key exists. [open] gives
 * the account's space for a vault id; the empty id is used to list the vaults. A folder without a
 * `vault.json` is an unfinished upload and is skipped.
 */
fun findVaultConfigs(open: (vaultId: String) -> StorageSpace, tempDir: File): List<String> =
  open("").vaultIds().map(::requireItemId).mapNotNull { vaultId ->
    val file = File(tempDir, "vault.dl")
    try {
      open(vaultId).get("vault.json", file)
      file.readText().also { check(JSONObject(it).get("vaultId") == vaultId) { "vault.json belongs to another vault" } }
    } catch (_: FileNotFoundException) {
      null
    } finally {
      file.delete()
    }
  }
