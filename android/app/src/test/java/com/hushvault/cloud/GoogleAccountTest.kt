package com.hushvault.cloud

import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test
import java.io.IOException

class GoogleAccountTest {
  private fun lookup(server: MockWebServer) =
    fetchGoogleAccount("token", baseUrl = server.url("/").toString().trimEnd('/'))

  @Test
  fun spaceKeyIsTheDrivePermissionIdAndLabelIsTheEmail() {
    val server = MockWebServer().apply {
      enqueue(MockResponse().setBody("""{"user":{"permissionId":"123","emailAddress":"me@example.com","displayName":"Me"}}"""))
      start()
    }

    assertEquals(SpaceInfo("gdrive:123", "gdrive", "me@example.com"), lookup(server))
    val request = server.takeRequest()
    assertEquals("Bearer token", request.getHeader("Authorization"))
    assertEquals("user", request.requestUrl!!.queryParameter("fields"))
    server.shutdown()
  }

  @Test
  fun aRejectedTokenFails() {
    val server = MockWebServer().apply {
      enqueue(MockResponse().setResponseCode(401))
      start()
    }

    assertThrows(IOException::class.java) { lookup(server) }
    server.shutdown()
  }
}
