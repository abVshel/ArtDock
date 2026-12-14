package expo.modules.androidpackagebridge

import android.content.Context
import android.content.Intent
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import androidx.core.os.bundleOf
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class AndroidPackageBridgeModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("AndroidPackageBridge")

    AsyncFunction("getInstalledAppInfo") { packageName: String ->
      val trimmedPackage = packageName.trim()
      if (trimmedPackage.isEmpty()) {
        return@AsyncFunction bundleOf("installed" to false)
      }

      val pm = context.packageManager
      val packageInfo: PackageInfo = try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
          pm.getPackageInfo(trimmedPackage, PackageManager.PackageInfoFlags.of(0L))
        } else {
          @Suppress("DEPRECATION")
          pm.getPackageInfo(trimmedPackage, 0)
        }
      } catch (_: PackageManager.NameNotFoundException) {
        return@AsyncFunction bundleOf("installed" to false)
      }

      val versionCode: Double = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
        packageInfo.longVersionCode.toDouble()
      } else {
        @Suppress("DEPRECATION")
        packageInfo.versionCode.toDouble()
      }

      val result: Bundle = bundleOf(
        "installed" to true,
        "versionName" to (packageInfo.versionName ?: ""),
        "versionCode" to versionCode
      )
      return@AsyncFunction result
    }

    AsyncFunction("launchApp") { packageName: String ->
      val trimmedPackage = packageName.trim()
      if (trimmedPackage.isEmpty()) {
        return@AsyncFunction false
      }

      val launchIntent = context.packageManager.getLaunchIntentForPackage(trimmedPackage)
        ?: return@AsyncFunction false

      launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)

      return@AsyncFunction try {
        val currentActivity = appContext.currentActivity
        if (currentActivity != null) {
          currentActivity.startActivity(launchIntent)
        } else {
          context.startActivity(launchIntent)
        }
        true
      } catch (_: Throwable) {
        false
      }
    }

    AsyncFunction("canRequestPackageInstalls") {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        return@AsyncFunction context.packageManager.canRequestPackageInstalls()
      }
      return@AsyncFunction true
    }
  }
}
