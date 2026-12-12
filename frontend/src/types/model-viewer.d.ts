import type { ModelViewerElement } from '@google/model-viewer'
import type { DetailedHTMLProps, HTMLAttributes } from 'react'

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      'model-viewer': DetailedHTMLProps<HTMLAttributes<ModelViewerElement>, ModelViewerElement> & {
        src: string
        alt: string
        ar?: boolean
        'ar-modes'?: string
        'ar-placement'?: 'floor' | 'wall'
        'ar-scale'?: 'auto' | 'fixed'
        'ios-src'?: string
        'camera-controls'?: boolean
        'auto-rotate'?: boolean
        'rotation-per-second'?: string
        'shadow-intensity'?: string
        'environment-image'?: string
        exposure?: string
        scale?: string
        'camera-orbit'?: string
        'camera-target'?: string
        'field-of-view'?: string
        'min-field-of-view'?: string
        'max-field-of-view'?: string
        'interaction-prompt'?: 'auto' | 'none'
        loading?: 'lazy' | 'eager'
      }
    }
  }
}
