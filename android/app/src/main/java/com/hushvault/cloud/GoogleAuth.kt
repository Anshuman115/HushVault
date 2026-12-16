package com.hushvault.cloud

import android.accounts.Account
import android.content.Context
import com.google.android.gms.auth.api.identity.AuthorizationRequest
import com.google.android.gms.auth.api.identity.Identity
import com.google.android.gms.common.api.Scope
import com.google.android.gms.tasks.Tasks

/** Native Google authorization with the drive.file scope. Google Play services keeps the grant and refreshes tokens. */
object GoogleAuth {
  fun request(account: String): AuthorizationRequest = AuthorizationRequest.builder()
    .setRequestedScopes(listOf(Scope("https://www.googleapis.com/auth/drive.file")))
    .setAccount(Account(account, "com.google"))
    .build()

  /** Blocks; call off the main thread. Needs no UI while the grant stands. */
  fun accessToken(context: Context, account: String): String {
    val result = Tasks.await(Identity.getAuthorizationClient(context).authorize(request(account)))
    check(!result.hasResolution()) { "Google needs you to connect $account again" }
    return result.accessToken!!
  }
}

/** An empty [vaultId] opens the account only to look for its vaults. */
fun openSpace(context: Context, record: SpaceRecord, vaultId: String): StorageSpace =
  GoogleDriveSpace(record.info, vaultId, { GoogleAuth.accessToken(context, record.credential) })
