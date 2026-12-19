package com.hushvault.cloud

import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONObject
import java.io.IOException

/**
 * The Drive account behind [accessToken]. The authorization result does not say which account
 * was used, so the key comes from Drive's permissionId, which is the same on every phone and
 * after every reconnect. The label is the account's email address.
 */
fun fetchGoogleAccount(
  accessToken: String,
  client: OkHttpClient = sharedHttpClient,
  baseUrl: String = "https://www.googleapis.com",
): SpaceInfo {
  val url = "$baseUrl/drive/v3/about".toHttpUrl().newBuilder().addQueryParameter("fields", "user").build()
  client.newCall(Request.Builder().url(url).header("Authorization", "Bearer $accessToken").build()).execute().use {
    if (!it.isSuccessful) throw IOException("Drive request failed with ${it.code}")
    val user = JSONObject(it.body!!.string()).getJSONObject("user")
    return SpaceInfo("gdrive:${user.getString("permissionId")}", "gdrive", user.getString("emailAddress"))
  }
}
