const transform = require('../../services/transform')
const { toMessage } = require('../../utils/errors')

function formatTime(value) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const pad = (number) => String(number).padStart(2, '0')
  return `${date.getMonth() + 1}月${pad(date.getDate())}日 ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

Page({
  data: {
    jobs: [],
    cursor: '',
    hasMore: true,
    loading: false,
    initialized: false
  },

  onShow() {
    this.loadJobs(true)
  },

  onPullDownRefresh() {
    this.loadJobs(true).finally(() => wx.stopPullDownRefresh())
  },

  onReachBottom() {
    if (this.data.hasMore) this.loadJobs(false)
  },

  async loadJobs(reset) {
    if (this.data.loading) return
    this.setData({ loading: true })

    try {
      const result = await transform.getHistory(reset ? '' : this.data.cursor)
      const incoming = result.items.map((item) => ({
        ...item,
        displayTime: formatTime(item.createdAt),
        cover: item.outputFileID || item.sourceFileID,
        statusText: {
          queued: '排队中',
          processing: '生成中',
          succeeded: '已完成',
          failed: '失败'
        }[item.status] || '未知'
      }))
      this.setData({
        jobs: reset ? incoming : this.data.jobs.concat(incoming),
        cursor: result.nextCursor || '',
        hasMore: Boolean(result.nextCursor),
        initialized: true
      })
    } catch (error) {
      wx.showToast({ title: toMessage(error, '加载失败'), icon: 'none' })
      this.setData({ initialized: true })
    } finally {
      this.setData({ loading: false })
    }
  },

  openJob(event) {
    const id = event.currentTarget.dataset.id
    wx.navigateTo({ url: `/pages/result/index?id=${id}` })
  },

  createNew() {
    wx.switchTab({ url: '/pages/create/index' })
  }
})
