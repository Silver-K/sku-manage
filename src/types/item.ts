export interface GiftInfo {
  imageId?: string // 赠品图片
  expiryDate?: string // 赠品保质期 YYYY-MM-DD
  firstUseDate?: string // 赠品开始使用日期 YYYY-MM-DD
  usedUpDate?: string // 赠品使用完日期 YYYY-MM-DD
  openValidDays?: number // 赠品开封后有效天数
  openExpiryDate?: string // 赠品开封后有效截止日期 YYYY-MM-DD（与 openValidDays 二选一）
  portions?: number // 赠品份量：用于与主品份量合并计算均价
}

export interface Item {
  id: string
  name: string
  kind?: 'full' | 'sample' // 正装 or 小样
  expiryDate?: string // YYYY-MM-DD，可选
  firstUseDate?: string // YYYY-MM-DD
  usedUpDate?: string // YYYY-MM-DD 使用完的日期
  openValidDays?: number // 使用有效期天数
  openExpiryDate?: string // 使用有效期截止日期 YYYY-MM-DD（与 openValidDays 二选一）
  totalPortions?: number // 份量：总共有多少份
  portionUnit?: string // 单位：每一份的单位（如 瓶/包/克）
  price: number // 到手价
  createdAt: string // ISO
  updatedAt?: string // ISO 最近更新时间
  imageId?: string // IndexedDB image id
  tags?: string[] // 标签
  remark?: string // 备注
  showInList?: boolean // 是否在列表中展示（主要用于小样），默认展示
  gifts?: GiftInfo[] // 多个赠品信息
}
