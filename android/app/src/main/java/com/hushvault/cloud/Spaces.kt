package com.hushvault.cloud

import android.content.Context

/** An empty [vaultId] opens the account only to look for its vaults. */
fun openSpace(context: Context, record: SpaceRecord, vaultId: String): StorageSpace = when (record.info.type) {
  "gdrive" -> GoogleDriveSpace(record.info, vaultId, { GoogleAuth.accessToken(context, record.credential) })
  "r2", "s3" -> S3Space(record.info, vaultId, record.s3Credential())
  else -> error("Unknown storage space type ${record.info.type}")
}
