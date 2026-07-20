const config = require('../config')
const { cloudPath } = require('../utils/files')

function call(action, data = {}) {
  return wx.cloud
    .callFunction({
      name: config.cloudFunctionName,
      data: { action, ...data }
    })
    .then(({ result }) => {
      if (!result || !result.ok) {
        const error = new Error((result && result.message) || '云函数调用失败')
        error.code = result && result.code
        throw error
      }
      return result.data
    })
}

function analyze(payload) {
  return wx.cloud
    .callFunction({
      name: config.analyzeFunctionName,
      data: payload
    })
    .then(({ result }) => {
      if (!result || !result.ok) {
        const error = new Error((result && result.message) || '图片分析失败')
        error.code = result && result.code
        throw error
      }
      return result.data
    })
}

async function uploadImage(filePath, kind) {
  try {
    const result = await wx.cloud.uploadFile({
      cloudPath: cloudPath(filePath, kind),
      filePath
    })
    return result.fileID
  } catch (error) {
    error.code = 'UPLOAD_FAILED'
    throw error
  }
}

function submit(payload) {
  return call('submit', payload)
}

function getStatus(jobId) {
  return call('status', { jobId })
}

function getHistory(cursor = '', limit = 12) {
  return call('history', { cursor, limit })
}

async function getDownloadUrl(fileID) {
  if (!fileID) throw new Error('结果图片地址为空')
  if (/^https?:\/\//.test(fileID)) return fileID

  const { fileList } = await wx.cloud.getTempFileURL({ fileList: [fileID] })
  const item = fileList && fileList[0]
  if (!item || !item.tempFileURL) throw new Error('无法获取结果图片')
  return item.tempFileURL
}

module.exports = {
  uploadImage,
  analyze,
  submit,
  getStatus,
  getHistory,
  getDownloadUrl
}
