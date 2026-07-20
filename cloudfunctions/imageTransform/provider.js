const cloud = require('wx-server-sdk')

const mode = process.env.AI_MODE || 'mock'

async function generateImage(input) {
  const imageModel = cloud.ai().createImageModel('hunyuan-image')
  const response = await imageModel.generateImage({
    model: process.env.HUNYUAN_IMAGE_MODEL || 'HY-Image-v3.0-I2I-ToB-v1.0.1',
    prompt: input.prompt,
    image_urls: [input.sourceUrl],
    revise: {
      value: process.env.HUNYUAN_REVISE !== 'false'
    }
  })

  const item = response && response.data && response.data[0]
  if (!item || !item.url) {
    const error = new Error('混元图生图未返回生成图片')
    error.code = 'PROVIDER_REQUEST_FAILED'
    throw error
  }
  return item
}

async function submitTransform(input) {
  if (mode === 'mock') {
    return {
      providerTaskId: `mock-${Date.now()}`,
      status: 'processing'
    }
  }

  const result = await generateImage(input)
  return {
    status: 'succeeded',
    outputUrl: result.url,
    revisedPrompt: result.revised_prompt || ''
  }
}

async function queryTransform() {
  if (mode === 'mock') return { status: 'succeeded' }
  const error = new Error('混元图生图当前使用同步接口，无需查询任务状态')
  error.code = 'PROVIDER_REQUEST_FAILED'
  throw error
}

module.exports = {
  mode,
  submitTransform,
  queryTransform
}
