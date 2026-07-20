function extensionOf(filePath) {
  const match = String(filePath || '').match(/\.([a-zA-Z0-9]+)(?:\?|$)/)
  return match ? match[1].toLowerCase() : 'jpg'
}

function cloudPath(filePath, kind) {
  const ext = extensionOf(filePath)
  const random = Math.random().toString(36).slice(2, 10)
  return `uploads/${kind}/${Date.now()}-${random}.${ext}`
}

function validateSelection(file) {
  if (!file || !file.tempFilePath) {
    return '请选择图片'
  }

  // 智谱视觉模型限制单张输入图片不超过 5MB。
  const maxBytes = 5 * 1024 * 1024
  if (file.size && file.size > maxBytes) {
    return '单张图片不能超过 5MB'
  }

  return ''
}

module.exports = {
  cloudPath,
  validateSelection
}
