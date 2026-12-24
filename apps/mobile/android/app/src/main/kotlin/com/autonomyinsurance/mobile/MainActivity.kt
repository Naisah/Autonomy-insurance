package com.autonomyinsurance.mobile

import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import io.flutter.embedding.android.FlutterFragmentActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

// Deep links for the Rewards SSO hand-off (spec 03 section 9.1), without a plugin:
// "initialLink" returns the link that started the app (once), "open" starts another app's link,
// and links that arrive while the app runs are sent to Dart as "link".
// FlutterFragmentActivity is needed by local_auth for the fingerprint prompt (story A5).
class MainActivity : FlutterFragmentActivity() {
    private var channel: MethodChannel? = null
    private var initialLink: String? = null

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        initialLink = intent?.takeIf { it.action == Intent.ACTION_VIEW }?.dataString
        channel = MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "autonomy/links").also {
            it.setMethodCallHandler { call, result ->
                when (call.method) {
                    "initialLink" -> {
                        result.success(initialLink)
                        initialLink = null
                    }
                    "open" -> {
                        val url = call.argument<String>("url")
                        if (url == null) {
                            result.success(false)
                        } else {
                            try {
                                startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                                result.success(true)
                            } catch (e: ActivityNotFoundException) {
                                result.success(false)
                            }
                        }
                    }
                    else -> result.notImplemented()
                }
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        if (intent.action == Intent.ACTION_VIEW) intent.dataString?.let { channel?.invokeMethod("link", it) }
    }
}
