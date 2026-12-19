package com.hushvault.cloud

import android.content.Context

/** An empty [vaultId] opens the account only to look for its vaults. */
fun openSpace(context: Context, record: SpaceRecord, vaultId: String): StorageSpace = when (record.info.type) {
  "gdrive" -> GoogleDriveSpace(record.info, vaultId, { GoogleAuth.accessToken(context, record.credential) })
  "r2" -> R2Space(record.info, vaultId, R2Credential.fromJson(record.credential))
  else -> error("Unknown storage space type ${record.info.type}")
}
