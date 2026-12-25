import { X, ZoomIn, ZoomOut } from 'lucide-react'
import { useState } from 'react'

export function ImageViewer({ src, alt, onClose }: { src: string; alt: string; onClose: () => void }) {
  const [zoom, setZoom] = useState(1)
  const change = (factor: number) => setZoom((current) => Math.max(1, Math.min(6, current * factor)))
  return (
    <div className="image-viewer" role="dialog" aria-label="Image" data-floating onClick={onClose}>
      <div className="image-scroll">
        <img src={src} alt={alt} style={{ width: `${zoom * 90}vw`, height: `${zoom * 84}vh` }} onClick={(event) => event.stopPropagation()} onDoubleClick={() => setZoom(zoom > 1 ? 1 : 2.5)} />
      </div>
      <div className="image-tools" onClick={(event) => event.stopPropagation()}>
        <button className="icon-button" aria-label="Zoom out" disabled={zoom <= 1} onClick={() => change(1 / 1.4)}>
          <ZoomOut />
        </button>
        <button className="icon-button" aria-label="Zoom in" disabled={zoom >= 6} onClick={() => change(1.4)}>
          <ZoomIn />
        </button>
        <button className="icon-button" aria-label="Close image" onClick={onClose}>
          <X />
        </button>
      </div>
    </div>
  )
}
