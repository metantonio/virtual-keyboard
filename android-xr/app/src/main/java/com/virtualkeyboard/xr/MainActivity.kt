package com.virtualkeyboard.xr

import android.Manifest
import android.content.pm.PackageManager
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.xr.arcore.Hand
import androidx.xr.compose.platform.LocalSpatialCapabilities
import androidx.xr.compose.spatial.Subspace
import androidx.xr.compose.subspace.SpatialPanel
import androidx.xr.compose.subspace.layout.SubspaceModifier
import androidx.xr.compose.subspace.layout.height
import androidx.xr.compose.subspace.layout.movable
import androidx.xr.compose.subspace.layout.width
import androidx.xr.runtime.Session
import androidx.xr.runtime.SessionCreateSuccess
import com.virtualkeyboard.xr.model.KeyDefinition
import com.virtualkeyboard.xr.model.KeyboardLayoutRepository
import com.virtualkeyboard.xr.model.LayoutId
import com.virtualkeyboard.xr.ui.VirtualKeyboardPanel
import com.virtualkeyboard.xr.xr.SurfaceHandController
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive

class MainActivity : ComponentActivity() {

    private var xrSession: Session? = null
    private val surfaceController = SurfaceHandController()

    private val permissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { results ->
        if (results.values.all { it }) {
            initXrSessionIfSupported()
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        requestXrPermissionsIfNeeded()
        val layouts = KeyboardLayoutRepository.loadLayouts(this)

        setContent {
            VirtualKeyboardApp(
                layouts = layouts,
                xrSession = xrSession,
                surfaceController = surfaceController,
            )
        }
    }

    private fun requestXrPermissionsIfNeeded() {
        val required = arrayOf(
            Manifest.permission.HAND_TRACKING,
            Manifest.permission.SCENE_UNDERSTANDING_COARSE,
        )
        val missing = required.filter {
            ContextCompat.checkSelfPermission(this, it) != PackageManager.PERMISSION_GRANTED
        }
        if (missing.isEmpty()) {
            initXrSessionIfSupported()
        } else {
            permissionLauncher.launch(missing.toTypedArray())
        }
    }

    private fun initXrSessionIfSupported() {
        if (xrSession != null) return
        try {
            val result = Session.create(this)
            if (result is SessionCreateSuccess) {
                xrSession = result.session
            }
        } catch (_: Throwable) {
            // Non-XR device or emulator without XR runtime — falls back cleanly to 2D Compose UI
            xrSession = null
        }
    }
}

@Composable
private fun VirtualKeyboardApp(
    layouts: Map<LayoutId, com.virtualkeyboard.xr.model.KeyboardLayout>,
    xrSession: Session?,
    surfaceController: SurfaceHandController,
) {
    var layoutId by remember { mutableStateOf(LayoutId.EN_US) }
    var shiftActive by remember { mutableStateOf(false) }
    var typedText by remember { mutableStateOf("") }
    var lastPressedCode by remember { mutableStateOf<String?>(null) }

    val activeLayout = layouts[layoutId] ?: layouts.values.first()
    val keyRects = remember(activeLayout) { KeyboardLayoutRepository.buildKeyRects(activeLayout) }

    val surfaceState by surfaceController.surfaceState.collectAsState()
    val handInteraction by surfaceController.interaction.collectAsState()

    val handleKeyPress: (KeyDefinition) -> Unit = { key ->
        lastPressedCode = key.code
        when (key.action) {
            "shift" -> shiftActive = !shiftActive
            "toggle_layout" -> layoutId = layoutId.toggled()
            "clear" -> typedText = ""
            "backspace" -> if (typedText.isNotEmpty()) typedText = typedText.dropLast(1)
            "enter" -> typedText += "\n"
            "space" -> typedText += " "
            else -> {
                val out = if (shiftActive && key.shiftLabel != null) key.shiftLabel else key.label
                typedText += out
                if (shiftActive) shiftActive = false
            }
        }
    }

    // Clear pressed highlight briefly after tap
    LaunchedEffect(lastPressedCode) {
        if (lastPressedCode != null) {
            delay(180)
            lastPressedCode = null
        }
    }

    // Observe horizontal planes (desks/tables) when XR session is active
    LaunchedEffect(xrSession) {
        val session = xrSession ?: return@LaunchedEffect
        surfaceController.observePlanes(session)
    }

    // Poll left & right ARCore hands at ~60Hz against the anchored desk surface
    LaunchedEffect(xrSession, keyRects) {
        val session = xrSession ?: return@LaunchedEffect
        val leftHand = Hand.left(session)
        val rightHand = Hand.right(session)
        while (isActive) {
            surfaceController.evaluateHands(
                leftHand = leftHand,
                rightHand = rightHand,
                keyRects = keyRects,
                nowMs = System.currentTimeMillis(),
                onKeyTriggered = handleKeyPress,
            )
            delay(16)
        }
    }

    val panelContent: @Composable () -> Unit = {
        VirtualKeyboardPanel(
            layout = activeLayout,
            typedText = typedText,
            shiftActive = shiftActive,
            hoveredKeyCodes = handInteraction.hoveredKeyCodes,
            lastPressedCode = lastPressedCode,
            surfaceStatus = surfaceState.statusText,
            isAnchored = surfaceState.isAnchoredToSurface,
            onKeyPress = handleKeyPress,
            onToggleLayout = { layoutId = layoutId.toggled() },
            onSnapToDesk = { surfaceController.snapToDetectedSurface() },
            onClearAnchor = { surfaceController.clearSurfaceAnchor() },
            modifier = Modifier.fillMaxSize(),
        )
    }

    // When running in Android XR Full Space, project as a movable SpatialPanel that can be placed onto a desk
    if (LocalSpatialCapabilities.current.isSpatialUiEnabled) {
        Subspace {
            SpatialPanel(
                modifier = SubspaceModifier
                    .width(920.dp)
                    .height(420.dp)
                    .movable(enabled = true),
            ) {
                panelContent()
            }
        }
    } else {
        // 2D fallback for standard Android tablets/emulators
        panelContent()
    }
}
