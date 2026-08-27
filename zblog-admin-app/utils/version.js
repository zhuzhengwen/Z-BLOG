/**
 * App 发布版本号。登录页底部展示，和 manifest.json 的 versionName 保持一致。
 * 打包发版时两处一起改。
 */
export const APP_VERSION = '1.0.0'

/** 优先取运行时真实版本（App 端），拿不到就用上面的常量兜底 */
export function appVersion() {
  // #ifdef APP-PLUS
  try {
    if (typeof plus !== 'undefined' && plus.runtime && plus.runtime.version) {
      return plus.runtime.version
    }
  } catch (e) { /* 退回常量 */ }
  // #endif
  return APP_VERSION
}
