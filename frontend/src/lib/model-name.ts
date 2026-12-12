import type { ModelInfo } from './api'

export function shortModelName(model: Pick<ModelInfo, 'id' | 'name'> | null | undefined): string | null {
  if (!model) return null
  switch (model.id) {
    case 'legacy_mobilenet_v2':
      return 'MobileNetV2 (Mặc định)'
    case 'mobilenet_v2_finetune':
      return 'MobileNetV2 (Fine-tune)'
    case 'mobilenet_v2_head':
      return 'MobileNetV2 (Head)'
    case 'resnet50_finetune':
      return 'ResNet50 (Fine-tune)'
    case 'resnet50_head':
      return 'ResNet50 (Head)'
    case 'resnet18_finetune':
      return 'ResNet18 (Fine-tune)'
    case 'resnet18_head':
      return 'ResNet18 (Head)'
    case 'cnn_scratch':
      return 'CNN Scratch'
    default:
      return model.name
  }
}
