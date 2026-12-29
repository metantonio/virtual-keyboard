package com.virtualkeyboard.xr.xr

import androidx.xr.arcore.Hand
import androidx.xr.arcore.HandJointType
import androidx.xr.arcore.Plane
import androidx.xr.runtime.Session
import androidx.xr.runtime.TrackingState
import androidx.xr.runtime.math.Pose
import androidx.xr.runtime.math.Vector3
import com.virtualkeyboard.xr.model.KeyDefinition
import com.virtualkeyboard.xr.model.KeyRect
import com.virtualkeyboard.xr.model.KeyboardLayoutRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlin.math.abs

data class SurfaceAnchorState(
    val detectedHorizontalPlanes: Int = 0,
    val anchoredPose: Pose? = null,
    val isAnchoredToSurface: Boolean = false,
    val statusText: String = "Looking for a flat surface (desk/table)…",
)

data class HandSurfaceInteraction(
    val hoveredKeyCodes: Set<String> = emptySet(),
    val lastTriggeredKey: KeyDefinition? = null,
    val activeFingersCount: Int = 0,
)

/**
 * Tracks flat horizontal surfaces (desks/tables) and 3D fingertip positions via ARCore for Jetpack XR.
 * Maps fingertips into the anchored keyboard plane's local (u, v, height) coordinates to trigger keys
 * when the user taps the physical desk surface.
 */
class SurfaceHandController(
    private val keyboardWidthMeters: Float = 0.38f,
    private val keyboardDepthMeters: Float = 0.16f,
    private val hoverHeightMeters: Float = 0.045f,
    private val tapHeightMeters: Float = 0.014f,
    private val tapCooldownMs: Long = 260L,
) {
    private val _surfaceState = MutableStateFlow(SurfaceAnchorState())
    val surfaceState: StateFlow<SurfaceAnchorState> = _surfaceState.asStateFlow()

    private val _interaction = MutableStateFlow(HandSurfaceInteraction())
    val interaction: StateFlow<HandSurfaceInteraction> = _interaction.asStateFlow()

    private val fingerPressed = mutableMapOf<String, Boolean>()
    private val lastTapTime = mutableMapOf<String, Long>()

    private var latestHorizontalPlanes: List<Plane> = emptyList()

    /**
     * Collects horizontal upward-facing planes from the ARCore XR session.
     */
    suspend fun observePlanes(session: Session) {
        Plane.subscribe(session).collect { planes ->
            val tables = planes.filter { plane ->
                plane.type == Plane.Type.HORIZONTAL_UPWARD_FACING &&
                    plane.state.value.trackingState == TrackingState.TRACKING
            }
            latestHorizontalPlanes = tables

            val current = _surfaceState.value
            val status = when {
                current.isAnchoredToSurface -> "Anchored to flat surface (${tables.size} planes)"
                tables.isNotEmpty() -> "Found ${tables.size} flat surface(s) — tap 'Snap to Desk'"
                else -> "Scan your desk to detect a flat surface…"
            }
            _surfaceState.value = current.copy(
                detectedHorizontalPlanes = tables.size,
                statusText = status,
            )
        }
    }

    /**
     * Anchors the virtual keyboard onto the largest/nearest detected horizontal flat surface.
     */
    fun snapToDetectedSurface(): Pose? {
        val target = latestHorizontalPlanes.firstOrNull() ?: return null
        val centerPose = target.state.value.centerPose
        _surfaceState.value = _surfaceState.value.copy(
            anchoredPose = centerPose,
            isAnchoredToSurface = true,
            statusText = "Projected onto flat surface",
        )
        return centerPose
    }

    fun clearSurfaceAnchor() {
        _surfaceState.value = _surfaceState.value.copy(
            anchoredPose = null,
            isAnchoredToSurface = false,
            statusText = "Free spatial panel mode (drag to position)",
        )
    }

    /**
     * Evaluates both hands' fingertips against the anchored keyboard plane.
     */
    fun evaluateHands(
        leftHand: Hand?,
        rightHand: Hand?,
        keyRects: List<KeyRect>,
        nowMs: Long,
        onKeyTriggered: (KeyDefinition) -> Unit,
    ) {
        val planePose = _surfaceState.value.anchoredPose ?: return
        val inversePlane = planePose.inverse

        val hovered = mutableSetOf<String>()
        var activeFingers = 0
        var lastTriggered: KeyDefinition? = null

        val hands = listOf("L" to leftHand, "R" to rightHand)
        val trackedJoints = listOf(
            "index" to HandJointType.INDEX_TIP,
            "middle" to HandJointType.MIDDLE_TIP,
        )

        for ((handTag, hand) in hands) {
            val state = hand?.state?.value ?: continue
            if (!state.isActive) continue

            for ((fingerName, jointType) in trackedJoints) {
                val jointPose = state.handJoints[jointType] ?: continue
                activeFingers++

                val localPos: Vector3 = inversePlane.transformPoint(jointPose.translation)
                // Plane local frame: X = width, Z = depth, Y = height above surface
                val u = (localPos.x / keyboardWidthMeters) + 0.5f
                val v = (localPos.z / keyboardDepthMeters) + 0.5f
                val heightAboveSurface = abs(localPos.y)

                val fingerId = "$handTag-$fingerName"
                val key = if (heightAboveSurface <= hoverHeightMeters) {
                    KeyboardLayoutRepository.findKeyAt(keyRects, u, v)
                } else {
                    null
                }

                if (key != null) {
                    hovered.add(key.code)
                }

                val wasPressed = fingerPressed[fingerId] == true
                val isTouchingSurface = key != null && heightAboveSurface <= tapHeightMeters
                val released = heightAboveSurface > tapHeightMeters * 1.6f

                if (isTouchingSurface && !wasPressed) {
                    val last = lastTapTime[fingerId] ?: 0L
                    if (nowMs - last >= tapCooldownMs) {
                        fingerPressed[fingerId] = true
                        lastTapTime[fingerId] = nowMs
                        lastTriggered = key
                        onKeyTriggered(key)
                    }
                } else if (released) {
                    fingerPressed[fingerId] = false
                }
            }
        }

        _interaction.value = HandSurfaceInteraction(
            hoveredKeyCodes = hovered,
            lastTriggeredKey = lastTriggered ?: _interaction.value.lastTriggeredKey,
            activeFingersCount = activeFingers,
        )
    }
}
