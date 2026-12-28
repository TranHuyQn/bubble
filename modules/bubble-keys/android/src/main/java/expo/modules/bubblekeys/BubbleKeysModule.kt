package expo.modules.bubblekeys

import android.view.KeyEvent
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Forwards hardware key events (Android TV remote D-pad, gamepads,
 * keyboards) to JS. MainActivity calls [handleKeyEvent] from
 * dispatchKeyEvent via the config plugin in plugins/withBubbleKeys.js.
 */
class BubbleKeysModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("BubbleKeys")
    Events("onKey")

    Function("setGameActive") { active: Boolean ->
      gameActive = active
    }

    OnCreate {
      instance = this@BubbleKeysModule
    }
    OnDestroy {
      if (instance === this@BubbleKeysModule) instance = null
    }
  }

  companion object {
    private var instance: BubbleKeysModule? = null

    /** Returns true when JS is listening and the key is a game key. */
    @JvmStatic
    fun handleKeyEvent(event: KeyEvent): Boolean {
      val module = instance ?: return false
      val name = when (event.keyCode) {
        KeyEvent.KEYCODE_DPAD_LEFT, KeyEvent.KEYCODE_A -> "left"
        KeyEvent.KEYCODE_DPAD_RIGHT, KeyEvent.KEYCODE_D -> "right"
        KeyEvent.KEYCODE_DPAD_UP, KeyEvent.KEYCODE_W,
        KeyEvent.KEYCODE_SPACE -> "jump"
        KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_ENTER,
        KeyEvent.KEYCODE_BUTTON_A -> "ok"
        KeyEvent.KEYCODE_DPAD_DOWN, KeyEvent.KEYCODE_S -> "down"
        KeyEvent.KEYCODE_BACK, KeyEvent.KEYCODE_ESCAPE, KeyEvent.KEYCODE_BUTTON_B -> "back"
        else -> return false
      }
      // Let the UI keep D-pad navigation outside gameplay: JS decides by
      // toggling `enabled` through the module; here we always emit and
      // only consume when the game screen marked itself active.
      module.sendEvent(
        "onKey",
        mapOf(
          "key" to name,
          "action" to if (event.action == KeyEvent.ACTION_DOWN) "down" else "up",
          "repeat" to event.repeatCount
        )
      )
      return gameActive
    }

    @JvmField
    var gameActive: Boolean = false
  }
}
