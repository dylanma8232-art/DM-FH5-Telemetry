const fields = ['name','description','notes','tags','basePi','targetPi','totalPi','piConfirmed','generationMode','raceType','segmentType','driveType','freeMode','tuningCapabilities','params','tires','suspension','drivetrain','brakes','aero','parts'];

export function portableTune(tune) {
  if (!tune || typeof tune !== 'object' || Array.isArray(tune) || !fields.some(k=>Object.hasOwn(tune,k))) throw new Error('文件中缺少调校方案');
  const payload = Object.fromEntries(fields.filter(k=>tune[k] !== undefined).map(k=>[k,tune[k]]));
  return {...payload,vehicleId:tune.vehicleId || tune.carOrdinal || ''};
}

const SHARE_CODE_VERSION = 3
const uint8ToBase64 = (bytes) => {
  let binary = ''
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i])
  }
  return btoa(binary)
}
const base64ToUint8 = (base64) => {
  const cleanBase64 = String(base64 || '').replace(/\s/g, '')
  const binary = atob(cleanBase64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}
const simpleChecksum = (str) => {
  let hash = 0
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i)
    hash = ((hash << 5) - hash) + c
    hash |= 0
  }
  return Math.abs(hash) % 1000
}

// 生成分享码（TextEncoder编码 + 校验和）
export const generateShareCode = (tune) => {
  const compact = {v:SHARE_CODE_VERSION, tune:portableTune(tune)}
  try {
    const jsonStr = JSON.stringify(compact)
    const encoder = new TextEncoder()
    const bytes = encoder.encode(jsonStr)
    // 校验和：对原始JSON字符串计算
    const cs = simpleChecksum(jsonStr)
    // 格式: base64(payload) + '.' + 3位校验和
    return uint8ToBase64(bytes) + '.' + String(cs).padStart(3, '0')
  } catch (e) {
    return null
  }
}

// 解析分享码（含校验和验证）
export const parseShareCode = (code) => {
  try {
    const parts = code.trim().split('.')
    if (parts.length > 2 || (parts.length === 2 && !/^\d{3}$/.test(parts[1]))) return {error:'分享码校验位无效'}
    const base64Part = parts[0]
    const checksum = parts.length > 1 ? parseInt(parts[1], 10) : null

    const bytes = base64ToUint8(base64Part)
    const decoder = new TextDecoder()
    const jsonStr = decoder.decode(bytes)
    const decoded = JSON.parse(jsonStr)

    // 校验和验证
    if (checksum !== null) {
      const expectedCs = simpleChecksum(jsonStr)
      if (expectedCs !== checksum) {
        return { error: '分享码校验失败，可能复制不完整，请重新复制' }
      }
    }

    // 版本兼容性检查
    const version = decoded.v || 1
    if (version > SHARE_CODE_VERSION) {
      return { error: `分享码版本 v${version} 高于当前支持的 v${SHARE_CODE_VERSION}，请更新软件` }
    }

    if (version === 3) {
      if (checksum == null) return {error:'分享码缺少校验位'}
      return portableTune(decoded.tune)
    }
    return {
      name: decoded.n || '导入的调校',
      tags: [],
      // B06：`v` 是分享码协议版本号（通常为 1），严禁当作车型 ID 兜底；
      // 旧码没有 vid 时保留空车型，由用户手动选择。
      vehicleId: decoded.vid || decoded.carOrdinal || '',
      tires: decoded.t || {},
      suspension: decoded.s || {},
      drivetrain: decoded.d || {},
      aero: decoded.a || {},
      parts: decoded.p || {}
    }
  } catch (e) {
    return { error: '分享码格式无效，请检查后重试' }
  }
}
