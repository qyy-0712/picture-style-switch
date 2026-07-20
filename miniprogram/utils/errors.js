const MESSAGE_MAP = {
  INVALID_ACTION: '请求类型不正确',
  INVALID_INPUT: '请检查图片和风格描述',
  JOB_NOT_FOUND: '生成任务不存在或已失效',
  PROVIDER_CONFIG_MISSING: 'AI 模型尚未配置',
  PROVIDER_REQUEST_FAILED: 'AI 服务暂时不可用',
  UPLOAD_FAILED: '图片上传失败，请重试'
}

function toMessage(error, fallback = '操作失败，请稍后重试') {
  if (!error) return fallback

  const code = error.code || (error.result && error.result.code)
  if (code === 'PROVIDER_REQUEST_FAILED' && error.message) {
    return `AI 服务调用失败：${error.message}`
  }
  if (code && MESSAGE_MAP[code]) return MESSAGE_MAP[code]

  return error.message || error.errMsg || fallback
}

module.exports = {
  toMessage
}
