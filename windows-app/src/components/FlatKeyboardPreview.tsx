import React from 'react';
import type { KeyDefinition, KeyboardLayout } from '../types/keyboard';

interface FlatKeyboardPreviewProps {
  layout: KeyboardLayout;
  shiftActive: boolean;
  hoveredKeyCodes: string[];
  lastPressedCode: string | null;
  onKeyClick: (key: KeyDefinition) => void;
}

export const FlatKeyboardPreview: React.FC<FlatKeyboardPreviewProps> = ({
  layout,
  shiftActive,
  hoveredKeyCodes,
  lastPressedCode,
  onKeyClick,
}) => {
  const hoveredSet = new Set(hoveredKeyCodes);

  return (
    <div className="flat-keyboard" role="group" aria-label={`Virtual Keyboard ${layout.name}`}>
      {layout.rows.map((row, rowIdx) => (
        <div key={rowIdx} className="flat-keyboard-row">
          {row.map((key) => {
            const label = shiftActive && key.shiftLabel ? key.shiftLabel : key.label;
            const isHovered = hoveredSet.has(key.code);
            const isPressed = lastPressedCode === key.code;
            const isShiftLit = key.action === 'shift' && shiftActive;

            return (
              <button
                key={key.code}
                type="button"
                className={[
                  'flat-key',
                  key.action ? 'flat-key-action' : '',
                  isHovered ? 'is-hovered' : '',
                  isPressed ? 'is-pressed' : '',
                  isShiftLit ? 'is-active' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                style={{ flex: key.width }}
                onClick={() => onKeyClick(key)}
              >
                {label}
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
};
