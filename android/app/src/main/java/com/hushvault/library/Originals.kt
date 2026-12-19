package com.hushvault.library

/** What [map] resolves for the [picked] URIs; one that cannot be mapped (null or an exception) is left out. */
fun <T : Any> mappable(picked: List<String>, map: (String) -> T?): List<T> =
  picked.mapNotNull {
    try {
      map(it)
    } catch (_: Exception) {
      null
    }
  }
