import React from 'react'
import { Pin } from './icons'

interface StylizedPinIconProps {
  size?: number
  pinned?: boolean
  className?: string
  style?: React.CSSProperties
}

/**
 * Stylized, tilted pushpin icon (nghiêng ~38deg từ Lucide Pin, đồng bộ toàn hệ thống).
 * - Khi `pinned = true`: tô đặc phần thân ghim (filled), giữ màu đơn sắc tinh tế.
 * - Khi `pinned = false`: nét mảnh (outline), nghiêng nhẹ hiện đại.
 */
export const StylizedPinIcon: React.FC<StylizedPinIconProps> = ({
  size = 15,
  pinned = false,
  className = '',
  style,
}) => {
  return (
    <Pin
      size={size}
      strokeWidth={pinned ? 1.8 : 1.75}
      fill={pinned ? 'currentColor' : 'none'}
      className={`shrink-0 transition-transform duration-200 ${className}`.trim()}
      style={{
        transform: 'rotate(38deg)',
        ...style,
      }}
      aria-hidden="true"
    />
  )
}
