package expo.modules.recentsscreenshot

import android.os.Build
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Turns the picture of the app in the app switcher (recent apps) off and on, without
 * blocking screenshots the way FLAG_SECURE does. Android 13 (API 33) and newer only.
 */
class RecentsScreenshotModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("RecentsScreenshot")

    Constant("isSupported") { Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU }

    AsyncFunction("setEnabled") { enabled: Boolean ->
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        appContext.currentActivity?.setRecentsScreenshotEnabled(enabled)
      }
    }.runOnQueue(Queues.MAIN)
  }
}
