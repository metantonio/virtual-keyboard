package com.virtualkeyboard.xr.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.virtualkeyboard.xr.model.KeyDefinition
import com.virtualkeyboard.xr.model.KeyboardLayout
import com.virtualkeyboard.xr.model.LayoutId

private val BgDeck = Color(0xD90B1220)
private val KeyBg = Color(0xCC1E293B)
private val KeyActionBg = Color(0xCC0F172A)
private val KeyHoverBg = Color(0xB338BDF8)
private val KeyPressBg = Color(0xE610B981)
private val KeyShiftBg = Color(0xCC7C3AED)
private val BorderSubtle = Color(0x5594A3B8)

@Composable
fun VirtualKeyboardPanel(
    layout: KeyboardLayout,
    typedText: String,
    shiftActive: Boolean,
    hoveredKeyCodes: Set<String>,
    lastPressedCode: String?,
    surfaceStatus: String,
    isAnchored: Boolean,
    copiedNotice: Boolean,
    onKeyPress: (KeyDefinition) -> Unit,
    onToggleLayout: () -> Unit,
    onSnapToDesk: () -> Unit,
    onClearAnchor: () -> Unit,
    onCopyText: () -> Unit,
    onShareText: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Surface(
        modifier = modifier.fillMaxSize(),
        shape = RoundedCornerShape(24.dp),
        color = BgDeck,
        border = BorderStroke(1.5.dp, if (isAnchored) Color(0xFF38BDF8) else BorderSubtle),
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            // Top HUD bar: status, layout switcher (US default / ES), and desk surface anchoring
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = "Virtual Surface Keyboard XR",
                        color = Color(0xFFF8FAFC),
                        fontSize = 16.sp,
                        fontWeight = FontWeight.Bold,
                    )
                    Text(
                        text = surfaceStatus,
                        color = Color(0xFF94A3B8),
                        fontSize = 12.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }

                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedButton(
                        onClick = onToggleLayout,
                        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
                        border = BorderStroke(1.dp, Color(0xFF38BDF8)),
                    ) {
                        Text(
                            text = if (layout.id == LayoutId.EN_US) "US → ES (Ñ)" else "ES → US",
                            color = Color(0xFFBAE6FD),
                            fontSize = 12.sp,
                        )
                    }

                    Button(
                        onClick = if (isAnchored) onClearAnchor else onSnapToDesk,
                        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = if (isAnchored) Color(0xFF0F766E) else Color(0xFF0284C7),
                        ),
                    ) {
                        Text(
                            text = if (isAnchored) "Unpin Surface" else "Snap to Desk",
                            color = Color.White,
                            fontSize = 12.sp,
                        )
                    }
                }
            }

            // Live typed text preview bar + Copy / Share actions
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .background(Color(0xCC020617), RoundedCornerShape(12.dp))
                        .padding(horizontal = 14.dp, vertical = 10.dp),
                ) {
                    Text(
                        text = typedText.ifEmpty { "Place this panel over your desk and tap keys with your fingers…" },
                        color = if (typedText.isEmpty()) Color(0xFF64748B) else Color(0xFFF1F5F9),
                        fontSize = 15.sp,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                }

                OutlinedButton(
                    onClick = onCopyText,
                    enabled = typedText.isNotEmpty(),
                    contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp),
                    border = BorderStroke(
                        1.dp,
                        if (copiedNotice) Color(0xFF34D399) else Color(0xFF38BDF8),
                    ),
                ) {
                    Text(
                        text = if (copiedNotice) "Copied!" else "Copy",
                        color = if (copiedNotice) Color(0xFF6EE7B7) else Color(0xFFBAE6FD),
                        fontSize = 12.sp,
                    )
                }

                Button(
                    onClick = onShareText,
                    enabled = typedText.isNotEmpty(),
                    contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF0284C7)),
                ) {
                    Text(
                        text = "Share",
                        color = Color.White,
                        fontSize = 12.sp,
                    )
                }
            }

            // Keyboard rows
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .weight(1f),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                layout.rows.forEach { row ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .weight(1f),
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        row.forEach { key ->
                            val isHovered = hoveredKeyCodes.contains(key.code)
                            val isPressed = lastPressedCode == key.code
                            val isShiftLit = key.action == "shift" && shiftActive
                            val bg = when {
                                isPressed -> KeyPressBg
                                isHovered -> KeyHoverBg
                                isShiftLit -> KeyShiftBg
                                key.action != null -> KeyActionBg
                                else -> KeyBg
                            }
                            val label = if (shiftActive && key.shiftLabel != null) {
                                key.shiftLabel
                            } else {
                                key.label
                            }

                            Button(
                                onClick = { onKeyPress(key) },
                                modifier = Modifier
                                    .weight(key.width)
                                    .height(54.dp),
                                shape = RoundedCornerShape(10.dp),
                                contentPadding = PaddingValues(0.dp),
                                colors = ButtonDefaults.buttonColors(containerColor = bg),
                                border = BorderStroke(
                                    width = if (isHovered || isPressed) 1.5.dp else 1.dp,
                                    color = if (isPressed) Color(0xFF6EE7B7)
                                    else if (isHovered) Color(0xFF7DD3FC)
                                    else BorderSubtle,
                                ),
                            ) {
                                Text(
                                    text = label,
                                    color = Color.White,
                                    fontSize = 15.sp,
                                    fontWeight = FontWeight.SemiBold,
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}
