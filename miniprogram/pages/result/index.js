const config = require('../../config')
const transform = require('../../services/transform')
const { toMessage } = require('../../utils/errors')

const STATUS_TEXT = {
  queued: '任务排队中',
  processing: 'AI 正在创作',
  succeeded: '生成完成',
  failed: '生成失败'
}

Page({
  data: {
    jobId: '',
    job: null,
    statusText: '正在读取任务',
    loading: true,
    saving: false,
    errorMessage: ''
  },

  onLoad(options) {
    if (!options.id) {
      this.setData({
        loading: false,
        statusText: '任务不存在',
        errorMessage: '缺少任务编号'
      })
      return
    }
    this.setData({ jobId: options.id })
    this.pollStartedAt = Date.now()
  },

  onShow() {
    if (this.data.jobId) this.refreshStatus()
  },

  onHide() {
    this.stopPolling()
  },

  onUnload() {
    this.stopPolling()
  },

  stopPolling() {
    if (this.pollTimer) {
      clearTimeout(this.pollTimer)
      this.pollTimer = null
    }
  },

  scheduleNextPoll() {
    const elapsed = Date.now() - this.pollStartedAt
    if (elapsed >= config.maxPollMinutes * 60 * 1000) {
      this.setData({
        loading: false,
        errorMessage: '等待时间较长，可稍后在历史记录中查看结果'
      })
      return
    }

    this.stopPolling()
    this.pollTimer = setTimeout(() => this.refreshStatus(), config.pollIntervalMs)
  },

  async refreshStatus() {
    this.stopPolling()
    try {
      const job = await transform.getStatus(this.data.jobId)
      this.setData({
        job,
        loading: job.status === 'queued' || job.status === 'processing',
        statusText: STATUS_TEXT[job.status] || '状态更新中',
        errorMessage: job.status === 'failed' ? (job.errorMessage || '生成失败，请重试') : ''
      })

      if (job.status === 'queued' || job.status === 'processing') {
        this.scheduleNextPoll()
      }
    } catch (error) {
      this.setData({
        loading: false,
        statusText: '读取失败',
        errorMessage: toMessage(error)
      })
    }
  },

  previewResult() {
    const fileID = this.data.job && this.data.job.outputFileID
    if (fileID) wx.previewImage({ urls: [fileID] })
  },

  async saveResult() {
    const fileID = this.data.job && this.data.job.outputFileID
    if (!fileID || this.data.saving) return

    this.setData({ saving: true })
    try {
      const url = await transform.getDownloadUrl(fileID)
      const download = await wx.downloadFile({ url })
      if (download.statusCode !== 200) throw new Error('图片下载失败')
      await wx.saveImageToPhotosAlbum({ filePath: download.tempFilePath })
      wx.showToast({ title: '已保存到相册', icon: 'success' })
    } catch (error) {
      const denied = String(error.errMsg || '').includes('auth deny')
      if (denied) {
        wx.showModal({
          title: '需要相册权限',
          content: '请在设置中允许保存图片到相册。',
          success: ({ confirm }) => confirm && wx.openSetting()
        })
      } else {
        wx.showToast({ title: toMessage(error, '保存失败'), icon: 'none' })
      }
    } finally {
      this.setData({ saving: false })
    }
  },

  retry() {
    wx.switchTab({ url: '/pages/create/index' })
  },

  openHistory() {
    wx.switchTab({ url: '/pages/history/index' })
  }
})
